'use strict';

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const { app } = require('../server');
const { User, Feedback } = require('../models');
const { isOriginAllowed } = require('../config/cors');
const { sanitizeInput } = require('../middleware/sanitize.middleware');
const secLogger = require('../services/security-logger.service');

const withUA = (req) => req.set('User-Agent', 'Mozilla/5.0 JestSecurityTest');

describe('Security Checklist Verification', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: 'test' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('Express 5 NoSQL Injection & Prototype Pollution Sanitization', () => {
    it('allows GET /health?foo=bar without Express 5 getter crash', async () => {
      const res = await request(app).get('/health?foo=bar');
      expect([200, 503]).toContain(res.statusCode);
      expect(res.body).toHaveProperty('status');
    });

    it('strips $ operators, dot keys, and __proto__/constructor keys from body, query, and params', () => {
      const bodyWithProto = JSON.parse('{"email":{"$gt":""},"nested":{"a.b":1},"__proto__":{"admin":true},"constructor":{"x":1}}');
      const req = {
        body: bodyWithProto,
        params: { id: '123', '$ne': 'bad' },
        query: { search: 'ok', '$where': '1==1', 'a.b': 'x' },
      };

      const next = jest.fn();
      sanitizeInput(req, {}, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(req.body.email).toEqual({});
      expect(req.body.nested).toEqual({});
      expect(Object.prototype.hasOwnProperty.call(req.body, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(req.body, 'constructor')).toBe(false);
      expect(req.params).toEqual({ id: '123' });
      expect(req.query).toEqual({ search: 'ok' });
    });

    it('rejects non-string NoSQL operator payloads on /api/auth/login', async () => {
      const res = await withUA(request(app).post('/api/auth/login')).send({
        email: { $gt: '' },
        password: { $ne: '' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/email and password are required/i);
    });
  });

  describe('CORS Locking', () => {
    it('allows official domains and project-scoped DebateForge Vercel previews only', () => {
      expect(isOriginAllowed('https://www.debateforge.tech')).toBe(true);
      expect(isOriginAllowed('https://debate-forge.vercel.app')).toBe(true);
      expect(isOriginAllowed('https://debate-forge-git-main-user.vercel.app')).toBe(true);

      expect(isOriginAllowed('https://evil-site.vercel.app')).toBe(false);
      expect(isOriginAllowed('https://debate-forgeevil.vercel.app')).toBe(false);
      expect(isOriginAllowed('https://attacker.com')).toBe(false);
    });
  });

  describe('File Upload Magic-Byte Validation & Hardened Serving', () => {
    let userCookie;
    let userId;

    beforeEach(async () => {
      const reg = await withUA(request(app).post('/api/auth/register')).send({
        username: 'uploadtester',
        email: 'upload@example.com',
        password: 'SecurePass1!',
      });
      userId = reg.body.user.id || reg.body.user._id;
      const cookies = reg.headers['set-cookie'] || [];
      userCookie = cookies.map((c) => c.split(';')[0]).join('; ');
    });

    afterEach(async () => {
      const avatarDir = path.resolve(__dirname, '..', 'uploads', 'avatars');
      if (fs.existsSync(avatarDir)) {
        for (const file of fs.readdirSync(avatarDir)) {
          if (file.startsWith(String(userId))) {
            fs.unlinkSync(path.join(avatarDir, file));
          }
        }
      }
    });

    it('rejects spoofed non-image content even with image/png mimetype', async () => {
      const res = await withUA(request(app).post('/api/profile/avatar'))
        .set('Cookie', userCookie)
        .attach('avatar', Buffer.from('<script>alert(1)</script>'), {
          filename: 'xss.png',
          contentType: 'image/png',
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/invalid or corrupted image/i);
    });

    it('accepts valid PNG magic bytes, uses unguessable hex token, and serves with security headers', async () => {
      const validPng = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      ]);

      const uploadRes = await withUA(request(app).post('/api/profile/avatar'))
        .set('Cookie', userCookie)
        .attach('avatar', validPng, {
          filename: 'avatar.jpg', // intentionally mismatched ext to verify magic normalization
          contentType: 'image/jpeg',
        });

      expect(uploadRes.statusCode).toBe(200);
      expect(uploadRes.body.profilePicUrl).toMatch(/^\/uploads\/avatars\/[a-f0-9]+_[a-f0-9]{32}\.png$/);

      const getRes = await request(app).get(uploadRes.body.profilePicUrl);
      expect(getRes.statusCode).toBe(200);
      expect(getRes.headers['x-content-type-options']).toBe('nosniff');
      expect(getRes.headers['content-security-policy']).toMatch(/sandbox/);

      // Reject non-image extensions under /uploads/avatars
      const badExtRes = await request(app).get('/uploads/avatars/test.html');
      expect(badExtRes.statusCode).toBe(404);
    });
  });

  describe('Admin Audit Logging, ReDoS Guard & Prod Debug Safety', () => {
    let adminCookie;

    beforeEach(async () => {
      const reg = await withUA(request(app).post('/api/auth/register')).send({
        username: 'secadmin',
        email: 'secadmin@example.com',
        password: 'SecurePass1!',
      });
      await User.updateOne({ _id: reg.body.user.id || reg.body.user._id }, { role: 'admin' });
      const loginRes = await withUA(request(app).post('/api/auth/login')).send({
        email: 'secadmin@example.com',
        password: 'SecurePass1!',
      });
      adminCookie = (loginRes.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
    });

    it('logs ADMIN_ACTION and safely handles regex metacharacters and invalid sort fields', async () => {
      const logSpy = jest.spyOn(secLogger, 'log');

      const res = await withUA(
        request(app).get('/api/admin/users?search=(a%2B)%2B%24&sort=passwordHash')
      ).set('Cookie', adminCookie);

      expect(res.statusCode).toBe(200);
      expect(logSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'ADMIN_ACTION',
          message: expect.stringMatching(/viewed user list/i),
        })
      );
      logSpy.mockRestore();
    });

    it('strips HTML from adminNote and hides internal details in production', async () => {
      const user = await User.findOne({ email: 'secadmin@example.com' });
      const fb = await Feedback.create({
        userId: user._id,
        username: user.username,
        rating: 5,
        reviewText: 'Great debate practice experience overall!',
      });

      const modRes = await withUA(request(app).put(`/api/feedback/admin/${fb._id}`))
        .set('Cookie', adminCookie)
        .send({ adminNote: '<script>alert(1)</script>Reviewed ok', isApproved: true });

      expect(modRes.statusCode).toBe(200);
      expect(modRes.body.feedback.adminNote).toBe('alert(1)Reviewed ok');

      process.env.NODE_ENV = 'production';
      const statusRes = await withUA(request(app).get('/api/status'));
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.body.services.email).not.toHaveProperty('fromEmail');
      expect(statusRes.body.services.email).not.toHaveProperty('hasResendKey');
      expect(statusRes.body).not.toHaveProperty('environment');
    });

    it('never leaks verificationOTP in register response when NODE_ENV=production', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.RESEND_API_KEY;

      const res = await withUA(request(app).post('/api/auth/register')).send({
        username: 'produser1',
        email: 'produser1@example.com',
        password: 'SecurePass1!',
      });

      expect(res.statusCode).toBe(201);
      expect(res.body).not.toHaveProperty('verificationOTP');
    });
  });
});
