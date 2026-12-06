'use strict';

/**
 * Security Logger — structured logging for auth attempts,
 * API errors, rate-limit violations, and suspicious patterns.
 *
 * In development: logs to console with color-coded severity.
 * In production: logs structured JSON to stdout (ready for
 *   CloudWatch, Datadog, ELK, etc.)
 */

const fs = require('fs');
const path = require('path');

const IS_PROD = process.env.NODE_ENV === 'production';

/* ── Log file path (append mode) ── */
const LOG_DIR = path.join(__dirname, '..', 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const securityLogStream = fs.createWriteStream(
  path.join(LOG_DIR, 'security.log'),
  { flags: 'a' }
);

/* ── Severity levels ── */

// Handle write stream errors gracefully
securityLogStream.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('[SECURITY LOGGER ERROR]', err.message);
});
const LEVELS = {
  INFO: 'INFO',
  WARN: 'WARN',
  ALERT: 'ALERT',   // Needs attention
  CRITICAL: 'CRITICAL', // Immediate action required
};

const COLORS = {
  INFO: '\x1b[36m',     // Cyan
  WARN: '\x1b[33m',     // Yellow
  ALERT: '\x1b[31m',    // Red
  CRITICAL: '\x1b[35m', // Magenta
  RESET: '\x1b[0m',
};

const SENSITIVE_KEY_PATTERN = /^(password|pass|passwordHash|newPassword|currentPassword|token|refreshToken|accessToken|jwt|secret|jwtSecret|webhookSecret|keySecret|otp|verificationOTP|demoOTP|authorization|cookie|set-cookie|apiKey|api_key|x-ml-api-key|x-cf-secret|razorpay_signature|razorpaySignature)$/i;

/**
 * Recursively redact secrets, tokens, OTPs, and passwords from log metadata.
 */
