import React from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/SEOHead';
import { StickySubNav } from '../components/SiteChrome';
import { BUSINESS_INFO, LEGAL_LAST_UPDATED } from '../data/legalInfo';
import '../styles/theme.css';
import '../styles/legal.css';

export default function PrivacyPolicyPage() {
  return (
    <div className="legal-page">
      <SEOHead
        title="Privacy Policy"
        description="DebateForge Privacy Policy & India DPDP Act 2023 Notice — how we minimize, protect, and process personal data."
        path="/privacy"
      />
      <StickySubNav
        backTo="/"
        backLabel="← Home"
        onOpenSearch={() => window.dispatchEvent(new CustomEvent('df:open-search'))}
      />
      <div className="legal-container">
        <h1 className="legal-title">Privacy Policy (DPDP Act Notice)</h1>
        <div className="legal-updated">Last updated: {LEGAL_LAST_UPDATED}</div>

        <div className="legal-section">
          <h2>1. Data Fiduciary &amp; Scope</h2>
          <p>
            {BUSINESS_INFO.legalEntity}, operating in {BUSINESS_INFO.operatingLocation} (“DebateForge”, “we”, “us”),
            acts as the Data Fiduciary under India’s Digital Personal Data Protection (DPDP) Act, 2023 for
            personal data collected on{' '}
            <a href={BUSINESS_INFO.websiteUrl} className="legal-link">{BUSINESS_INFO.websiteUrl}</a>.
          </p>
        </div>

        <div className="legal-section">
          <h2>2. Necessary Personal Data We Collect (Data Minimization)</h2>
          <p>We collect only the minimum personal data strictly needed to run your debate account and requests:</p>
          <ul>
            <li>
              <strong>Account Credentials:</strong> Username, email address, bcrypt-hashed password, and consent
              audit timestamp (`consentAcceptedAt`, `consentVersion`).
            </li>
            <li>
              <strong>Optional Profile Details:</strong> Short bio and uploaded profile picture (you can edit or
              remove both anytime in your Profile).
            </li>
            <li>
              <strong>Debate &amp; Learning Data:</strong> Spoken audio submitted strictly while your mic is active
              for transcription, argument text, fallacy counts, scores, and ELO rating.
            </li>
            <li>
              <strong>Support, Billing &amp; Feedback:</strong> Razorpay Order/Payment IDs (we never receive or store
              card numbers, CVVs, or UPI PINs), support inquiry messages, and optional product reviews.
            </li>
          </ul>
        </div>

        <div className="legal-section">
          <h2>3. Purposes of Processing</h2>
          <ul>
            <li>Creating, authenticating, and securing your DebateForge account (including OTP verification).</li>
            <li>Delivering AI debate responses, speech transcription, translation, scoring, and rankings.</li>
            <li>Activating prepaid passes via Razorpay and responding to billing/support or grievance inquiries.</li>
            <li>Aggregate usage analytics strictly only when you grant optional cookie consent.</li>
          </ul>
        </div>

        <div className="legal-section">
          <h2>4. Cookies &amp; Optional Analytics</h2>
          <p>
            DebateForge uses an HTTP-only <code>token</code> cookie for login sessions and strictly necessary
            local preferences (theme &amp; consent preference). Non-essential analytics (Google Analytics 4,
            Vercel Analytics, and UTM attribution storage) are <strong>blocked by default</strong> until you
            click <strong>Accept Cookies</strong>. Full details live in our{' '}
            <Link to="/cookie-policy" className="legal-link">Cookie &amp; Storage Policy</Link>.
          </p>
        </div>

        <div className="legal-section">
          <h2>5. Third-Party Data Processors</h2>
          <p>To operate real-time debates, payments, and security, we engage these specific processors:</p>
          <ul>
            <li><strong>Razorpay:</strong> PCI-DSS compliant payment processing (UPI, Cards, Net Banking, Wallets).</li>
            <li><strong>Sarvam AI, Groq &amp; OpenAI:</strong> Real-time speech transcription, translation, and AI debate generation during active sessions.</li>
            <li><strong>Cloudflare Turnstile:</strong> Bot and abuse prevention on authentication forms.</li>
            <li><strong>Vercel &amp; Google Analytics 4:</strong> Web hosting and consent-gated aggregate usage metrics.</li>
            <li><strong>Transactional Email Service (SMTP / Resend):</strong> Delivering verification OTPs, password resets, and support replies.</li>
          </ul>
        </div>

        <div className="legal-section">
          <h2>6. Security &amp; Data Retention</h2>
          <p>
            Passwords are salted and hashed with bcrypt; OTPs (10-minute expiry) and password reset tokens (1-hour
            expiry) are stored hashed. Personal data is retained while your account stays active. When you erase your
            account from <Link to="/profile" className="legal-link">Profile → Data &amp; Privacy</Link>, personal
            account, debates, feedback, and support records are deleted, while minimal non-PII transaction ledger
            IDs may remain anonymized solely for statutory tax/audit compliance under Indian law.
          </p>
        </div>

        <div className="legal-section">
          <h2>7. Your Rights Under India DPDP Act 2023</h2>
          <p>As a Data Principal, you have the right to:</p>
          <ul>
            <li><strong>Access &amp; Export Data:</strong> Download a JSON copy anytime from your Profile (`Export My Data`).</li>
            <li><strong>Correct &amp; Update:</strong> Edit your profile bio/avatar or update feedback from your dashboard.</li>
            <li><strong>Withdraw Consent &amp; Erase Data:</strong> Withdraw cookie consent via Cookie Preferences or permanently delete your account from Profile (`Delete Account &amp; Data`).</li>
            <li><strong>Grievance Redressal &amp; Nomination:</strong> Contact our Grievance Officer below (and nominate a representative in case of incapacity/death under Section 14 DPDP Act), or escalate unresolved grievances to the Data Protection Board of India.</li>
          </ul>
        </div>

        <div className="legal-section">
          <h2>8. Children’s Privacy</h2>
          <p>
            Users under 18 years of age may only use DebateForge with verifiable parent or legal guardian consent
            per Section 9 of the DPDP Act, 2023. We do not conduct behavioral monitoring or targeted advertising.
          </p>
        </div>

        <div className="legal-contact">
          <h2>Grievance Officer &amp; Privacy Contact</h2>
          <p>
            <strong>Entity:</strong> {BUSINESS_INFO.legalEntity} ({BUSINESS_INFO.operatingLocation})
            <br />
            <strong>Grievance Officer:</strong> {BUSINESS_INFO.grievanceOfficer.name} — {BUSINESS_INFO.grievanceOfficer.designation}
            <br />
            <strong>Grievance Email:</strong>{' '}
            <a href={`mailto:${BUSINESS_INFO.grievanceOfficer.email}`} className="legal-link">
              {BUSINESS_INFO.grievanceOfficer.email}
            </a>{' '}
            | <strong>Privacy Email:</strong>{' '}
            <a href={`mailto:${BUSINESS_INFO.privacyEmail}`} className="legal-link">
              {BUSINESS_INFO.privacyEmail}
            </a>
            <br />
            <strong>Response Timeline:</strong> Acknowledge {BUSINESS_INFO.grievanceOfficer.acknowledgementSla}; Resolve{' '}
            {BUSINESS_INFO.grievanceOfficer.resolutionSla}. You may also submit a formal request via our{' '}
            <Link to="/contact" className="legal-link">Contact &amp; Grievance page</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
