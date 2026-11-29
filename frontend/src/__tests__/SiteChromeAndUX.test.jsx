import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import ThemeToggle from '../components/ThemeToggle';
import CopyButton from '../components/CopyButton';
import ConfirmModal from '../components/ConfirmModal';
import FaqAccordion from '../components/FaqAccordion';
import SiteChrome from '../components/SiteChrome';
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
});
