import React, { useState, useEffect, useRef } from 'react';

/**
 * Reusable copy-to-clipboard button with navigator.clipboard + textarea fallback.
 */
export default function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied!',
  className = '',
  style,
  onCopied,
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async (e) => {
    if (e) e.stopPropagation();
    const content = String(text ?? '');
    if (!content) return;

    let ok = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && typeof document !== 'undefined') {
      try {
        const el = document.createElement('textarea');
        el.value = content;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        ok = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      onCopied?.(content);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <button
      type="button"
      className={`df-copy-btn ${copied ? 'df-copy-btn--copied' : ''} ${className}`.trim()}
      style={style}
      onClick={handleCopy}
      aria-label={copied ? copiedLabel : label}
      data-testid="copy-button"
    >
      <span aria-hidden="true">{copied ? '✓' : '📋'}</span>
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}
