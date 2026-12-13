import React, { useCallback, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CreditCard,
  History,
  Info,
  LogIn,
  LogOut,
  MessageSquare,
  PanelLeft,
  Search,
  Shield,
  Swords,
  Trophy,
  User,
  X,
} from './NavIcons';
import { useAuth } from '../context/AuthContext';
import { PRIMARY_MOBILE_TABS, useMobileNav } from '../context/MobileNavContext';
import ThemeToggle from './ThemeToggle';
import './MobileNavShell.css';

const STICKY_SUBNAV_ROUTES = [
  '/pricing',
  '/gd-topics',
  '/feedback',
  '/about',
  '/privacy',
  '/terms',
  '/refund-policy',
  '/cookie-policy',
  '/contact',
];

function isInteractiveTouchTarget(target) {
  if (!target || typeof target.closest !== 'function') return false;
  if (
    target.closest(
      'input, textarea, select, option, [contenteditable="true"], [data-no-swipe="true"], [role="slider"], .recharts-wrapper, .lobby-tabs'
    )
  ) {
    return true;
  }
  // Exclude horizontally scrollable containers
  let node = target;
  while (node && node !== document.body) {
    if (node.scrollWidth > node.clientWidth + 6) {
      const style = typeof window !== 'undefined' ? window.getComputedStyle(node) : null;
      if (style && (style.overflowX === 'auto' || style.overflowX === 'scroll')) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

export default function MobileNavShell({ children }) {
  const { user, isAuthenticated, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    drawerOpen,
    openDrawer,
    closeDrawer,
    toggleDrawer,
    isTitleCollapsed,
    routeTitle,
    isRootTab,
    shellEnabled,
    swipeFeedback,
    setSwipeFeedback,
    navTransitionDir,
    openSearchSheet,
    goBackSafely,
    switchAdjacentTab,
  } = useMobileNav();

  const touchRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
    lockedAxis: null,
  });

  const stageRef = useRef(null);
  const usesStickySubNav = STICKY_SUBNAV_ROUTES.includes(location.pathname);
  const showMobileTopBar = shellEnabled && !usesStickySubNav;

  const isAdmin =
    user?.role && String(user.role).replace(/["'\\]/g, '').trim().toLowerCase() === 'admin';

  const handleTouchStart = useCallback(
    (e) => {
      if (!shellEnabled) return;
      const touch = e.touches?.[0];
      if (!touch) return;
      if (!drawerOpen && isInteractiveTouchTarget(e.target)) {
        touchRef.current.active = false;
        return;
      }
      touchRef.current = {
        active: true,
        startX: touch.clientX,
        startY: touch.clientY,
        dx: 0,
        dy: 0,
        lockedAxis: null,
      };
    },
    [drawerOpen, shellEnabled]
  );

  const handleTouchMove = useCallback(
    (e) => {
      const state = touchRef.current;
      if (!state.active) return;
      const touch = e.touches?.[0];
      if (!touch) return;

      const dx = touch.clientX - state.startX;
      const dy = touch.clientY - state.startY;
      state.dx = dx;
      state.dy = dy;

      if (!state.lockedAxis) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) {
          state.lockedAxis = 'y';
          state.active = false;
          setSwipeFeedback(null);
          return;
        }
        if (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.35) {
          state.lockedAxis = 'x';
        }
      }

      if (state.lockedAxis !== 'x') return;

      if (drawerOpen) {
        if (dx < -20) {
          setSwipeFeedback({ kind: 'close-drawer', label: 'Close menu', dx });
        }
        return;
      }

      // Swipe back anywhere (#10) on secondary / detail pages
      if (!isRootTab && dx > 20) {
        setSwipeFeedback({ kind: 'back', label: 'Back', dx });
        return;
      }

      // Left bezel swipe opens Push-over drawer (#7) on root tabs
      if (isRootTab && state.startX <= 28 && dx > 20) {
        setSwipeFeedback({ kind: 'open-drawer', label: 'Menu', dx });
        return;
      }

      // Swipe between tabs (#4) on root tabs
      if (isRootTab && isAuthenticated) {
        const currentIdx = PRIMARY_MOBILE_TABS.findIndex((t) => t.path === location.pathname);
        if (dx < -20 && currentIdx >= 0 && currentIdx < PRIMARY_MOBILE_TABS.length - 1) {
          setSwipeFeedback({
            kind: 'next-tab',
            label: PRIMARY_MOBILE_TABS[currentIdx + 1].label,
            dx,
          });
        } else if (dx > 20 && currentIdx > 0) {
          setSwipeFeedback({
            kind: 'prev-tab',
            label: PRIMARY_MOBILE_TABS[currentIdx - 1].label,
            dx,
          });
        }
      }
    },
    [drawerOpen, isAuthenticated, isRootTab, location.pathname, setSwipeFeedback]
  );

  const handleTouchEnd = useCallback(() => {
    const state = touchRef.current;
    if (!state.active) {
      setSwipeFeedback(null);
      return;
    }

    const { dx, dy, startX, lockedAxis } = state;
    touchRef.current.active = false;
    setSwipeFeedback(null);

    if (lockedAxis !== 'x' && Math.abs(dx) < Math.abs(dy) * 1.35) {
      return;
    }

    const SWIPE_THRESHOLD = 68;

    if (drawerOpen && dx < -SWIPE_THRESHOLD) {
      closeDrawer();
      return;
    }

    if (!drawerOpen && !isRootTab && dx > SWIPE_THRESHOLD) {
      goBackSafely();
      return;
    }

    if (!drawerOpen && isRootTab && startX <= 28 && dx > SWIPE_THRESHOLD) {
      openDrawer();
      return;
    }

    if (!drawerOpen && isRootTab && isAuthenticated && Math.abs(dx) > SWIPE_THRESHOLD) {
      switchAdjacentTab(dx < 0 ? 'next' : 'prev');
    }
  }, [
    closeDrawer,
    drawerOpen,
    goBackSafely,
    isAuthenticated,
    isRootTab,
    openDrawer,
    setSwipeFeedback,
    switchAdjacentTab,
  ]);

  // Reset scroll to top on primary tab/page switches cleanly
  useEffect(() => {
    if (navTransitionDir && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [location.pathname, navTransitionDir]);

  const handleLogout = useCallback(() => {
    closeDrawer();
    logout?.();
    navigate('/');
  }, [closeDrawer, logout, navigate]);

  const primaryLinks = [
    { path: '/lobby', label: 'Debate Lobby', icon: Swords },
    { path: '/dashboard', label: 'Stats & DNA', icon: BarChart3 },
    { path: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { path: '/history', label: 'Debate History', icon: History },
    { path: '/profile', label: 'Profile', icon: User },
  ];

  const resourceLinks = [
    { path: '/gd-topics', label: 'Campus GD Topics', icon: BookOpen },
    { path: '/pricing', label: 'Pricing & Passes', icon: CreditCard },
    { path: '/feedback', label: 'Feedback & Support', icon: MessageSquare },
    { path: '/about', label: 'About DebateForge', icon: Info },
  ];

  return (
    <div
      className={`df-shell-root ${drawerOpen ? 'df-shell-root--drawer-open' : ''}`}
      data-testid="mobile-nav-shell"
    >
      {/* 7. Push-over Drawer */}
      {shellEnabled && (
        <aside
          className={`df-push-drawer ${drawerOpen ? 'df-push-drawer--open' : ''}`}
          aria-label="Navigation drawer"
          aria-hidden={!drawerOpen}
          data-testid="push-over-drawer"
        >
          <div className="df-drawer-header">
            <Link to={isAuthenticated ? '/lobby' : '/'} className="df-drawer-brand" onClick={closeDrawer}>
              <Swords size={18} strokeWidth={1.8} />
              <span>DebateForge</span>
            </Link>
            <button
              type="button"
              className="df-drawer-close"
              onClick={closeDrawer}
              aria-label="Close navigation drawer"
              data-testid="drawer-close-btn"
            >
              <X size={18} strokeWidth={1.8} />
            </button>
          </div>

          {isAuthenticated && user && (
            <Link to="/profile" className="df-drawer-user" onClick={closeDrawer}>
              <div className="df-drawer-avatar" aria-hidden="true">
                {(user.username || 'D')[0].toUpperCase()}
              </div>
              <div className="df-drawer-user-meta">
                <div className="df-drawer-username">{user.username || 'Debater'}</div>
                <div className="df-drawer-elo">{user.eloRating ?? 1000} ELO</div>
              </div>
            </Link>
          )}

          {drawerOpen && (
            <div className="df-drawer-scroll">
              {isAuthenticated && (
                <div className="df-drawer-section">
                  <div className="df-drawer-section-label">Arena</div>
                  {primaryLinks.map(({ path, label, icon: Icon }) => {
                    const active = location.pathname === path;
                    return (
                      <Link
                        key={path}
                        to={path}
                        className={`df-drawer-link ${active ? 'df-drawer-link--active' : ''}`}
                        onClick={closeDrawer}
                      >
                        <Icon size={17} strokeWidth={1.75} />
                        <span>{label}</span>
                      </Link>
                    );
                  })}
                  {isAdmin && (
                    <Link
                      to="/admin"
                      className={`df-drawer-link ${location.pathname.startsWith('/admin') ? 'df-drawer-link--active' : ''}`}
                      onClick={closeDrawer}
                    >
                      <Shield size={17} strokeWidth={1.75} />
                      <span>Admin Panel</span>
                    </Link>
                  )}
                </div>
              )}

              <div className="df-drawer-section">
                <div className="df-drawer-section-label">Explore</div>
                {resourceLinks.map(({ path, label, icon: Icon }) => {
                  const active = location.pathname === path;
                  return (
                    <Link
                      key={path}
                      to={path}
                      className={`df-drawer-link ${active ? 'df-drawer-link--active' : ''}`}
                      onClick={closeDrawer}
                    >
                      <Icon size={17} strokeWidth={1.75} />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </div>

              <div className="df-drawer-footer">
                <button
                  type="button"
                  className="df-drawer-action-btn"
                  onClick={openSearchSheet}
                >
                  <Search size={16} strokeWidth={1.75} />
                  <span>Search</span>
                </button>
                <div className="df-drawer-theme-row">
                  <span>Theme</span>
                  <ThemeToggle compact />
                </div>
                {isAuthenticated ? (
                  <button
                    type="button"
                    className="df-drawer-action-btn df-drawer-action-btn--danger"
                    onClick={handleLogout}
                  >
                    <LogOut size={16} strokeWidth={1.75} />
                    <span>Log out</span>
                  </button>
                ) : (
                  <Link to="/login" className="df-drawer-action-btn" onClick={closeDrawer}>
                    <LogIn size={16} strokeWidth={1.75} />
                    <span>Sign in</span>
                  </Link>
                )}
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Stage pushed over horizontally when drawer is open */}
      <div
        ref={stageRef}
        className={`df-shell-stage ${drawerOpen ? 'df-shell-stage--pushed' : ''} ${
          navTransitionDir ? `df-shell-stage--enter-${navTransitionDir}` : ''
        }`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        data-testid="shell-stage"
      >
        {drawerOpen && (
          <button
            type="button"
            className="df-drawer-scrim"
            onClick={closeDrawer}
            aria-label="Dismiss navigation drawer"
            data-testid="drawer-scrim"
          />
        )}

        {/* 9. Collapsing Title Mobile Top Bar */}
        {showMobileTopBar && (
          <header
            className={`df-mobile-topbar ${isTitleCollapsed ? 'df-mobile-topbar--collapsed' : ''}`}
            data-testid="mobile-topbar"
          >
            <div className="df-mobile-topbar-left">
              <button
                type="button"
                className="df-topbar-icon-btn"
                onClick={toggleDrawer}
                aria-label={drawerOpen ? 'Close navigation drawer' : 'Open navigation drawer'}
                aria-expanded={drawerOpen}
                data-testid="mobile-drawer-toggle"
              >
                {drawerOpen ? <X size={18} strokeWidth={1.8} /> : <PanelLeft size={18} strokeWidth={1.8} />}
              </button>

              {!isRootTab && (
                <button
                  type="button"
                  className="df-topbar-icon-btn"
                  onClick={goBackSafely}
                  aria-label="Go back"
                  data-testid="mobile-back-btn"
                >
                  <ArrowLeft size={18} strokeWidth={1.8} />
                </button>
              )}
            </div>

            <div className="df-mobile-topbar-center" aria-live="polite">
              <span
                className={`df-topbar-brand ${isTitleCollapsed ? 'df-topbar-brand--hidden' : ''}`}
                aria-hidden={isTitleCollapsed}
              >
                DebateForge
              </span>
              <span
                className={`df-topbar-collapsed-title ${isTitleCollapsed ? 'df-topbar-collapsed-title--visible' : ''}`}
                data-testid="mobile-collapsing-title"
              >
                {routeTitle}
              </span>
            </div>

            <div className="df-mobile-topbar-right">
              <button
                type="button"
                className="df-topbar-icon-btn"
                onClick={openSearchSheet}
                aria-label="Open search"
                data-testid="mobile-topbar-search"
              >
                <Search size={17} strokeWidth={1.8} />
              </button>
              <ThemeToggle compact />
            </div>
          </header>
        )}

        {/* Live Swipe Hint Pill during horizontal touch drags */}
        {swipeFeedback && (
          <div
            className={`df-swipe-pill df-swipe-pill--${
              swipeFeedback.kind === 'next-tab' || swipeFeedback.kind === 'close-drawer' ? 'right' : 'left'
            }`}
            role="status"
            aria-live="polite"
            data-testid="swipe-feedback-pill"
          >
            {swipeFeedback.kind === 'next-tab' ? (
              <>
                <span>{swipeFeedback.label}</span>
                <ArrowRight size={14} strokeWidth={2} />
              </>
            ) : (
              <>
                <ArrowLeft size={14} strokeWidth={2} />
                <span>{swipeFeedback.label}</span>
              </>
            )}
          </div>
        )}

        {children}
      </div>
    </div>
  );
}
