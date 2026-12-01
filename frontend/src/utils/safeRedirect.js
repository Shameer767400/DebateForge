/**
 * Restricts post-login/register redirect destinations to safe relative app paths.
 * Blocks protocol-relative URLs (//evil.com), backslash bypasses (/\evil.com),
 * and full external URLs (https://...).
 */
export function sanitizeRedirectPath(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return '';
  if (trimmed.startsWith('//') || trimmed.includes('\\') || /[\r\n]/.test(trimmed)) {
    return '';
  }
  return trimmed;
}
