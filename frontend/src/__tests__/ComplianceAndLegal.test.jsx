import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import PrivacyPolicyPage from '../pages/PrivacyPolicyPage';
import TermsOfServicePage from '../pages/TermsOfServicePage';
import RefundPolicyPage from '../pages/RefundPolicyPage';
import CookiePolicyPage from '../pages/CookiePolicyPage';
import ContactPage from '../pages/ContactPage';
import RegisterPage from '../pages/RegisterPage';
import PricingPage from '../pages/PricingPage';
import LandingPage from '../pages/LandingPage';
import { ThemeProvider } from '../context/ThemeContext';
import {
  captureUtmParams,
  clearAnalyticsTracking,
  hasAnalyticsConsent,
  initGA4IfConsented,
  trackEvent,
} from '../utils/analytics';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    isAuthenticated: false,
    loading: false,
    login: vi.fn(),
    refreshSession: vi.fn(),
  }),
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }),
}));

vi.mock('../hooks/useApi', () => ({
  useApi: () => ({
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: {} }),
  }),
}));

vi.mock('../services/api.service', () => ({
  apiService: {
    get: vi.fn().mockResolvedValue({ data: { feedback: [] } }),
  },
}));

vi.mock('../components/SEOHead', () => ({ default: () => null }));
vi.mock('../components/InteractiveSparringDemo', () => ({ default: () => null }));
vi.mock('../components/SiteChrome', () => ({
  StickySubNav: () => <div data-testid="sticky-subnav" />,
  default: () => null,
}));

describe('Legal, Privacy (DPDP Act), Cookie Gating & Honest Marketing Compliance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage?.clear();
    window.sessionStorage?.clear();
    global.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    window.localStorage?.clear();
    window.sessionStorage?.clear();
  });

  it('renders DPDP-compliant Privacy, Terms, Refund, Cookie, and Contact pages without template/Stripe wording', () => {
    const { unmount: u1 } = render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Privacy Policy/i })).toBeInTheDocument();
    expect(screen.getByText(/grievance@debateforge\.tech/i)).toBeInTheDocument();
    expect(screen.queryByText(/template privacy policy/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Stripe/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Razorpay/i).length).toBeGreaterThan(0);
    u1();

    const { unmount: u2 } = render(
      <MemoryRouter>
        <TermsOfServicePage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Terms of Service/i })).toBeInTheDocument();
    expect(screen.queryByText(/template terms of service/i)).not.toBeInTheDocument();
    expect(screen.getByText(/laws of India/i)).toBeInTheDocument();
    u2();

    const { unmount: u3 } = render(
      <MemoryRouter>
        <RefundPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Refund & Cancellation Policy/i })).toBeInTheDocument();
    expect(screen.getByText(/5–7 business days/i)).toBeInTheDocument();
    u3();

    const { unmount: u4 } = render(
      <MemoryRouter>
        <CookiePolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Cookie & Storage Policy/i })).toBeInTheDocument();
    expect(screen.getByTestId('open-cookie-settings-btn')).toBeInTheDocument();
    u4();

    render(
      <MemoryRouter>
        <ContactPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Contact & Grievance Redressal/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Meerambigari Shameer/i).length).toBeGreaterThan(0);
  });

  it('gates GA4 initialization and UTM tracking strictly behind user cookie consent', () => {
    // Before consent
    expect(hasAnalyticsConsent()).toBe(false);
    expect(initGA4IfConsented('G-TEST1234')).toBe(false);

    // Essential Only blocks analytics & purges UTM
    window.localStorage.setItem('df_cookie_consent', 'essential');
    const spy = vi.fn();
    window.gtag = spy;
    expect(captureUtmParams('?utm_source=google')).toEqual({});
    trackEvent('sign_up', { method: 'email' });
    expect(spy).not.toHaveBeenCalled();

    // Accepted enables consent & allows clear cleanup on withdrawal
    window.localStorage.setItem('df_cookie_consent', 'accepted');
    expect(hasAnalyticsConsent()).toBe(true);
    expect(initGA4IfConsented('G-TEST1234')).toBe(true);
    clearAnalyticsTracking('G-TEST1234');
    expect(window['ga-disable-G-TEST1234']).toBe(true);
  });

  it('requires explicit unchecked consent checkbox on RegisterPage before submitting', () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    const consentBox = screen.getByTestId('register-consent-checkbox');
    expect(consentBox).not.toBeChecked();
    expect(consentBox).toBeRequired();

    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'debater42' } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'user@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'StrongPass1!' } });

    fireEvent.submit(consentBox.closest('form'));
    expect(screen.getByText(/Please accept the Terms of Service and Privacy Policy to create an account/i)).toBeInTheDocument();
  });

  it('removes fake reviews, removes unsupported claims, and renders business + grievance details in footer', async () => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
    }));

    const { unmount } = render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('empty-reviews-notice')).toBeInTheDocument();
    });

    // No fabricated reviews or inflated user counts
    expect(screen.queryByText(/10,000\+ debaters/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Maya/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Andre/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Lina/i)).not.toBeInTheDocument();

    // Legal footer contains business entity, India jurisdiction, grievance officer, and policy routes
    const footerMeta = screen.getByTestId('footer-business-grievance');
    expect(footerMeta).toHaveTextContent(/DebateForge \(Proprietorship/i);
    expect(footerMeta).toHaveTextContent(/grievance@debateforge\.tech/i);
    expect(screen.getByRole('button', { name: 'Refunds' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cookies' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Contact & Grievance/i })).toBeInTheDocument();
    unmount();

    render(
      <ThemeProvider>
        <MemoryRouter>
          <PricingPage />
        </MemoryRouter>
      </ThemeProvider>
    );
    expect(screen.queryByText(/ElevenLabs/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('pricing-transparency-note')).toHaveTextContent(/no hidden fees/i);
  });
});
