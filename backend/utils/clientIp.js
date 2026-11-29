const net = require('net');
const { ipKeyGenerator } = require('express-rate-limit');

/**
 * Resolve the originating client IP address behind Cloudflare + Render proxies.
 * Validates CF-Connecting-IP with net.isIP to reject malformed headers.
 * When CLOUDFLARE_ORIGIN_SECRET is configured, requires matching x-cf-secret
 * header before trusting CF-Connecting-IP (prevents spoofing if origin is hit directly).
 *
 * @param {import('express').Request} req
 * @returns {string}
 */
function getClientIP(req) {
  if (!req) return 'unknown';

  const cfSecret = process.env.CLOUDFLARE_ORIGIN_SECRET;
  const canTrustCfHeader = !cfSecret || req.headers?.['x-cf-secret'] === cfSecret;

  if (canTrustCfHeader) {
    const cfIp = typeof req.headers?.['cf-connecting-ip'] === 'string'
      ? req.headers['cf-connecting-ip'].trim()
      : '';
    if (cfIp && net.isIP(cfIp)) {
      return cfIp;
    }
  }

  // When Express trust proxy resolved forwarded hops, prefer req.ip because
  // Express counts trusted hops from the right (resists client-prepended XFF).
  if (Array.isArray(req.ips) && req.ips.length > 0 && req.ip && net.isIP(req.ip)) {
    return req.ip;
  }

  const forwardedFor = req.headers?.['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    const firstIp = forwardedFor.split(',')[0].trim();
    if (firstIp) return firstIp;
  }

  return req.connection?.remoteAddress
    || req.socket?.remoteAddress
    || req.ip
    || 'unknown';
}

/**
 * Express-rate-limit keyGenerator that respects Cloudflare client IPs while
 * applying IPv6 /56 subnet normalization via ipKeyGenerator.
 *
 * @param {import('express').Request} req
 * @returns {string}
 */
function rateLimitKeyGenerator(req) {
  const clientIp = getClientIP(req);
  const ip = net.isIP(clientIp) ? clientIp : (net.isIP(req?.ip) ? req.ip : '127.0.0.1');
  return ipKeyGenerator(ip);
}

module.exports = {
  getClientIP,
  rateLimitKeyGenerator,
};
