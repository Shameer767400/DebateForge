import { describe, it, expect } from 'vitest';
import { sanitizeRedirectPath } from '../utils/url';

describe('Security URL helpers', () => {
  it('allows safe internal routes with query params and hashes', () => {
    expect(sanitizeRedirectPath('/lobby')).toBe('/lobby');
    expect(sanitizeRedirectPath('/pricing?plan=pro#faq')).toBe('/pricing?plan=pro#faq');
  });

  it('blocks external URLs, protocol-relative URLs, backslash tricks, and CRLF', () => {
    expect(sanitizeRedirectPath('https://evil.com/phish', '/lobby')).toBe('/lobby');
    expect(sanitizeRedirectPath('//evil.com/phish', '/lobby')).toBe('/lobby');
    expect(sanitizeRedirectPath('/\\evil.com', '/lobby')).toBe('/lobby');
    expect(sanitizeRedirectPath('javascript:alert(1)', '/lobby')).toBe('/lobby');
    expect(sanitizeRedirectPath('/lobby\r\nSet-Cookie: a=b', '/lobby')).toBe('/lobby');
  });
});
