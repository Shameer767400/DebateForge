/**
 * @fileoverview PricingPage — DebateForge SaaS Pricing
 *
 * 4-tier pricing (INR):
 *   Free (₹0) → Pro (₹999/mo) → Institution (₹24,999/mo) → Enterprise (Custom)
 *
 * Integrates with Razorpay Checkout via /api/billing/create-order & /api/billing/verify-payment
 * Supports UPI, Credit/Debit Cards, Net Banking, and Wallets.
 *
 * @module pages/PricingPage
 */

import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useApi } from '../hooks/useApi';
import SEOHead from '../components/SEOHead';
import { StickySubNav } from '../components/SiteChrome';
import { trackEvent } from '../utils/analytics';
import { sanitizeRedirectPath } from '../utils/url';
import { LEGAL_LAST_UPDATED } from '../data/legalInfo';
import '../styles/theme.css';
import '../styles/pricing.css';

const API_BASE = process.env.REACT_APP_API_URL || '';

const PLANS = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Get started, no card needed',
    monthlyPrice: 0,
    yearlyPrice: 0,
    color: 'var(--text-secondary)',
    accent: 'rgba(255,255,255,0.15)',
    cta: 'Start Free',
    ctaAction: 'register',
    features: [
      { text: '5 AI debates per month', included: true },
      { text: 'Basic scoring (logic, evidence, clarity)', included: true },
      { text: 'Leaderboard access', included: true },
      { text: 'Fallacy detection', included: true },
      { text: 'Unlimited debates', included: false },
      { text: 'English & Telugu voice debates', included: true },
      { text: 'All 10+ Indian languages voice synthesis', included: false },
      { text: 'PDF report cards', included: false },
      { text: 'Score history & analytics', included: false },
      { text: 'Institution dashboard', included: false },
    ],
  },
  {
    id: 'day_pass',
    name: '24-Hour Pass',
    tagline: 'Instant sprint for placements, MUN & tournaments',
    monthlyPrice: 49,
    yearlyPrice: 49,
    isDayPass: true,
    color: '#ffaa00',
    accent: 'rgba(255, 170, 0, 0.12)',
    badge: 'Quick Practice',
    cta: 'Get 24h Pass (₹49)',
    ctaAction: 'checkout',
    features: [
      { text: '24 hours unlimited AI debates', included: true },
      { text: 'All debate formats (Oxford, GD, LD)', included: true },
      { text: 'Real-time fallacy detection & scoring', included: true },
      { text: 'Full PDF report cards', included: true },
      { text: 'Custom AI opponent personas', included: true },
      { text: 'Instant activation via UPI & Cards', included: true },
      { text: 'One-time charge (no recurring commitment)', included: true },
      { text: 'Long-term analytics history', included: false },
      { text: 'Institution dashboard', included: false },
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For serious individual debaters',
    monthlyPrice: 999,
    yearlyPrice: 7999,
    color: '#00ff87',
    accent: 'rgba(0, 255, 135, 0.12)',
    badge: 'Most Popular',
    cta: 'Upgrade to Pro',
    ctaAction: 'checkout',
    features: [
      { text: 'Unlimited AI debates', included: true },
      { text: 'All debate formats (Oxford, LD, Parliamentary)', included: true },
      { text: 'Priority AI & voice synthesis', included: true },
      { text: 'Full PDF report cards', included: true },
      { text: 'Score history & trend analytics', included: true },
      { text: 'Priority AI queue', included: true },
      { text: 'All 10 Indian languages', included: true },
      { text: 'Custom AI personas', included: true },
      { text: 'Institution dashboard', included: false },
    ],
  },
  {
    id: 'institution',
    name: 'Institution',
    tagline: 'For schools, coaching institutes & clubs',
    monthlyPrice: 24999,
    yearlyPrice: 199999,
    color: '#00aaff',
    accent: 'rgba(0, 170, 255, 0.12)',
    cta: 'Get Institution Plan',
    ctaAction: 'checkout',
    features: [
      { text: 'Everything in Pro (up to 50 seats)', included: true },
      { text: 'Organization admin dashboard', included: true },
      { text: 'Student progress reports', included: true },
      { text: 'Custom topic libraries', included: true },
      { text: 'Tournament mode (student vs student)', included: true },
      { text: 'Bulk user management', included: true },
      { text: 'CSV export for reports', included: true },
      { text: 'Priority email support', included: true },
      { text: 'SSO (Google Workspace / Azure AD)', included: false },
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'For universities, law firms & corporates',
    monthlyPrice: null,
    yearlyPrice: null,
    color: '#ffcc00',
    accent: 'rgba(255, 204, 0, 0.10)',
    cta: 'Contact Sales',
    ctaAction: 'contact',
    features: [
      { text: 'Everything in Institution (unlimited seats)', included: true },
      { text: 'SSO (SAML, Google, Microsoft)', included: true },
      { text: 'LMS integration (Moodle, Canvas, Blackboard)', included: true },
      { text: 'White-label option', included: true },
      { text: 'Custom AI debate personas', included: true },
      { text: 'Dedicated account manager', included: true },
      { text: 'Custom SLA terms', included: true },
      { text: 'On-premise deployment option', included: true },
      { text: 'Custom analytics & reporting API', included: true },
    ],
  },
];

const FAQ = [
  {
    q: 'How does the 24-Hour Day Pass work?',
    a: 'The 24-Hour Pass (₹49) gives you full, unrestricted Pro access for exactly 24 hours from the moment of payment. It does not renew automatically and requires no subscription commitment — perfect for preparing for an upcoming placement GD, tournament, or job interview.',
  },
  {
    q: 'Can I switch plans anytime?',
    a: 'Yes. Upgrades take effect immediately. Downgrades take effect at the end of your current active billing cycle.',
  },
  {
    q: 'What counts as a "debate" on the free tier?',
    a: 'Each debate session — regardless of length or number of rounds — counts as one debate. The free tier gives you 5 per month to try all core features.',
  },
  {
    q: 'How does Institution billing work?',
    a: 'You pay one flat fee for up to 50 seats. Users within your organization share that quota. Additional seats are available upon request.',
  },
  {
    q: 'Do you offer discounts for students?',
    a: 'Yes — verified students get special discounts with a valid student ID or educational email. Contact us at support@debateforge.tech.',
  },
  {
    q: 'What payment methods do you accept?',
    a: 'We accept UPI (Google Pay, PhonePe, Paytm, BHIM), all major Credit & Debit cards (Visa, Mastercard, RuPay), Net Banking across 50+ banks, and Wallets via Razorpay.',
  },
  {
    q: 'Is payment secure?',
    a: 'Yes. All payments are encrypted and processed securely by Razorpay, a PCI-DSS Level 1 compliant payment gateway. DebateForge never stores your card or banking credentials.',
  },
];

/**
 * Detect if the page is opened inside a social media in-app WebView
 * (Instagram, Facebook, WhatsApp, Twitter/X, LinkedIn)
 */
function detectInAppBrowser() {
  if (typeof navigator === 'undefined') return { isInApp: false, isAndroid: false, isIOS: false };
  const ua = (navigator.userAgent || navigator.vendor || window.opera || '').toLowerCase();
  const isInApp = /instagram|fban|fbav|twitter|linkedinapp|whatsapp|snapchat|line\//i.test(ua);
  const isAndroid = /android/i.test(ua);
  const isIOS = /iphone|ipad|ipod/i.test(ua);
  return { isInApp, isAndroid, isIOS };
}

/**
 * Dynamically load Razorpay Checkout script if not already on window
 */
function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.error('[Razorpay] Failed to load checkout script');
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

/**
 * Verifies a completed Razorpay payment on the server, retrying once on transient
 * network/5xx errors (e.g. mobile UPI app-switching) and checking webhook status fallback.
 */
async function verifyPaymentWithRecovery(apiClient, payload) {
  try {
    const verifyRes = await apiClient.post('/api/billing/verify-payment', payload);
    if (verifyRes.data?.success) {
      return { verified: true, via: 'direct' };
    }
    return {
      verified: false,
      error: verifyRes.data?.error || 'Payment verification failed',
    };
  } catch (err) {
    const status = err?.response?.status;
    if (status && status >= 400 && status < 500) {
      return {
        verified: false,
        error: err.response?.data?.error || 'Payment verification failed. Please contact support.',
      };
    }

    await new Promise((r) => setTimeout(r, 1500));
    try {
      const retryRes = await apiClient.post('/api/billing/verify-payment', payload);
      if (retryRes.data?.success) {
        return { verified: true, via: 'retry' };
      }
    } catch {
      // Fall through to webhook subscription check
    }

    try {
      const subRes = await apiClient.get('/api/billing/subscription');
      if (subRes.data?.isPaid) {
        return { verified: true, via: 'webhook' };
      }
    } catch {
      // Ignore fallback subscription check failure
    }

    return {
      verified: false,
      error:
        err.response?.data?.error ||
        'Payment verification timed out. If money was debited, your pass activates automatically within minutes.',
    };
  }
}

function formatSubscriptionTitle(sub) {
  if (!sub?.isPaid) return '';
  if (sub.plan === 'pro' && sub.billingCycle === 'daily') return '24-Hour Pro Pass';
  if (sub.plan === 'institution') return 'Institution';
  if (sub.plan === 'enterprise') return 'Enterprise';
  return 'Pro';
}

export default function PricingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refreshSession } = useAuth();
  const toast = useToast();
  const api = useApi();
  const apiRef = useRef(api);
  apiRef.current = api;

  const [billing, setBilling] = useState('monthly'); // 'monthly' | 'yearly'
  const [loading, setLoading] = useState(null);       // plan id currently processing
  const [openFaq, setOpenFaq] = useState(null);
  const [remotePricing, setRemotePricing] = useState(null);
  const [currentSub, setCurrentSub] = useState(null);
  const [inAppInfo] = useState(() => detectInAppBrowser());
  const [dismissInAppNotice, setDismissInAppNotice] = useState(false);

  useEffect(() => {
    let active = true;
    axios
      .get('/api/billing/config', { baseURL: API_BASE })
      .then((res) => {
        if (active && res.data?.pricing) {
          setRemotePricing(res.data.pricing);
        }
      })
      .catch(() => { /* keep static fallback prices */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user) {
      setCurrentSub(null);
      return undefined;
    }
    let active = true;
    apiRef.current
      .get('/api/billing/subscription')
      .then((res) => {
        if (active) setCurrentSub(res.data);
      })
      .catch(() => { /* non-critical subscription status check */ });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!location.hash || typeof document === 'undefined') return undefined;
    const targetId = location.hash.slice(1);
    const timer = setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => clearTimeout(timer);
  }, [location.hash]);

  const handleOpenExternal = () => {
    if (typeof window === 'undefined') return;
    const currentUrl = window.location.href;
    if (inAppInfo.isAndroid) {
      const cleanUrl = currentUrl.replace(/^https?:\/\//, '');
      window.location.href = `intent://${cleanUrl}#Intent;scheme=https;package=com.android.chrome;end`;
    } else {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(currentUrl);
        toast.info('Link copied! Open Safari and paste to pay with Google Pay or PhonePe.');
      } else {
        toast.info('Tap ··· at the top right and select "Open in Safari" to pay with UPI.');
      }
    }
  };

  const handleCTA = async (plan) => {
    if (plan.ctaAction === 'register') {
      navigate(user ? '/lobby' : '/register');
      return;
    }

    if (plan.ctaAction === 'contact') {
      window.dispatchEvent(new CustomEvent('df:open-contact', { detail: { topic: 'institution' } }));
      return;
    }

    if (plan.ctaAction === 'checkout') {
      if (!user) {
        toast.info('Please sign in or create an account to upgrade your plan.');
        navigate('/login', { state: { from: '/pricing' } });
        return;
      }

      try {
        setLoading(plan.id);

        // 1. Ensure Razorpay SDK script is loaded
        const isLoaded = await loadRazorpayScript();
        if (!isLoaded) {
          toast.error('Unable to load payment gateway. Please check your internet connection.');
          setLoading(null);
          return;
        }

        const effectivePlanId = plan.isDayPass ? 'pro' : plan.id;
        const effectiveBillingCycle = plan.isDayPass ? 'daily' : billing;

        // 2. Create Razorpay order on backend
        const { data: orderData } = await api.post('/api/billing/create-order', {
          planId: effectivePlanId,
          billingCycle: effectiveBillingCycle,
        });

        if (!orderData?.orderId || !orderData?.keyId) {
          throw new Error('Invalid order response from payment service');
        }

        const valueInInr = (Number(orderData.amount) || 0) / 100;
        trackEvent('begin_checkout', {
          currency: orderData.currency || 'INR',
          value: valueInInr,
          items: [
            {
              item_id: `${effectivePlanId}_${effectiveBillingCycle}`,
              item_name: plan.name,
              price: valueInInr,
              quantity: 1,
            },
          ],
        });

        // 3. Configure Razorpay modal options
        const options = {
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency || 'INR',
          name: 'DebateForge',
          description: orderData.description || (plan.isDayPass ? '24-Hour Pro Pass' : `${plan.name} (${billing}) Subscription`),
          order_id: orderData.orderId,
          prefill: {
            name: orderData.prefill?.name || user.username || '',
            email: orderData.prefill?.email || user.email || '',
            contact: orderData.prefill?.contact || user.phone || user.contact || '',
          },
          theme: {
            color: plan.color || '#00ff87',
          },
          modal: {
            ondismiss: () => {
              toast.info('Payment window closed.');
              setLoading(null);
            },
          },
          handler: async (response) => {
            try {
              toast.info('Verifying payment with bank…');

              // 4. Verify payment on server (with retry + webhook fallback recovery)
              const verification = await verifyPaymentWithRecovery(apiRef.current, {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });

              if (verification.verified) {
                trackEvent('purchase', {
                  transaction_id: response.razorpay_payment_id || orderData.orderId,
                  currency: orderData.currency || 'INR',
                  value: valueInInr,
                  items: [
                    {
                      item_id: `${effectivePlanId}_${effectiveBillingCycle}`,
                      item_name: plan.name,
                      price: valueInInr,
                      quantity: 1,
                    },
                  ],
                });
                toast.success(`🎉 Payment verified! Welcome to ${plan.name}!`);
                if (refreshSession) {
                  try { await refreshSession(); } catch { /* ignore */ }
                }
                navigate('/dashboard?upgraded=true&plan=' + plan.id);
              } else {
                toast.error(verification.error || 'Payment verification failed');
              }
            } catch (vErr) {
              console.error('[Pricing] Verification error:', vErr);
              toast.error(vErr.response?.data?.error || 'Payment verification failed. Please contact support.');
            } finally {
              setLoading(null);
            }
          },
        };

        const rzp = new window.Razorpay(options);

        rzp.on('payment.failed', (errResponse) => {
          console.error('[Pricing] Razorpay payment failure:', errResponse.error);
          toast.error(errResponse.error?.description || 'Payment failed. Please try another payment method.');
          setLoading(null);
        });

        rzp.open();
      } catch (err) {
        console.error('[Pricing] Checkout error:', err);
        const errMsg = err.response?.data?.error || err.message || 'Could not start payment. Please try again.';
        toast.error(errMsg);
        setLoading(null);
      }
    }
  };

  const getPlanNumericPrice = (plan, cycle = billing) => {
    if (plan.isDayPass) {
      return remotePricing?.pro?.daily ? remotePricing.pro.daily / 100 : plan.monthlyPrice;
    }
    if (plan.id === 'pro' || plan.id === 'institution') {
      const paise = remotePricing?.[plan.id]?.[cycle];
      if (typeof paise === 'number' && paise > 0) return paise / 100;
    }
    return cycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
  };

  const getPrice = (plan) => {
    if (plan.monthlyPrice === null) return 'Custom';
    if (plan.monthlyPrice === 0) return 'Free';
    const price = getPlanNumericPrice(plan, billing);
    return `₹${price.toLocaleString('en-IN')}`;
  };

  const getPeriodLabel = (plan) => {
    if (plan.monthlyPrice === null || plan.monthlyPrice === 0) return '';
    if (plan.isDayPass) return '/ 24 hours';
    return billing === 'yearly' ? '/year' : '/month';
  };

  const getSavings = (plan) => {
    if (plan.isDayPass) return null;
    const monthly = getPlanNumericPrice(plan, 'monthly');
    const yearly = getPlanNumericPrice(plan, 'yearly');
    if (!monthly || !yearly) return null;
    const annualIfMonthly = monthly * 12;
    const savings = annualIfMonthly - yearly;
    const pct = Math.round((savings / annualIfMonthly) * 100);
    return { savings, pct };
  };

  return (
    <div className="pricing-page">
      <SEOHead
        title="Pricing"
        description="Simple, transparent pricing for DebateForge. Start free, try the ₹49 24-Hour Pass, or upgrade to Pro for unlimited debates via UPI and cards."
        path="/pricing"
      />
      {/* ── STICKY HEADER ── */}
      <StickySubNav
        backTo={user ? '/dashboard' : '/'}
        backLabel="← Back"
        onOpenSearch={() => window.dispatchEvent(new CustomEvent('df:open-search'))}
      />

      {/* ── HEADER ── */}
      <header className="pricing-header">
        <div className="pricing-hero">
          <div className="pricing-badge">Simple, Transparent Pricing</div>
          <h1 className="pricing-title">
            Invest in your <span className="pricing-accent">debate edge</span>
          </h1>
          <p className="pricing-subtitle">
            Start free. Scale when you're ready. Pay securely with UPI, Cards, or Net Banking.
          </p>
          <div style={{ marginTop: '-24px', marginBottom: '24px' }}>
            <span className="df-last-updated">Last updated: {LEGAL_LAST_UPDATED}</span>
          </div>

          {/* Billing toggle */}
          <div className="pricing-toggle">
            <button
              type="button"
              className={`pricing-toggle-btn ${billing === 'monthly' ? 'pricing-toggle-btn--active' : ''}`}
              onClick={() => setBilling('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`pricing-toggle-btn ${billing === 'yearly' ? 'pricing-toggle-btn--active' : ''}`}
              onClick={() => setBilling('yearly')}
            >
              Yearly
              <span className="pricing-toggle-save">Save ~33%</span>
            </button>
          </div>
          <p
            style={{
              marginTop: '14px',
              marginBottom: '0',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.55,
            }}
            data-testid="pricing-transparency-note"
          >
            All listed INR prices are upfront prepaid amounts via Razorpay with <strong>zero recurring auto-debit</strong> and{' '}
            <strong>no hidden fees</strong>. View our{' '}
            <Link to="/refund-policy" style={{ color: 'var(--accent-user)', textDecoration: 'underline' }}>
              Refund &amp; Cancellation Policy
            </Link>{' '}
            and{' '}
            <Link to="/terms" style={{ color: 'var(--accent-user)', textDecoration: 'underline' }}>
              Terms of Service
            </Link>.
          </p>
        </div>
      </header>

      {/* ── IN-APP BROWSER NOTICE (Instagram / WhatsApp / FB) ── */}
      {inAppInfo.isInApp && !dismissInAppNotice && (
        <div className="in-app-browser-banner" role="alert">
          <div className="in-app-banner-icon">📱</div>
          <div className="in-app-banner-content">
            <div className="in-app-banner-title">
              Paying via Google Pay, PhonePe, or Paytm?
            </div>
            <div className="in-app-banner-desc">
              Social media in-app browsers block direct UPI app switching. Open this page in{' '}
              <strong>{inAppInfo.isAndroid ? 'Chrome' : 'Safari'}</strong> for instant 1-tap UPI payment.
            </div>
            {inAppInfo.isIOS && (
              <div className="in-app-banner-ios-hint">
                👉 Tap <strong>···</strong> at the top right &amp; choose <strong>"Open in Safari"</strong>.
              </div>
            )}
          </div>
          <div className="in-app-banner-actions">
            {inAppInfo.isAndroid ? (
              <a
                href={(() => {
                  const safePath = sanitizeRedirectPath(
                    typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/pricing',
                    '/pricing'
                  );
                  const safeHost = typeof window !== 'undefined' && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(window.location.host)
                    ? window.location.host
                    : 'www.debateforge.tech';
                  return encodeURI(`intent://${safeHost}${safePath}#Intent;scheme=https;package=com.android.chrome;end`);
                })()}
                className="in-app-banner-btn in-app-banner-btn--primary"
              >
                Open in Chrome
              </a>
            ) : (
              <button
                type="button"
                className="in-app-banner-btn in-app-banner-btn--primary"
                onClick={handleOpenExternal}
              >
                Copy Link for Safari
              </button>
            )}
            <button
              type="button"
              className="in-app-banner-close"
              onClick={() => setDismissInAppNotice(true)}
              aria-label="Dismiss banner"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ── ACTIVE PASS STATUS BANNER ── */}
      {currentSub?.isPaid && (
        <div
          className="in-app-browser-banner"
          style={{
            borderColor: 'rgba(0, 255, 135, 0.35)',
            background: 'rgba(0, 255, 135, 0.08)',
          }}
          role="status"
          data-testid="active-subscription-banner"
        >
          <div className="in-app-banner-icon">✅</div>
          <div className="in-app-banner-content">
            <div className="in-app-banner-title" style={{ color: 'var(--accent-user)' }}>
              Active Plan: {formatSubscriptionTitle(currentSub)}
            </div>
            <div className="in-app-banner-desc">
              {currentSub.currentPeriodEnd
                ? `Valid until ${new Date(currentSub.currentPeriodEnd).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}. Purchasing the same tier extends your expiry time automatically.`
                : 'Your unlimited access pass is active.'}
            </div>
          </div>
        </div>
      )}

      {/* ── PLAN GRID ── */}
      <section className="pricing-grid-section">
        <div className="pricing-grid">
          {PLANS.map((plan) => {
            const savings = getSavings(plan);
            const isLoading = loading === plan.id;
            const effectivePlanId = plan.isDayPass ? 'pro' : plan.id;
            const isCurrentPass = Boolean(
              currentSub?.isPaid &&
              ((plan.isDayPass && currentSub.plan === 'pro' && currentSub.billingCycle === 'daily') ||
                (!plan.isDayPass && plan.id === currentSub.plan && currentSub.billingCycle !== 'daily'))
            );
            const canExtendSameTier = Boolean(
              currentSub?.isPaid &&
              plan.ctaAction === 'checkout' &&
              currentSub.plan === effectivePlanId
            );
            const isBlockedCrossTier = Boolean(
              currentSub?.isPaid &&
              plan.ctaAction === 'checkout' &&
              currentSub.plan !== 'free' &&
              currentSub.plan !== effectivePlanId
            );
            const ctaText = isCurrentPass
              ? 'Extend Current Pass'
              : canExtendSameTier
                ? 'Add Time to Pass'
                : plan.cta;

            return (
              <div
                key={plan.id}
                id={plan.id}
                className={`pricing-card ${plan.badge ? 'pricing-card--featured' : ''}`}
                style={{ '--plan-color': plan.color, '--plan-accent': plan.accent }}
              >
                {plan.badge && (
                  <div className="pricing-badge-pill">{plan.badge}</div>
                )}

                <div className="plan-header">
                  <div className="plan-name" style={{ color: plan.color }}>{plan.name}</div>
                  <div className="plan-tagline">{plan.tagline}</div>
                  <div className="plan-price-row">
                    <span className="plan-price">{getPrice(plan)}</span>
                    <span className="plan-period">{getPeriodLabel(plan)}</span>
                  </div>
                  {billing === 'yearly' && savings && (
                    <div className="plan-savings">
                      Save ₹{savings.savings.toLocaleString('en-IN')}/year ({savings.pct}% off)
                    </div>
                  )}
                </div>

                <button
                  className="plan-cta"
                  style={{ background: plan.color }}
                  onClick={() => handleCTA(plan)}
                  disabled={Boolean(isLoading)}
                  id={`pricing-cta-${plan.id}`}
                >
                  {isLoading ? (
                    <span className="cta-spinner" />
                  ) : (
                    ctaText
                  )}
                </button>
                {isBlockedCrossTier && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textAlign: 'center', marginTop: '-10px', marginBottom: '12px' }}>
                    Available after current {formatSubscriptionTitle(currentSub)} pass expires
                  </div>
                )}

                <ul className="plan-features">
                  {plan.features.map((f, i) => (
                    <li
                      key={i}
                      className={`plan-feature ${f.included ? 'plan-feature--yes' : 'plan-feature--no'}`}
                    >
                      <span className="feature-check">
                        {f.included ? '✓' : '✗'}
                      </span>
                      {f.text}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── INSTITUTION USE-CASES STRIP ── */}
      <section className="pricing-trust">
        <div className="trust-label">Designed for debate &amp; placement practice across</div>
        <div className="trust-logos">
          {['Debate Clubs', 'Coaching Institutes', 'Law Schools', 'Campus Placements', 'Corporate Teams'].map((org) => (
            <div key={org} className="trust-pill">{org}</div>
          ))}
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="pricing-faq">
        <h2 className="faq-title">Frequently Asked Questions</h2>
        <div className="faq-list">
          {FAQ.map((item, i) => (
            <div
              key={i}
              className={`faq-item ${openFaq === i ? 'faq-item--open' : ''}`}
            >
              <button
                type="button"
                className="faq-question"
                style={{ width: '100%', background: 'transparent', border: 'none', textAlign: 'left' }}
                aria-expanded={openFaq === i}
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
              >
                <span>{item.q}</span>
                <span className="faq-chevron" aria-hidden="true">{openFaq === i ? '−' : '+'}</span>
              </button>
              {openFaq === i && (
                <div className="faq-answer">{item.a}</div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ── ENTERPRISE CTA ── */}
      <section className="pricing-enterprise-cta">
        <div className="enterprise-cta-content">
          <h2 className="enterprise-cta-title">Need a custom solution?</h2>
          <p className="enterprise-cta-sub">
            Large universities, law firms, and corporate L&D teams get custom pricing, dedicated support, and SSO.
          </p>
          <button
            className="enterprise-cta-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('df:open-contact', { detail: { topic: 'institution' } }))}
            id="pricing-contact-sales"
          >
            Talk to Sales →
          </button>
        </div>
      </section>
    </div>
  );
}
