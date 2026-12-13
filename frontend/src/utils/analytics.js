/**
 * Consent-gated Google Analytics 4 (GA4) tracking & UTM attribution helpers.
 * No-ops gracefully when GA is not configured, blocked, or cookie consent is declined.
 */

const CONSENT_KEY = 'df_cookie_consent';
const UTM_STORAGE_KEY = 'df_utm_params';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref'];

export function getCookieConsentChoice() {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage?.getItem(CONSENT_KEY) || '';
  } catch {
    return '';
  }
}

export function hasAnalyticsConsent() {
  return getCookieConsentChoice() === 'accepted';
}

export function isAnalyticsDeclined() {
  return getCookieConsentChoice() === 'essential';
}

export function clearAnalyticsTracking(gaMeasurementId) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.removeItem(UTM_STORAGE_KEY);
    window.sessionStorage?.removeItem(UTM_STORAGE_KEY);
    const id = gaMeasurementId || (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GA_MEASUREMENT_ID) || '';
    if (id) {
      window[`ga-disable-${id}`] = true;
    }
  } catch {
    /* ignore storage cleanup errors */
  }
}

export function initGA4IfConsented(measurementId) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const gaMeasurementId =
    measurementId ||
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GA_MEASUREMENT_ID) ||
    '';
  if (!gaMeasurementId || !hasAnalyticsConsent()) {
    return false;
  }

  window[`ga-disable-${gaMeasurementId}`] = false;
  if (document.querySelector('script[data-df-ga4="true"]')) {
    return true;
  }

  const script = document.createElement('script');
  script.async = true;
  script.dataset.dfGa4 = 'true';
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', gaMeasurementId, {
    send_page_view: true,
    anonymize_ip: true,
  });
  return true;
}

export function captureUtmParams(searchString) {
  if (typeof window === 'undefined' || isAnalyticsDeclined()) return {};
  const rawSearch = typeof searchString === 'string' ? searchString : window.location.search;
  if (!rawSearch) return getStoredUtmParams();

  try {
    const params = new URLSearchParams(rawSearch);
    const captured = {};
    UTM_KEYS.forEach((key) => {
      const val = params.get(key);
      if (val && val.trim()) {
        captured[key] = val.trim().slice(0, 120);
      }
    });

    if (Object.keys(captured).length > 0) {
      const payload = {
        ...captured,
        landing_path: window.location.pathname || '/',
        captured_at: new Date().toISOString(),
      };
      window.sessionStorage?.setItem(UTM_STORAGE_KEY, JSON.stringify(payload));
      window.localStorage?.setItem(UTM_STORAGE_KEY, JSON.stringify(payload));
      return payload;
    }
  } catch {
    /* ignore URL/storage parsing errors */
  }
  return getStoredUtmParams();
}

export function getStoredUtmParams() {
  if (typeof window === 'undefined' || isAnalyticsDeclined()) return {};
  try {
    const raw =
      window.sessionStorage?.getItem(UTM_STORAGE_KEY) ||
      window.localStorage?.getItem(UTM_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function trackPageView(pagePath, pageTitle) {
  if (typeof window === 'undefined' || isAnalyticsDeclined() || typeof window.gtag !== 'function') return;
  try {
    const utm = getStoredUtmParams();
    window.gtag('event', 'page_view', {
      page_path: pagePath || window.location.pathname + window.location.search,
      page_title: pageTitle || document.title,
      page_location: window.location.href,
      ...(utm.utm_source ? { campaign_source: utm.utm_source, utm_source: utm.utm_source } : {}),
      ...(utm.utm_medium ? { campaign_medium: utm.utm_medium, utm_medium: utm.utm_medium } : {}),
      ...(utm.utm_campaign ? { campaign_name: utm.utm_campaign, utm_campaign: utm.utm_campaign } : {}),
      ...(utm.ref ? { referral_code: utm.ref } : {}),
    });
  } catch {
    /* ignore analytics errors */
  }
}

export function trackEvent(eventName, params = {}) {
  if (typeof window === 'undefined' || isAnalyticsDeclined() || typeof window.gtag !== 'function') return;
  try {
    const utm = getStoredUtmParams();
    window.gtag('event', eventName, {
      ...(utm.utm_source ? { utm_source: utm.utm_source } : {}),
      ...(utm.utm_medium ? { utm_medium: utm.utm_medium } : {}),
      ...(utm.utm_campaign ? { utm_campaign: utm.utm_campaign } : {}),
      ...(utm.ref ? { referral_code: utm.ref } : {}),
      ...params,
    });
  } catch {
    /* ignore analytics errors */
  }
}
