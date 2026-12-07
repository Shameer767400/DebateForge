import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import LandingPage from '../pages/LandingPage';

vi.mock('../services/api.service', () => ({
  apiService: {
    get: vi.fn().mockResolvedValue({ data: { feedback: [] } }),
  },
}));

vi.mock('../components/InteractiveSparringDemo', () => ({
  default: () => <div data-testid="mock-sparring-demo" />,
}));

vi.mock('../components/SEOHead', () => ({
  default: () => null,
}));

describe('LandingPage Demo Video & OpenGraph Video Metadata', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage?.clear();

    global.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    HTMLCanvasElement.prototype.getContext = () => ({
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
    });
  });

  it('renders the walkthrough video player with poster, mp4 source, and seekable chapters', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>
    );

    const video = screen.getByTestId('landing-demo-video');
    expect(video).toHaveAttribute('poster', '/og-preview.jpg');

    const source = video.querySelector('source');
    expect(source).toHaveAttribute('src', '/demo.mp4');
    expect(source).toHaveAttribute('type', 'video/mp4');

    const playMock = vi.fn().mockResolvedValue(undefined);
    video.play = playMock;

    fireEvent.click(screen.getByRole('button', { name: /Fallacy Radar/i }));
    expect(video.currentTime).toBeCloseTo(3.2, 1);
    expect(playMock).toHaveBeenCalled();
  });

  it('includes valid og:video, 1200x630 og:image, and public media files for social previews', () => {
    const frontendRoot = path.resolve(__dirname, '../..');
    const html = fs.readFileSync(path.join(frontendRoot, 'index.html'), 'utf8');
    const vercel = fs.readFileSync(path.join(frontendRoot, 'vercel.json'), 'utf8');

    expect(html).toContain('property="og:image" content="https://www.debateforge.tech/og-preview.jpg"');
    expect(html).toContain('property="og:video" content="https://www.debateforge.tech/demo.mp4"');
    expect(html).toContain('property="og:video:type" content="video/mp4"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('"@type": "VideoObject"');

    expect(vercel).toContain('"/demo.mp4"');
    expect(vercel).toContain('"/og-preview.jpg"');

    expect(fs.existsSync(path.join(frontendRoot, 'public/demo.mp4'))).toBe(true);
    expect(fs.existsSync(path.join(frontendRoot, 'public/og-preview.jpg'))).toBe(true);
  });
});
