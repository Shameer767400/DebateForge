'use strict';

/**
 * @fileoverview billing.routes.js — Razorpay billing endpoints
 *
 * Routes:
 *   GET  /api/billing/config                   — Public Razorpay config & plan info (no auth)
 *   POST /api/billing/webhook                  — Razorpay webhook (raw body, no auth)
 *   POST /api/billing/create-order             — Create Razorpay Order (auth required)
 *   POST /api/billing/create-checkout-session  — Backward-compatible alias for create-order (auth required)
 *   POST /api/billing/verify-payment           — Verify payment signature & activate plan (auth required)
 *   GET  /api/billing/subscription             — Get plan status & usage (auth required)
 *   POST /api/billing/cancel                   — Schedule cancellation at period end (auth required)
 *   POST /api/billing/reactivate               — Reactivate plan auto-renew (auth required)
 *
 * @module routes/billing.routes
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth.middleware');
const { createRateLimitStore } = require('../utils/rateLimitStore');
const { rateLimitKeyGenerator } = require('../utils/clientIp');
const secLogger = require('../services/security-logger.service');
const {
  getBillingConfig,
  createOrder,
  createCheckoutSession,
  verifyPayment,
  getSubscription,
  cancelSubscription,
  reactivateSubscription,
  handleWebhook,
} = require('../controllers/billing.controller');

const router = express.Router();

const skipInTest = () => process.env.NODE_ENV === 'test';

const billingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('billing'),
  skip: skipInTest,
  handler: (req, res) => {
    secLogger.logRateLimitHit(req, 'billing');
    res.status(429).json({ error: 'Too many billing requests, please try again later.' });
  },
});

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('webhook'),
  skip: skipInTest,
  handler: (req, res) => {
    secLogger.logRateLimitHit(req, 'billing-webhook');
    res.status(429).json({ error: 'Too many requests' });
  },
});

/* ── Public endpoints ── */
router.get('/config', getBillingConfig);

/* ── Webhook: raw body required for Razorpay signature verification ──
   This route intentionally has NO auth — Razorpay calls it directly.
   Security comes from the RAZORPAY_WEBHOOK_SECRET signature check. */
router.post(
  '/webhook',
  webhookLimiter,
  express.raw({ type: '*/*', limit: '256kb' }),
  handleWebhook
);

/* ── All routes below require authentication ── */
router.use(protect);

/* Create Razorpay order */
router.post('/create-order', billingLimiter, createOrder);

/* Backward-compatibility alias */
router.post('/create-checkout-session', billingLimiter, createCheckoutSession);

/* Verify Razorpay payment signature & activate subscription */
router.post('/verify-payment', billingLimiter, verifyPayment);

/* Get current subscription status + usage */
router.get('/subscription', getSubscription);

/* Cancel subscription at period end */
router.post('/cancel', billingLimiter, cancelSubscription);

/* Reactivate a subscription scheduled for cancellation */
router.post('/reactivate', billingLimiter, reactivateSubscription);

module.exports = router;
