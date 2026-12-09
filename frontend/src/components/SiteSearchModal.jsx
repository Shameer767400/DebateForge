import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SITE_ROUTES_CATALOG, LANDING_FAQ_ITEMS } from '../data/siteCatalog';

const GD_SEARCH_TOPICS = [
  { title: 'Work From Home vs Return to Office', path: '/gd-topics', category: 'GD Topic', keywords: 'wfh rto remote office' },
  { title: 'Generative AI Tools in Coding Tests', path: '/gd-topics', category: 'GD Topic', keywords: 'gen ai copilot interview coding' },
  { title: 'AI Copilots vs Junior Developers', path: '/gd-topics', category: 'GD Topic', keywords: 'junior devs fresher hiring' },
  { title: 'Moonlighting in IT Ethics', path: '/gd-topics', category: 'GD Topic', keywords: 'moonlighting business ethics' },
  { title: '70-Hour Work Week vs Work-Life Balance', path: '/gd-topics', category: 'GD Topic', keywords: 'work life balance gdp' },
  { title: 'Startups: Cash Burn vs Profit', path: '/gd-topics', category: 'GD Topic', keywords: 'startup unit economics cac ltv' },
  { title: 'Electric Vehicles vs Hybrids in India', path: '/gd-topics', category: 'GD Topic', keywords: 'ev sustainability india' },
  { title: 'Telugu & Native Language Technical Training', path: '/gd-topics', category: 'GD Topic', keywords: 'telugu english bilingual' },
];

export default function SiteSearchModal({ isOpen, onClose, initialQuery = '' }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState(initialQuery);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setActiveIdx(0);
    const id = setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const allItems = useMemo(() => {
    const faqItems = LANDING_FAQ_ITEMS.map((item) => ({
      title: item.q,
      path: '/#faq',
      category: 'FAQ',
      keywords: item.a.toLowerCase(),
    }));
    return [...SITE_ROUTES_CATALOG, ...GD_SEARCH_TOPICS, ...faqItems];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 8);
    return allItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [query, allItems]);

  if (!isOpen) return null;

  const selectItem = (item) => {
    onClose?.();
    if (item.path === '/#faq') {
      navigate('/');
      setTimeout(() => {
        document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    navigate(item.path);
  };

  const handleKeyDown = (e) => {
    if (!filtered.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      selectItem(filtered[activeIdx]);
    }
  };

  return (
    <div
      className="df-modal-backdrop df-modal-backdrop--search"
      role="presentation"
      onClick={onClose}
      data-testid="site-search-backdrop"
    >
      <div
        className="df-search-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Search DebateForge"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="df-search-input-row">
          <span aria-hidden="true" style={{ fontSize: '1rem', opacity: 0.7 }}>🔍</span>
          <input
            ref={inputRef}
            type="search"
            className="df-search-input"
            placeholder="Search pages, GD topics, pricing, FAQ…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={handleKeyDown}
            aria-label="Search site pages and topics"
          />
          <button
            type="button"
            className="df-cookie-btn"
            onClick={onClose}
            aria-label="Close search"
          >
            Esc
          </button>
        </div>

        <div className="df-search-results" role="listbox" aria-label="Search results">
          {filtered.length === 0 ? (
            <div style={{ padding: '24px 16px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              No matching pages or topics for “{query}”. Try “GD”, “Telugu”, “Pricing”, or “History”.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={`${item.path}-${item.title}`}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`df-search-item ${idx === activeIdx ? 'df-search-item--active' : ''}`}
                onClick={() => selectItem(item)}
              >
                <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>{item.title}</span>
                <span className="df-search-item-meta">{item.category}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
