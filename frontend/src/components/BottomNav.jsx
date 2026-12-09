import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CreditCard,
  History,
  MessageSquare,
  PanelLeft,
  Plus,
  Search,
  Shield,
  SunMoon,
  Swords,
  Trophy,
  User,
} from './NavIcons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useMobileNav } from '../context/MobileNavContext';
import './BottomNav.css';

const NAV_ITEMS = [
  { path: '/lobby', icon: Swords, label: 'Lobby', anim: 'clash' },
  { path: '/dashboard', icon: BarChart3, label: 'Stats', anim: 'rise' },
  { path: '/leaderboard', icon: Trophy, label: 'Ranks', anim: 'lift' },
  { path: '/history', icon: History, label: 'History', anim: 'rewind' },
  { path: '/profile', icon: User, label: 'Profile', anim: 'pop' },
];

const LONG_PRESS_MS = 420;
const MOVE_CANCEL_PX = 10;

/**
 * BottomNav — Mobile floating pill dock (#1, #2, #3, #5, #6, #8).
 * Only renders when authenticated on protected/app routes (hidden on desktop, /debate/:id, /admin, auth).
 */
export default function BottomNav() {
  const { user, isAuthenticated, loading } = useAuth();
  const themeCtx = useTheme();
  const mobileNav = useMobileNav();
  const location = useLocation();
  const navigate = useNavigate();

  const [menuExpanded, setMenuExpanded] = useState(false);
  const [shortcutTarget, setShortcutTarget] = useState(null);
  const [fallbackShrunk, setFallbackShrunk] = useState(false);

  const holdTimerRef = useRef(null);
  const startPointRef = useRef({ x: 0, y: 0 });
  const suppressClickPathRef = useRef(null);
  const dockRef = useRef(null);

  const publicPaths = ['/', '/login', '/register', '/forgot-password', '/verify-email-otp'];
  const isPublicPage =
    publicPaths.includes(location.pathname) ||
    location.pathname.startsWith('/reset-password') ||
    location.pathname.startsWith('/verify-email');
  const isDebatePage = location.pathname.startsWith('/debate/');
  const isAdminPage = location.pathname.startsWith('/admin');
  const shouldRender = !(loading || !isAuthenticated || isPublicPage || isDebatePage || isAdminPage);

  // Close expanded menu & shortcuts when route changes or drawer opens
  useEffect(() => {
    setMenuExpanded(false);
    setShortcutTarget(null);
  }, [location.pathname, mobileNav?.drawerOpen]);

  // Fallback scroll shrink handler if rendered without MobileNavProvider (e.g. standalone test)
  useEffect(() => {
    if (mobileNav || !shouldRender || typeof window === 'undefined') return undefined;
    let lastY = window.scrollY || 0;
    const onScroll = () => {
      const y = Math.max(0, window.scrollY || 0);
      if (y <= 32) setFallbackShrunk(false);
      else if (y - lastY > 6 && y > 64) setFallbackShrunk(true);
      else if (y - lastY < -6) setFallbackShrunk(false);
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mobileNav, shouldRender]);

  // Outside click / Escape dismissal for grown menu or shortcut popover
  useEffect(() => {
    if (!menuExpanded && !shortcutTarget) return undefined;
    const handleOutside = (e) => {
      if (dockRef.current && !dockRef.current.contains(e.target)) {
        setMenuExpanded(false);
        setShortcutTarget(null);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setMenuExpanded(false);
        setShortcutTarget(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuExpanded, shortcutTarget]);

  useEffect(() => () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
  }, []);

  const isAdmin =
    user?.role && String(user.role).replace(/["'\\]/g, '').trim().toLowerCase() === 'admin';

  const navItems = useMemo(
    () =>
      isAdmin
        ? [...NAV_ITEMS, { path: '/admin', icon: Shield, label: 'Admin', anim: 'pop' }]
        : NAV_ITEMS,
    [isAdmin]
  );

  const tabShortcutsMap = useMemo(
    () => ({
      '/lobby': [
        { label: 'New 1v1 Debate', icon: Swords, onSelect: () => navigate('/lobby') },
        { label: 'Campus GD Topics', icon: BookOpen, onSelect: () => navigate('/gd-topics') },
        { label: 'Pricing & Passes', icon: CreditCard, onSelect: () => navigate('/pricing') },
      ],
      '/dashboard': [
        { label: 'Analytics Overview', icon: BarChart3, onSelect: () => navigate('/dashboard') },
        { label: 'Past Debates', icon: History, onSelect: () => navigate('/history') },
        { label: 'Debate Lobby', icon: Swords, onSelect: () => navigate('/lobby') },
      ],
      '/leaderboard': [
        { label: 'Global Ranks', icon: Trophy, onSelect: () => navigate('/leaderboard') },
        { label: 'Debate Lobby', icon: Swords, onSelect: () => navigate('/lobby') },
        { label: 'Feedback', icon: MessageSquare, onSelect: () => navigate('/feedback') },
      ],
      '/history': [
        { label: 'All Debates', icon: History, onSelect: () => navigate('/history') },
        { label: 'Stats & DNA', icon: BarChart3, onSelect: () => navigate('/dashboard') },
      ],
      '/profile': [
        { label: 'My Profile', icon: User, onSelect: () => navigate('/profile') },
        {
          label: themeCtx?.isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode',
          icon: SunMoon,
          onSelect: () => themeCtx?.toggleTheme?.(),
        },
        { label: 'Send Feedback', icon: MessageSquare, onSelect: () => navigate('/feedback') },
      ],
      '/admin': [
        { label: 'Admin Overview', icon: Shield, onSelect: () => navigate('/admin') },
        { label: 'Return to Lobby', icon: Swords, onSelect: () => navigate('/lobby') },
      ],
    }),
    [navigate, themeCtx]
  );

  const handleSearchClick = useCallback(() => {
    setMenuExpanded(false);
    setShortcutTarget(null);
    if (mobileNav?.openSearchSheet) {
      mobileNav.openSearchSheet();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('df:open-search'));
    }
  }, [mobileNav]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const handleTabPointerDown = useCallback(
    (path, e) => {
      clearHoldTimer();
      suppressClickPathRef.current = null;
      startPointRef.current = { x: e.clientX || 0, y: e.clientY || 0 };
      holdTimerRef.current = setTimeout(() => {
        suppressClickPathRef.current = path;
        setMenuExpanded(false);
        setShortcutTarget(path);
        mobileNav?.setIsBarShrunk?.(false);
      }, LONG_PRESS_MS);
    },
    [clearHoldTimer, mobileNav]
  );

  const handleTabPointerMove = useCallback(
    (e) => {
      if (!holdTimerRef.current) return;
      const dx = Math.abs((e.clientX || 0) - startPointRef.current.x);
      const dy = Math.abs((e.clientY || 0) - startPointRef.current.y);
      if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
        clearHoldTimer();
      }
    },
    [clearHoldTimer]
  );

  const handleTabClick = useCallback(
    (path, e) => {
      clearHoldTimer();
      if (suppressClickPathRef.current === path) {
        e.preventDefault();
        suppressClickPathRef.current = null;
        return;
      }
      setMenuExpanded(false);
      setShortcutTarget(null);
    },
    [clearHoldTimer]
  );

  const handleTabContextMenu = useCallback(
    (path, e) => {
      e.preventDefault();
      clearHoldTimer();
      setMenuExpanded(false);
      setShortcutTarget(path);
      mobileNav?.setIsBarShrunk?.(false);
    },
    [clearHoldTimer, mobileNav]
  );

  if (!shouldRender) {
    return null;
  }

  const rawShrunk = mobileNav ? mobileNav.isBarShrunk : fallbackShrunk;
  const isShrunk = rawShrunk && !menuExpanded && !shortcutTarget;
  const shortcutsList = shortcutTarget ? tabShortcutsMap[shortcutTarget] || [] : [];
  const shortcutTitle =
    navItems.find((item) => item.path === shortcutTarget)?.label || 'Quick shortcuts';

  const quickMenuItems = [
    { label: 'GD Topics', icon: BookOpen, onClick: () => navigate('/gd-topics') },
    { label: 'Pricing', icon: CreditCard, onClick: () => navigate('/pricing') },
    { label: 'Feedback', icon: MessageSquare, onClick: () => navigate('/feedback') },
    {
      label: themeCtx?.isLight ? 'Dark Theme' : 'Light Theme',
      icon: SunMoon,
      onClick: () => themeCtx?.toggleTheme?.(),
    },
    {
      label: 'Side Drawer',
      icon: PanelLeft,
      onClick: () => {
        setMenuExpanded(false);
        mobileNav?.openDrawer?.();
      },
    },
    { label: 'Search', icon: Search, onClick: handleSearchClick },
  ];

  return (
    <div
      ref={dockRef}
      className={`bottom-nav-dock ${isShrunk ? 'bottom-nav-dock--shrunk' : ''}`}
      data-testid="bottom-nav-dock"
    >
      {/* 8. Hold for shortcuts popover */}
      {shortcutTarget && shortcutsList.length > 0 && (
        <div
          className="bottom-shortcuts-popover"
          role="menu"
          aria-label={`${shortcutTitle} shortcuts`}
          data-testid="tab-shortcuts-menu"
        >
          <div className="bottom-shortcuts-header">{shortcutTitle} shortcuts</div>
          {shortcutsList.map(({ label, icon: ShortcutIcon, onSelect }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              className="bottom-shortcut-item"
              onClick={() => {
                setShortcutTarget(null);
                onSelect();
              }}
            >
              <ShortcutIcon size={15} strokeWidth={1.75} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}

      <div className="bottom-nav-row">
        {/* 2. Floating pill that #3 grows into a menu and #1 shrinks on scroll */}
        <nav
          className={`bottom-nav ${isShrunk ? 'bottom-nav--shrunk' : ''} ${
            menuExpanded ? 'bottom-nav--expanded' : ''
          }`}
          aria-label="Main navigation"
          data-testid="bottom-nav"
        >
          {/* 3. Grown inline menu panel rising cleanly out of the floating pill */}
          {menuExpanded && (
            <div className="bottom-nav-menu" role="region" aria-label="Quick navigation menu" data-testid="pill-expanded-menu">
              <div className="bottom-nav-menu-title">Quick Menu</div>
              <div className="bottom-nav-menu-grid">
                {quickMenuItems.map(({ label, icon: MenuIcon, onClick }) => (
                  <button
                    key={label}
                    type="button"
                    className="bottom-nav-menu-tile"
                    onClick={() => {
                      setMenuExpanded(false);
                      onClick();
                    }}
                  >
                    <MenuIcon size={16} strokeWidth={1.75} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="bottom-nav-items">
            {navItems.map(({ path, icon: Icon, label, anim }) => {
              const isActive =
                location.pathname === path ||
                (path === '/lobby' && location.pathname.startsWith('/debate/'));
              return (
                <Link
                  key={path}
                  to={path}
                  className={`bottom-nav-item ${isActive ? 'bottom-nav-item--active' : ''} bottom-nav-item--anim-${anim}`}
                  aria-current={isActive ? 'page' : undefined}
                  aria-haspopup="menu"
                  onPointerDown={(e) => handleTabPointerDown(path, e)}
                  onPointerMove={handleTabPointerMove}
                  onPointerUp={clearHoldTimer}
                  onPointerCancel={clearHoldTimer}
                  onPointerLeave={clearHoldTimer}
                  onContextMenu={(e) => handleTabContextMenu(path, e)}
                  onClick={(e) => handleTabClick(path, e)}
                >
                  <span className="bottom-nav-icon" aria-hidden="true">
                    <Icon size={18} strokeWidth={isActive ? 2.1 : 1.75} />
                  </span>
                  <span className="bottom-nav-label">{label}</span>
                </Link>
              );
            })}

            {/* 3. Grows pill into a menu button */}
            <button
              type="button"
              className={`bottom-nav-expand-btn ${menuExpanded ? 'bottom-nav-expand-btn--open' : ''}`}
              onClick={() => {
                setShortcutTarget(null);
                setMenuExpanded((prev) => !prev);
                mobileNav?.setIsBarShrunk?.(false);
              }}
              aria-expanded={menuExpanded}
              aria-label={menuExpanded ? 'Collapse quick menu' : 'Expand quick menu'}
              data-testid="pill-menu-toggle"
            >
              <Plus size={18} strokeWidth={2} />
            </button>
          </div>
        </nav>

        {/* 6. Search at the bottom */}
        <button
          type="button"
          className={`bottom-search-pill ${isShrunk ? 'bottom-search-pill--shrunk' : ''}`}
          onClick={handleSearchClick}
          aria-label="Search site"
          title="Search DebateForge"
          data-testid="bottom-search-btn"
        >
          <Search size={18} strokeWidth={1.85} />
        </button>
      </div>
    </div>
  );
}
