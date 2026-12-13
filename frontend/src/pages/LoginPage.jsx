import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SEOHead from '../components/SEOHead';
import '../styles/auth.css';
import AnimatedPasswordInput from '../components/AnimatedPasswordInput';
import TurnstileWidget, { getTurnstileSiteKey } from '../components/TurnstileWidget';
import { sanitizeRedirectPath } from '../utils/url';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showLoading, setShowLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (getTurnstileSiteKey() && !turnstileToken) {
      setError('Please complete the security check before continuing.');
      return;
    }
    setLoading(true);
    // Add a small delay to prevent flickering for fast responses
    setTimeout(() => setShowLoading(true), 100);

    try {
      const res = await axios.post(
        '/api/auth/login',
        turnstileToken ? { email, password, turnstileToken } : { email, password },
        { baseURL: process.env.REACT_APP_API_URL || '', withCredentials: true }
      );
      login(res.data.token, res.data.user);
      toast.success('Welcome back!');
      
      const userData = res.data.user;
      const userRole = userData?.role ? String(userData.role).replace(/["'\\]/g, '').trim().toLowerCase() : '';
      const from = location.state?.from;
      let returnDestination = '';
      if (typeof from === 'string' && from.trim()) {
        returnDestination = from;
      } else if (from && typeof from === 'object' && from.pathname) {
        returnDestination = `${from.pathname}${from.search || ''}${from.hash || ''}`;
      }

      let savedRedirect = '';
      try {
        savedRedirect = sessionStorage.getItem('df_post_login_redirect') || '';
        if (savedRedirect) sessionStorage.removeItem('df_post_login_redirect');
      } catch { /* ignore */ }

      const fallbackDest = userRole === 'admin' ? '/admin' : '/lobby';
      const safeReturn = sanitizeRedirectPath(returnDestination, '');
      const safeSaved = sanitizeRedirectPath(savedRedirect, '');
      const target = safeReturn || safeSaved || fallbackDest;
      navigate(target, { replace: true });
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.message || err.message || 'Login failed. Please try again.';
      setError(msg);
      toast.error(msg);
      setTurnstileToken('');
      setTurnstileReset((n) => n + 1);
    } finally {
      // Add delay to ensure smooth transition
      setTimeout(() => {
        setLoading(false);
        setShowLoading(false);
      }, 300);
    }
  };

  return (
    <div className="df-center">
      <SEOHead title="Sign In" noindex />
      <div className="auth-card" style={{ position: 'relative' }}>
        {showLoading && (
          <div className="auth-loading-overlay active">
            <div className="loading-content">
              <div className="auth-simple-spinner"></div>
              <div className="loading-text">Signing in...</div>
            </div>
          </div>
        )}
        <div className="auth-logo">
          <span className="auth-logo-icon">⚔</span>
          <h1 className="auth-title">DebateForge</h1>
          <p className="auth-subtitle">Sharpen your arguments</p>
        </div>

        <form 
          className={`auth-form ${loading ? 'loading' : ''}`}
          onSubmit={handleSubmit}
        >
          <div className="auth-field">
            <label className="auth-label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              className="auth-input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor="password">
              Password
            </label>
            <AnimatedPasswordInput
              id="password"
              className="auth-input"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>

          {error && <p className="auth-error">{error}</p>}

          <div style={{ textAlign: 'right', marginTop: '-8px' }}>
            <Link to="/forgot-password" className="auth-link" style={{ fontSize: '0.78rem' }}>
              Forgot Password?
            </Link>
          </div>

          <TurnstileWidget
            action="login"
            resetSignal={turnstileReset}
            onVerify={(token) => setTurnstileToken(token)}
            onExpire={() => setTurnstileToken('')}
            onError={() => setTurnstileToken('')}
          />

          <button
            className={`auth-submit ${loading ? 'loading' : ''}`}
            type="submit"
            disabled={loading}
          >
            <div className="button-content">
              Sign In
            </div>
            <div className="loading-content">
              <div className="auth-simple-spinner"></div>
              <span className="loading-text">Signing in…</span>
            </div>
          </button>
        </form>

        <p className="auth-switch" style={{ marginTop: 14, fontSize: '0.75rem', opacity: 0.8 }}>
          By signing in, you agree to our{' '}
          <Link to="/terms" className="auth-link">Terms</Link> &amp;{' '}
          <Link to="/privacy" className="auth-link">Privacy Policy</Link>.
        </p>

        <p className="auth-switch">
          Don't have an account?{' '}
          <Link to="/register" state={location.state} className="auth-link">
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
