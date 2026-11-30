'use strict';

const mongoSanitize = require('express-mongo-sanitize');

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips MongoDB operators ($, .) via express-mongo-sanitize
 * and removes prototype-pollution keys (__proto__, constructor, prototype).
 */
function sanitizeValue(value) {
  if (!value || typeof value !== 'object') return value;

  mongoSanitize.sanitize(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      sanitizeValue(value[i]);
    }
    return value;
  }

  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      delete value[key];
      continue;
    }
    if (value[key] && typeof value[key] === 'object') {
      sanitizeValue(value[key]);
    }
  }
  return value;
}

/**
 * Express 5 compatible NoSQL injection & prototype pollution middleware.
 * In Express 5, req.query is a getter on IncomingMessage.prototype that re-parses
 * the query string on every access, so direct assignment (`req.query = ...`) throws
 * a TypeError. We clone and sanitize req.query, then define an own property on req.
 */
function sanitizeInput(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    sanitizeValue(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    sanitizeValue(req.params);
  }
  if (req.query && typeof req.query === 'object') {
    const cleanQuery = sanitizeValue({ ...req.query });
    Object.defineProperty(req, 'query', {
      value: cleanQuery,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  next();
}

module.exports = {
  sanitizeInput,
  sanitizeValue,
};
