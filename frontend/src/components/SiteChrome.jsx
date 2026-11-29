import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import CopyButton from './CopyButton';
import ThemeToggle from './ThemeToggle';
import SiteSearchModal from './SiteSearchModal';
import './SiteChrome.css';

const CONSENT_KEY = 'df_cookie_consent';

/**
 * Sticky sub-navigation bar for secondary public pages (Pricing, About, GD Topics, Legal, Feedback).
 */
export function StickySubNav({ backTo = '/', backLabel = '← Back', onOpenSearch }) {
  const navigate = useNavigate();

  return (
    <div className="df-sticky-subnav" data-testid="sticky-subnav">
      <div className="df-sticky-subnav-left">
        <button
          type="button"
          className="df-cookie-btn"
          onClick={() => navigate(backTo)}
          style={{ color: 'var(--text-primary)' }}
        >
          {backLabel}
        </button>
        <Link
          to="/"
          style={{
            fontWeight: 800,
            fontSize: '0.88rem',
            color: 'var(--text-primary)',
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span aria-hidden="true">⚔</span>
          <span>DebateForge</span>
        </Link>
      </div>

      <div className="df-sticky-subnav-right">
        {onOpenSearch && (
          <button
            type="button"
            className="df-search-btn"
            onClick={onOpenSearch}
            aria-label="Search site"
          >
            <span aria-hidden="true">🔍</span>
            <span>Search</span>
          </button>
        )}
        <ThemeToggle compact />
      </div>
    </div>
  );
}

/**
 * Global site overlays rendered cleanly inside BrowserRouter:
 * - Top scroll progress indicator (#8)
 * - Back to top button (#4)
 * - Floating contact popover (#20)
 * - Cookie consent banner (#2)
 * - Global Cmd/Ctrl+K Search modal (#3)
 */
export default function SiteChrome() {
  const location = useLocation();
  const [scrollPct, setScrollPct] = useState(0);
  const [showTop, setShowTop] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [initialQuery, setInitialQuery] = useState('');
  const [cookieConsent, setCookieConsent] = useState(() => {
    if (typeof window === 'undefined') return 'accepted';
    try {
      return window.localStorage.getItem(CONSENT_KEY) || '';
    } catch {
      return '';
    }
  });

  const isDebateRoom = location.pathname.startsWith('/debate/');
  const isAdminRoute = location.pathname.startsWith('/admin');
  const hideFloatingChrome = isDebateRoom || isAdminRoute;

  // Sync scroll progress bar + back-to-top visibility
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onScroll = () => {
      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop || 0;
      const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
      const pct = maxScroll > 0 ? Math.min(100, Math.round((scrollTop / maxScroll) * 100)) : 0;
      setScrollPct(pct);
      setShowTop(scrollTop > 300);
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [location.pathname]);

  // Global Cmd/Ctrl+K shortcut & custom event trigger for opening site search
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    const onOpenEvent = (e) => {
      if (typeof e.detail?.query === 'string') setInitialQuery(e.detail.query);
      setSearchOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('df:open-search', onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('df:open-search', onOpenEvent);
    };
  }, []);

  // Support index.html SearchAction `/?q=...` query links
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('q');
    if (q && q.trim()) {
      setInitialQuery(q.trim());
      setSearchOpen(true);
    }
  }, [location.search]);

  // Close contact popover on route change
  useEffect(() => {
    setContactOpen(false);
  }, [location.pathname]);

  const handleConsent = (choice) => {
    setCookieConsent(choice);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CONSENT_KEY, choice);
      } catch {
        // ignore storage failures
      }
    }
  };

  return (
    <>
      {/* 8. Scroll Progress Bar */}
      {!isDebateRoom && scrollPct > 0 && (
        <div className="df-scroll-progress-track" aria-hidden="true">
          <div className="df-scroll-progress-bar" style={{ width: `${scrollPct}%` }} />
        </div>
      )}

      {/* 3. Global Site Search Modal */}
      <SiteSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        initialQuery={initialQuery}
      />

      {/* 4 & 20. Floating Back-to-Top + Contact Support Dock */}
      {!hideFloatingChrome && (
        <div className="df-floating-dock">
          {showTop && (
            <button
              type="button"
              className="df-back-to-top"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to top"
              title="Back to top"
              data-testid="back-to-top-btn"
            >
              ↑
            </button>
          )}

          {contactOpen && (
            <div
              className="df-contact-popover"
              role="dialog"
              aria-label="Contact DebateForge"
              data-testid="contact-popover"
            >
              <div className="df-contact-popover-header">
                <span className="df-contact-popover-title">Need help or billing support?</span>
                <button
                  type="button"
                  className="df-contact-close"
                  onClick={() => setContactOpen(false)}
                  aria-label="Close contact menu"
                >
                  ✕
                </button>
              </div>
              <div className="df-contact-links">
                <div className="df-contact-row">
                  <span>support@debateforge.tech</span>
                  <CopyButton text="support@debateforge.tech" label="Copy" />
                </div>
                <a
                  href="mailto:support@debateforge.tech?subject=DebateForge%20Support"
                  className="df-contact-row"
                >
                  <span>✉️ Email Support Team</span>
                  <span>→</span>
                </a>
                <Link
                  to="/feedback"
                  className="df-contact-row"
                  onClick={() => setContactOpen(false)}
                >
                  <span>💬 Send Feedback or Bug Report</span>
                  <span>→</span>
                </Link>
                <a
                  href="mailto:sales@debateforge.tech?subject=College%20%2F%20Institution%20Inquiry"
                  className="df-contact-row"
                >
                  <span>🏫 Campus &amp; Institutional Plans</span>
                  <span>→</span>
                </a>
              </div>
            </div>
          )}

          <button
            type="button"
            className="df-contact-fab"
            onClick={() => setContactOpen((o) => !o)}
            aria-expanded={contactOpen}
            aria-label="Contact support"
            data-testid="floating-contact-btn"
          >
            <span aria-hidden="true">💬</span>
            <span>Help / Contact</span>
          </button>
        </div>
      )}

      {/* 2. Simple Cookie Consent Banner */}
      {!hideFloatingChrome && !cookieConsent && (
        <aside
          className="df-cookie-banner"
          role="region"
          aria-label="Cookie notice"
          data-testid="cookie-banner"
        >
          <div>
            We use essential session cookies for login and privacy-friendly analytics to improve DebateForge.{' '}
            <Link to="/privacy" style={{ color: 'var(--accent-user, #00ff87)', textDecoration: 'underline' }}>
              Privacy Policy
            </Link>
          </div>
          <div className="df-cookie-actions">
            <button
              type="button"
              className="df-cookie-btn"
              onClick={() => handleConsent('essential')}
            >
              Essential Only
            </button>
            <button
              type="button"
              className="df-cookie-btn df-cookie-btn--primary"
              onClick={() => handleConsent('accepted')}
            >
              Accept Cookies
            </button>
          </div>
        </aside>
      )}
    </>
  );
}
