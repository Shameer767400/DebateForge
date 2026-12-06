'use strict';

const net = require('net');

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Strip HTML tags from a string.
 */
function stripHtml(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>/g, '');
}

/**
 * Escape HTML special characters for safe output in HTML contexts.
 */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escape RegExp metacharacters so user search terms cannot cause ReDoS or regex injection.
 */
function escapeRegex(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detect MongoDB operator keys ($...) or prototype-pollution keys anywhere in a value.
 */
function hasDangerousKeys(value, depth = 0) {
  if (depth > 10 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKeys(item, depth + 1));
  }
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key) || key.startsWith('$') || key.includes('.')) {
      return true;
    }
    if (hasDangerousKeys(value[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Express middleware blocking NoSQL operator injection ($ne, $gt, $where, etc.)
 * and prototype-pollution keys in parsed JSON/urlencoded bodies and query params.
 */
function blockNoSqlInjection(req, res, next) {
  if (req.originalUrl && req.originalUrl.startsWith('/api/billing/webhook')) {
    return next();
  }
  if (req.body && !Buffer.isBuffer(req.body) && hasDangerousKeys(req.body)) {
    return res.status(400).json({ error: 'Invalid request payload' });
  }
  if (req.query && hasDangerousKeys(req.query)) {
    return res.status(400).json({ error: 'Invalid query parameters' });
  }
  if (req.params && hasDangerousKeys(req.params)) {
    return res.status(400).json({ error: 'Invalid path parameters' });
  }
  return next();
}

/**
 * Check if an IPv4/IPv6 address or hostname is private/loopback/link-local.
 */
function isPrivateOrLoopbackHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipType = net.isIP(host);
  if (ipType === 4) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  } else if (ipType === 6) {
    if (host === '::' || host === '::1') return true;
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return true;
    if (host.startsWith('::ffff:')) {
      const v4 = host.slice(7);
      return isPrivateOrLoopbackHost(v4);
    }
  }
  return false;
}

/**
 * Validate a Web Push / external callback URL is HTTPS and not targeting internal hosts (SSRF defense).
 */
function isSafeHttpsEndpoint(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2048) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  stripHtml,
  escapeHtml,
  escapeRegex,
  hasDangerousKeys,
  blockNoSqlInjection,
  isPrivateOrLoopbackHost,
  isSafeHttpsEndpoint,
};
