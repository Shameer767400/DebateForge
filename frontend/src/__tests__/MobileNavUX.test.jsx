import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { MobileNavProvider } from '../context/MobileNavContext';
import MobileNavShell from '../components/MobileNavShell';
import BottomNav from '../components/BottomNav';
import SiteChrome, { StickySubNav } from '../components/SiteChrome';

let authState = {
  user: { id: 'u1', username: 'Shameer', eloRating: 1350, role: 'user' },
  isAuthenticated: true,
  loading: false,
  logout: vi.fn(),
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

function LocationTracker() {
  const { pathname } = useLocation();
  return <div data-testid="current-route">{pathname}</div>;
}

function renderMobileHarness(initialEntries = ['/lobby']) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <MobileNavProvider>
          <LocationTracker />
          <MobileNavShell>
            <Routes>
              <Route
                path="/lobby"
                element={
                  <div data-testid="page-body">
                    <h1 className="lobby-heading">Choose Your Debate</h1>
                    <nav className="lobby-tabs" data-testid="horizontal-tab-strip">
                      <button type="button">Tech</button>
                    </nav>
                  </div>
                }
              />
              <Route path="/dashboard" element={<div data-testid="page-body"><h1>Stats Page</h1></div>} />
              <Route path="/leaderboard" element={<div data-testid="page-body"><h1>Ranks Page</h1></div>} />
              <Route path="/history" element={<div data-testid="page-body"><h1>History Page</h1></div>} />
              <Route path="/profile" element={<div data-testid="page-body"><h1>Profile Page</h1></div>} />
              <Route
                path="/pricing"
                element={
                  <div data-testid="page-body">
                    <StickySubNav backTo="/lobby" />
                    <h1>Pricing</h1>
                  </div>
                }
              />
              <Route path="/gd-topics" element={<div data-testid="page-body"><h1>GD Topics</h1></div>} />
              <Route path="/feedback" element={<div data-testid="page-body"><h1>Feedback</h1></div>} />
              <Route path="/debate/:id" element={<div data-testid="debate-body">Live Arena</div>} />
            </Routes>
          </MobileNavShell>
          <BottomNav />
          <SiteChrome />
        </MobileNavProvider>
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe('Mobile Tab and Menu Bar 10 UX Patterns', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState = {
      user: { id: 'u1', username: 'Shameer', eloRating: 1350, role: 'user' },
      isAuthenticated: true,
      loading: false,
      logout: vi.fn(),
    };
    window.localStorage?.clear();
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    Object.defineProperty(window, 'scrollTo', { value: vi.fn(), writable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage?.clear();
  });

  it('renders floating pill nav (#2) with animated SVG icons (#5) and hides on live debate rooms', () => {
    const { unmount } = renderMobileHarness(['/lobby']);
    const nav = screen.getByTestId('bottom-nav');
    expect(nav).toHaveClass('bottom-nav');
    const lobbyLink = screen.getByRole('link', { name: /Lobby/i });
    expect(lobbyLink).toHaveClass('bottom-nav-item--active', 'bottom-nav-item--anim-clash');
    expect(lobbyLink.querySelector('svg')).toBeTruthy();

    unmount();
    renderMobileHarness(['/debate/room-42']);
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-topbar')).not.toBeInTheDocument();
  });

  it('shrinks bottom bar (#1) and reveals collapsing header title (#9) on scroll down/up', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    renderMobileHarness(['/lobby']);
    const nav = screen.getByTestId('bottom-nav');
    const topbar = screen.getByTestId('mobile-topbar');
    const collapsedTitle = screen.getByTestId('mobile-collapsing-title');

    expect(nav).not.toHaveClass('bottom-nav--shrunk');
    expect(topbar).not.toHaveClass('df-mobile-topbar--collapsed');
    expect(collapsedTitle).toHaveTextContent('Choose Your Debate');

    // Scroll down past threshold
    act(() => {
      window.scrollY = 120;
      window.dispatchEvent(new Event('scroll'));
    });

    expect(nav).toHaveClass('bottom-nav--shrunk');
    expect(topbar).toHaveClass('df-mobile-topbar--collapsed');
    expect(collapsedTitle).toHaveClass('df-topbar-collapsed-title--visible');

    // Scroll back up
    act(() => {
      window.scrollY = 20;
      window.dispatchEvent(new Event('scroll'));
    });

    expect(nav).not.toHaveClass('bottom-nav--shrunk');
    expect(topbar).not.toHaveClass('df-mobile-topbar--collapsed');
    window.requestAnimationFrame.mockRestore();
  });

  it('grows floating pill into a quick menu (#3) and opens bottom search sheet (#6)', () => {
    renderMobileHarness(['/lobby']);

    const toggle = screen.getByTestId('pill-menu-toggle');
    fireEvent.click(toggle);
    expect(screen.getByTestId('bottom-nav')).toHaveClass('bottom-nav--expanded');
    expect(screen.getByTestId('pill-expanded-menu')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pricing' }));
    expect(screen.getByTestId('current-route')).toHaveTextContent('/pricing');
    expect(screen.queryByTestId('pill-expanded-menu')).not.toBeInTheDocument();

    // Search at the bottom triggers SiteSearchModal with bottom-anchored backdrop class
    fireEvent.click(screen.getByTestId('bottom-search-btn'));
    expect(screen.getByTestId('site-search-backdrop')).toHaveClass('df-modal-backdrop--search');
    expect(screen.getByRole('dialog', { name: /Search DebateForge/i })).toBeInTheDocument();
  });

  it('opens tab shortcuts menu on hold (#8) without accidental click navigation', () => {
    vi.useFakeTimers();
    renderMobileHarness(['/lobby']);

    const profileTab = screen.getByRole('link', { name: /Profile/i });
    fireEvent.pointerDown(profileTab, { clientX: 280, clientY: 600 });
    act(() => {
      vi.advanceTimersByTime(450);
    });

    expect(screen.getByTestId('tab-shortcuts-menu')).toBeInTheDocument();
    // Released click after hold should not navigate to /profile directly
    fireEvent.pointerUp(profileTab);
    fireEvent.click(profileTab);
    expect(screen.getByTestId('current-route')).toHaveTextContent('/lobby');

    // Select a shortcut action
    fireEvent.click(screen.getByRole('menuitem', { name: /Send Feedback/i }));
    expect(screen.getByTestId('current-route')).toHaveTextContent('/feedback');
  });

  it('opens and closes push-over drawer (#7) via topbar toggle, left-edge swipe, and scrim', () => {
    renderMobileHarness(['/lobby']);
    const stage = screen.getByTestId('shell-stage');
    const drawer = screen.getByTestId('push-over-drawer');

    fireEvent.click(screen.getByTestId('mobile-drawer-toggle'));
    expect(drawer).toHaveClass('df-push-drawer--open');
    expect(stage).toHaveClass('df-shell-stage--pushed');

    fireEvent.click(screen.getByTestId('drawer-scrim'));
    expect(drawer).not.toHaveClass('df-push-drawer--open');
    expect(stage).not.toHaveClass('df-shell-stage--pushed');

    // Left bezel drag on root tab opens Push-over Drawer
    fireEvent.touchStart(stage, { touches: [{ clientX: 12, clientY: 220 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 110, clientY: 224 }] });
    expect(screen.getByTestId('swipe-feedback-pill')).toHaveTextContent('Menu');
    fireEvent.touchEnd(stage);
    expect(drawer).toHaveClass('df-push-drawer--open');
  });

  it('swipes horizontally between main tabs (#4) and swipes back anywhere on subpages (#10)', () => {
    renderMobileHarness(['/lobby', '/pricing']);
    // Start on /pricing (secondary route, history index 1)
    expect(screen.getByTestId('current-route')).toHaveTextContent('/pricing');
    const stage = screen.getByTestId('shell-stage');

    // Swipe back anywhere from middle of /pricing screen -> back to /lobby
    fireEvent.touchStart(stage, { touches: [{ clientX: 180, clientY: 300 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 280, clientY: 306 }] });
    expect(screen.getByTestId('swipe-feedback-pill')).toHaveTextContent('Back');
    fireEvent.touchEnd(stage);
    expect(screen.getByTestId('current-route')).toHaveTextContent('/lobby');

    // Horizontal drag inside .lobby-tabs strip should be ignored cleanly
    const tabStrip = screen.getByTestId('horizontal-tab-strip');
    fireEvent.touchStart(tabStrip, { touches: [{ clientX: 240, clientY: 200 }] });
    fireEvent.touchMove(tabStrip, { touches: [{ clientX: 100, clientY: 202 }] });
    fireEvent.touchEnd(tabStrip);
    expect(screen.getByTestId('current-route')).toHaveTextContent('/lobby');

    // Swipe left in page body -> switches from /lobby to /dashboard (#4)
    fireEvent.touchStart(stage, { touches: [{ clientX: 280, clientY: 360 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 170, clientY: 364 }] });
    expect(screen.getByTestId('swipe-feedback-pill')).toHaveTextContent('Stats');
    fireEvent.touchEnd(stage);
    expect(screen.getByTestId('current-route')).toHaveTextContent('/dashboard');

    // Swipe right in page body -> switches back from /dashboard to /lobby (#4)
    fireEvent.touchStart(stage, { touches: [{ clientX: 90, clientY: 360 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 210, clientY: 364 }] });
    expect(screen.getByTestId('swipe-feedback-pill')).toHaveTextContent('Lobby');
    fireEvent.touchEnd(stage);
    expect(screen.getByTestId('current-route')).toHaveTextContent('/lobby');
  });
});
