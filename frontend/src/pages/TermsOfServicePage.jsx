import React from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/SEOHead';
import { StickySubNav } from '../components/SiteChrome';
import { BUSINESS_INFO, LEGAL_LAST_UPDATED } from '../data/legalInfo';
import '../styles/theme.css';
import '../styles/legal.css';

export default function TermsOfServicePage() {
  return (
    <div className="legal-page">
      <SEOHead
        title="Terms of Service"
        description="DebateForge Terms of Service — account eligibility, prepaid Razorpay plans, acceptable use, and India governing law."
        path="/terms"
      />
      <StickySubNav
        backTo="/"
        backLabel="← Home"
        onOpenSearch={() => window.dispatchEvent(new CustomEvent('df:open-search'))}
      />
      <div className="legal-container">
        <h1 className="legal-title">Terms of Service</h1>
        <div className="legal-updated">Last updated: {LEGAL_LAST_UPDATED}</div>

        <div className="legal-section">
          <h2>1. Acceptance &amp; Eligibility</h2>
          <p>
            By accessing or creating an account on {BUSINESS_INFO.brandName} (operated by{' '}
            {BUSINESS_INFO.legalEntity}, {BUSINESS_INFO.operatingLocation}), you agree to these Terms of Service,
            our <Link to="/privacy" className="legal-link">Privacy Policy</Link>,{' '}
            <Link to="/cookie-policy" className="legal-link">Cookie Policy</Link>, and{' '}
            <Link to="/refund-policy" className="legal-link">Refund &amp; Cancellation Policy</Link>. Users under 18
            must use the platform only under verifiable parent or legal guardian supervision.
          </p>
        </div>

        <div className="legal-section">
          <h2>2. Description of Service &amp; AI Disclaimer</h2>
          <p>
            DebateForge offers AI-assisted debate practice, Campus Placement Group Discussion rooms, logical
            fallacy detection, and educational scorecards. AI responses, evaluations, and hiring readiness
            feedback are simulation tools for skill practice only and do not constitute official placement
            guarantees, legal advice, or academic grading.
          </p>
        </div>

        <div className="legal-section">
          <h2>3. User Accounts &amp; Security</h2>
          <ul>
            <li>Maintain the confidentiality of your password and session credentials.</li>
            <li>Provide accurate, current email details and prompt notice of unauthorized account access.</li>
            <li>You may export or permanently delete your account data anytime under Profile settings.</li>
          </ul>
        </div>

        <div className="legal-section">
          <h2>4. Paid Plans, Prepaid Billing &amp; Refunds</h2>
          <p>
            Paid consumer passes (24-Hour Pass, Pro Monthly/Yearly, Institution Monthly/Yearly) are billed
            transparently in INR via Razorpay as one-time prepaid passes with no hidden fees or automatic
            recurring mandates. Refunds and duplicate/failed transaction reversals are governed strictly by our{' '}
            <Link to="/refund-policy" className="legal-link">Refund &amp; Cancellation Policy</Link>.
          </p>
        </div>

        <div className="legal-section">
          <h2>5. Acceptable Conduct</h2>
          <p>When using DebateForge, you agree not to:</p>
          <ul>
            <li>Use the service for unlawful, defamatory, hateful, or harassing conduct.</li>
            <li>Scrape, reverse-engineer, overload, or bypass authentication and anti-bot controls.</li>
            <li>Create multiple accounts to artificially manipulate Elo rankings or monthly free quotas.</li>
            <li>Submit fabricated, spam, or misleading product reviews.</li>
          </ul>
        </div>

        <div className="legal-section">
          <h2>6. Intellectual Property &amp; User Content</h2>
          <p>
            All DebateForge software, UI, branding, product walkthrough media, and custom visual assets remain the
            exclusive property of {BUSINESS_INFO.legalEntity} and may not be reproduced or redistributed without
            written permission. You retain ownership of your original debate arguments while granting us the
            narrow license needed to process, score, and display them inside your sessions.
          </p>
        </div>

        <div className="legal-section">
          <h2>7. Limitation of Liability</h2>
          <p>
            To the fullest extent permitted by applicable Indian law, DebateForge is provided on an “as is” and
            “as available” basis. Nothing in these terms limits statutory consumer rights or data protection
            remedies available to you under Indian law.
          </p>
        </div>

        <div className="legal-section">
          <h2>8. Governing Law &amp; Grievance Redressal</h2>
          <p>
            These Terms are governed by the laws of India, including the Information Technology Act, 2000, the
            Digital Personal Data Protection Act, 2023, and the Consumer Protection Act, 2019.
          </p>
        </div>

        <div className="legal-contact">
          <h2>Legal, Support &amp; Grievance Contact</h2>
          <p>
            <strong>Legal Inquiries:</strong>{' '}
            <a href={`mailto:${BUSINESS_INFO.legalEmail}`} className="legal-link">
              {BUSINESS_INFO.legalEmail}
            </a>{' '}
            | <strong>Support:</strong>{' '}
            <a href={`mailto:${BUSINESS_INFO.supportEmail}`} className="legal-link">
              {BUSINESS_INFO.supportEmail}
            </a>
            <br />
            <strong>Grievance Officer:</strong> {BUSINESS_INFO.grievanceOfficer.name} —{' '}
            <a href={`mailto:${BUSINESS_INFO.grievanceOfficer.email}`} className="legal-link">
              {BUSINESS_INFO.grievanceOfficer.email}
            </a>{' '}
            ({BUSINESS_INFO.grievanceOfficer.resolutionSla}). See our{' '}
            <Link to="/contact" className="legal-link">Contact &amp; Grievance page</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
