require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const http = require('http');
const mongoose = require('mongoose');
const path = require('path');
const rateLimit = require('express-rate-limit');

const connectDB = require('./config/database');
const redisClient = require('./config/redis');
const { createRateLimitStore } = require('./utils/rateLimitStore');

const authRoutes    = require('./routes/auth.routes');
const debateRoutes  = require('./routes/debate.routes');
const profileRoutes = require('./routes/profile.routes');
const topicRoutes   = require('./routes/topics.routes');
const pushRoutes    = require('./routes/push.routes');
const statusRoutes  = require('./routes/status.routes');
const billingRoutes = require('./routes/billing.routes');
const feedbackRoutes = require('./routes/feedback.routes');
const supportRoutes  = require('./routes/support.routes');
const adminRoutes    = require('./routes/admin.routes');
const swaggerSpec   = require('./config/swagger.config');

const { scheduleNotificationJobs } = require('./jobs/notifications.job');
const secLogger = require('./services/security-logger.service');
const { rateLimitKeyGenerator } = require('./utils/clientIp');
const aiOrchestrator = require('./services/aiOrchestrator.service');
const { blockNoSqlInjection } = require('./utils/sanitize');
const { protect } = require('./middleware/auth.middleware');
const { requireRole } = require('./middleware/rbac.middleware');
const { csrfProtection } = require('./middleware/csrf.middleware');

const initWebSocket = require('./websocket/index');

const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';

const app = express();
const server = http.createServer(app);

/* ═══════════════════════════════════════════
   0. STARTUP ENVIRONMENT VALIDATION
   — Fail fast if critical secrets are missing
═══════════════════════════════════════════ */
const REQUIRED_ENV = ['MONGODB_URI', 'JWT_SECRET'];
const RECOMMENDED_ENV = ['SMTP_USER', 'SMTP_PASS', 'REDIS_URL'];

for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    // eslint-disable-next-line no-console
    console.error(`❌ FATAL: Missing required env variable: ${key}`);
    process.exit(1);
  }
}

const WEAK_SECRET_PATTERNS = [
  /change[_-]?me/i,
  /your[_-]?.*secret/i,
  /placeholder/i,
  /example/i,
  /^default/i,
  /^12345/,
];

if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
  // eslint-disable-next-line no-console
  console.error('❌ FATAL: JWT_SECRET must be at least 32 characters');
  process.exit(1);
}

if (IS_PROD && WEAK_SECRET_PATTERNS.some((p) => p.test(process.env.JWT_SECRET || ''))) {
  // eslint-disable-next-line no-console
  console.error('❌ FATAL: JWT_SECRET uses a weak/placeholder value in production');
  process.exit(1);
}

for (const key of RECOMMENDED_ENV) {
  if (!process.env[key]) {
    // eslint-disable-next-line no-console
    console.warn(`⚠️  Missing recommended env variable: ${key} — some features may not work`);
  }
}

if (IS_PROD) {
  for (const prodKey of ['CLOUDFLARE_ORIGIN_SECRET', 'ML_API_KEY', 'RAZORPAY_WEBHOOK_SECRET']) {
    if (!process.env[prodKey]) {
      // eslint-disable-next-line no-console
      console.warn(`⚠️  Production security warning: ${prodKey} is not configured`);
    }
  }
}

/* ═══════════════════════════════════════════
   1. SECURITY HEADERS (Helmet)
   — Prevents clickjacking, XSS, MIME sniffing,
     and hides server identity
═══════════════════════════════════════════ */
const apiCsp = helmet.contentSecurityPolicy({
  directives: {
    defaultSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'none'"],
    frameAncestors: ["'none'"],
  },
});

app.use(helmet({
  contentSecurityPolicy: false, // Applied below for API routes (excluded on non-prod Swagger UI)
  crossOriginEmbedderPolicy: false,
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: IS_PROD ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
}));

app.use((req, res, next) => {
  if (req.path === '/api-docs' || req.path.startsWith('/api-docs/')) {
    return next();
  }
  return apiCsp(req, res, next);
});

// Hide Express fingerprint — makes it harder for bots to identify the stack
app.disable('x-powered-by');

