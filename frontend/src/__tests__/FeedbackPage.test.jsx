import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import FeedbackPage from '../pages/FeedbackPage';

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApi = {
  get: mockApiGet,
  post: mockApiPost,
  put: vi.fn(),
  delete: vi.fn(),
};
const mockToast = {
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
};

let mockAuthState = {
  user: null,
  isAuthenticated: false,
  loading: false,
};

vi.mock('../hooks/useApi', () => ({
  useApi: () => mockApi,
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

vi.mock('../components/SiteChrome', () => ({
  StickySubNav: () => <div data-testid="sticky-subnav" />,
}));

describe('FeedbackPage — Community Review & Bug Report tabs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = { user: null, isAuthenticated: false, loading: false };
    mockApiGet.mockImplementation((url) => {
      if (url.includes('/api/feedback/public')) return Promise.resolve({ data: { feedback: [] } });
      if (url.includes('/api/feedback/stats')) return Promise.resolve({ data: { averageRating: 4.9, totalCount: 12 } });
      if (url.includes('/api/feedback/me')) return Promise.resolve({ data: { feedback: null, eligible: false } });
      return Promise.resolve({ data: {} });
    });
  });

  it('allows zero-debate or signed-out users to submit a Bug Report without completing a debate', async () => {
    mockAuthState = {
      user: { id: 'u-0', username: 'newdebater', email: 'new@college.edu' },
      isAuthenticated: true,
      loading: false,
    };
    mockApiPost.mockResolvedValueOnce({
      data: { message: 'Your message has been received. Our team will reply shortly.' },
    });

    render(
      <MemoryRouter initialEntries={['/feedback']}>
        <FeedbackPage />
      </MemoryRouter>
    );

    const switchBtn = await screen.findByRole('button', { name: /Report a bug instead/i });
    fireEvent.click(switchBtn);

    fireEvent.change(screen.getByPlaceholderText(/Describe the bug/i), {
      target: { value: 'Bilingual Auto mode returned Invalid language code on start.' },
    });
    fireEvent.click(screen.getByTestId('bug-consent-checkbox'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('bug-report-submit'));
    });

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(
        '/api/support',
        expect.objectContaining({
          email: 'new@college.edu',
          topic: 'bug_report',
          message: 'Bilingual Auto mode returned Invalid language code on start.',
          consentAccepted: true,
        })
      );
    });
    expect(screen.getByRole('status')).toHaveTextContent(/received/i);
  });
});
