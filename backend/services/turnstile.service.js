const axios = require('axios');
const secLogger = require('./security-logger.service');
const { getClientIP } = require('../utils/clientIp');

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function isTurnstileEnabled() {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return false;
  if (process.env.NODE_ENV === 'test' && process.env.TURNSTILE_ENFORCE_IN_TEST !== 'true') {
    return false;
  }
  return true;
}

/**
 * Verify a Cloudflare Turnstile response token against Cloudflare's siteverify API.
 * Skips cleanly when TURNSTILE_SECRET_KEY is not configured.
 * Fails open on transient Cloudflare network/5xx outages so legitimate users are not locked out,
 * while failing closed on missing, invalid, or expired tokens.
 *
 * @param {string} token
 * @param {string} [remoteIp]
 * @returns {Promise<{ success: boolean, skipped?: boolean, degraded?: boolean, errorCodes?: string[] }>}
 */
async function verifyTurnstile(token, remoteIp) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { success: true, skipped: true, reason: 'not_configured' };
  }

  if (!token || typeof token !== 'string' || !token.trim()) {
    return { success: false, errorCodes: ['missing-input-response'] };
  }

  const params = new URLSearchParams();
  params.append('secret', secret);
  params.append('response', token.trim());
  if (remoteIp && remoteIp !== 'unknown') {
    params.append('remoteip', remoteIp);
  }

  try {
    const response = await axios.post(SITEVERIFY_URL, params.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 5000,
    });

    if (response.data?.success === true) {
      return { success: true };
    }

    return {
      success: false,
      errorCodes: Array.isArray(response.data?.['error-codes'])
        ? response.data['error-codes']
        : ['verification-failed'],
    };
  } catch (err) {
    const status = err?.response?.status;
    // Fail open only if Cloudflare's API itself is unreachable or returning 5xx
    if (!status || status >= 500) {
      console.warn('[Turnstile] Verification degraded (Cloudflare unreachable/5xx):', err.message);
      return { success: true, degraded: true };
    }
    return {
      success: false,
      errorCodes: [`http-${status}`],
    };
  }
}

/**
 * Express middleware enforcing Cloudflare Turnstile on public auth routes
 * when TURNSTILE_SECRET_KEY is configured.
 *
 * @param {string} action - Label for security logs (e.g. 'login', 'register', 'forgot_password')
 */
function requireTurnstile(action = 'auth') {
  return async (req, res, next) => {
    if (!isTurnstileEnabled()) {
      return next();
    }

    const token = req.body?.turnstileToken || req.body?.['cf-turnstile-response'];
    const clientIp = getClientIP(req);
    const result = await verifyTurnstile(token, clientIp);

    if (!result.success) {
      if (typeof secLogger.log === 'function') {
        secLogger.log(
          secLogger.LEVELS?.WARN || 'WARN',
          'BOT_DEFENSE',
          `Cloudflare Turnstile verification failed on ${action}`,
          {
            event: `turnstile_failed_${action}`,
            ip: clientIp,
            path: req.originalUrl,
            errorCodes: result.errorCodes,
          }
        );
      }
      return res.status(400).json({
        error: 'Security verification failed or expired. Please try again.',
        code: 'TURNSTILE_FAILED',
      });
    }

    return next();
  };
}

module.exports = {
  isTurnstileEnabled,
  verifyTurnstile,
  requireTurnstile,
};
