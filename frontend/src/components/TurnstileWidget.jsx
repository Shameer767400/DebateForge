import React, { useEffect, useRef } from 'react';

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptLoadPromise = null;

export function getTurnstileSiteKey() {
  const viteKey = typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_TURNSTILE_SITE_KEY
    : '';
  const craKey = typeof process !== 'undefined' && process.env
    ? process.env.REACT_APP_TURNSTILE_SITE_KEY
    : '';
  return String(viteKey || craKey || '').trim();
}

function loadTurnstileScript() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-cf-turnstile="true"]');
    if (existing) {
      if (window.turnstile) {
        resolve(window.turnstile);
        return;
      }
      existing.addEventListener('load', () => resolve(window.turnstile), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Turnstile script')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.cfTurnstile = 'true';
    script.onload = () => resolve(window.turnstile || null);
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Failed to load Turnstile script'));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

/**
 * Renders Cloudflare Turnstile widget when VITE_TURNSTILE_SITE_KEY or
 * REACT_APP_TURNSTILE_SITE_KEY is configured; renders null otherwise so local
 * development and unconfigured deployments work seamlessly.
 */
export default function TurnstileWidget({
  action = 'auth',
  resetSignal = 0,
  onVerify,
  onExpire,
  onError,
}) {
  const siteKey = getTurnstileSiteKey();
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const callbacksRef = useRef({ onVerify, onExpire, onError });
  callbacksRef.current = { onVerify, onExpire, onError };

  useEffect(() => {
    if (!siteKey || !containerRef.current) return undefined;

    let cancelled = false;

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !turnstile || !containerRef.current) return;
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: 'dark',
          callback: (token) => {
            callbacksRef.current.onVerify?.(token || '');
          },
          'expired-callback': () => {
            callbacksRef.current.onExpire?.();
          },
          'error-callback': () => {
            callbacksRef.current.onError?.();
          },
        });
      })
      .catch(() => {
        callbacksRef.current.onError?.();
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup failure
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (!resetSignal || widgetIdRef.current === null || !window.turnstile?.reset) {
      return;
    }
    try {
      window.turnstile.reset(widgetIdRef.current);
    } catch {
      // ignore reset failure if widget is unmounted
    }
  }, [resetSignal]);

  if (!siteKey) return null;

  return (
    <div
      className="auth-turnstile-wrap"
      style={{
        display: 'flex',
        justifyContent: 'center',
        margin: '4px 0 8px',
        minHeight: '65px',
      }}
    >
      <div ref={containerRef} data-testid="turnstile-container" />
    </div>
  );
}
