'use strict';

const express = require('express');
const request = require('supertest');
const rateLimit = require('express-rate-limit');
const axios = require('axios');

jest.mock('axios');

const { getClientIP, rateLimitKeyGenerator } = require('../utils/clientIp');
const secLogger = require('../services/security-logger.service');
const {
  isTurnstileEnabled,
  verifyTurnstile,
  requireTurnstile,
} = require('../services/turnstile.service');

describe('Cloudflare IP Resolution & Rate Limiting', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.CLOUDFLARE_ORIGIN_SECRET;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('extracts valid IPv4 and IPv6 CF-Connecting-IP headers', () => {
    expect(
      getClientIP({
        headers: { 'cf-connecting-ip': '203.0.113.42', 'x-forwarded-for': '10.0.0.1' },
      })
    ).toBe('203.0.113.42');

    expect(
      getClientIP({
        headers: { 'cf-connecting-ip': '2001:db8::1' },
      })
    ).toBe('2001:db8::1');
  });

  it('rejects malformed CF-Connecting-IP and falls back to x-forwarded-for / req.ip', () => {
    expect(
      getClientIP({
        headers: {
          'cf-connecting-ip': '203.0.113.42:8080',
          'x-forwarded-for': '198.51.100.7, 172.16.0.2',
        },
      })
    ).toBe('198.51.100.7');
  });

  it('requires x-cf-secret match when CLOUDFLARE_ORIGIN_SECRET is configured', () => {
    process.env.CLOUDFLARE_ORIGIN_SECRET = 'super-secret-cf-header';

    const spoofedReq = {
      headers: { 'cf-connecting-ip': '198.51.100.99' },
      ip: '203.0.113.10',
      ips: ['203.0.113.10'],
    };
    expect(getClientIP(spoofedReq)).toBe('203.0.113.10');

    const trustedReq = {
      headers: {
        'cf-connecting-ip': '198.51.100.99',
        'x-cf-secret': 'super-secret-cf-header',
      },
      ip: '203.0.113.10',
      ips: ['203.0.113.10'],
    };
    expect(getClientIP(trustedReq)).toBe('198.51.100.99');
  });

  it('prefers Express req.ip over spoofed left-side x-forwarded-for when trust proxy resolved hops', () => {
    const req = {
      headers: {
        'x-forwarded-for': '1.2.3.4, 198.51.100.25, 172.68.1.1',
      },
      ips: ['198.51.100.25', '172.68.1.1'],
      ip: '198.51.100.25',
    };
    expect(getClientIP(req)).toBe('198.51.100.25');
  });

  it('shares Cloudflare IP extraction cleanly through security-logger getClientIP', () => {
    expect(
      secLogger.getClientIP({
        headers: { 'cf-connecting-ip': '203.0.113.77' },
      })
    ).toBe('203.0.113.77');
  });

  it('rate limits per CF-Connecting-IP without triggering express-rate-limit ValidationError', async () => {
    const app = express();
    app.set('trust proxy', 2);
    app.use(
      rateLimit({
        windowMs: 60 * 1000,
        max: 2,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: rateLimitKeyGenerator,
      })
    );
    app.get('/ping', (_req, res) => res.json({ ok: true }));

    // Client A gets 2 allowed requests, 3rd returns 429
    await request(app).get('/ping').set('CF-Connecting-IP', '203.0.113.1').expect(200);
    await request(app).get('/ping').set('CF-Connecting-IP', '203.0.113.1').expect(200);
    await request(app).get('/ping').set('CF-Connecting-IP', '203.0.113.1').expect(429);

    // Client B behind same Cloudflare edge is unaffected
    await request(app).get('/ping').set('CF-Connecting-IP', '203.0.113.2').expect(200);
  });
});

describe('Cloudflare Turnstile Service & Middleware', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv, NODE_ENV: 'test' };
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_ENFORCE_IN_TEST;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('skips cleanly when TURNSTILE_SECRET_KEY is not configured', async () => {
    expect(isTurnstileEnabled()).toBe(false);

    const result = await verifyTurnstile('', '203.0.113.1');
    expect(result).toEqual({ success: true, skipped: true, reason: 'not_configured' });

    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await requireTurnstile('login')({ body: {}, headers: {} }, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects missing token when TURNSTILE_SECRET_KEY is configured', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'cf-secret-key';

    const result = await verifyTurnstile('', '203.0.113.5');
    expect(result).toEqual({
      success: false,
      errorCodes: ['missing-input-response'],
    });
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('verifies valid token with Cloudflare siteverify API', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'cf-secret-key';
    process.env.TURNSTILE_ENFORCE_IN_TEST = 'true';
    expect(isTurnstileEnabled()).toBe(true);

    axios.post.mockResolvedValueOnce({ data: { success: true } });

    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await requireTurnstile('register')(
      {
        body: { turnstileToken: 'valid-cf-token' },
        headers: { 'cf-connecting-ip': '198.51.100.12' },
        originalUrl: '/api/auth/register',
      },
      res,
      next
    );

    expect(axios.post).toHaveBeenCalledWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.stringContaining('secret=cf-secret-key'),
      expect.objectContaining({ timeout: 5000 })
    );
    expect(axios.post.mock.calls[0][1]).toContain('response=valid-cf-token');
    expect(axios.post.mock.calls[0][1]).toContain('remoteip=198.51.100.12');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('blocks request with 400 when Cloudflare rejects token', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'cf-secret-key';
    process.env.TURNSTILE_ENFORCE_IN_TEST = 'true';
    axios.post.mockResolvedValueOnce({
      data: { success: false, 'error-codes': ['invalid-input-response'] },
    });

    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await requireTurnstile('login')(
      {
        body: { turnstileToken: 'bad-token' },
        headers: { 'cf-connecting-ip': '198.51.100.12' },
        originalUrl: '/api/auth/login',
      },
      res,
      next
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'TURNSTILE_FAILED' })
    );
  });

  it('fails open cleanly on transient Cloudflare 5xx/network outage', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'cf-secret-key';
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    axios.post.mockRejectedValueOnce(new Error('ETIMEDOUT'));

    const result = await verifyTurnstile('some-token', '203.0.113.9');
    expect(result).toEqual({ success: true, degraded: true });
    warnSpy.mockRestore();
  });
});
