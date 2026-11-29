import React from 'react';
import { useTheme } from '../context/ThemeContext';

export default function ThemeToggle({ className = '', compact = false }) {
  const { theme, isLight, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      className={`df-theme-toggle ${compact ? 'df-theme-toggle--compact' : ''} ${className}`.trim()}
      onClick={toggleTheme}
      aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
      aria-pressed={isLight}
      title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
      data-testid="theme-toggle-btn"
    >
      <span aria-hidden="true">{isLight ? '🌙' : '☀️'}</span>
      {!compact && <span>{theme === 'light' ? 'Dark' : 'Light'}</span>}
    </button>
  );
}
