import React from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/SEOHead';
import { StickySubNav } from '../components/SiteChrome';
import { BUSINESS_INFO, LEGAL_LAST_UPDATED } from '../data/legalInfo';
import '../styles/theme.css';
import '../styles/legal.css';

export default function CookiePolicyPage() {
  const openCookiePreferences = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('df:open-cookie-settings'));
    }
  };

  return (
    <div className="legal-page">
      <SEOHead
        title="Cookie Policy"
        description="Learn which essential cookies, local preferences, and optional consent-based analytics cookies DebateForge uses."
        path="/cookie-policy"
      />
      <StickySubNav
        backTo="/"
        backLabel="← Home"
        onOpenSearch={() => window.dispatchEvent(new CustomEvent('df:open-search'))}
      />

      <div className="legal-container">
        <h1 className="legal-title">Cookie &amp; Storage Policy</h1>
        <div className="legal-updated">Last updated: {LEGAL_LAST_UPDATED}</div>

        <div className="legal-section">
          <h2>1. What We Store &amp; Why</h2>
          <p>
            DebateForge minimizes client-side storage under India’s Digital Personal Data Protection (DPDP) Act,
            2023. We strictly separate <strong>Essential</strong> storage (needed to keep you signed in securely)
            from <strong>Optional Analytics</strong> tracking (loaded only if you click “Accept Cookies”).
          </p>
        </div>

        <div className="legal-section">
          <h2>2. Strictly Essential Cookies &amp; Storage</h2>
          <p>These are always active when you use authenticated or security-protected features:</p>
          <ul>
            <li>
              <code>token</code> (HTTP-only, Secure in production cookie): Authenticates your signed-in session
              across API requests and WebSocket debates (7-day expiry, cleared on logout).
            </li>
            <li>
              <code>df_cookie_consent</code> (<code>localStorage</code>): Remembers your cookie choice
              (<code>accepted</code> or <code>essential</code>) so we honor your consent preference across visits.
            </li>
            <li>
              <code>df_theme</code> (<code>localStorage</code>): Stores your chosen Dark/Light display preference.
            </li>
            <li>
              <code>df_post_login_redirect</code> / <code>df_last_chunk_reload</code> (<code>sessionStorage</code>):
              Temporary navigation safety keys cleared automatically when your browser tab closes.
            </li>
            <li>
              <strong>Cloudflare Turnstile</strong> (only on Sign In, Register, and Forgot Password forms): Anti-bot
              verification script from <code>challenges.cloudflare.com</code> to block automated abuse.
            </li>
          </ul>
        </div>

        <div className="legal-section">
          <h2>3. Optional Analytics (Consent Required)</h2>
          <p>
            Non-essential analytics tools do <strong>not</strong> run unless you explicitly select{' '}
            <strong>Accept Cookies</strong>. If you select <strong>Essential Only</strong> or withdraw consent:
          </p>
          <ul>
            <li>
              <strong>Google Analytics 4 (GA4):</strong> Script loading and event tracking (<code>gtag.js</code>)
              remain disabled until consent is granted.
            </li>
            <li>
              <strong>Vercel Analytics:</strong> Aggregate page-view metrics are rendered only while analytics
              consent is set to <code>accepted</code>.
            </li>
            <li>
              <strong>UTM Attribution (<code>df_utm_params</code>):</strong> Campaign query attribution is only
              persisted to browser storage after consent.
            </li>
          </ul>
          <p>DebateForge does not run third-party advertising networks or cross-site ad retargeting cookies.</p>
        </div>

        <div className="legal-section">
          <h2>4. Manage or Withdraw Your Consent</h2>
          <p>
            Under DPDP Act Section 6(4), you can review or withdraw your analytics cookie preference at any time:
          </p>
          <p style={{ marginTop: 12 }}>
            <button
              type="button"
              className="df-cookie-btn df-cookie-btn--primary"
              onClick={openCookiePreferences}
              data-testid="open-cookie-settings-btn"
            >
              Manage Cookie Preferences
            </button>
          </p>
        </div>

        <div className="legal-contact">
          <h2>Related Policies &amp; Contact</h2>
          <p>
            See also our <Link to="/privacy" className="legal-link">Privacy Policy</Link> and{' '}
            <Link to="/terms" className="legal-link">Terms of Service</Link>.
            <br />
            Privacy &amp; Grievance inquiries:{' '}
            <a href={`mailto:${BUSINESS_INFO.privacyEmail}`} className="legal-link">
              {BUSINESS_INFO.privacyEmail}
            </a>{' '}
            ·{' '}
            <a href={`mailto:${BUSINESS_INFO.grievanceOfficer.email}`} className="legal-link">
              {BUSINESS_INFO.grievanceOfficer.email}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
