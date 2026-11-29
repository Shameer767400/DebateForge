import React, { useState } from 'react';

export default function FaqAccordion({ items = [], title = 'Frequently Asked Questions', subtitle }) {
  const [openIndex, setOpenIndex] = useState(0);

  if (!items.length) return null;

  return (
    <section className="df-faq-section" id="faq">
      <div style={{ textAlign: 'center' }}>
        <div className="lp-section-label">FAQ</div>
        <h2 className="lp-section-title" style={{ marginTop: 6 }}>{title}</h2>
        {subtitle && (
          <p className="lp-section-sub" style={{ marginTop: 8 }}>{subtitle}</p>
        )}
      </div>

      <div className="df-faq-list">
        {items.map((item, i) => {
          const isOpen = openIndex === i;
          return (
            <div
              key={item.q}
              className={`df-faq-item ${isOpen ? 'df-faq-item--open' : ''}`}
            >
              <button
                type="button"
                className="df-faq-trigger"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? -1 : i)}
              >
                <span>{item.q}</span>
                <span aria-hidden="true" style={{ fontSize: '1.15rem', color: 'var(--accent-user, #00ff87)' }}>
                  {isOpen ? '−' : '+'}
                </span>
              </button>
              {isOpen && (
                <div className="df-faq-answer">{item.a}</div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
