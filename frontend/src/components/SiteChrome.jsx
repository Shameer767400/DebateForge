import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { PanelLeft, Search, X } from './NavIcons';
import CopyButton from './CopyButton';
import ThemeToggle from './ThemeToggle';
import SiteSearchModal from './SiteSearchModal';
import { useMobileNav } from '../context/MobileNavContext';
import { clearAnalyticsTracking, initGA4IfConsented } from '../utils/analytics';
import './SiteChrome.css';

const CONSENT_KEY = 'df_cookie_consent';
const API_BASE = process.env.REACT_APP_API_URL || '';

const SUPPORT_TOPICS = [
  { value: 'support', label: 'General Support', targetEmail: 'support@debateforge.tech', subject: 'DebateForge Support' },
  { value: 'billing', label: 'Billing & Pass Help', targetEmail: 'support@debateforge.tech', subject: 'Billing & Pass Support' },
  { value: 'grievance', label: 'DPDP Privacy / Grievance', targetEmail: 'grievance@debateforge.tech', subject: 'DPDP Privacy / Grievance Request' },
  { value: 'bug_report', label: 'Bug Report', targetEmail: 'support@debateforge.tech', subject: 'DebateForge Bug Report' },
  { value: 'institution', label: 'Campus & Institutional Plans', targetEmail: 'sales@debateforge.tech', subject: 'College / Institution Inquiry' },
];

/**
 * Sticky sub-navigation bar for secondary public pages (Pricing, About, GD Topics, Legal, Feedback).
 * Integrates Push-over Drawer trigger & Collapsing Title on mobile viewports.
 */
export function StickySubNav({ backTo = '/', backLabel = '← Back', onOpenSearch }) {
  const navigate = useNavigate();
  const mobileNav = useMobileNav();
  const isCollapsed = Boolean(mobileNav?.isTitleCollapsed);

  return (
    <div
      className={`df-sticky-subnav ${isCollapsed ? 'df-sticky-subnav--collapsed' : ''}`}
      data-testid="sticky-subnav"
    >
      <div className="df-sticky-subnav-left">
        {mobileNav && (
          <button
            type="button"
            className="df-subnav-drawer-btn"
            onClick={mobileNav.toggleDrawer}
            aria-label={mobileNav.drawerOpen ? 'Close navigation drawer' : 'Open navigation drawer'}
            aria-expanded={mobileNav.drawerOpen}
            data-testid="subnav-drawer-toggle"
          >
            {mobileNav.drawerOpen ? <X size={17} strokeWidth={1.85} /> : <PanelLeft size={17} strokeWidth={1.85} />}
          </button>
        )}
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
          className={`df-subnav-brand ${isCollapsed ? 'df-subnav-brand--collapsed' : ''}`}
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
        {mobileNav?.routeTitle && (
          <span
            className={`df-subnav-collapsed-title ${isCollapsed ? 'df-subnav-collapsed-title--visible' : ''}`}
            data-testid="subnav-collapsing-title"
          >
            {mobileNav.routeTitle}
          </span>
        )}
      </div>

      <div className="df-sticky-subnav-right">
        {onOpenSearch && (
          <button
            type="button"
            className="df-search-btn"
            onClick={onOpenSearch}
            aria-label="Search site"
          >
            <Search size={14} strokeWidth={1.9} aria-hidden="true" />
            <span>Search</span>
          </button>
        )}
        <ThemeToggle compact />
      </div>
    </div>
  );
}

/**
 * In-app support/sales contact modal with direct mailto + copy fallbacks.
 */
