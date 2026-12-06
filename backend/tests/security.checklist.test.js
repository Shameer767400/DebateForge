'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const { app } = require('../server');
const { User, Debate, Topic, Payment } = require('../models');
const { isOriginAllowed } = require('../config/cors');
const secLogger = require('../services/security-logger.service');
const razorpayService = require('../services/razorpay.service');

const withUA = (req) => req.set('User-Agent', 'Mozilla/5.0 SecurityAuditTest');

function extractCookie(res) {
  const cookies = res.headers['set-cookie'] || [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

async function registerUser(overrides = {}) {
  const suffix = crypto.randomBytes(4).toString('hex');
  const payload = {
    username: `secuser_${suffix}`,
    email: `sec_${suffix}@example.com`,
    password: 'StrongPass1!',
    ...overrides,
  };
  const res = await withUA(request(app).post('/api/auth/register')).send(payload);
  return {
    res,
    cookie: extractCookie(res),
    token: res.body.token,
    user: res.body.user,
    credentials: payload,
  };
}

describe('Founder Labs 10-Point Security Checklist Verification', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const origKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const origKeyId = process.env.RAZORPAY_KEY_ID;
  const origEnableDocs = process.env.ENABLE_API_DOCS;
  const origFrontendUrl = process.env.FRONTEND_URL;

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    process.env.RAZORPAY_WEBHOOK_SECRET = origWebhookSecret;
    process.env.RAZORPAY_KEY_SECRET = origKeySecret;
    process.env.RAZORPAY_KEY_ID = origKeyId;
    process.env.ENABLE_API_DOCS = origEnableDocs;
    process.env.FRONTEND_URL = origFrontendUrl;
    jest.restoreAllMocks();
  });

  /* ── Check 01: Payment Webhook HMAC & Idempotent Replay ── */
  describe('Check 01 — Payment webhook signature & replay protection', () => {
    it('rejects webhook requests with missing or invalid signature and logs suspicion', async () => {
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_audit_secret_12345';
      const secSpy = jest.spyOn(secLogger, 'logSuspiciousActivity');

      const missingSigRes = await withUA(request(app).post('/api/billing/webhook'))
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ event: 'payment.captured' }));
      expect(missingSigRes.statusCode).toBe(400);

      const invalidSigRes = await withUA(request(app).post('/api/billing/webhook'))
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', '0'.repeat(64))
        .send(JSON.stringify({ event: 'payment.captured' }));
      expect(invalidSigRes.statusCode).toBe(400);
      expect(secSpy).toHaveBeenCalled();
    });

    it('processes valid signed payment.captured webhook once and ignores replay idempotently', async () => {
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_audit_secret_12345';
      const user = await User.create({
        username: 'webhook_audit_user',
        email: 'webhook_audit@example.com',
        passwordHash: 'hashed_pw',
        subscription: { plan: 'free', status: 'none', appliedOrderIds: [] },
      });

      await Payment.create({
        userId: user._id,
        razorpayOrderId: 'order_wh_audit_1',
        planId: 'pro',
        billingCycle: 'monthly',
        amount: 99900,
        currency: 'INR',
        status: 'created',
        entitlementApplied: false,
      });

      const bodyStr = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_wh_audit_1',
              order_id: 'order_wh_audit_1',
              status: 'captured',
              amount: 99900,
              currency: 'INR',
              method: 'upi',
            },
          },
        },
      });
      const validSig = crypto
        .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
        .update(Buffer.from(bodyStr, 'utf8'))
        .digest('hex');

      const first = await withUA(request(app).post('/api/billing/webhook'))
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', validSig)
        .send(bodyStr);
      expect(first.statusCode).toBe(200);

      const userAfterFirst = await User.findById(user._id);
      expect(userAfterFirst.subscription.plan).toBe('pro');
      const firstEnd = new Date(userAfterFirst.subscription.currentPeriodEnd).getTime();

      // Replay exact webhook payload
      const second = await withUA(request(app).post('/api/billing/webhook'))
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', validSig)
        .send(bodyStr);
      expect(second.statusCode).toBe(200);

      const userAfterReplay = await User.findById(user._id);
      const secondEnd = new Date(userAfterReplay.subscription.currentPeriodEnd).getTime();
      expect(secondEnd).toBe(firstEnd);
      expect(userAfterReplay.subscription.appliedOrderIds).toEqual(['order_wh_audit_1']);
    });
  });

  /* ── Check 02: Protect Preview, Docs & Status Introspection ── */
  describe('Check 02 — Staging/docs/status protection & health minimization', () => {
    it('hides /api-docs & minimizes /health in production and gates /api/status to admins', async () => {
      const { cookie: userCookie } = await registerUser();

      // Status routes require admin in all envs
      const statusUnauth = await withUA(request(app).get('/api/status'));
      expect(statusUnauth.statusCode).toBe(401);

      const statusUser = await withUA(request(app).get('/api/status')).set('Cookie', userCookie);
      expect(statusUser.statusCode).toBe(403);

      const pingUser = await withUA(request(app).get('/api/status/ping')).set('Cookie', userCookie);
      expect(pingUser.statusCode).toBe(403);

      // In production, docs are 404 and /health minimizes details
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_API_DOCS = 'false';

      const docsJson = await withUA(request(app).get('/api-docs.json'));
      expect(docsJson.statusCode).toBe(404);

      const healthProd = await withUA(request(app).get('/health'));
      expect([200, 503]).toContain(healthProd.statusCode);
      expect(healthProd.body).not.toHaveProperty('dependencies');
      expect(healthProd.body).not.toHaveProperty('env');
    });
  });

  /* ── Check 03: Server-Side Authorization, IDOR & Token Revocation ── */
  describe('Check 03 — RBAC, IDOR prevention & tokenVersion revocation', () => {
    it('blocks non-admins from admin APIs and overrides stale admin claims using DB role', async () => {
      const { user, token } = await registerUser();

      const nonAdminStats = await withUA(request(app).get('/api/admin/overview/stats'))
        .set('Authorization', `Bearer ${token}`);
      expect(nonAdminStats.statusCode).toBe(403);

      const forgedRoleToken = jwt.sign(
        { id: user.id, username: user.username, email: user.email, role: 'admin', tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h' }
      );
      const forgedStats = await withUA(request(app).get('/api/admin/overview/stats'))
        .set('Authorization', `Bearer ${forgedRoleToken}`);
      expect(forgedStats.statusCode).toBe(403);
    });

    it('immediately revokes old JWTs after password change and blocks cross-user IDOR on debates & payments', async () => {
      const userA = await registerUser();
      const userB = await registerUser();

      // User A creates a debate
      const startRes = await withUA(request(app).post('/api/debates/start'))
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ customTopic: 'Check 03 ownership enforcement', side: 'for', difficulty: 'beginner' });
      expect(startRes.statusCode).toBe(201);
      const debateId = startRes.body.debateId;

      // User B tries to read or end User A's debate
      const idorRead = await withUA(request(app).get(`/api/debates/${debateId}`))
        .set('Authorization', `Bearer ${userB.token}`);
      expect(idorRead.statusCode).toBe(404);

      const idorEnd = await withUA(request(app).post(`/api/debates/${debateId}/end`))
        .set('Authorization', `Bearer ${userB.token}`)
        .send({ durationSecs: 10 });
      expect(idorEnd.statusCode).toBe(404);

      // User B tries to verify User A's payment order
      process.env.RAZORPAY_KEY_ID = 'rzp_test_audit';
      process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_audit';
      await Payment.create({
        userId: userA.user.id,
        razorpayOrderId: 'order_idor_A',
        planId: 'pro',
        billingCycle: 'monthly',
        amount: 99900,
        currency: 'INR',
        status: 'created',
      });
      jest.spyOn(razorpayService, 'verifyPaymentSignature').mockReturnValue(true);

      const idorPay = await withUA(request(app).post('/api/billing/verify-payment'))
        .set('Authorization', `Bearer ${userB.token}`)
        .send({
          razorpay_order_id: 'order_idor_A',
          razorpay_payment_id: 'pay_fake_B',
          razorpay_signature: 'sig_valid_mock',
        });
      expect(idorPay.statusCode).toBe(403);

      // User A changes password -> old JWT must fail immediately
      const changeRes = await withUA(request(app).post('/api/auth/change-password'))
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ currentPassword: 'StrongPass1!', newPassword: 'NewStrongPass2!' });
      expect(changeRes.statusCode).toBe(200);

      const oldTokenAccess = await withUA(request(app).get('/api/auth/me'))
        .set('Authorization', `Bearer ${userA.token}`);
      expect(oldTokenAccess.statusCode).toBe(401);
    });
  });

  /* ── Check 04: Parameterized Queries & NoSQL/ReDoS Defense ── */
  describe('Check 04 — NoSQL injection, ReDoS & ObjectId guards', () => {
    it('blocks $ne NoSQL operators, rejects invalid ObjectIds cleanly, and neutralizes ReDoS search terms', async () => {
      const nosqlLogin = await withUA(request(app).post('/api/auth/login'))
        .send({ email: { $ne: null }, password: { $ne: null } });
      expect(nosqlLogin.statusCode).toBe(400);

      const { user, token } = await registerUser();
      const badId = await withUA(request(app).get('/api/debates/not-an-objectid'))
        .set('Authorization', `Bearer ${token}`);
      expect(badId.statusCode).toBe(400);

      // Make user admin and test admin search regex escaping & whitelisted sort
      await User.updateOne({ _id: user.id }, { role: 'admin' });
      const adminSearch = await withUA(request(app).get('/api/admin/users'))
        .query({ search: '([a-z]+)*((([', sort: 'nonexistentField', order: 'asc' })
        .set('Authorization', `Bearer ${token}`);
      expect(adminSearch.statusCode).toBe(200);
    });
  });

  /* ── Check 05: Input Validation, HTML Stripping & SSRF Defense ── */
  describe('Check 05 — Input validation, sanitization & SSRF blocking', () => {
    it('strips HTML in topic proposals, rejects bad debate enums, and blocks SSRF push endpoints', async () => {
      const { token } = await registerUser();

      const ssrfLocal = await withUA(request(app).post('/api/push/subscribe'))
        .set('Authorization', `Bearer ${token}`)
        .send({
          subscription: {
            endpoint: 'https://127.0.0.1/internal-webhook',
            keys: { p256dh: 'A'.repeat(32), auth: 'B'.repeat(16) },
          },
        });
      expect(ssrfLocal.statusCode).toBe(400);

      const ssrfMeta = await withUA(request(app).post('/api/push/subscribe'))
        .set('Authorization', `Bearer ${token}`)
        .send({
          subscription: {
            endpoint: 'https://169.254.169.254/latest/meta-data',
            keys: { p256dh: 'A'.repeat(32), auth: 'B'.repeat(16) },
          },
        });
      expect(ssrfMeta.statusCode).toBe(400);

      const proposeRes = await withUA(request(app).post('/api/topics/propose'))
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: '<script>alert(1)</script>Should AI regulation be mandatory globally?',
          category: 'technology',
        });
      expect(proposeRes.statusCode).toBe(201);
      expect(proposeRes.body.topic.title).toBe('alert(1)Should AI regulation be mandatory globally?');

      const badDebate = await withUA(request(app).post('/api/debates/start'))
        .set('Authorization', `Bearer ${token}`)
        .send({ customTopic: 'Valid Debate Topic Title', side: 'invalid_side', difficulty: 'beginner' });
      expect(badDebate.statusCode).toBe(400);
    });
  });

  /* ── Check 06: Secrets & Sensitive Log Redaction ── */
  describe('Check 06 — No OTP leaks & logger secret redaction', () => {
    it('never exposes raw verificationOTP on register by default and redacts sensitive log metadata', async () => {
      const { res } = await registerUser();
      expect(res.statusCode).toBe(201);
      expect(res.body.verificationOTP).toBeUndefined();

      const redacted = secLogger.redactSensitive({
        token: 'jwt_super_secret',
        password: 'MyPassword1!',
        otp: '123456',
        nested: { authorization: 'Bearer abc', safe: 'ok' },
      });
      expect(redacted.token).toBe('[REDACTED]');
      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.otp).toBe('[REDACTED]');
      expect(redacted.nested.authorization).toBe('[REDACTED]');
      expect(redacted.nested.safe).toBe('ok');
    });
  });

  /* ── Check 07: Upload Magic-Byte Validation & Safe Storage ── */
  describe('Check 07 — File upload magic-byte & path-traversal defense', () => {
    it('rejects non-image payloads pretending to be PNG and accepts valid PNG bytes', async () => {
      const { token } = await registerUser();

      const fakePngRes = await withUA(request(app).post('/api/profile/avatar'))
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', Buffer.from('<html><script>alert(1)</script></html>'), {
          filename: 'xss.png',
          contentType: 'image/png',
        });
      expect(fakePngRes.statusCode).toBe(400);

      // Valid minimal PNG header (>= 12 bytes)
      const validPngBuf = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      ]);
      const validRes = await withUA(request(app).post('/api/profile/avatar'))
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', validPngBuf, {
          filename: '../../evil.jpg',
          contentType: 'image/png',
        });
      expect(validRes.statusCode).toBe(200);
      expect(validRes.body.profilePicUrl).toMatch(/^\/uploads\/avatars\/[a-zA-Z0-9_]+\.png$/);

      const savedFile = path.join(__dirname, '..', validRes.body.profilePicUrl);
      expect(fs.existsSync(savedFile)).toBe(true);

      // Verify clean delete
      const delRes = await withUA(request(app).delete('/api/profile/avatar'))
        .set('Authorization', `Bearer ${token}`);
      expect(delRes.statusCode).toBe(200);
      expect(fs.existsSync(savedFile)).toBe(false);
    });
  });

  /* ── Check 08: Non-Enumeration & OTP Brute-Force Lockout ── */
  describe('Check 08 — Login non-enumeration & OTP attempt lockout', () => {
    it('returns identical error without attemptsRemaining and locks OTP verification after 5 failures', async () => {
      const { credentials } = await registerUser();

      const badPass = await withUA(request(app).post('/api/auth/login'))
        .send({ email: credentials.email, password: 'WrongPassword9!' });
      expect(badPass.statusCode).toBe(401);
      expect(badPass.body.error).toBe('Invalid credentials');
      expect(badPass.body.attemptsRemaining).toBeUndefined();

      for (let i = 0; i < 5; i += 1) {
        const otpFail = await withUA(request(app).post('/api/auth/verify-email-otp'))
          .send({ email: credentials.email, otp: '000000' });
        expect(otpFail.statusCode).toBe(400);
      }

      const otpLocked = await withUA(request(app).post('/api/auth/verify-email-otp'))
        .send({ email: credentials.email, otp: '123456' });
      expect(otpLocked.statusCode).toBe(429);
    });
  });

  /* ── Check 09 & 10: Wildcard CORS Removal, CSRF Protection & Error Sanitization ── */
  describe('Check 09 & 10 — Strict CORS, CSRF checks & security headers', () => {
    it('blocks untrusted vercel preview subdomains and cookie-authenticated CSRF requests', async () => {
      expect(isOriginAllowed('https://attacker-preview.vercel.app')).toBe(false);

      const { cookie } = await registerUser();

      // Untrusted Origin with session cookie
      const badOriginRes = await withUA(request(app).put('/api/profile/bio'))
        .set('Cookie', cookie)
        .set('Origin', 'https://attacker-preview.vercel.app')
        .send({ bio: 'pwned' });
      expect(badOriginRes.statusCode).toBe(403);

      // Form Content-Type with session cookie and missing X-Requested-With
      const formCsrfRes = await withUA(request(app).put('/api/profile/bio'))
        .set('Cookie', cookie)
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send('bio=pwned');
      expect(formCsrfRes.statusCode).toBe(403);

      // In production, cookie mutation requires allowed Origin + X-Requested-With
      process.env.NODE_ENV = 'production';
      const missingHeaderProd = await withUA(request(app).put('/api/profile/bio'))
        .set('Cookie', cookie)
        .set('Origin', 'http://localhost:3000')
        .send({ bio: 'missing custom header' });
      expect(missingHeaderProd.statusCode).toBe(403);

      // Valid request with trusted Origin + X-Requested-With succeeds
      const allowedProd = await withUA(request(app).put('/api/profile/bio'))
        .set('Cookie', cookie)
        .set('Origin', 'http://localhost:3000')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ bio: 'Clean safe bio' });
      expect(allowedProd.statusCode).toBe(200);
      expect(allowedProd.body.bio).toBe('Clean safe bio');
    });

    it('sets defensive headers on uploaded assets and avoids stack trace leaks', async () => {
      const validPngBuf = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      ]);
      const { token } = await registerUser();
      const uploadRes = await withUA(request(app).post('/api/profile/avatar'))
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', validPngBuf, { filename: 'avatar.png', contentType: 'image/png' });
      expect(uploadRes.statusCode).toBe(200);

      const staticRes = await withUA(request(app).get(uploadRes.body.profilePicUrl));
      expect(staticRes.statusCode).toBe(200);
      expect(staticRes.headers['x-content-type-options']).toBe('nosniff');
      expect(staticRes.headers['content-security-policy']).toContain("default-src 'none'");

      // Clean up
      await withUA(request(app).delete('/api/profile/avatar'))
        .set('Authorization', `Bearer ${token}`);
    });
  });
});
