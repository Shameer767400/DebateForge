import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LobbyPage from '../pages/LobbyPage';

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../hooks/useApi', () => ({
  useApi: () => ({
    get: mockApiGet,
    post: mockApiPost,
  }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', username: 'Debater', eloRating: 1200 },
  }),
}));

describe('LobbyPage language selector visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    mockApiGet.mockImplementation((url) => {
      if (url === '/api/debates/scoring-ready') return Promise.resolve({ data: { ready: true } });
      if (url === '/api/topics') return Promise.resolve({ data: { topics: [] } });
      if (url === '/api/billing/subscription') return Promise.resolve({ data: { isPaid: false, usage: { debatesRemaining: 5, debatesLimit: 5 } } });
      return Promise.resolve({ data: {} });
    });
    mockApiPost.mockResolvedValue({ data: { debateId: 'new-debate-1' } });
  });

  it('warns before using a debate while scoring is starting', async () => {
    mockApiGet.mockResolvedValue({ data: { ready: false, topics: [] } });
    render(<MemoryRouter><LobbyPage /></MemoryRouter>);
    expect(await screen.findByText(/Starting now may leave/)).toBeInTheDocument();
    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it('hides Choose Debate Language in regular debate modes and shows Choose GD Language only when Campus GD Table is selected', async () => {
    render(
      <MemoryRouter initialEntries={['/lobby']}>
        <Routes>
          <Route path="/lobby" element={<LobbyPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Choose Debate Format')).toBeInTheDocument();
    });

    // Regular debate modes (default Freeform) must not show the redundant language selector
    expect(screen.queryByText('Choose Debate Language')).not.toBeInTheDocument();
    expect(screen.queryByText('Choose GD Language')).not.toBeInTheDocument();

    // Selecting Campus GD Table reveals Choose GD Language
    fireEvent.click(screen.getByRole('button', { name: /Campus GD Table/i }));
    expect(screen.getByText('Choose GD Language')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /తెలుగు \(Telugu\)/i })).toBeInTheDocument();

    // Select Telugu while in GD mode, then switch back to a regular debate format
    fireEvent.click(screen.getByRole('button', { name: /తెలుగు \(Telugu\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Oxford Union/i }));
    expect(screen.queryByText('Choose GD Language')).not.toBeInTheDocument();
    expect(screen.queryByText('Choose Debate Language')).not.toBeInTheDocument();

    // Pick topic, side, and difficulty and verify regular debate starts with 'en' rather than stale GD 'te'
    fireEvent.click(screen.getByRole('button', { name: /Work From Home vs Return to Office/i }));
    fireEvent.click(screen.getByRole('button', { name: /👍 FOR/i }));
    fireEvent.click(screen.getByRole('button', { name: /Beginner/i }));
    fireEvent.click(screen.getByRole('button', { name: /Oxford Union/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start Debate/i }));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(
        '/api/debates/start',
        expect.objectContaining({
          format: 'oxford',
          language: 'en',
        })
      );
    });
  });
});
