const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const { User } = require('../models');
const redisClient = require('../config/redis');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../services/email.service');
const secLogger = require('../services/security-logger.service');

const JWT_EXPIRY = process.env.JWT_EXPIRY || '7d';
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days — must match JWT_EXPIRY
const MAX_LOGIN_ATTEMPTS = parseInt(process.env.LOGIN_MAX_ATTEMPTS, 10) || 5;
const LOCKOUT_MINUTES = parseInt(process.env.LOGIN_LOCKOUT_MINUTES, 10) || 15;

/* ═══════════════════════════════════════════
   Validators
═══════════════════════════════════════════ */
function isValidUsername(username) {
  return /^[a-zA-Z0-9_]{3,30}$/.test(username);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Password must be >= 8 chars with at least 1 uppercase, 1 digit, 1 special character.
 * This mirrors the frontend validation to prevent bypassing via direct API calls.
 */
const MAX_PASSWORD_LENGTH = 128;
const MAX_OTP_ATTEMPTS = parseInt(process.env.OTP_MAX_ATTEMPTS, 10) || 5;

function isStrongPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > MAX_PASSWORD_LENGTH) return false;
  if (!/[A-Z]/.test(password)) return false;
  if (!/\d/.test(password)) return false;
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) return false;
  return true;
}

