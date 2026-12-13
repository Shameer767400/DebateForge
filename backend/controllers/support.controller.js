'use strict';

const jwt = require('jsonwebtoken');
const { SupportMessage, User } = require('../models');
const emailService = require('../services/email.service');
const { stripHtml, escapeHtml } = require('../utils/sanitize');

const VALID_TOPICS = new Set(['support', 'billing', 'bug_report', 'institution', 'feedback', 'grievance']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TOPIC_DEFAULTS = {
  support: 'DebateForge Support Request',
  billing: 'Billing & Pass Support',
  bug_report: 'Bug Report',
  institution: 'Campus & Institutional Plans Inquiry',
  feedback: 'Product Feedback',
  grievance: 'DPDP / Privacy Grievance',
};

/**
 * Optionally resolve the authenticated user when cookies or Bearer JWT are present,
 * without blocking anonymous visitors who need help signing in or reporting a bug.
 */
async function resolveOptionalUser(req) {
  const tokenFromCookie = req.cookies?.token || null;
  const tokenFromHeader = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : null;
  const token = tokenFromCookie || tokenFromHeader;
  if (!token || !process.env.JWT_SECRET) return null;

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('username email tokenVersion');
    if (!user) return null;
    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) return null;
    return {
      id: user._id.toString(),
      username: user.username,
      email: user.email,
    };
  } catch {
    return null;
  }
}

/**
 * POST /api/support — Persist a help, billing, bug report, or institutional inquiry
 * and forward an email notification when an email provider is configured.
 */
async function submitSupportRequest(req, res) {
  try {
    const authUser = await resolveOptionalUser(req);
    const {
      name,
      email,
      topic = 'support',
      subject,
      message,
      pageUrl,
      consentAccepted,
    } = req.body || {};

    if (consentAccepted === false) {
      return res.status(400).json({ error: 'Please confirm consent to process your request under our Privacy Policy.' });
    }

    const cleanTopic = VALID_TOPICS.has(topic) ? topic : 'support';
    const rawEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : (authUser?.email || '');
    if (!rawEmail || !EMAIL_RE.test(rawEmail) || rawEmail.length > 200) {
      return res.status(400).json({ error: 'Please provide a valid email address so we can reply.' });
    }

    if (typeof message !== 'string') {
      return res.status(400).json({ error: 'Message is required.' });
    }
    const cleanMessage = stripHtml(message).trim();
    if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
      return res.status(400).json({ error: 'Message must be between 10 and 2000 characters.' });
    }

    const cleanName = stripHtml(typeof name === 'string' ? name : (authUser?.username || '')).trim().slice(0, 100);
    const cleanSubject = stripHtml(
      typeof subject === 'string' && subject.trim() ? subject : TOPIC_DEFAULTS[cleanTopic]
    ).trim().slice(0, 200) || TOPIC_DEFAULTS[cleanTopic];
    const cleanPageUrl = stripHtml(typeof pageUrl === 'string' ? pageUrl : '').trim().slice(0, 300);

    const ticket = await SupportMessage.create({
      userId: authUser?.id || null,
      name: cleanName,
      email: rawEmail,
      topic: cleanTopic,
      subject: cleanSubject,
      message: cleanMessage,
      pageUrl: cleanPageUrl,
      consentAcceptedAt: consentAccepted ? new Date() : null,
      consentVersion: consentAccepted ? '2026-12' : null,
    });

    const targetEmail =
      process.env.SUPPORT_EMAIL ||
      (cleanTopic === 'institution' ? 'sales@debateforge.tech' : 'support@debateforge.tech');

    emailService
      .sendMail({
        to: targetEmail,
        subject: `[DebateForge ${cleanTopic.toUpperCase()}] ${cleanSubject}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; padding: 24px;">
            <h2 style="margin: 0 0 12px;">New ${escapeHtml(cleanTopic)} message</h2>
            <p><strong>From:</strong> ${escapeHtml(cleanName || 'Guest')} (${escapeHtml(rawEmail)})</p>
            ${cleanPageUrl ? `<p><strong>Page:</strong> ${escapeHtml(cleanPageUrl)}</p>` : ''}
            <p><strong>Subject:</strong> ${escapeHtml(cleanSubject)}</p>
            <div style="background: #f4f6f8; padding: 14px; border-radius: 8px; white-space: pre-wrap;">${escapeHtml(cleanMessage)}</div>
            <p style="color: #64748b; font-size: 12px; margin-top: 14px;">Ticket ID: ${escapeHtml(ticket._id.toString())}</p>
          </div>
        `,
      })
      .catch((mailErr) => {
        // eslint-disable-next-line no-console
        console.warn('[support] Non-fatal notification email failure:', mailErr.message);
      });

    return res.status(201).json({
      message: 'Your message has been received. Our team will reply shortly.',
      ticketId: ticket._id,
      email: rawEmail,
      topic: cleanTopic,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[support] submitSupportRequest error:', err);
    return res.status(500).json({ error: 'Failed to submit support request' });
  }
}

module.exports = {
  submitSupportRequest,
};
