'use strict';

/**
 * Shared CORS origins configuration.
 * Used by both Express CORS middleware and WebSocket CORS.
 */
const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';

// Production trusted domains
const DEFAULT_PROD_ORIGINS = [
  'https://debateforge.tech',
  'https://www.debateforge.tech',
  'https://debateforge.app',
  'https://www.debateforge.app',
];

const envOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const extraPreviewOrigins = (process.env.ALLOWED_PREVIEW_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const ALLOWED_ORIGINS = Array.from(
  new Set([
    ...DEFAULT_PROD_ORIGINS,
    ...envOrigins,
    ...extraPreviewOrigins,
    ...(IS_PROD
      ? []
      : [
          'http://localhost:3000',
          'http://localhost:3001',
          'http://localhost:3002',
          'http://localhost:5173',
          'http://127.0.0.1:3000',
          'http://127.0.0.1:3001',
          'http://127.0.0.1:3002',
          'http://127.0.0.1:5173',
        ]),
  ])
);

// Scoped strictly to this project + Vercel team slug ("hostel-meal-system") so deployment links work without allowing arbitrary *.vercel.app origins
const TEAM_SCOPED_VERCEL_REGEX = /^https:\/\/debate-forge-(?:[a-z0-9]+-)*hostel-meal-system\.vercel\.app$/i;

// Optional additional scoped preview regex ONLY if explicitly configured for a custom Vercel project slug
const VERCEL_PROJECT_SLUG = (process.env.VERCEL_PROJECT_SLUG || '').trim();
const SCOPED_VERCEL_REGEX = VERCEL_PROJECT_SLUG
  ? new RegExp(
      `^https://${VERCEL_PROJECT_SLUG.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-[a-z0-9-]+)?\\.vercel\\.app$`,
      'i'
    )
  : null;

/**
 * Validates whether a specific non-empty origin string is trusted.
 */
function isOriginExplicitlyAllowed(origin) {
  if (!origin || typeof origin !== 'string' || origin === 'null') return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (TEAM_SCOPED_VERCEL_REGEX.test(origin)) return true;
  if (SCOPED_VERCEL_REGEX && SCOPED_VERCEL_REGEX.test(origin)) return true;
  return false;
}

/**
 * Validates whether an incoming origin is allowed for CORS middleware.
 * Requests without an Origin header (curl, server-to-server, native apps) are permitted at CORS layer
 * and authenticated/authorized separately via JWT/HMAC/API keys.
 */
function isOriginAllowed(origin) {
  if (origin === undefined || origin === null || origin === '') return true;
  return isOriginExplicitlyAllowed(origin);
}

module.exports = {
  ALLOWED_ORIGINS,
  isOriginAllowed,
  isOriginExplicitlyAllowed,
  IS_PROD,
  NODE_ENV,
};