/* ═══════════════════════════════════════════
   Helper: mint a JWT
═══════════════════════════════════════════ */
function mintToken(user) {
  const role = user.role ? String(user.role).replace(/["'\\]/g, '').trim().toLowerCase() : 'user';
  return jwt.sign(
    {
      id: user._id,
      username: user.username,
      email: user.email,
      role,
      tokenVersion: user.tokenVersion || 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: JWT_EXPIRY }
  );
}

/**
 * Set the JWT as an HTTP-only cookie on the response.
 * In production (behind HTTPS proxy on Render), uses secure + SameSite=None
 * so cross-origin requests from the deployed frontend include the cookie.
 */
function setTokenCookie(res, token) {
  const IS_PROD = process.env.NODE_ENV === 'production';
  res.cookie('token', token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: IS_PROD ? 'None' : 'Lax',
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  });
}

function clearTokenCookie(res) {
  const IS_PROD = process.env.NODE_ENV === 'production';
  res.clearCookie('token', {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: IS_PROD ? 'None' : 'Lax',
    path: '/',
  });
}

/* ═══════════════════════════════════════════
   Helper: per-account login lockout (Redis-backed)
═══════════════════════════════════════════ */
async function getLoginAttempts(email) {
  try {
    const val = await redisClient.get(`loginAttempts:${email}`);
    return parseInt(val, 10) || 0;
  } catch {
    return 0; // If Redis is down, don't block logins
  }
}

async function incrementLoginAttempts(email) {
  try {
    const key = `loginAttempts:${email}`;
    const attempts = (await getLoginAttempts(email)) + 1;
    await redisClient.setex(key, LOCKOUT_MINUTES * 60, String(attempts));
    return attempts;
  } catch {
    /* noop — graceful degradation */
  }
}

async function clearLoginAttempts(email) {
  try {
    await redisClient.del(`loginAttempts:${email}`);
  } catch {
    /* noop */
  }
}

async function getOtpAttempts(email) {
  try {
    const val = await redisClient.get(`otpAttempts:${email}`);
    return parseInt(val, 10) || 0;
  } catch {
    return 0;
  }
}

async function incrementOtpAttempts(email) {
  try {
    const key = `otpAttempts:${email}`;
    const attempts = (await getOtpAttempts(email)) + 1;
    await redisClient.setex(key, LOCKOUT_MINUTES * 60, String(attempts));
    return attempts;
  } catch {
    return 0;
  }
}

async function clearOtpAttempts(email) {
  try {
    await redisClient.del(`otpAttempts:${email}`);
  } catch {
    /* noop */
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/register
═══════════════════════════════════════════ */
async function register(req, res) {
  try {
    const { username, email, password, consentAccepted } = req.body;

    if (consentAccepted === false) {
      return res.status(400).json({ error: 'Please accept the Terms of Service and Privacy Policy to create an account.' });
    }

    /* ── Honeypot: invisible fields that only bots fill ── */
    if (req.body.website || req.body.phone) {
      secLogger.logHoneypotTriggered(req, 'register');
      // Return 200 to waste bot's time — it thinks it succeeded
      return res.status(200).json({ message: 'Registration successful' });
    }

    if (typeof username !== 'string' || !isValidUsername(username.trim())) {
      return res
        .status(400)
        .json({ error: 'Username must be 3-30 characters, alphanumeric or underscore only' });
    }

    if (typeof email !== 'string' || email.trim().length > 254 || !isValidEmail(email.trim().toLowerCase())) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    if (!isStrongPassword(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters with 1 uppercase letter, 1 number, and 1 special character',
      });
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({
      $or: [{ email: cleanEmail }, { username: cleanUsername }],
    });

    if (existingUser) {
      
      // If username exists, always block
      if (existingUser.username === cleanUsername) {
        return res.status(409).json({ error: 'Username already taken' });
      }
      
      // If email exists but is not verified, allow re-registration by deleting the old account
      if (existingUser.email === cleanEmail && !existingUser.emailVerified) {
        await User.deleteOne({ _id: existingUser._id });
      } 
      // If email exists and is verified, block
      else if (existingUser.email === cleanEmail && existingUser.emailVerified) {
        return res.status(409).json({ error: 'Email already registered and verified' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = new User({
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      emailVerified: false,
      consentAcceptedAt: consentAccepted ? new Date() : null,
      consentVersion: consentAccepted ? '2026-12' : null,
    });

    // Generate email verification OTP
    const verificationOTP = user.createEmailVerificationOTP();
    
    await user.save();

    // Keep the new account usable for authenticated resend, but report delivery failure.
    let verificationEmailSent = false;
    try {
      await sendVerificationEmail(cleanEmail, verificationOTP);
      verificationEmailSent = true;
    } catch {
      if (process.env.NODE_ENV !== 'test') console.warn('Verification email delivery failed');
    }

    const token = mintToken(user);

    secLogger.logRegistration(req, cleanUsername, cleanEmail);

    setTokenCookie(res, token);

    const responsePayload = {
      verificationEmailSent,
      token,
      user: user.toSafeObject(),
    };
    if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEMO_OTP === 'true') {
      responsePayload.verificationOTP = verificationOTP;
    }

    return res.status(201).json(responsePayload);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in register controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/login
═══════════════════════════════════════════ */
async function login(req, res) {
  try {
    const { email, password } = req.body;

    /* ── Honeypot: invisible fields that only bots fill ── */
    if (req.body.website || req.body.phone) {
      secLogger.logHoneypotTriggered(req, 'login');
      return res.status(200).json({ message: 'Login successful' });
    }

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const cleanEmail = email.trim().toLowerCase();

    /* ── Check per-account lockout ── */
    const attempts = await getLoginAttempts(cleanEmail);
    if (attempts >= MAX_LOGIN_ATTEMPTS) {
      return res.status(429).json({
        error: `Account temporarily locked. Please try again in ${LOCKOUT_MINUTES} minutes.`,
        locked: true,
        lockoutMinutes: LOCKOUT_MINUTES,
      });
    }

    const user = await User.findOne({ email: cleanEmail });

    if (!user) {
      // Increment even for non-existent users to prevent user enumeration timing attacks
      await incrementLoginAttempts(cleanEmail);
      secLogger.logLoginFailed(req, cleanEmail, 'user not found', MAX_LOGIN_ATTEMPTS - (attempts + 1));
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    /* ── Check DB-level lockout (fallback if Redis was down when lock was set) ── */
    if (user.isLocked()) {
      return res.status(429).json({
        error: 'Account temporarily locked. Please try again later.',
        locked: true,
      });
    }

    const isMatch = await user.comparePassword(password);

    if (!isMatch) {
      const newAttempts = await incrementLoginAttempts(cleanEmail);

      // Also track in DB as fallback
      const update = { $inc: { loginAttempts: 1 } };
      if (newAttempts >= MAX_LOGIN_ATTEMPTS) {
        update.lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
      }
      await User.findByIdAndUpdate(user._id, update);

      const remaining = MAX_LOGIN_ATTEMPTS - newAttempts;

      if (remaining <= 0) {
        secLogger.logAccountLocked(req, cleanEmail);
        return res.status(429).json({
          error: `Account temporarily locked. Please try again in ${LOCKOUT_MINUTES} minutes.`,
          locked: true,
        });
      }

      secLogger.logLoginFailed(req, cleanEmail, 'wrong password', remaining);
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    /* ── Successful login — reset counters ── */
    await clearLoginAttempts(cleanEmail);
    await User.findByIdAndUpdate(user._id, {
      lastActive: new Date(),
      loginAttempts: 0,
      lockUntil: null,
    });

    const token = mintToken(user);

    secLogger.logLoginSuccess(req, user);

    setTokenCookie(res, token);

    return res.status(200).json({
      token,
      user: user.toSafeObject(),
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in login controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/logout
═══════════════════════════════════════════ */
function logout(req, res) {
  clearTokenCookie(res);
  return res.status(200).json({ message: 'Logged out successfully' });
}

/* ═══════════════════════════════════════════
   GET /api/auth/session
   — Lightweight, PUBLIC session check.
   — Returns 200 always (never 401), so the
     browser console stays clean on page load.
   — If a valid cookie exists → { authenticated: true, user }
   — If no cookie / expired   → { authenticated: false }
═══════════════════════════════════════════ */
async function checkSession(req, res) {
  try {
    const tokenFromCookie = req.cookies?.token || null;
    const tokenFromHeader = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null;
    const token = tokenFromCookie || tokenFromHeader;

    if (!token) {
      return res.status(200).json({ authenticated: false });
    }

    const jwt = require('jsonwebtoken');
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      // Clear stale cookie
      if (tokenFromCookie) {
        clearTokenCookie(res);
      }
      return res.status(200).json({ authenticated: false, reason: err.name });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      if (tokenFromCookie) clearTokenCookie(res);
      return res.status(200).json({ authenticated: false, reason: 'user_not_found' });
    }

    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      if (tokenFromCookie) clearTokenCookie(res);
      return res.status(200).json({ authenticated: false, reason: 'session_revoked' });
    }

    return res.status(200).json({ authenticated: true, user: user.toSafeObject() });
  } catch (error) {
    console.error('Error in checkSession:', error);
    return res.status(200).json({ authenticated: false });
  }
}

/* ═══════════════════════════════════════════
   GET /api/auth/me (protected)
═══════════════════════════════════════════ */
async function getMe(req, res) {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({ user: user.toSafeObject() });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in getMe controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/refresh
═══════════════════════════════════════════ */
async function refresh(req, res) {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const token = mintToken(user);

    setTokenCookie(res, token);

    return res.status(200).json({ token, user: user.toSafeObject() });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in refresh controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/change-password (protected)
═══════════════════════════════════════════ */
async function changePassword(req, res) {
  try {
    const { currentPassword, newPassword } = req.body;

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }

    if (!isStrongPassword(newPassword)) {
      return res.status(400).json({
        error: 'New password must be at least 8 characters with 1 uppercase letter, 1 number, and 1 special character',
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    // Rotate session cookie for current browser while invalidating all prior JWTs
    const rotatedToken = mintToken(user);
    setTokenCookie(res, rotatedToken);

    secLogger.logPasswordChanged(req, req.user.id);

    return res.status(200).json({ message: 'Password changed successfully' });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in changePassword controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/forgot-password (public)
═══════════════════════════════════════════ */
async function forgotPassword(req, res) {
  try {
    const { email } = req.body;

    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    // Always respond with success to prevent user enumeration
    const successMsg = 'If an account with that email exists, a reset link has been sent.';

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(200).json({ message: successMsg });
    }

    const rawToken = user.createPasswordResetToken();
    await user.save();

    await sendPasswordResetEmail(cleanEmail, rawToken);

    secLogger.logPasswordReset(req, cleanEmail);

    return res.status(200).json({ message: successMsg });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in forgotPassword controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/reset-password/:token (public)
═══════════════════════════════════════════ */
async function resetPassword(req, res) {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (typeof token !== 'string' || !/^[a-f0-9]{16,128}$/i.test(token)) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'New password is required' });
    }

    if (!isStrongPassword(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters with 1 uppercase letter, 1 number, and 1 special character',
      });
    }

    // Hash the incoming token to compare with stored hash
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const user = await User.findOne({
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    user.passwordHash = await bcrypt.hash(password, 12);
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    user.loginAttempts = 0;
    user.lockUntil = null;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    // Clear Redis lockout too
    await clearLoginAttempts(user.email);

    return res.status(200).json({ message: 'Password has been reset successfully. You can now log in.' });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in resetPassword controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/verify-email-otp (public)
═══════════════════════════════════════════ */
async function verifyEmailOTP(req, res) {
  try {
    const { email, otp } = req.body;

    if (typeof email !== 'string' || typeof otp !== 'string' || !email.trim() || !otp.trim()) {
      return res.status(400).json({ error: 'Email and OTP are required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.trim();

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ error: 'OTP must be 6 digits' });
    }

    const otpAttempts = await getOtpAttempts(cleanEmail);
    if (otpAttempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({ error: 'Too many invalid OTP attempts. Please request a new code.' });
    }

    const user = await User.findOne({ email: cleanEmail });

    if (!user || user.emailVerified) {
      await incrementOtpAttempts(cleanEmail);
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }

    // Hash the incoming OTP and compare with stored hash (OTPs are never stored in plain text)
    const otpHash = crypto.createHash('sha256').update(cleanOtp).digest('hex');
    if (user.emailVerificationOTP !== otpHash || !user.emailVerificationOTPExpires || user.emailVerificationOTPExpires < Date.now()) {
      const nextAttempts = await incrementOtpAttempts(cleanEmail);
      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        user.emailVerificationOTP = null;
        user.emailVerificationOTPExpires = null;
        await user.save();
        secLogger.logSuspiciousActivity(req, `OTP brute-force threshold reached for ${cleanEmail}`);
      }
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }

    // Verify email and clear OTP
    await clearOtpAttempts(cleanEmail);
    user.emailVerified = true;
    user.emailVerificationOTP = null;
    user.emailVerificationOTPExpires = null;
    await user.save();

    return res.status(200).json({ message: 'Email verified successfully!' });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in verifyEmailOTP controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/* ═══════════════════════════════════════════
   POST /api/auth/resend-verification-otp (protected)
═══════════════════════════════════════════ */
async function resendVerificationOTP(req, res) {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.emailVerified) {
      return res.status(400).json({ message: 'Email already verified' });
    }

    const verificationOTP = user.createEmailVerificationOTP();
    await user.save();
    await clearOtpAttempts(user.email);

    try {
      await sendVerificationEmail(user.email, verificationOTP);
    } catch (emailErr) {
      // eslint-disable-next-line no-console
      console.error('Failed to send verification email during resend:', emailErr.message);
      return res.status(503).json({
        error: 'Failed to deliver verification email. Please try again later.',
      });
    }

    return res.status(200).json({ message: 'Verification OTP sent' });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in resendVerificationOTP controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  register,
  login,
  logout,
  checkSession,
  getMe,
  refresh,
  changePassword,
  forgotPassword,
  resetPassword,
  verifyEmailOTP,
  resendVerificationOTP,
};
