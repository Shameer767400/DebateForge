import React, { useEffect } from 'react';

/**
 * Accessible confirmation modal replacing browser-native window.confirm().
 */
export default function ConfirmModal({
  isOpen,
  title = 'Confirm Action',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) {
        onCancel?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="df-modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) onCancel?.();
      }}
    >
      <div
        className="df-confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="df-confirm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="df-confirm-title" style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800 }}>
          {title}
        </h3>
        {message && (
          <p style={{ margin: '0 0 20px', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            {message}
          </p>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="df-cookie-btn"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'df-cookie-btn' : 'df-cookie-btn df-cookie-btn--primary'}
            style={
              danger
                ? {
                    background: 'rgba(255, 51, 102, 0.16)',
                    borderColor: 'rgba(255, 51, 102, 0.45)',
                    color: '#ff5c85',
                  }
                : undefined
            }
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Please wait…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
