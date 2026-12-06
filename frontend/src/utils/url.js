/**
 * Validate that a redirect path is a safe internal relative route (prevents open redirects).
 */
export function sanitizeRedirectPath(rawPath, fallback = '/lobby') {
  if (typeof rawPath !== 'string') return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (/[\r\n\0]/.test(trimmed)) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'https://debateforge.local');
    if (parsed.origin !== 'https://debateforge.local' || !parsed.pathname.startsWith('/')) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