function ContactSupportModal({ isOpen, initialTopic = 'support', currentPath = '/', onClose }) {
  const [topic, setTopic] = useState(initialTopic);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTopic(SUPPORT_TOPICS.some((t) => t.value === initialTopic) ? initialTopic : 'support');
    setConsentAccepted(false);
    setError('');
    setSuccess('');
  }, [isOpen, initialTopic]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeMeta = SUPPORT_TOPICS.find((t) => t.value === topic) || SUPPORT_TOPICS[0];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address so we can reply.');
      return;
    }
    if (message.trim().length < 10) {
      setError('Please enter at least 10 characters describing how we can help.');
      return;
    }
    if (!consentAccepted) {
      setError('Please confirm consent to process your inquiry under our Privacy Policy.');
      return;
    }

    setSending(true);
    try {
      const token = typeof window !== 'undefined' ? window.localStorage.getItem('token') : null;
      const res = await axios.post(
        `${API_BASE}/api/support`,
        {
          name: name.trim(),
          email: cleanEmail,
          topic,
          subject: activeMeta.subject,
          message: message.trim(),
          pageUrl: currentPath,
          consentAccepted: true,
        },
        {
          withCredentials: true,
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );
      setSuccess(res.data?.message || 'Your message has been sent. We will reply shortly.');
      setMessage('');
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Could not send message right now. You can also email us directly below.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="df-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="contact-modal-backdrop"
    >
      <div
        className="df-contact-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Contact DebateForge Support"
        data-testid="contact-support-modal"
      >
        <div className="df-contact-popover-header">
          <span className="df-contact-popover-title">Contact DebateForge</span>
          <button
            type="button"
            className="df-contact-close"
            onClick={onClose}
            aria-label="Close contact dialog"
          >
            ✕
          </button>
        </div>

        <p className="df-contact-modal-sub">
          Send a message directly to our team — no email app setup required.
        </p>

        {error && (
          <div className="df-form-alert df-form-alert--error" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div className="df-form-alert df-form-alert--success" role="status">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="df-contact-form">
          <label className="df-contact-field">
            <span>Topic</span>
            <select
              className="df-contact-input"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            >
              {SUPPORT_TOPICS.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>

          <label className="df-contact-field">
            <span>Your Email</span>
            <input
              type="email"
              className="df-contact-input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={200}
              required
            />
          </label>

          <label className="df-contact-field">
            <span>Name (optional)</span>
            <input
              type="text"
              className="df-contact-input"
              placeholder="Your name or college"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
            />
          </label>

          <label className="df-contact-field">
            <span>Message</span>
            <textarea
              className="df-contact-textarea"
              placeholder={
                topic === 'institution'
                  ? 'Tell us your institution name, approximate seats needed, or questions...'
                  : 'How can we help you today?'
              }
              value={message}
              onChange={(e) => setMessage(e.target.value.slice(0, 2000))}
              maxLength={2000}
              rows={4}
              required
            />
          </label>

          <label className="df-consent-label" htmlFor="modal-support-consent">
            <input
              id="modal-support-consent"
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              data-testid="contact-consent-checkbox"
              required
            />
            <span>
              I agree to DebateForge processing my contact details to reply under the{' '}
              <Link to="/privacy" onClick={onClose} style={{ color: 'var(--accent-user, #00ff87)' }}>
                Privacy Policy
              </Link>.
            </span>
          </label>

          <button
            type="submit"
            className="df-contact-submit"
            disabled={sending}
            data-testid="contact-submit-btn"
          >
            {sending ? 'Sending...' : 'Send Message →'}
          </button>
        </form>

        <div className="df-contact-direct-bar">
          <div className="df-contact-direct-email">
            <span>Direct email:</span>
            <strong>{activeMeta.targetEmail}</strong>
          </div>
          <div className="df-contact-direct-actions">
            <CopyButton text={activeMeta.targetEmail} label="Copy" />
            <a
              href={`mailto:${activeMeta.targetEmail}?subject=${encodeURIComponent(activeMeta.subject)}`}
              className="df-copy-btn df-mailto-link"
            >
              Open Mail App ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Global site overlays rendered cleanly inside BrowserRouter:
 * - Top scroll progress indicator (#8)
 * - Back to top button (#4)
 * - Floating contact popover + in-app Support dialog (#20)
 * - Cookie consent banner (#2)
 * - Global Cmd/Ctrl+K Search modal (#3)
 */
export default function SiteChrome() {
  const location = useLocation();
  const dockRef = useRef(null);
  const [scrollPct, setScrollPct] = useState(0);
  const [showTop, setShowTop] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [contactTopic, setContactTopic] = useState('support');
  const [searchOpen, setSearchOpen] = useState(false);
  const [initialQuery, setInitialQuery] = useState('');
  const [cookieSettingsOpen, setCookieSettingsOpen] = useState(false);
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

  const openContactModal = (topic = 'support') => {
    setContactOpen(false);
    setContactTopic(topic);
    setContactModalOpen(true);
  };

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

  // Global Cmd/Ctrl+K shortcut & custom event triggers for search and contact dialog
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape' && contactOpen) {
        setContactOpen(false);
      }
    };
    const onOpenSearch = (e) => {
      if (typeof e.detail?.query === 'string') setInitialQuery(e.detail.query);
      setSearchOpen(true);
    };
    const onOpenContact = (e) => {
      openContactModal(e.detail?.topic || 'support');
    };
    const onOpenCookieSettings = () => {
      setContactOpen(false);
      setCookieSettingsOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('df:open-search', onOpenSearch);
    window.addEventListener('df:open-contact', onOpenContact);
    window.addEventListener('df:open-cookie-settings', onOpenCookieSettings);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('df:open-search', onOpenSearch);
      window.removeEventListener('df:open-contact', onOpenContact);
      window.removeEventListener('df:open-cookie-settings', onOpenCookieSettings);
    };
  }, [contactOpen]);

  // Close contact popover when clicking outside the floating dock
  useEffect(() => {
    if (!contactOpen) return undefined;
    const handleOutside = (e) => {
      if (dockRef.current && !dockRef.current.contains(e.target)) {
        setContactOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [contactOpen]);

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
    setCookieSettingsOpen(false);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CONSENT_KEY, choice);
      } catch {
        // ignore storage failures
      }
      if (choice === 'accepted') {
        initGA4IfConsented();
      } else {
        clearAnalyticsTracking();
      }
      window.dispatchEvent(new CustomEvent('df:cookie-consent-changed', { detail: { choice } }));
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

      {/* Support / Institutional Inquiry Modal */}
      <ContactSupportModal
        isOpen={contactModalOpen}
        initialTopic={contactTopic}
        currentPath={location.pathname}
        onClose={() => setContactModalOpen(false)}
      />

      {/* 4 & 20. Floating Back-to-Top + Contact Support Dock */}
      {!hideFloatingChrome && (
        <div className="df-floating-dock" ref={dockRef}>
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
                  <span className="df-contact-email-text">support@debateforge.tech</span>
                  <CopyButton text="support@debateforge.tech" label="Copy" />
                </div>
                <button
                  type="button"
                  className="df-contact-row"
                  onClick={() => openContactModal('support')}
                  data-testid="contact-email-support-btn"
                >
                  <span>✉️ Email Support Team</span>
                  <span>→</span>
                </button>
                <Link
                  to="/feedback"
                  className="df-contact-row"
                  onClick={() => setContactOpen(false)}
                  data-testid="contact-feedback-link"
                >
                  <span>💬 Send Feedback or Bug Report</span>
                  <span>→</span>
                </Link>
                <Link
                  to="/pricing#institution"
                  className="df-contact-row"
                  onClick={() => setContactOpen(false)}
                  data-testid="contact-institution-link"
                >
                  <span>🏫 Campus &amp; Institutional Plans</span>
                  <span>→</span>
                </Link>
                <Link
                  to="/contact"
                  className="df-contact-row"
                  onClick={() => setContactOpen(false)}
                  data-testid="contact-page-link"
                >
                  <span>📋 Grievance &amp; Contact Info</span>
                  <span>→</span>
                </Link>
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

      {/* 2. Consent-enforced Cookie Banner (re-openable from /cookie-policy) */}
      {!hideFloatingChrome && (!cookieConsent || cookieSettingsOpen) && (
        <aside
          className="df-cookie-banner"
          role="region"
          aria-label="Cookie notice"
          data-testid="cookie-banner"
        >
          <div>
            We use essential session cookies for login and ask permission before enabling optional analytics (GA4 / Vercel).{' '}
            <Link to="/cookie-policy" style={{ color: 'var(--accent-user, #00ff87)', textDecoration: 'underline' }}>
              Cookie Policy
            </Link>{' '}
            ·{' '}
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
