'use strict';

/**
 * @fileoverview Tests for CORS origin allowlist & Vercel team-scoped deployment rules.
 */

const { isOriginAllowed, isOriginExplicitlyAllowed } = require('../config/cors');

describe('CORS Configuration', () => {
  it('allows production DebateForge origins', () => {
    expect(isOriginExplicitlyAllowed('https://debateforge.tech')).toBe(true);
    expect(isOriginExplicitlyAllowed('https://www.debateforge.tech')).toBe(true);
    expect(isOriginAllowed('https://www.debateforge.tech')).toBe(true);
  });

  it('allows project-and-team-scoped Vercel deployment URLs', () => {
    expect(isOriginExplicitlyAllowed('https://debate-forge-8ffvmddj9-hostel-meal-system.vercel.app')).toBe(true);
    expect(isOriginExplicitlyAllowed('https://debate-forge-hostel-meal-system.vercel.app')).toBe(true);
    expect(isOriginExplicitlyAllowed('https://debate-forge-git-main-hostel-meal-system.vercel.app')).toBe(true);
    expect(isOriginAllowed('https://debate-forge-8ffvmddj9-hostel-meal-system.vercel.app')).toBe(true);
  });

  it('rejects arbitrary or spoofed Vercel and third-party origins', () => {
    expect(isOriginAllowed('https://attacker-preview.vercel.app')).toBe(false);
    expect(isOriginAllowed('https://debate-forge-evil-otherteam.vercel.app')).toBe(false);
    expect(isOriginAllowed('http://debate-forge-8ffvmddj9-hostel-meal-system.vercel.app')).toBe(false);
    expect(isOriginAllowed('https://debate-forge-8ffvmddj9-hostel-meal-system.vercel.app.evil.com')).toBe(false);
    expect(isOriginAllowed('null')).toBe(false);
  });
});