/* ═══════════════════════════════════════════
   1a. HTTPS ENFORCEMENT (production only)
   — Redirects HTTP → HTTPS when behind a proxy
═══════════════════════════════════════════ */
if (IS_PROD) {
  // Behind Cloudflare -> Render -> Express (2 trusted proxy hops by default)
  const parsedHops = Number.parseInt(process.env.TRUST_PROXY_HOPS || '2', 10);
  app.set('trust proxy', Number.isFinite(parsedHops) && parsedHops >= 0 ? parsedHops : 2);

  const VALID_HOST_REGEX = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
  const allowedHosts = (process.env.ALLOWED_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  app.use((req, res, next) => {
    if (req.path !== '/health' && req.headers['x-forwarded-proto'] !== 'https') {
      const host = String(req.headers.host || '').trim().toLowerCase();
      const isHostValid = VALID_HOST_REGEX.test(host)
        && (allowedHosts.length === 0 || allowedHosts.includes(host));
      if (!isHostValid) {
        return res.status(400).json({ error: 'Invalid Host header' });
      }
      return res.redirect(301, `https://${host}${req.url}`);
    }
    return next();
  });
}

/* ═══════════════════════════════════════════
   1b. REQUEST ID TRACKING
   — Assigns a unique ID to every request for
     log correlation and debugging
═══════════════════════════════════════════ */
let requestCounter = 0;
app.use((req, _res, next) => {
  requestCounter++;
  req.requestId = req.headers['x-request-id']
    || `${Date.now()}-${requestCounter}`;
  next();
});

/* ═══════════════════════════════════════════
   2. CORS — only allow trusted origins
═══════════════════════════════════════════ */
const { isOriginAllowed } = require('./config/cors');

app.use((req, res, next) => {
  cors({
    origin: (origin, cb) => {
      if (isOriginAllowed(origin)) return cb(null, true);
      secLogger.logSuspiciousActivity(
        req,
        `CORS violation from origin: ${origin}`,
        { origin }
      );
      const err = new Error('Origin not allowed by CORS');
      err.status = 403;
      return cb(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token', 'X-Turnstile-Token'],
  })(req, res, next);
});

/* ═══════════════════════════════════════════
   2b. RAZORPAY WEBHOOK — raw body required.
   MUST be mounted BEFORE express.json().
   Signature verification requires exact raw buffer.
═══════════════════════════════════════════ */
const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('webhook'),
  skip: () => NODE_ENV === 'test',
  handler: (req, res) => {
    secLogger.logRateLimitHit(req, 'billing-webhook');
    res.status(429).json({ error: 'Too many requests' });
  },
});

app.post('/api/billing/webhook',
  webhookLimiter,
  express.raw({ type: '*/*', limit: '256kb' }),
  require('./controllers/billing.controller').handleWebhook
);

/* ═══════════════════════════════════════════
   3. BODY PARSING — limit payload sizes to
      prevent DoS via large payloads
═══════════════════════════════════════════ */
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(csrfProtection);
app.use(blockNoSqlInjection);

// Structured access logging (combined format in prod, dev format in dev)
app.use(morgan(IS_PROD ? 'combined' : 'dev'));

/* ═══════════════════════════════════════════
   4. BOT DETECTION MIDDLEWARE
   — Blocks requests with no User-Agent,
     known bot signatures, and suspicious patterns
═══════════════════════════════════════════ */
const BLOCKED_USER_AGENTS = [
  /curl/i, /wget/i, /python-requests/i, /scrapy/i, /httpclient/i,
  /bot(?!.*(?:googlebot|bingbot|linkedinbot|whatsapp|duckduckbot|slackbot))/i,
  /spider/i, /crawler/i, /scraper/i,
];

function botGuard(req, res, next) {
  // Keep security strict in real environments, but don't block automated test traffic.
  if (NODE_ENV === 'test') return next();

  const ua = req.headers['user-agent'] || '';

  // Block requests with no User-Agent (automated scripts)
  if (!ua || ua.length < 10) {
    secLogger.logBotBlocked(req);
    return res.status(403).json({ error: 'Forbidden' });
  }

  // Block known bot/scraper User-Agents
  for (const pattern of BLOCKED_USER_AGENTS) {
    if (pattern.test(ua)) {
      secLogger.logBotBlocked(req);
      return res.status(403).json({ error: 'Forbidden' });
    }
  }

  return next();
}

// Apply bot guard to API routes only (not health check)
app.use('/api', botGuard);

/* ═══════════════════════════════════════════
   5. RATE LIMITING — layered defense
   with security logging on hits
═══════════════════════════════════════════ */

function rateLimitHandler(endpoint) {
  return (req, res) => {
    secLogger.logRateLimitHit(req, endpoint);
    res.status(429).json({ error: 'Too many requests. Please slow down.' });
  };
}

// Skip rate limiting entirely in test env (Jest / supertest)
const IS_TEST = NODE_ENV === 'test';
const skipInTest = () => IS_TEST;

// 5a. Global limiter: 1000 requests per 15 min per IP (supports shared college campus NAT Wi-Fi)
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  skip: (req) => IS_TEST || req.path === '/health', // never rate-limit health check or tests
  handler: rateLimitHandler('global'),
}));

