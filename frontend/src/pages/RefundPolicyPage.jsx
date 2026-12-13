import React from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/SEOHead';
import { StickySubNav } from '../components/SiteChrome';
import { BUSINESS_INFO, LEGAL_LAST_UPDATED } from '../data/legalInfo';
import '../styles/theme.css';
import '../styles/legal.css';

export default function RefundPolicyPage() {
  return (
    <div className="legal-page">
      <SEOHead
        title="Refund & Cancellation Policy"
        description="DebateForge Refund & Cancellation Policy for prepaid 24-Hour Passes, Pro, and Institution plans processed via Razorpay."
        path="/refund-policy"
      />
      <StickySubNav
        backTo="/pricing"
        backLabel="← Back to Pricing"
        onOpenSearch={() => window.dispatchEvent(new CustomEvent('df:open-search'))}
      />

      <div className="legal-container">
        <h1 className="legal-title">Refund &amp; Cancellation Policy</h1>
        <div className="legal-updated">Last updated: {LEGAL_LAST_UPDATED}</div>

        <div className="legal-section">
          <h2>1. Nature of Paid Plans (Prepaid Access)</h2>
          <p>
            DebateForge provides instant digital access to AI debate rounds, scoring, and analytics
            upon payment confirmation through Razorpay (UPI, Credit/Debit Cards, Net Banking, and Wallets).
            All consumer passes listed on our <Link to="/pricing" className="legal-link">Pricing page</Link> — including
            the <strong>24-Hour Pass (₹49)</strong>, <strong>Pro (₹999/month or ₹7,999/year)</strong>, and{' '}
            <strong>Institution (₹24,999/month or ₹1,99,999/year)</strong> — are <strong>one-time prepaid passes</strong>{' '}
            with no automatic recurring debit or hidden charges.
          </p>
        </div>

        <div className="legal-section">
          <h2>2. Non-Refundable Once Used</h2>
          <p>
            Because digital compute, real-time speech processing, and AI evaluation credits are provisioned
            immediately upon activation, <strong>payments are non-refundable once any paid debate session or
            paid-tier feature has started during the active pass period</strong>.
          </p>
        </div>

        <div className="legal-section">
          <h2>3. Eligible Refunds (Failed, Duplicate, or Unfulfilled Charges)</h2>
          <p>You are eligible for a full reversal/refund under any of the following cases:</p>
          <ul>
            <li>
              <strong>Amount debited but pass not activated:</strong> Money was deducted from your bank/UPI
              account due to a network timeout and access was not provisioned automatically.
            </li>
            <li>
              <strong>Duplicate transaction:</strong> You were accidentally charged more than once for the
              same single order.
            </li>
            <li>
              <strong>Verified technical failure:</strong> Payment succeeded on Razorpay but our platform failed
              to deliver service entitlement and support could not resolve it promptly.
            </li>
          </ul>
          <p>
            Approved refunds are processed back to your original payment source (UPI, Card, or Bank Account)
            within <strong>5–7 business days</strong> through Razorpay, subject to banking settlement timelines.
          </p>
        </div>

        <div className="legal-section">
          <h2>4. Cancellations &amp; Downgrades</h2>
          <p>
            Since individual DebateForge passes are prepaid and do not auto-renew, you do not need to worry
            about surprise recurring charges. Your paid access remains active until the displayed{' '}
            <code>currentPeriodEnd</code> date/time and expires automatically back to the Free tier (5 debates/month).
          </p>
          <p>
            If you have a custom <strong>Enterprise</strong> agreement or invoiced billing cycle, cancellation
            terms follow your signed order schedule or written notice to{' '}
            <a href={`mailto:${BUSINESS_INFO.supportEmail}`} className="legal-link">
              {BUSINESS_INFO.supportEmail}
            </a>.
          </p>
        </div>

        <div className="legal-section">
          <h2>5. How to Request a Refund or Dispute</h2>
          <p>
            To report a failed or duplicate charge, email{' '}
            <a href={`mailto:${BUSINESS_INFO.supportEmail}`} className="legal-link">
              {BUSINESS_INFO.supportEmail}
            </a>{' '}
            or submit a ticket via our <Link to="/contact" className="legal-link">Contact &amp; Grievance page</Link>{' '}
            with your account email, Razorpay Payment/Order ID, and transaction timestamp.
          </p>
        </div>

        <div className="legal-contact">
          <h2>Billing Support &amp; Grievance Redressal</h2>
          <p>
            <strong>Entity:</strong> {BUSINESS_INFO.legalEntity} ({BUSINESS_INFO.operatingLocation})
            <br />
            <strong>Support:</strong>{' '}
            <a href={`mailto:${BUSINESS_INFO.supportEmail}`} className="legal-link">
              {BUSINESS_INFO.supportEmail}
            </a>
            <br />
            <strong>Grievance Officer:</strong> {BUSINESS_INFO.grievanceOfficer.name} —{' '}
            <a href={`mailto:${BUSINESS_INFO.grievanceOfficer.email}`} className="legal-link">
              {BUSINESS_INFO.grievanceOfficer.email}
            </a>{' '}
            (Acknowledge: {BUSINESS_INFO.grievanceOfficer.acknowledgementSla}; Resolve: {BUSINESS_INFO.grievanceOfficer.resolutionSla})
          </p>
        </div>
      </div>
    </div>
  );
}
