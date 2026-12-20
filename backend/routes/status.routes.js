'use strict';

/**
 * @fileoverview Status & monitoring routes for DebateForge.
 *
 * Provides system health and AI provider monitoring endpoints
 * for production observability and automated evaluation visibility.
 *
 * @swagger
 * tags:
 *   - name: Monitoring
 *     description: System health, AI status, and service monitoring
 */

const express = require('express');
const mongoose = require('mongoose');
const redis = require('../config/redis');
const { getAIStatus } = require('../services/aiOrchestrator.service');
const { protect } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');

const router = express.Router();

// Restrict operational status & provider diagnostics to authenticated admins
router.use(protect, requireRole(['admin']));

/**
 * @swagger
 * /api/status:
 *   get:
 *     tags: [Monitoring]
 *     summary: Full system status dashboard
 *     description: Returns health of all services — MongoDB, Redis, AI providers, ML service.
 *     responses:
 *       200:
 *         description: System status
 */
router.get('/', async (_req, res) => {
  const mongoState = mongoose.connection.readyState;
  const mongoStates = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };

  const redisStatus = redis.status();
  const aiStatus = getAIStatus();

  const mlStatus = await checkScoring();
  const allHealthy = mongoState === 1 && redisStatus.connected &&
    aiStatus.availableProviders > 0 && mlStatus.scoring === 'ready';

  const emailStatus = {
    provider: process.env.RESEND_API_KEY ? 'resend' : 'smtp_fallback',
    configured: Boolean(process.env.RESEND_API_KEY || (process.env.SMTP_USER && process.env.SMTP_PASS)),
  };

  res.json({
    status: allHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    services: {
      mongodb: { status: mongoStates[mongoState] || 'unknown', readyState: mongoState },
      redis: redisStatus,
      ai: aiStatus,
      ml: mlStatus,
      email: emailStatus,
    },
    environment: process.env.NODE_ENV || 'development',
  });
});

/**
 * @swagger
 * /api/status/ai:
 *   get:
 *     tags: [Monitoring]
 *     summary: AI provider status
 *     description: Returns availability and rate-limit status of all AI providers.
 *     responses:
 *       200:
 *         description: AI provider status
 */
router.get('/ai', (_req, res) => {
  res.json(getAIStatus());
});

/**
 * @swagger
 * /api/status/ml:
 *   get:
 *     tags: [Monitoring]
 *     summary: ML microservice health
 *     description: Checks authenticated scoring with a synthetic argument.
 *     responses:
 *       200:
 *         description: ML service healthy
 *       503:
 *         description: ML service unreachable
 */
router.get('/ml', async (_req, res) => {
  const ml = await checkScoring();
  res.status(ml.scoring === 'ready' ? 200 : 503).json(ml);
});

// Test the same authenticated route used during a turn, without student data or ranking writes.
async function checkScoring() {
  const { scoreArgument } = require('../services/scoring.service');
  const { validTurn } = require('../services/assessment');
  const result = await scoreArgument({
    topic: 'Public transport',
    argument: 'Frequent buses can reduce waiting time because riders have more options.',
  });
  return validTurn(result)
    ? { status: 'healthy', scoring: 'ready' }
    : { status: 'degraded', scoring: 'unavailable' };
}

module.exports = router;
