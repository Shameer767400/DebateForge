'use strict';

const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { rateLimitKeyGenerator } = require('../utils/clientIp');
const { createRateLimitStore } = require('../utils/rateLimitStore');
const { submitSupportRequest } = require('../controllers/support.controller');

const supportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('support'),
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: 'Too many support requests. Please try again later.' },
});

router.post('/', supportLimiter, submitSupportRequest);

module.exports = router;