function redactSensitive(value, depth = 0) {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (/^Bearer\s+[A-Za-z0-9\-._~+/]+=*$/i.test(value)) return 'Bearer [REDACTED]';
    if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) return '[REDACTED_JWT]';
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === 'object') {
    if (value instanceof Error) return value.message;
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

/**
 * Core log function — writes to both console and file.
 * Accepts either:
 *   log(level, category, message, meta)
 * OR
 *   log({ level, category, message, ...meta })
 *
 * @param {string|object} level - 'INFO' | 'WARN' | 'ALERT' | 'CRITICAL' or full log object
 * @param {string} [category] - e.g. 'AUTH', 'RATE_LIMIT', 'API_ERROR'
 * @param {string} [message] - Human-readable description
 * @param {object} [meta] - Extra data (IP, email, userId, etc.)
 */
function log(level, category, message, meta = {}) {
  let resolvedLevel = level;
  let resolvedCategory = category;
  let resolvedMessage = message;
  let resolvedMeta = meta;

  if (level && typeof level === 'object') {
    const obj = level;
    resolvedLevel = typeof obj.level === 'string' ? obj.level : 'INFO';
    resolvedCategory = typeof obj.category === 'string' ? obj.category : 'SYSTEM';
    resolvedMessage = typeof obj.message === 'string' ? obj.message : '';
    const { level: _l, category: _c, message: _m, timestamp: _t, ...rest } = obj;
    resolvedMeta = rest;
  }

  const safeMeta = redactSensitive(resolvedMeta) || {};
  const entry = {
    timestamp: new Date().toISOString(),
    level: resolvedLevel,
    category: resolvedCategory,
    message: resolvedMessage,
    ...safeMeta,
  };

  // Write structured JSON to log file
  securityLogStream.write(JSON.stringify(entry) + '\n');

  // Optional webhook alerting for high-severity events
  if (
    process.env.SECURITY_ALERT_WEBHOOK_URL &&
    (resolvedLevel === LEVELS.ALERT || resolvedLevel === LEVELS.CRITICAL)
  ) {
    try {
      const axios = require('axios');
      axios
        .post(process.env.SECURITY_ALERT_WEBHOOK_URL, entry, { timeout: 3000 })
        .catch(() => {});
    } catch {
      /* non-blocking */
    }
  }

  // Console output
  if (IS_PROD) {
    // Production: structured JSON to stdout (for log aggregators)
    process.stdout.write(JSON.stringify(entry) + '\n');
  } else {
    // Development: human-readable colored output
    const color = COLORS[resolvedLevel] || COLORS.RESET;
    // eslint-disable-next-line no-console
    console.log(
      `${color}[SECURITY:${resolvedLevel}]${COLORS.RESET} [${resolvedCategory}] ${resolvedMessage}`,
      Object.keys(safeMeta).length > 0 ? safeMeta : ''
    );
  }
}

/* ═══════════════════════════════════════════
   Helper functions for common security events
═══════════════════════════════════════════ */

const { getClientIP } = require('../utils/clientIp');

/* ── Auth events ── */

function logLoginSuccess(req, user) {
  log(LEVELS.INFO, 'AUTH', `Login success: ${user.email}`, {
    ip: getClientIP(req),
    userId: user._id?.toString(),
    username: user.username,
    userAgent: req.headers['user-agent']?.substring(0, 100),
  });
}

function logLoginFailed(req, email, reason, attemptsRemaining) {
  const level = attemptsRemaining <= 1 ? LEVELS.WARN : LEVELS.INFO;
  log(level, 'AUTH', `Login failed: ${email} — ${reason}`, {
    ip: getClientIP(req),
    email,
    attemptsRemaining,
    userAgent: req.headers['user-agent']?.substring(0, 100),
  });
}

function logAccountLocked(req, email) {
  log(LEVELS.ALERT, 'AUTH', `Account LOCKED due to failed attempts: ${email}`, {
    ip: getClientIP(req),
    email,
    userAgent: req.headers['user-agent']?.substring(0, 100),
  });
}

function logRegistration(req, username, email) {
  log(LEVELS.INFO, 'AUTH', `New registration: ${username} (${email})`, {
    ip: getClientIP(req),
    username,
    email,
    userAgent: req.headers['user-agent']?.substring(0, 100),
  });
}

function logPasswordReset(req, email) {
  log(LEVELS.INFO, 'AUTH', `Password reset requested: ${email}`, {
    ip: getClientIP(req),
    email,
  });
}

function logPasswordChanged(req, userId) {
  log(LEVELS.INFO, 'AUTH', `Password changed by user`, {
    ip: getClientIP(req),
    userId,
  });
}

/* ── Rate limit events ── */

function logRateLimitHit(req, endpoint) {
  log(LEVELS.WARN, 'RATE_LIMIT', `Rate limit exceeded on ${endpoint}`, {
    ip: getClientIP(req),
    endpoint,
    method: req.method,
    userAgent: req.headers['user-agent']?.substring(0, 100),
  });
}

/* ── Bot detection ── */

function logBotBlocked(req) {
  log(LEVELS.WARN, 'BOT_DEFENSE', `Bot blocked`, {
    ip: getClientIP(req),
    path: req.originalUrl,
    userAgent: req.headers['user-agent']?.substring(0, 100),
  });
}

function logHoneypotTriggered(req, endpoint) {
  log(LEVELS.ALERT, 'BOT_DEFENSE', `Honeypot triggered on ${endpoint}`, {
    ip: getClientIP(req),
    endpoint,
    userAgent: req.headers['user-agent']?.substring(0, 100),
  });
}

/* ── API errors ── */

function logAPIError(req, error, statusCode) {
  const level = statusCode >= 500 ? LEVELS.ALERT : LEVELS.WARN;
  log(level, 'API_ERROR', `${req.method} ${req.originalUrl} → ${statusCode}`, {
    ip: getClientIP(req),
    method: req.method,
    path: req.originalUrl,
    statusCode,
    error: error?.message || String(error),
    stack: IS_PROD ? undefined : error?.stack?.split('\n').slice(0, 3).join(' | '),
  });
}

/* ── Suspicious patterns ── */

function logSuspiciousActivity(req, reason, meta = {}) {
  log(LEVELS.ALERT, 'SUSPICIOUS', reason, {
    ip: getClientIP(req),
    path: req.originalUrl,
    method: req.method,
    userAgent: req.headers['user-agent']?.substring(0, 100),
    ...meta,
  });
}

/* ── Startup / shutdown ── */

function logStartup(port, nodeEnv) {
  log(LEVELS.INFO, 'SYSTEM', `Server started on port ${port} [env=${nodeEnv}]`, {
    port,
    nodeEnv,
    nodeVersion: process.version,
  });
}

function logShutdown(signal) {
  log(LEVELS.INFO, 'SYSTEM', `Server shutting down (${signal})`);
}

/* ── Generic convenience methods (used by websocket/index.js and other services) ── */

function error(message, meta) {
  if (meta instanceof Error) {
    log(LEVELS.ALERT, 'API_ERROR', message, { error: meta.message, stack: IS_PROD ? undefined : meta.stack?.split('\n').slice(0, 3).join(' | ') });
  } else if (typeof meta === 'string') {
    log(LEVELS.ALERT, 'API_ERROR', `${message} ${meta}`);
  } else {
    log(LEVELS.ALERT, 'API_ERROR', message, meta || {});
  }
}

function warn(message, meta) {
  if (typeof meta === 'string') {
    log(LEVELS.WARN, 'SYSTEM', `${message} ${meta}`);
  } else {
    log(LEVELS.WARN, 'SYSTEM', message, meta || {});
  }
}

function info(message, meta) {
  log(LEVELS.INFO, 'SYSTEM', message, meta || {});
}

module.exports = {
  log,
  LEVELS,
  getClientIP,
  redactSensitive,
  // Generic methods (used by websocket, AI services)
  error,
  warn,
  info,
  // Named auth/security event methods
  logLoginSuccess,
  logLoginFailed,
  logAccountLocked,
  logRegistration,
  logPasswordReset,
  logPasswordChanged,
  logRateLimitHit,
  logBotBlocked,
  logHoneypotTriggered,
  logAPIError,
  logSuspiciousActivity,
  logStartup,
  logShutdown,
};
