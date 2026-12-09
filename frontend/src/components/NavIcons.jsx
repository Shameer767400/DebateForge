import React from 'react';

function baseProps(size = 18, strokeWidth = 1.75, className = '', rest = {}) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: className ? `df-nav-svg ${className}` : 'df-nav-svg',
    'aria-hidden': 'true',
    ...rest,
  };
}

export function Swords({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <polyline className="df-svg-blade-a" points="14.5 17.5 3 6 3 3 6 3 17.5 14.5" />
      <line x1="13" y1="19" x2="19" y2="13" />
      <line x1="16" y1="16" x2="20" y2="20" />
      <line x1="19" y1="21" x2="21" y2="19" />
      <polyline className="df-svg-blade-b" points="14.5 6.5 18 3 21 3 21 6 17.5 9.5" />
      <line x1="5" y1="14" x2="9" y2="18" />
      <line x1="7" y1="17" x2="4" y2="20" />
      <line x1="3" y1="19" x2="5" y2="21" />
    </svg>
  );
}

export function BarChart3({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M3 3v18h18" />
      <path className="df-svg-bar-1" d="M8 17v-5" />
      <path className="df-svg-bar-2" d="M13 17V9" />
      <path className="df-svg-bar-3" d="M18 17v-3" />
    </svg>
  );
}

export function Trophy({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path className="df-svg-cup" d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path className="df-svg-cup" d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path className="df-svg-cup" d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

export function History({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path className="df-svg-hand" d="M12 7v5l4 2" />
    </svg>
  );
}

export function User({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle className="df-svg-head" cx="12" cy="7" r="4" />
    </svg>
  );
}

export function Shield({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    </svg>
  );
}

export function Plus({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  );
}

export function Search({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

export function PanelLeft({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
    </svg>
  );
}

export function X({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function ArrowLeft({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

export function ArrowRight({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export function BookOpen({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

export function CreditCard({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <rect width="20" height="14" x="2" y="5" rx="2" />
      <line x1="2" x2="22" y1="10" y2="10" />
    </svg>
  );
}

export function MessageSquare({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function Info({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

export function SunMoon({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M12 8a2.83 2.83 0 0 0 4 4 4 4 0 1 1-4-4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.9 4.9 1.4 1.4" />
      <path d="m17.7 17.7 1.4 1.4" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.3 17.7-1.4 1.4" />
      <path d="m19.1 4.9-1.4 1.4" />
    </svg>
  );
}

export function LogIn({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <polyline points="10 17 15 12 10 7" />
      <line x1="15" x2="3" y1="12" y2="12" />
    </svg>
  );
}

export function LogOut({ size, strokeWidth, className, ...rest }) {
  return (
    <svg {...baseProps(size, strokeWidth, className, rest)}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" x2="9" y1="12" y2="12" />
    </svg>
  );
}
