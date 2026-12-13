import fs from 'fs';
import path from 'path';
import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { ThemeProvider } from '../context/ThemeContext';
import ThemeToggle from '../components/ThemeToggle';
import CopyButton from '../components/CopyButton';
import ConfirmModal from '../components/ConfirmModal';
import FaqAccordion from '../components/FaqAccordion';
import SiteChrome from '../components/SiteChrome';
import StreakBadge from '../components/StreakBadge';
import { LANDING_FAQ_ITEMS } from '../data/siteCatalog';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('Site Chrome & UX Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage?.clear();
    document.documentElement.dataset.theme = 'dark';
    Object.defineProperty(window, 'scrollTo', { value: vi.fn(), writable: true });
  });

  afterEach(() => {
    window.localStorage?.clear();
  });

  it('ThemeToggle switches dark/light theme and persists choice', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    const btn = screen.getByTestId('theme-toggle-btn');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(btn);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('df_theme')).toBe('light');
    expect(btn).toHaveAttribute('aria-pressed', 'true');
  });

  it('CopyButton copies text via clipboard API and shows Copied! confirmation', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<CopyButton text="support@debateforge.tech" label="Copy Email" />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('copy-button'));
    });

    expect(writeText).toHaveBeenCalledWith('support@debateforge.tech');
    expect(screen.getByText('Copied!')).toBeInTheDocument();
  });

  it('ConfirmModal triggers confirm and cancel/Escape callbacks', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmModal
        isOpen
        title="Delete Feedback?"
        message="This cannot be undone."
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    expect(screen.getByRole('dialog')).toHaveTextContent('Delete Feedback?');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('FaqAccordion expands and collapses questions with aria-expanded', () => {
    render(<FaqAccordion items={LANDING_FAQ_ITEMS} />);

    const firstTrigger = screen.getByRole('button', { name: new RegExp(LANDING_FAQ_ITEMS[0].q, 'i') });
    const secondTrigger = screen.getByRole('button', { name: new RegExp(LANDING_FAQ_ITEMS[1].q, 'i') });

    expect(firstTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(secondTrigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(secondTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(secondTrigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('SiteChrome manages cookie banner, search modal (Cmd/Ctrl+K & ?q=), back-to-top, and floating contact', () => {
    render(
      <MemoryRouter initialEntries={['/?q=Telugu']}>
        <SiteChrome />
      </MemoryRouter>
    );

    // Search opens automatically for /?q=Telugu
    expect(screen.getByRole('dialog', { name: /Search DebateForge/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Campus Placement GD Topics/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('option', { name: /Campus Placement GD Topics/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/gd-topics');

    // Cookie banner dismisses on Accept
    expect(screen.getByTestId('cookie-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Accept Cookies/i }));
    expect(screen.queryByTestId('cookie-banner')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('df_cookie_consent')).toBe('accepted');

    // Floating contact popover toggles open
    fireEvent.click(screen.getByTestId('floating-contact-btn'));
    expect(screen.getByTestId('contact-popover')).toHaveTextContent('support@debateforge.tech');

    // Scroll activates back-to-top button
    Object.defineProperty(window, 'scrollY', { value: 450, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    const topBtn = screen.getByTestId('back-to-top-btn');
    fireEvent.click(topBtn);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('SiteChrome hides cookie banner and floating dock inside active /debate/:id room', () => {
    render(
      <MemoryRouter initialEntries={['/debate/room-123']}>
        <SiteChrome />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('cookie-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('floating-contact-btn')).not.toBeInTheDocument();
  });

  it('StreakBadge and Light Mode CSS overrides cover all high-contrast bright theme surfaces', () => {
    document.documentElement.dataset.theme = 'light';

    render(<StreakBadge streak={{ current: 1, longest: 4, freezeUsed: false }} />);
    expect(screen.getByText('day streak')).toBeInTheDocument();
    expect(screen.getByText('Best: 4 days')).toBeInTheDocument();
    expect(screen.getByText('1/3 to next milestone')).toBeInTheDocument();

    const stylesDir = path.resolve(__dirname, '../styles');
    const pagesDir = path.resolve(__dirname, '../pages');
    const lightCss = fs.readFileSync(path.join(stylesDir, 'light-theme.css'), 'utf8');
    const profileCss = fs.readFileSync(path.join(stylesDir, 'profile.css'), 'utf8');
    const profilePage = fs.readFileSync(path.join(pagesDir, 'ProfilePage.jsx'), 'utf8');
    const lobbyPage = fs.readFileSync(path.join(pagesDir, 'LobbyPage.jsx'), 'utf8');
    const dashboardPage = fs.readFileSync(path.join(pagesDir, 'DashboardPage.jsx'), 'utf8');

    for (const requiredSelector of [
      '.admin-sidebar',
      '.admin-filter-select',
      '.activity-dot',
      '.daily-challenge-text',
      '.streak-label',
      '.lobby-usage-pill--pro',
      '.format-card',
      '.format-name',
      '.lobby-start--ready',
      '.prof-achievement--locked',
    ]) {
      expect(lightCss).toContain(requiredSelector);
    }

    expect(profileCss).toContain('white-space: nowrap');
    expect(profilePage).toContain('color="var(--accent-score)"');
    expect(profilePage).not.toContain("color: 'rgba(255,255,255,0.5)'");
    expect(lobbyPage).not.toContain("style={{ color: '#00ff87'");
    expect(dashboardPage).not.toContain("style={{ color: '#00ff87'");
  });

  it('Help / Contact popover links all sections cleanly and submits support modal via /api/support', async () => {
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { message: 'Your message has been received. Our team will reply shortly.' },
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <SiteChrome />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('floating-contact-btn'));
    expect(screen.getByTestId('contact-feedback-link')).toHaveAttribute('href', '/feedback');
    expect(screen.getByTestId('contact-institution-link')).toHaveAttribute('href', '/pricing#institution');

    // Escape key dismisses popover
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('contact-popover')).not.toBeInTheDocument();

    // Open popover and launch in-app Email Support dialog
    fireEvent.click(screen.getByTestId('floating-contact-btn'));
    fireEvent.click(screen.getByTestId('contact-email-support-btn'));
    expect(screen.getByTestId('contact-support-modal')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@college.edu' },
    });
    fireEvent.change(screen.getByPlaceholderText('How can we help you today?'), {
      target: { value: 'Need help upgrading to a placement pass.' },
    });
    fireEvent.click(screen.getByTestId('contact-consent-checkbox'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('contact-submit-btn'));
    });

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/support'),
        expect.objectContaining({
          email: 'student@college.edu',
          topic: 'support',
          message: 'Need help upgrading to a placement pass.',
          consentAccepted: true,
        }),
        expect.any(Object)
      );
    });
    expect(screen.getByRole('status')).toHaveTextContent(/received/i);
    postSpy.mockRestore();
  });
});
