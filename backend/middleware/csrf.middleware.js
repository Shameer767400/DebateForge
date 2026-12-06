'use strict';

const { isOriginExplicitlyAllowed } = require('../config/cors');
const secLogger = require('../services/security-logger.service');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SIMPLE_FORM_TYPES = [
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
];

/**
 * CSRF & cross-site request defense:
 * 1. Always validates Origin / Referer on state-changing requests when present (rejects "null" or untrusted origins).
 * 2. When authenticated via cookie (SameSite=None in prod) without a Bearer token, blocks simple HTML form
 *    submissions lacking X-Requested-With / X-CSRF-Token, and in production requires a trusted Origin/Referer
 *    plus an explicit custom request header so cross-site POST forms or fetch calls cannot forge actions.
 */
function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.originalUrl && req.originalUrl.startsWith('/api/billing/webhook')) return next();

  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin !== undefined) {
    if (origin === 'null' || !isOriginExplicitlyAllowed(origin)) {
      secLogger.logSuspiciousActivity(req, `CSRF blocked untrusted Origin: ${origin}`);
      return res.status(403).json({ error: 'CSRF validation failed: untrusted origin' });
    }
  } else if (referer !== undefined) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!isOriginExplicitlyAllowed(refOrigin)) {
        secLogger.logSuspiciousActivity(req, `CSRF blocked untrusted Referer: ${referer}`);
        return res.status(403).json({ error: 'CSRF validation failed: untrusted referer' });
      }
    } catch {
      secLogger.logSuspiciousActivity(req, 'CSRF blocked malformed Referer');
      return res.status(403).json({ error: 'CSRF validation failed: invalid referer' });
    }
  }

  const hasAuthCookie = Boolean(req.cookies?.token);
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));

  if (hasAuthCookie && !hasBearer) {
    const hasCustomHeader = Boolean(
      req.headers['x-requested-with'] || req.headers['x-csrf-token']
    );
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const isSimpleForm = SIMPLE_FORM_TYPES.some((t) => contentType.includes(t));

    if (isSimpleForm && !hasCustomHeader) {
      secLogger.logSuspiciousActivity(req, 'CSRF blocked cookie-authenticated form request without custom header');
      return res.status(403).json({ error: 'CSRF validation failed: custom header required' });
    }

    if (process.env.NODE_ENV === 'production') {
      if (!origin && !referer) {
        secLogger.logSuspiciousActivity(req, 'CSRF blocked production cookie mutation missing Origin/Referer');
        return res.status(403).json({ error: 'CSRF validation failed: missing origin' });
      }
      if (!hasCustomHeader) {
        secLogger.logSuspiciousActivity(req, 'CSRF blocked production cookie mutation missing X-Requested-With');
        return res.status(403).json({ error: 'CSRF validation failed: missing CSRF header' });
      }
    }
  }

  return next();
}

module.exports = { csrfProtection };