// 5b. Auth routes: 80 attempts per 15 min
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 80,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('auth'),
  skip: skipInTest,
  handler: rateLimitHandler('auth'),
});

// 5c. Account creation: 30 registrations per hour per IP (allows multiple students on campus Wi-Fi)
const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('reg'),
  skip: skipInTest,
  handler: rateLimitHandler('registration'),
});

// 5d. Password reset: 20 requests per 15 min
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('pwreset'),
  skip: skipInTest,
  handler: rateLimitHandler('password-reset'),
});

// 5e. Debate creation (AI generation): 150 per hour per IP (supports simultaneous campus drives)
const debateCreationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('debate'),
  skip: skipInTest,
  handler: rateLimitHandler('debate-creation'),
});

// 5f. Topic proposal: 30 per hour per IP
const topicProposalLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('topic'),
  skip: skipInTest,
  handler: rateLimitHandler('topic-proposal'),
});

// 5g. Profile upload: 30 per hour
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('upload'),
  skip: skipInTest,
  handler: rateLimitHandler('avatar-upload'),
});


// 5h. OTP verification & resend: 5 per 15 min per IP
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('otp'),
  skip: skipInTest,
  handler: rateLimitHandler('otp'),
});


/* ═══════════════════════════════════════════
   6. ROUTES — with targeted rate limiters
═══════════════════════════════════════════ */



// Serve uploaded files (profile pics, etc.) with defensive headers
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  dotfiles: 'deny',
  index: false,
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
}));

// Apply targeted limiters before route handlers
app.use('/api/auth/forgot-password', passwordResetLimiter);
app.use('/api/auth/reset-password', passwordResetLimiter);
app.use('/api/auth/verify-email-otp', otpLimiter);
app.use('/api/auth/resend-verification-otp', otpLimiter);
app.use('/api/auth/register', registrationLimiter);
app.use('/api/auth', authLimiter, authRoutes);

// Debate creation: rate limit
app.use('/api/debates/start', debateCreationLimiter);
app.use('/api/debates', debateRoutes);

app.use('/api/profile/avatar', uploadLimiter);
app.use('/api/profile', profileRoutes);

app.use('/api/topics/propose', topicProposalLimiter);
app.use('/api/topics', topicRoutes);

app.use('/api/push', pushRoutes);

// Billing / Stripe (webhook already mounted above before JSON middleware)
app.use('/api/billing', billingRoutes);

app.use('/api/status', statusRoutes);

app.use('/api/feedback', feedbackRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/admin', adminRoutes);

/* ═══════════════════════════════════════════
   6a. SWAGGER / OPENAPI DOCUMENTATION
   — Disabled in production by default; admin-only if enabled
═══════════════════════════════════════════ */
const docsGuard = (req, res, next) => {
  const isProdRuntime = process.env.NODE_ENV === 'production';
  if (isProdRuntime && process.env.ENABLE_API_DOCS !== 'true') {
    return res.status(404).json({ error: 'Not found' });
  }
  if (isProdRuntime) {
    return protect(req, res, (err) => {
      if (err) return next(err);
      return requireRole(['admin'])(req, res, next);
    });
  }
  return next();
};

if (!IS_PROD || process.env.ENABLE_API_DOCS === 'true') {
  try {
    const swaggerUi = require('swagger-ui-express');
    app.use('/api-docs', docsGuard, swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
      customCss: '.swagger-ui .topbar { display: none }',
      customSiteTitle: 'DebateForge API Documentation',
    }));
    app.get('/api-docs.json', docsGuard, (_req, res) => res.json(swaggerSpec));
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('⚠️  swagger-ui-express not installed, /api-docs disabled');
  }
}

/**
 * @swagger
 * /health:
 *   get:
 *     tags: [Health]
 *     summary: Service health check
 *     description: Returns the health status of the backend, MongoDB, and Redis.
 *     responses:
 *       200:
 *         description: All services healthy
 *       503:
 *         description: One or more dependencies degraded
 */
