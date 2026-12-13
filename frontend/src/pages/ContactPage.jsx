import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SEOHead from '../components/SEOHead';
import CopyButton from '../components/CopyButton';
import { StickySubNav } from '../components/SiteChrome';
import { BUSINESS_INFO } from '../data/legalInfo';
import '../styles/theme.css';
import '../styles/legal.css';

const API_BASE = process.env.REACT_APP_API_URL || '';

const TOPICS = [
  { value: 'support', label: 'General Support' },
  { value: 'billing', label: 'Billing & Refund / Pass Issue' },
  { value: 'grievance', label: 'DPDP Privacy / Grievance Officer' },
  { value: 'bug_report', label: 'Bug Report' },
  { value: 'institution', label: 'College / Institutional Plans' },
];

export default function ContactPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [topic, setTopic] = useState('support');
  const [name, setName] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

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
      setError('Please enter at least 10 characters.');
      return;
    }
    if (!consentAccepted) {
      setError('Please confirm consent under our Privacy Policy before submitting.');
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
          subject: subject.trim() || undefined,
          message: message.trim(),
          pageUrl: '/contact',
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
      const okMsg = res.data?.message || 'Your message has been received. We will reply shortly.';
      setSuccess(okMsg);
      setSubject('');
      setMessage('');
      toast.success('Support message received.');
    } catch (err) {
      const errMsg = err.response?.data?.error || 'Could not send message right now. Please email us directly.';
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="legal-page">
      <SEOHead
        title="Contact & Grievance Officer"
        description="Contact DebateForge support, billing, institutional sales, or our DPDP Act / IT Rules Grievance Officer."
        path="/contact"
      />
      <StickySubNav
        backTo={user ? '/lobby' : '/'}
        backLabel="← Back"
        onOpenSearch={() => window.dispatchEvent(new CustomEvent('df:open-search'))}
      />

      <div className="legal-container">
        <h1 className="legal-title">Contact &amp; Grievance Redressal</h1>
        <p className="legal-updated">
          Reach our support team, billing desk, or DPDP Act / IT Rules Grievance Officer directly.
        </p>

        <div className="legal-info-grid">
          <div className="legal-contact">
            <h2>Business &amp; Support Details</h2>
            <p>
              <strong>Legal Entity:</strong> {BUSINESS_INFO.legalEntity}
              <br />
              <strong>Jurisdiction:</strong> {BUSINESS_INFO.operatingLocation}
              <br />
              <strong>Support &amp; Billing:</strong>{' '}
              <a href={`mailto:${BUSINESS_INFO.supportEmail}`} className="legal-link">
                {BUSINESS_INFO.supportEmail}
              </a>{' '}
              <CopyButton text={BUSINESS_INFO.supportEmail} label="Copy" />
              <br />
              <strong>Campus &amp; Sales:</strong>{' '}
              <a href={`mailto:${BUSINESS_INFO.salesEmail}`} className="legal-link">
                {BUSINESS_INFO.salesEmail}
              </a>
            </p>
          </div>

          <div className="legal-contact">
            <h2>Grievance Officer (DPDP Act 2023 &amp; IT Rules 2021)</h2>
            <p>
              <strong>Name:</strong> {BUSINESS_INFO.grievanceOfficer.name}
              <br />
              <strong>Role:</strong> {BUSINESS_INFO.grievanceOfficer.designation}
              <br />
              <strong>Email:</strong>{' '}
              <a href={`mailto:${BUSINESS_INFO.grievanceOfficer.email}`} className="legal-link">
                {BUSINESS_INFO.grievanceOfficer.email}
              </a>{' '}
              <CopyButton text={BUSINESS_INFO.grievanceOfficer.email} label="Copy" />
              <br />
              <strong>Privacy Email:</strong>{' '}
              <a href={`mailto:${BUSINESS_INFO.grievanceOfficer.alternateEmail}`} className="legal-link">
                {BUSINESS_INFO.grievanceOfficer.alternateEmail}
              </a>
              <br />
              <strong>SLA:</strong> Acknowledge {BUSINESS_INFO.grievanceOfficer.acknowledgementSla}; Resolve{' '}
              {BUSINESS_INFO.grievanceOfficer.resolutionSla}.
            </p>
          </div>
        </div>

        <div className="legal-contact" style={{ marginTop: 24 }}>
          <h2>Send a Message</h2>
          {error && (
            <div className="df-form-alert df-form-alert--error" role="alert" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}
          {success && (
            <div className="df-form-alert df-form-alert--success" role="status" style={{ marginTop: 12 }}>
              {success}
            </div>
          )}

          <form onSubmit={handleSubmit} className="df-contact-form" style={{ marginTop: 14 }}>
            <label className="df-contact-field" htmlFor="contact-topic">
              <span>Inquiry Topic</span>
              <select
                id="contact-topic"
                className="df-contact-input"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              >
                {TOPICS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </label>

            <label className="df-contact-field" htmlFor="contact-name">
              <span>Your Name (optional)</span>
              <input
                id="contact-name"
                type="text"
                className="df-contact-input"
                placeholder="Your name or college"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
              />
            </label>

            <label className="df-contact-field" htmlFor="contact-email">
              <span>Email Address</span>
              <input
                id="contact-email"
                type="email"
                className="df-contact-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={200}
                required
              />
            </label>

            <label className="df-contact-field" htmlFor="contact-subject">
              <span>Subject (optional)</span>
              <input
                id="contact-subject"
                type="text"
                className="df-contact-input"
                placeholder="Brief summary of your inquiry"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={200}
              />
            </label>

            <label className="df-contact-field" htmlFor="contact-message">
              <span>Message</span>
              <textarea
                id="contact-message"
                className="df-contact-textarea"
                rows={4}
                placeholder="Describe your question, billing reference ID, or privacy request..."
                value={message}
                onChange={(e) => setMessage(e.target.value.slice(0, 2000))}
                maxLength={2000}
                required
              />
            </label>

            <label className="df-consent-label" htmlFor="contact-page-consent">
              <input
                id="contact-page-consent"
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                required
              />
              <span>
                I consent to DebateForge processing my contact details to respond to this inquiry in
                accordance with the <Link to="/privacy" className="legal-link">Privacy Policy</Link>.
              </span>
            </label>

            <button
              type="submit"
              className="df-contact-submit"
              disabled={sending}
              data-testid="contact-page-submit"
            >
              {sending ? 'Sending...' : 'Submit Inquiry →'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
