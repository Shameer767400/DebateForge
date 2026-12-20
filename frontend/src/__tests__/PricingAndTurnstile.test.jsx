import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import TurnstileWidget from '../components/TurnstileWidget';
import PricingPage from '../pages/PricingPage';

const mockNavigate = vi.fn();
const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockRefreshSession = vi.fn();
const mockToast = {
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
};

let mockAuthState = {
  user: { id: 'user-1', username: 'Debater', email: 'debater@example.com' },
  refreshSession: mockRefreshSession,
};

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../hooks/useApi', () => ({
  useApi: () => ({
    get: mockApiGet,
    post: mockApiPost,
  }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => mockToast,
}));

vi.mock('../components/SEOHead', () => ({
  default: () => null,
}));

vi.mock('../utils/analytics', () => ({
  trackEvent: vi.fn(),
}));

describe('TurnstileWidget & PricingPage Payment Flows', () => {
  const originalSiteKey = process.env.REACT_APP_TURNSTILE_SITE_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    mockApiGet.mockReset();
    mockApiPost.mockReset();
    mockRefreshSession.mockReset();
    delete process.env.REACT_APP_TURNSTILE_SITE_KEY;
    delete window.turnstile;
    delete window.Razorpay;
    mockAuthState = {
      user: { id: 'user-1', username: 'Debater', email: 'debater@example.com' },
      refreshSession: mockRefreshSession,
    };

    axios.get.mockResolvedValue({
      data: {
        pricing: {
          pro: { daily: 4900, monthly: 99900, yearly: 799900 },
          institution: { monthly: 2499900, yearly: 19999900 },
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalSiteKey !== undefined) {
      process.env.REACT_APP_TURNSTILE_SITE_KEY = originalSiteKey;
    } else {
      delete process.env.REACT_APP_TURNSTILE_SITE_KEY;
    }
  });

  it('TurnstileWidget renders nothing when site key is not configured', () => {
    const { container } = render(<TurnstileWidget action="login" onVerify={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('TurnstileWidget mounts, verifies token, and resets when resetSignal changes', async () => {
    process.env.REACT_APP_TURNSTILE_SITE_KEY = '1x00000000000000000000AA';
    const onVerify = vi.fn();
    let capturedCallback = null;

    window.turnstile = {
      render: vi.fn((_el, opts) => {
        capturedCallback = opts.callback;
        return 'widget-1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };

    const { rerender } = render(
      <TurnstileWidget action="login" resetSignal={0} onVerify={onVerify} />
    );

    await waitFor(() => {
      expect(window.turnstile.render).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          sitekey: '1x00000000000000000000AA',
          action: 'login',
          theme: 'dark',
        })
      );
    });

    capturedCallback('cf-token-123');
    expect(onVerify).toHaveBeenCalledWith('cf-token-123');

    rerender(<TurnstileWidget action="login" resetSignal={1} onVerify={onVerify} />);
    await waitFor(() => {
      expect(window.turnstile.reset).toHaveBeenCalledWith('widget-1');
    });
  });

  it('shows active pass status banner and tier-aware CTA labels on PricingPage', async () => {
    mockApiGet.mockResolvedValue({
      data: {
        isPaid: true,
        plan: 'pro',
        billingCycle: 'daily',
        currentPeriodEnd: '2026-12-01T10:00:00.000Z',
      },
    });

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-subscription-banner')).toHaveTextContent(
        /Active Plan: 24-Hour Pro Pass/i
      );
    });

    expect(screen.getByRole('button', { name: 'Extend Current Pass' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Time to Pass' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Get Institution Plan/i })).not.toBeInTheDocument();
  });

  it('completes Razorpay order -> handler -> verify-payment flow cleanly', async () => {
    mockApiGet.mockResolvedValue({
      data: { isPaid: false, plan: 'free', usage: { debatesRemaining: 5, debatesLimit: 5 } },
    });

    let razorpayOptions = null;
    window.Razorpay = vi.fn(function MockRazorpay(opts) {
      razorpayOptions = opts;
      return {
        on: vi.fn(),
        open: vi.fn(),
      };
    });

    mockApiPost
      .mockResolvedValueOnce({
        data: {
          orderId: 'order_123',
          keyId: 'rzp_test_abc',
          amount: 4900,
          currency: 'INR',
        },
      })
      .mockResolvedValueOnce({
        data: { success: true },
      });

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>
    );

    const dayPassBtn = await screen.findByRole('button', { name: /Get 24h Pass/i });
    fireEvent.click(dayPassBtn);

    await waitFor(() => {
      expect(window.Razorpay).toHaveBeenCalled();
    });

    await act(async () => {
      await razorpayOptions.handler({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_456',
        razorpay_signature: 'sig_789',
      });
    });

    expect(mockApiPost).toHaveBeenCalledWith('/api/billing/verify-payment', {
      razorpay_order_id: 'order_123',
      razorpay_payment_id: 'pay_456',
      razorpay_signature: 'sig_789',
    });
    expect(mockRefreshSession).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard?upgraded=true&plan=day_pass');
  });

  it('recovers verification via webhook subscription check after transient UPI verify error', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApiGet
      .mockResolvedValueOnce({
        data: { isPaid: false, plan: 'free' },
      })
      .mockResolvedValueOnce({
        data: { isPaid: true, plan: 'pro', billingCycle: 'daily' },
      });

    let razorpayOptions = null;
    window.Razorpay = vi.fn(function MockRazorpayUpi(opts) {
      razorpayOptions = opts;
      return {
        on: vi.fn(),
        open: vi.fn(),
      };
    });

    const networkErr = new Error('Network Error');
    mockApiPost
      .mockResolvedValueOnce({
        data: { orderId: 'order_upi', keyId: 'rzp_test_abc', amount: 4900, currency: 'INR' },
      })
      .mockRejectedValueOnce(networkErr)
      .mockRejectedValueOnce(networkErr);

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>
    );

    const dayPassBtn = await screen.findByRole('button', { name: /Get 24h Pass/i });
    fireEvent.click(dayPassBtn);

    await waitFor(() => {
      expect(window.Razorpay).toHaveBeenCalled();
    });

    const handlerPromise = razorpayOptions.handler({
      razorpay_order_id: 'order_upi',
      razorpay_payment_id: 'pay_upi',
      razorpay_signature: 'sig_upi',
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600);
      await handlerPromise;
    });

    expect(mockToast.error).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard?upgraded=true&plan=day_pass');
  });

  it('exposes #institution anchor card and opens institutional contact modal on Ask about a pilot', async () => {
    mockApiGet.mockResolvedValue({ data: { isPaid: false, plan: 'free' } });
    const contactListener = vi.fn();
    window.addEventListener('df:open-contact', contactListener);

    const { container } = render(
      <MemoryRouter initialEntries={['/pricing#institution']}>
        <PricingPage />
      </MemoryRouter>
    );

    expect(container.querySelector('#institution')).toBeInTheDocument();
    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith('/api/billing/subscription');
    });
    fireEvent.click(screen.getByRole('button', { name: /Ask about a pilot/i }));
    expect(contactListener).toHaveBeenCalled();
    expect(contactListener.mock.calls[0][0].detail).toEqual({ topic: 'institution' });
    window.removeEventListener('df:open-contact', contactListener);
  });
});
