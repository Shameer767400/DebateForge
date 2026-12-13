import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

export const PRIMARY_MOBILE_TABS = [
  { path: '/lobby', label: 'Lobby', title: 'Choose Your Debate' },
  { path: '/dashboard', label: 'Stats', title: 'Analytics Dashboard' },
  { path: '/leaderboard', label: 'Ranks', title: 'Global Leaderboard' },
  { path: '/history', label: 'History', title: 'Debate History' },
  { path: '/profile', label: 'Profile', title: 'Debater Profile' },
];

const ROUTE_TITLES = {
  '/lobby': 'Choose Your Debate',
  '/dashboard': 'Dashboard',
  '/leaderboard': 'Leaderboard',
  '/history': 'Debate History',
  '/profile': 'Profile',
  '/pricing': 'Pricing & Passes',
  '/gd-topics': 'Campus GD Topics',
  '/feedback': 'Feedback & Support',
  '/about': 'About DebateForge',
  '/privacy': 'Privacy Policy',
  '/terms': 'Terms of Service',
  '/refund-policy': 'Refund Policy',
  '/cookie-policy': 'Cookie Policy',
  '/contact': 'Contact & Grievance',
};

const HIDDEN_CHROME_PREFIXES = ['/debate/', '/admin', '/reset-password', '/verify-email'];
const AUTH_PATHS = ['/', '/login', '/register', '/forgot-password', '/verify-email-otp'];

const MobileNavContext = createContext(null);

export function getMobileRouteMeta(pathname) {
  if (pathname.startsWith('/join/')) {
    return { title: 'Join GD Room', isRootTab: false, showShell: true };
  }
  const title = ROUTE_TITLES[pathname] || 'DebateForge';
  const isRootTab = PRIMARY_MOBILE_TABS.some((t) => t.path === pathname);
  const hidden =
    AUTH_PATHS.includes(pathname) ||
    HIDDEN_CHROME_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  return { title, isRootTab, showShell: !hidden };
}

export function MobileNavProvider({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [scrollY, setScrollY] = useState(0);
  const [isBarShrunk, setIsBarShrunk] = useState(false);
  const [isTitleCollapsed, setIsTitleCollapsed] = useState(false);
  const [swipeFeedback, setSwipeFeedback] = useState(null);
  const [navTransitionDir, setNavTransitionDir] = useState('');

  const lastScrollYRef = useRef(0);
  const transitionTimerRef = useRef(null);

  const meta = useMemo(() => getMobileRouteMeta(location.pathname), [location.pathname]);
  const shellEnabled = meta.showShell;

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
    setSwipeFeedback(null);
  }, [location.pathname, location.search]);

  // Reset transition class after animation completes
  const triggerTabTransition = useCallback((dir) => {
    setNavTransitionDir(dir);
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => {
      setNavTransitionDir('');
    }, 280);
  }, []);

  useEffect(() => () => {
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
  }, []);

  // Scroll tracking for "Shrinks on scroll" (#1) and "Collapsing title" (#9)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let rafPending = false;
    let rafId = null;

    const updateFromScroll = () => {
      rafPending = false;
      rafId = null;
      const y = Math.max(0, window.scrollY || window.pageYOffset || 0);
      const prev = lastScrollYRef.current;
      const delta = y - prev;
      lastScrollYRef.current = y;

      setScrollY(y);
      setIsTitleCollapsed(y >= 44);

      if (y <= 32) {
        setIsBarShrunk(false);
      } else if (delta > 6 && y > 64) {
        setIsBarShrunk(true);
      } else if (delta < -6) {
        setIsBarShrunk(false);
      }

      // Smooth 0..1 CSS progress variable for collapsing headers
      const progress = Math.min(1, y / 72);
      document.documentElement.style.setProperty('--df-title-collapse', progress.toFixed(3));
    };

    const onScroll = () => {
      if (!rafPending) {
        rafPending = true;
        rafId = window.requestAnimationFrame(updateFromScroll);
      }
    };

    updateFromScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafPending && rafId != null) window.cancelAnimationFrame(rafId);
      document.documentElement.style.removeProperty('--df-title-collapse');
    };
  }, [location.pathname]);

  // Close drawer with Escape key
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const openSearchSheet = useCallback(() => {
    setDrawerOpen(false);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('df:open-search'));
    }
  }, []);

  const goBackSafely = useCallback(() => {
    triggerTabTransition('back');
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(isAuthenticated ? '/lobby' : '/');
    }
  }, [isAuthenticated, navigate, triggerTabTransition]);

  const switchAdjacentTab = useCallback(
    (direction) => {
      if (loading || !isAuthenticated) return false;
      const currentIdx = PRIMARY_MOBILE_TABS.findIndex((t) => t.path === location.pathname);
      if (currentIdx === -1) return false;
      const nextIdx = direction === 'next' ? currentIdx + 1 : currentIdx - 1;
      if (nextIdx < 0 || nextIdx >= PRIMARY_MOBILE_TABS.length) return false;
      triggerTabTransition(direction === 'next' ? 'left' : 'right');
      navigate(PRIMARY_MOBILE_TABS[nextIdx].path);
      return true;
    },
    [isAuthenticated, loading, location.pathname, navigate, triggerTabTransition]
  );

  const value = useMemo(
    () => ({
      drawerOpen,
      setDrawerOpen,
      openDrawer: () => setDrawerOpen(true),
      closeDrawer: () => setDrawerOpen(false),
      toggleDrawer: () => setDrawerOpen((prev) => !prev),
      scrollY,
      isBarShrunk,
      setIsBarShrunk,
      isTitleCollapsed,
      routeTitle: meta.title,
      isRootTab: meta.isRootTab,
      shellEnabled,
      swipeFeedback,
      setSwipeFeedback,
      navTransitionDir,
      triggerTabTransition,
      openSearchSheet,
      goBackSafely,
      switchAdjacentTab,
    }),
    [
      drawerOpen,
      scrollY,
      isBarShrunk,
      isTitleCollapsed,
      meta.title,
      meta.isRootTab,
      shellEnabled,
      swipeFeedback,
      navTransitionDir,
      triggerTabTransition,
      openSearchSheet,
      goBackSafely,
      switchAdjacentTab,
    ]
  );

  return <MobileNavContext.Provider value={value}>{children}</MobileNavContext.Provider>;
}

export function useMobileNav() {
  return useContext(MobileNavContext);
}