app.get('/health', (_req, res) => {
  const mongoState = mongoose.connection.readyState;
  const mongoStates = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
  const redisStatus = redisClient.status();
  
  // New: AI Provider Health Monitoring
  const aiStatus = aiOrchestrator.getAIStatus();

  const healthy = mongoState === 1 && aiStatus.status === 'operational';

  if (process.env.NODE_ENV === 'production') {
    return res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      uptime: Math.round(process.uptime()),
    });
  }

  return res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    env: process.env.NODE_ENV || NODE_ENV,
    uptime: Math.round(process.uptime()),
    dependencies: {
      mongodb: mongoStates[mongoState] || 'unknown',
      redis: redisStatus,
      aiProviders: aiStatus,
    },
  });
});

/* ═══════════════════════════════════════════
   7. GLOBAL ERROR HANDLER
   — Structured error logging + sanitized responses
═══════════════════════════════════════════ */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const statusCode = err.status || 500;
  secLogger.logAPIError(req, err, statusCode);

  const isProdRuntime = process.env.NODE_ENV === 'production';
  // Never leak stack traces or internal error messages in production
  const message = isProdRuntime && statusCode >= 500
    ? 'Internal server error'
    : err.message || 'Internal server error';

  res.status(statusCode).json({ error: message });
});

/* ═══════════════════════════════════════════
   8. STARTUP + GRACEFUL SHUTDOWN
═══════════════════════════════════════════ */
if (require.main === module) {
  connectDB()
    .then(() => {
      /* ── MongoDB reconnect logging ── */
      mongoose.connection.on('disconnected', () =>
        // eslint-disable-next-line no-console
        console.warn('⚠️  MongoDB disconnected. Mongoose will auto-reconnect.')
      );
      mongoose.connection.on('reconnected', () =>
        // eslint-disable-next-line no-console
        console.log('✅ MongoDB reconnected.')
      );

      const io = initWebSocket(server);
      app.set('io', io);
      scheduleNotificationJobs();

      server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          // eslint-disable-next-line no-console
          console.error(`❌ Port ${PORT} is already in use. Run: lsof -ti :${PORT} | xargs kill -9`);
        } else {
          // eslint-disable-next-line no-console
          console.error('Server error:', err);
        }
        process.exit(1);
      });

      server.listen(PORT, '0.0.0.0', () => {
        secLogger.logStartup(PORT, NODE_ENV);
        // eslint-disable-next-line no-console
        console.log(`🚀 DebateForge running on port ${PORT} [${NODE_ENV}]`);
        // eslint-disable-next-line no-console
        console.log(`🛡️  Security: Helmet, rate limiters, bot guard, security logger active`);
        if (IS_PROD) {
          // eslint-disable-next-line no-console
          console.log(`🔒 HTTPS enforcement enabled (behind proxy)`);
        }
      });
    })
    .catch((error) => {
      // eslint-disable-next-line no-console
      console.error('Failed to start server:', error);
      process.exit(1);
    });

  /* ── Graceful shutdown ── */
  function shutdown(signal) {
    secLogger.logShutdown(signal);
    // eslint-disable-next-line no-console
    console.log(`\n🛑 ${signal} received — shutting down gracefully…`);

    server.close(async () => {
      // eslint-disable-next-line no-console
      console.log('   ✅ HTTP server closed');

      // Close Redis
      try {
        await redisClient.disconnect();
        // eslint-disable-next-line no-console
        console.log('   ✅ Redis disconnected');
      } catch { /* ignore */ }

      // Close MongoDB
      mongoose.connection.close(false).then(() => {
        // eslint-disable-next-line no-console
        console.log('   ✅ MongoDB disconnected');
        process.exit(0);
      });
    });

    // Force kill if graceful shutdown takes too long
    setTimeout(() => {
      // eslint-disable-next-line no-console
      console.error('   ❌ Forced shutdown (timeout)');
      process.exit(1);
    }, 10000);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // Catch uncaught exceptions / rejections and log them
  process.on('uncaughtException', (err) => {
    secLogger.log(
      secLogger.LEVELS.CRITICAL, 'SYSTEM',
      `Uncaught exception: ${err.message}`,
      { stack: err.stack }
    );
    // eslint-disable-next-line no-console
    console.error('UNCAUGHT EXCEPTION:', err);
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    secLogger.log(
      secLogger.LEVELS.CRITICAL, 'SYSTEM',
      `Unhandled rejection: ${reason}`,
      { reason: String(reason) }
    );
    // eslint-disable-next-line no-console
    console.error('UNHANDLED REJECTION:', reason);
  });
}

module.exports = { app, server };
