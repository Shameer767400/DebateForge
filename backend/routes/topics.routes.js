const express = require('express');
const rateLimit = require('express-rate-limit');

const {
  getAllTopics,
  voteOnTopic,
  proposeTopic,
} = require('../controllers/topics.controller');
const { protect } = require('../middleware/auth.middleware');
const { createRateLimitStore } = require('../utils/rateLimitStore');
const { rateLimitKeyGenerator } = require('../utils/clientIp');
const secLogger = require('../services/security-logger.service');

const router = express.Router();

const voteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  store: createRateLimitStore('topic-vote'),
  skip: () => process.env.NODE_ENV === 'test',
  handler: (req, res) => {
    secLogger.logRateLimitHit(req, 'topic-vote');
    res.status(429).json({ error: 'Too many vote requests. Please slow down.' });
  },
});

/**
 * @swagger
 * /api/topics:
 *   get:
 *     tags: [Topics]
 *     summary: Get all active debate topics
 *     description: Returns curated debate topics organized by category and difficulty.
 *     responses:
 *       200:
 *         description: List of topics
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Topic'
 */
router.get('/', getAllTopics);

/**
 * @swagger
 * /api/topics/vote/{id}:
 *   post:
 *     tags: [Topics]
 *     summary: Vote on a topic (upvote/downvote)
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               vote:
 *                 type: string
 *                 enum: [up, down]
 *     responses:
 *       200:
 *         description: Vote recorded
 */
router.post('/vote/:id', protect, voteLimiter, voteOnTopic);

/**
 * @swagger
 * /api/topics/propose:
 *   post:
 *     tags: [Topics]
 *     summary: Propose a new debate topic
 *     description: Submit a user-proposed topic for community review.
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, category]
 *             properties:
 *               title:
 *                 type: string
 *                 example: "Remote work is better than office work"
 *               category:
 *                 type: string
 *                 example: "society"
 *               difficulty:
 *                 type: string
 *                 enum: [easy, medium, hard]
 *     responses:
 *       201:
 *         description: Topic proposed
 */
router.post('/propose', protect, proposeTopic);

module.exports = router;
