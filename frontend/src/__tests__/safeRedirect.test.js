import { describe, it, expect } from 'vitest';
import { sanitizeRedirectPath } from '../utils/safeRedirect';

describe('sanitizeRedirectPath', () => {
  it('allows safe internal paths', () => {
    expect(sanitizeRedirectPath('/lobby')).toBe('/lobby');
    expect(sanitizeRedirectPath('/pricing?plan=pro#faq')).toBe('/pricing?plan=pro#faq');
  });

  it('blocks external URLs, protocol-relative URLs, and backslash bypasses', () => {
    expect(sanitizeRedirectPath('https://evil.com')).toBe('');
    expect(sanitizeRedirectPath('//evil.com')).toBe('');
    expect(sanitizeRedirectPath('/\\evil.com')).toBe('');
    expect(sanitizeRedirectPath('/lobby\\evil.com')).toBe('');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('');
    expect(sanitizeRedirectPath(null)).toBe('');
  });
});
