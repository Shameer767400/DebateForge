const jwt = require('jsonwebtoken');
const { User } = require('../models');

function clearAuthCookieIfPresent(res, tokenFromCookie) {
  if (!tokenFromCookie) return;
  const IS_PROD = process.env.NODE_ENV === 'production';
  res.clearCookie('token', {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: IS_PROD ? 'None' : 'Lax',
    path: '/',
  });
}

/**
 * Authentication middleware.
 *
 * 1. Extracts JWT from HTTP-only cookie (primary) or Authorization header (fallback).
 * 2. Verifies the token signature & expiry.
 * 3. Loads authoritative user record from DB (ensuring account exists, role is current,
 *    and tokenVersion matches so password resets/role changes invalidate old JWTs).
 */
async function protect(req, res, next) {
  // 1. Try HTTP-only cookie first
  // 2. Fall back to Authorization Bearer header
  const tokenFromCookie = req.cookies?.token || null;
  const tokenFromHeader = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : null;
  const token = tokenFromCookie || tokenFromHeader;

  if (!token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id).select('role username email tokenVersion');
    if (!user) {
      clearAuthCookieIfPresent(res, tokenFromCookie);
      return res.status(401).json({ error: 'Invalid token', code: 'USER_NOT_FOUND' });
    }

    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      clearAuthCookieIfPresent(res, tokenFromCookie);
      return res.status(401).json({ error: 'Session expired or revoked', code: 'TOKEN_REVOKED' });
    }

    req.user = {
      id: user._id.toString(),
      username: user.username,
      email: user.email,
      role: user.role,
    };

    return next();
  } catch (err) {
    clearAuthCookieIfPresent(res, tokenFromCookie);

    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired', code: 'TOKEN_EXPIRED' });
    }

    return res.status(401).json({ error: 'Invalid token', code: 'TOKEN_INVALID' });
  }
}

module.exports = { protect };
