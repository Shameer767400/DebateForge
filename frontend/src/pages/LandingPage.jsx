import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiService } from '../services/api.service';
import InteractiveSparringDemo from '../components/InteractiveSparringDemo';
import SEOHead from '../components/SEOHead';
import ThemeToggle from '../components/ThemeToggle';
import FaqAccordion from '../components/FaqAccordion';
import { LANDING_FAQ_ITEMS } from '../data/siteCatalog';
import { BUSINESS_INFO } from '../data/legalInfo';
import '../styles/landing.css';

const FEATURES = [
  { icon: '🎙️', title: 'Voice Debate', desc: 'Argue out loud with low-latency transcription tuned for real debate cadence.' },
  { icon: '👥', title: '4-Seat Campus GD Arena', desc: 'Invite classmates via WhatsApp into a shared Waiting Hall; empty slots auto-fill with AI candidates.' },
  { icon: '🌐', title: 'English & Telugu Voice', desc: 'Speak naturally in English or Telugu with native campus placement coaching and bilingual support.' },
  { icon: '⚠️', title: 'Live Fallacy Radar', desc: 'Real-time detection of slippery slopes, ad hominems, false dichotomies and more.' },
  { icon: '📊', title: 'Individual Evaluation', desc: 'Logic, evidence, clarity scores plus personal GD hiring verdicts for every joined participant.' },
  { icon: '🏆', title: 'Global Leaderboard', desc: 'Compete with students and debaters worldwide and climb the Elo ranks as your skills sharpen.' },
];

const STATS = [
  { value: '5', label: 'Debate & GD Formats' },
  { value: '4-Seat', label: 'Campus GD Waiting Hall' },
  { value: '10+', label: 'Languages Supported' },
  { value: '4', label: 'AI Providers' },
];

