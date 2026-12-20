const nodemailer = require('nodemailer');
const { escapeHtml } = require('../utils/sanitize');

/* ─────────────────────────────────────────────────────────────
   Email Service — Dual-mode:
     1. Resend HTTP API (production — bypasses Render SMTP block)
     2. Nodemailer SMTP (local dev fallback)
───────────────────────────────────────────────────────────── */

const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').split(',')[0].trim();

/* ── Resend (HTTP API — works on all cloud hosts) ── */
async function sendViaResend({ to, subject, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY is not configured');

  const { Resend } = require('resend');
  const resend = new Resend(apiKey);

  let fromAddress = process.env.FROM_EMAIL || 'DebateForge <noreply@debateforge.tech>';
  // Resend requires sending from the verified domain (debateforge.tech), not personal gmail/yahoo
  if (!fromAddress.includes('@debateforge.tech')) {
    fromAddress = 'DebateForge <noreply@debateforge.tech>';
  }

  const { data, error } = await resend.emails.send({
    from: fromAddress,
    to,
    subject,
    html,
  });

  if (error) throw new Error(error.message || JSON.stringify(error));
  // eslint-disable-next-line no-console
  console.log('📧 [RESEND] Email sent successfully:', data?.id);
  return { accepted: [to], provider: 'resend', id: data?.id };
}

/* ── Nodemailer SMTP (local dev) ── */
let _smtpTransporter;
function getSmtpTransporter() {
  if (_smtpTransporter) return _smtpTransporter;
  const SMTP_PORT = parseInt(process.env.SMTP_PORT, 10) || 465;
  _smtpTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  return _smtpTransporter;
}

async function sendViaSmtp({ to, subject, html }) {
  const FROM = process.env.SMTP_USER || process.env.FROM_EMAIL || 'noreply@debateforge.com';
  const transporter = getSmtpTransporter();
  const info = await transporter.sendMail({
    from: `"DebateForge" <${FROM}>`,
    to,
    subject,
    html,
  });
  if (!info.accepted?.length) throw new Error('SMTP did not accept the message');
  return info;
}

/* ── Main sendMail: Resend → SMTP ── */
async function sendMail({ to, subject, html }) {
  // 1. Try Resend (HTTP — works on Render free tier)
  if (process.env.RESEND_API_KEY) {
    try {
      return await sendViaResend({ to, subject, html });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('❌ [RESEND] Failed:', err.message, '— falling back to SMTP');
    }
  }

  // 2. Try SMTP (works locally)
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      return await sendViaSmtp({ to, subject, html });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('❌ [SMTP] Failed:', err.message, '— email not delivered');
    }
  }

  // 3. Never log OTPs, tokens, or email bodies to stdout/logs in any environment
  if (process.env.NODE_ENV !== 'test') {
    // eslint-disable-next-line no-console
    console.warn(`[EMAIL] Delivery skipped (no working provider configured) for subject="${subject}"`);
  }
  throw new Error('No email provider accepted the message');
}

/* ── OTP Verification Email ── */
async function sendVerificationEmail(email, otp) {
  const safeOtp = escapeHtml(otp);
  return sendMail({
    to: email,
    subject: 'DebateForge — Email Verification Code',
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #7c5cfc;">⚔ DebateForge</h2>
        <p>Welcome to DebateForge! Please use the verification code below to activate your account.</p>
        <div style="background: #f8f9fa; border: 2px dashed #7c5cfc; border-radius: 8px; padding: 20px; text-align: center; margin: 24px 0;">
          <span style="font-size: 32px; font-weight: bold; color: #7c5cfc; letter-spacing: 4px;">${safeOtp}</span>
        </div>
        <p style="color: #888; font-size: 13px;">Enter this 6-digit code in the verification page to complete your registration.</p>
        <p style="color: #e74c3c; font-size: 13px; font-weight: 600;">⏰ This code expires in 10 minutes.</p>
        <p style="color: #888; font-size: 13px;">If you didn't create this account, you can safely ignore this email.</p>
      </div>
    `,
  });
}

/* ── Password Reset Email ── */
async function sendPasswordResetEmail(email, token) {
  const safeToken = encodeURIComponent(String(token || ''));
  const resetUrl = escapeHtml(`${FRONTEND_URL}/reset-password/${safeToken}`);
  return sendMail({
    to: email,
    subject: 'DebateForge — Reset your password',
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #7c5cfc;">⚔ DebateForge</h2>
        <p>You requested a password reset. Click the button below to set a new password.</p>
        <a href="${resetUrl}"
           style="display: inline-block; padding: 12px 28px; background: linear-gradient(135deg, #7c5cfc, #a855f7); color: #fff; text-decoration: none; border-radius: 8px; font-weight: 600; margin: 16px 0;">
          Reset Password
        </a>
        <p style="color: #888; font-size: 13px;">Or copy this link: ${resetUrl}</p>
        <p style="color: #e74c3c; font-size: 13px; font-weight: 600;">⏰ This link expires in 1 hour.</p>
        <p style="color: #888; font-size: 13px;">If you didn't request this, you can safely ignore this email.</p>
      </div>
    `,
  });
}

module.exports = {
  sendMail,
  sendVerificationEmail,
  sendPasswordResetEmail,
};