const DEMO_CHAPTERS = [
  { id: 0, time: 0, label: '0:00 · Overview' },
  { id: 1, time: 3.2, label: '0:03 · Fallacy Radar' },
  { id: 2, time: 6.7, label: '0:07 · Campus GD & Telugu' },
  { id: 3, time: 10.0, label: '0:10 · Plans & Passes' },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const pageRef = useRef(null);
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [liveReviews, setLiveReviews] = useState([]);
  const [activeChapter, setActiveChapter] = useState(0);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const openSearch = () => {
    setMenuOpen(false);
    window.dispatchEvent(new CustomEvent('df:open-search'));
  };

  /* ── Particle canvas ── */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animId;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles = Array.from({ length: 60 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: Math.random() * 1.5 + 0.4,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      alpha: Math.random() * 0.5 + 0.1,
      color: Math.random() > 0.6 ? '#00ff87' : Math.random() > 0.5 ? '#00aaff' : '#ff3366',
    }));

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = canvas.width;
        if (p.x > canvas.width) p.x = 0;
        if (p.y < 0) p.y = canvas.height;
        if (p.y > canvas.height) p.y = 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      animId = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(animId); window.removeEventListener('resize', resize); };
  }, []);

  /* ── Scroll reveal ── */
  useEffect(() => {
    const els = pageRef.current?.querySelectorAll('.landing-reveal');
    if (!els?.length) return;
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);

  /* ── Mouse parallax on hero orb ── */
  useEffect(() => {
    const handler = (e) => setMousePos({ x: e.clientX / window.innerWidth - 0.5, y: e.clientY / window.innerHeight - 0.5 });
    window.addEventListener('mousemove', handler);
    return () => window.removeEventListener('mousemove', handler);
  }, []);

  /* ── Fetch live community reviews ── */
  useEffect(() => {
    apiService.get('/api/feedback/public?limit=6')
      .then((res) => {
        if (res.data?.feedback?.length) setLiveReviews(res.data.feedback);
      })
      .catch(() => {});
  }, []);

  // Only render authentic user-submitted reviews (no fabricated testimonials)
  const displayTestimonials = liveReviews.map((r) => ({
    quote: `"${r.reviewText}"`,
    author: r.username,
    role: 'DebateForge User',
    stars: r.rating,
  }));

  return (
    <div className="lp-page" ref={pageRef}>
      <SEOHead
        title="AI Debate & Campus Placement Group Discussion Arena"
        description="Practice real-time voice debates and 4-seat Campus Placement Group Discussions with classmates or AI peers (Aarav, Priya, Karan) in English and Telugu."
        path="/"
      />
      {/* Particle canvas background */}
      <canvas ref={canvasRef} className="lp-canvas" />

      {/* ── Navbar ── */}
      <header className="lp-nav">
        <div className="lp-nav-logo">
          <span className="lp-nav-logo-icon">⚔</span>
          <span className="lp-nav-logo-text">DebateForge</span>
        </div>
        <div className={`lp-nav-links ${menuOpen ? 'lp-nav-links--open' : ''}`}>
          <a href="#how" className="lp-nav-link" onClick={() => setMenuOpen(false)}>How It Works</a>
          <a href="#features" className="lp-nav-link" onClick={() => setMenuOpen(false)}>Features</a>
          <button className="lp-nav-link lp-footer-btn" onClick={() => { navigate('/gd-topics'); setMenuOpen(false); }}>GD Topics</button>
          <button className="lp-nav-link lp-footer-btn" onClick={() => { navigate('/pricing'); setMenuOpen(false); }}>Pricing</button>
          <a href="#faq" className="lp-nav-link" onClick={() => setMenuOpen(false)}>FAQ</a>
          <button className="lp-nav-link lp-footer-btn" onClick={() => { navigate('/about'); setMenuOpen(false); }}>About</button>
          <div className="lp-nav-mobile-only">
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              <button type="button" className="df-search-btn" style={{ flex: 1, justifyContent: 'center' }} onClick={openSearch}>
                🔍 Search Site &amp; Topics
              </button>
              <ThemeToggle />
            </div>
            <button className="lp-nav-signin" onClick={() => { navigate('/login'); setMenuOpen(false); }}>Sign In</button>
            <button className="lp-nav-cta" onClick={() => { navigate('/register'); setMenuOpen(false); }}>Start Free</button>
          </div>
        </div>
        <div className="lp-nav-actions">
          <button
            type="button"
            className="df-search-btn"
            onClick={openSearch}
            aria-label="Search site"
            title="Search site (Cmd/Ctrl + K)"
            data-testid="navbar-search-btn"
          >
            <span aria-hidden="true">🔍</span>
            <span>Search</span>
            <kbd className="df-search-kbd">⌘K</kbd>
          </button>
          <ThemeToggle compact />
          <button className="lp-nav-signin" onClick={() => navigate('/login')}>Sign In</button>
          <button className="lp-nav-cta" onClick={() => navigate('/register')}>Start Free</button>
          <button className="lp-hamburger" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle Navigation" aria-expanded={menuOpen}>
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>
      </header>

      {/* ══════════ HERO ══════════ */}
      <section className="lp-hero" id="top">
        <div className="lp-hero-content">
          <div className="lp-hero-badge landing-reveal">
            <span className="lp-hero-badge-dot" />
            AI-Powered Debate Training Platform
          </div>

          <h1 className="lp-hero-title landing-reveal">
            Debate Smarter.
            <br />
            <span className="lp-hero-accent">Win Every Room.</span>
          </h1>

          <p className="lp-hero-sub landing-reveal">
            The AI opponent that studies your habits, memorizes your fallacies,
            and comes back sharper every round. Stop arguing in the dark —
            see exactly where your reasoning breaks.
          </p>

          <div className="lp-hero-actions landing-reveal">
            <button className="lp-btn-primary" onClick={() => navigate('/register')}>
              <span>Start Debating Free</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
            <button className="lp-btn-secondary" onClick={() => navigate('/login')}>
              Sign In
            </button>
          </div>

          <div className="lp-hero-trust landing-reveal">
            <span className="lp-trust-dot" />
            <span>No credit card required</span>
            <span className="lp-trust-sep">·</span>
            <span className="lp-trust-dot" />
            <span>5 free debates / month</span>
            <span className="lp-trust-sep">·</span>
            <span className="lp-trust-dot" />
            <span>Prepaid passes · No auto-debit</span>
          </div>
        </div>

        {/* Orb visual */}
        <div
          className="lp-hero-visual landing-reveal"
          style={{ transform: `translate(${mousePos.x * 18}px, ${mousePos.y * 14}px)` }}
        >
          <div className="lp-orb-wrap">
            <div className="lp-orb-ring lp-orb-ring--1" />
            <div className="lp-orb-ring lp-orb-ring--2" />
            <div className="lp-orb-ring lp-orb-ring--3" />
            <div className="lp-orb-core">
              <span className="lp-orb-icon">⚔</span>
            </div>
            {/* Floating stat chips */}
            <div className="lp-chip lp-chip--1">🏆 ELO +42</div>
            <div className="lp-chip lp-chip--2">⚠️ Fallacy Caught</div>
            <div className="lp-chip lp-chip--3">📈 Score: 87</div>
            <div className="lp-chip lp-chip--4">🎯 Round 4/6</div>
          </div>
        </div>
      </section>

      {/* ══════════ STATS STRIP ══════════ */}
      <section className="lp-stats-strip">
        {STATS.map((s, i) => (
          <div key={i} className="lp-stat-item landing-reveal">
            <div className="lp-stat-value">{s.value}</div>
            <div className="lp-stat-label">{s.label}</div>
          </div>
        ))}
      </section>

      {/* ══════════ PRODUCT WALKTHROUGH VIDEO ══════════ */}
      <section className="lp-section lp-video-section" id="demo-video">
        <div className="lp-section-label landing-reveal">Watch it in action</div>
        <h2 className="lp-section-title landing-reveal">Inside the AI Debate &amp; GD Arena</h2>
        <p className="lp-section-sub landing-reveal">
          Preview real-time AI rebuttals, live fallacy radar breakdowns, bilingual campus GD topics, and instant UPI sprint passes.
        </p>

        <div className="lp-video-card landing-reveal">
          <div className="lp-video-frame">
            <video
              ref={videoRef}
              className="lp-video-player"
              controls
              playsInline
              preload="metadata"
              poster="/og-preview.jpg"
              aria-label="DebateForge product walkthrough video"
              data-testid="landing-demo-video"
              onTimeUpdate={(e) => {
                const cur = e.currentTarget.currentTime || 0;
                const found = [...DEMO_CHAPTERS].reverse().find((c) => cur >= c.time);
                if (found && found.id !== activeChapter) setActiveChapter(found.id);
              }}
            >
              <source src="/demo.mp4" type="video/mp4" />
              Your browser does not support embedded video playback.
            </video>
          </div>

          <div className="lp-video-chapters" role="group" aria-label="Video chapters">
            {DEMO_CHAPTERS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                className={`lp-video-chapter-btn ${activeChapter === ch.id ? 'lp-video-chapter-btn--active' : ''}`}
                onClick={() => {
                  setActiveChapter(ch.id);
                  const vid = videoRef.current;
                  if (vid) {
                    vid.currentTime = ch.time;
                    const playPromise = vid.play?.();
                    if (playPromise && typeof playPromise.catch === 'function') {
                      playPromise.catch(() => {});
                    }
                  }
                }}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════ INTERACTIVE SPARRING PLAYGROUND ══════════ */}
      <InteractiveSparringDemo />

      {/* ══════════ HOW IT WORKS ══════════ */}
      <section className="lp-section" id="how">
        <div className="lp-section-label landing-reveal">How it works</div>
        <h2 className="lp-section-title landing-reveal">Three steps. Endless rounds.</h2>

        <div className="lp-how-grid">
          {[
            { step: '01', icon: '🎤', title: 'Speak Your Argument', desc: 'State your position naturally by voice or text — no scripts, no prompts. Just how you\'d argue in a real room.' },
            { step: '02', icon: '🤖', title: 'AI Fights Back', desc: 'DebateBot counters with researched facts, calls out your fallacies live, and pushes your position to its breaking point.' },
            { step: '03', icon: '📈', title: 'You Get Sharper', desc: 'Track which fallacies you lean on, see how your scores evolve, and close your weak spots one session at a time.' },
          ].map((item, i) => (
            <div key={i} className="lp-how-card landing-reveal">
              <div className="lp-how-step">{item.step}</div>
              <div className="lp-how-icon">{item.icon}</div>
              <h3 className="lp-how-title">{item.title}</h3>
              <p className="lp-how-desc">{item.desc}</p>
              {i < 2 && <div className="lp-how-arrow">→</div>}
            </div>
          ))}
        </div>
      </section>

      {/* ══════════ FEATURES ══════════ */}
      <section className="lp-section lp-section--dark" id="features">
        <div className="lp-section-label landing-reveal">Inside DebateForge</div>
        <h2 className="lp-section-title landing-reveal">Built for real competitors.</h2>
        <p className="lp-section-sub landing-reveal">Every feature was designed to expose your weaknesses and force you to fix them.</p>

        <div className="lp-features-grid">
          {FEATURES.map((f, i) => (
            <div key={i} className="lp-feature-card landing-reveal">
              <div className="lp-feature-icon">{f.icon}</div>
              <h3 className="lp-feature-title">{f.title}</h3>
              <p className="lp-feature-desc">{f.desc}</p>
              <div className="lp-feature-glow" />
            </div>
          ))}
        </div>
      </section>

      {/* ══════════ TESTIMONIALS & COMMUNITY FEEDBACK ══════════ */}
      <section className="lp-section lp-section--testimonials" id="social">
        <div className="lp-testimonials-badge landing-reveal">
          ⭐ Community Reviews
        </div>
        <h2 className="lp-section-title lp-testimonials-title landing-reveal">
          Community Reviews
        </h2>
        <p className="lp-section-sub lp-testimonials-sub landing-reveal">
          Authentic feedback submitted by users after completing at least one debate session on DebateForge.
        </p>

        {displayTestimonials.length === 0 ? (
          <div className="lp-testimonials-empty landing-reveal" data-testid="empty-reviews-notice">
            No public community reviews published yet — try a debate round and share your honest feedback!
          </div>
        ) : (
          <div className="lp-testimonials-grid">
            {displayTestimonials.map((t, i) => (
              <div key={i} className="lp-testimonial-card landing-reveal">
                <div className="lp-testimonial-card-top">
                  <div className="lp-testimonial-stars" aria-label={`${t.stars || 5} out of 5 stars`}>
                    {'★'.repeat(t.stars || 5)}{'☆'.repeat(5 - (t.stars || 5))}
                  </div>
                  <span className="lp-testimonial-verified">Debate Session Completed</span>
                </div>
                <p className="lp-testimonial-quote">{t.quote}</p>
                <div className="lp-testimonial-author">
                  <div className="lp-testimonial-avatar">{t.author[0]}</div>
                  <div>
                    <div className="lp-testimonial-name">{t.author}</div>
                    <div className="lp-testimonial-role">{t.role}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* High-visibility interactive feedback banner */}
        <div className="lp-feedback-banner landing-reveal">
          <div className="lp-feedback-banner-text">
            <h3>Have thoughts on DebateForge?</h3>
            <p>
              Your reviews and feature suggestions directly guide our product roadmap. Rate your experience or suggest what we should build next!
            </p>
          </div>
          <button
            className="lp-feedback-banner-btn"
            onClick={() => navigate('/feedback')}
          >
            💬 Share Your Feedback →
          </button>
        </div>
      </section>

      {/* ══════════ EXPANDABLE FAQ ══════════ */}
      <FaqAccordion
        items={LANDING_FAQ_ITEMS}
        title="Frequently Asked Questions"
        subtitle="Everything debaters and college candidates ask before their first round."
      />

      {/* ══════════ CTA BANNER ══════════ */}
      <section className="lp-cta-banner landing-reveal">
        <div className="lp-cta-content">
          <h2 className="lp-cta-title">Ready to forge your arguments?</h2>
          <p className="lp-cta-sub">Practice structured rebuttals, live fallacy detection, and bilingual Campus GD rounds. Free to start.</p>
          <button className="lp-btn-primary lp-btn-large" onClick={() => navigate('/register')}>
            <span>Create Free Account</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </button>
        </div>
        <div className="lp-cta-bg-glow" />
      </section>

      {/* ══════════ FOOTER ══════════ */}
      <footer className="lp-footer landing-reveal">
        <div className="lp-footer-logo">
          <span aria-hidden="true">⚔</span> DebateForge
        </div>
        <div className="lp-footer-links">
          <a href="#top" className="lp-footer-link">Home</a>
          <a href="#features" className="lp-footer-link">Features</a>
          <a href="#how" className="lp-footer-link">How It Works</a>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/gd-topics')}>GD Topics</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/pricing')}>Pricing</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/about')}>About</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/contact')}>Contact &amp; Grievance</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/feedback')}>Feedback</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/privacy')}>Privacy</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/terms')}>Terms</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/refund-policy')}>Refunds</button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/cookie-policy')}>Cookies</button>
          <button
            type="button"
            className="lp-footer-link lp-footer-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('df:open-cookie-settings'))}
          >
            Cookie Settings
          </button>
          <button type="button" className="lp-footer-link lp-footer-btn" onClick={() => navigate('/login')}>Sign In</button>
        </div>
        <div className="lp-footer-meta" data-testid="footer-business-grievance">
          <div>
            <strong>{BUSINESS_INFO.legalEntity}</strong> · {BUSINESS_INFO.operatingLocation} · Support:{' '}
            <a href={`mailto:${BUSINESS_INFO.supportEmail}`} className="lp-footer-link">
              {BUSINESS_INFO.supportEmail}
            </a>
          </div>
          <div>
            Grievance Officer (DPDP Act 2023 &amp; IT Rules 2021): {BUSINESS_INFO.grievanceOfficer.name} ·{' '}
            <a href={`mailto:${BUSINESS_INFO.grievanceOfficer.email}`} className="lp-footer-link">
              {BUSINESS_INFO.grievanceOfficer.email}
            </a>{' '}
            · © {new Date().getFullYear()} {BUSINESS_INFO.brandName}
          </div>
        </div>
      </footer>
    </div>
  );
}
