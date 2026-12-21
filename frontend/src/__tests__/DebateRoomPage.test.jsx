import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DebateRoomPage from '../pages/DebateRoomPage';

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockEndDebate = vi.fn(() => true);
const mockSetLanguage = vi.fn();
const mockStopAISpeaking = vi.fn();
const mockStartRecording = vi.fn();
let mockConnected = true;
let mockHookIsAISpeaking = false;
const mockToast = {
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
};

let latestOnEvent = null;

vi.mock('../hooks/useApi', () => ({
  useApi: () => ({
    get: mockApiGet,
    post: mockApiPost,
  }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', username: 'Alice' },
  }),
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => mockToast,
}));

vi.mock('../hooks/useDebateSocket', () => ({
  useDebateSocket: (_debateId, opts = {}) => {
    latestOnEvent = opts.onEvent;
    return {
      connected: mockConnected,
      startRecording: mockStartRecording,
      stopRecording: vi.fn(),
      endDebate: mockEndDebate,
      sendText: vi.fn(),
      broadcastGDCountdown: vi.fn(),
      liveTranscript: '',
      isAISpeaking: mockHookIsAISpeaking,
      availableVoices: [],
      setVoiceEnabled: vi.fn(),
      setTtsLanguageOverride: vi.fn(),
      setLanguage: mockSetLanguage,
      stopAISpeaking: mockStopAISpeaking,
    };
  },
}));

vi.mock('../components/Confetti', () => ({ default: () => null }));
vi.mock('../components/StreakCelebration', () => ({ default: () => null }));
vi.mock('../components/ShareDebateModal', () => ({ default: () => null }));

function renderDebateRoom() {
  return render(
    <MemoryRouter initialEntries={['/debate/debate-123']}>
      <Routes>
        <Route path="/debate/:id" element={<DebateRoomPage />} />
        <Route path="/lobby" element={<div>Lobby</div>} />
        <Route path="/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('DebateRoomPage topbar controls and end-debate score display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConnected = true;
    mockHookIsAISpeaking = false;
    latestOnEvent = null;
    Element.prototype.scrollIntoView = vi.fn();
    mockApiGet.mockResolvedValue({
      data: {
        debate: {
          _id: 'debate-123',
          userId: 'user-1',
          topicSnapshot: 'AI will replace all human jobs within 20 years',
          format: 'freeform',
          status: 'active',
          language: 'en',
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('preserves a draft and blocks recording while the room is disconnected', async () => {
    mockConnected = false;
    renderDebateRoom();
    const input = await screen.findByPlaceholderText(/type your argument/i);
    fireEvent.change(input, { target: { value: 'Keep this draft' } });
    expect(input).toHaveValue('Keep this draft');
    expect(screen.getByRole('button', { name: /Send/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tap to Speak' })).toBeDisabled();
  });

  it('reloads persisted exchanges into the active room', async () => {
    mockApiGet.mockResolvedValue({ data: { debate: {
      format: 'freeform', totalRounds: 1, status: 'active', arguments: [
        { speaker: 'user', content: 'A saved proposal', scores: { overall: 70 } },
        { speaker: 'ai', content: 'A saved response' },
      ],
    } } });
    renderDebateRoom();
    expect(await screen.findByText('A saved proposal')).toBeInTheDocument();
    expect(screen.getByText('A saved response')).toBeInTheDocument();
  });

  it('recovers a missed response and score after rejoining without a duplicate message', async () => {
    renderDebateRoom();
    await screen.findByText('AI will replace all human jobs within 20 years');
    act(() => {
      latestOnEvent('transcript_final', { text: 'Our argument' });
      latestOnEvent('ai_thinking', {});
    });
    mockApiGet.mockResolvedValue({data: {debate: {
      format: 'freeform', status: 'active', totalRounds: 1, arguments: [
        {speaker: 'user', content: 'Our argument', scores: {overall: 64, logic: 63}},
        {speaker: 'ai', content: 'Missed reply'},
      ],
    }}});
    act(() => latestOnEvent('room_rejoined', {}));
    expect(await screen.findByText('Missed reply')).toBeInTheDocument();
    expect(screen.getAllByText('Our argument')).toHaveLength(1);
    expect(screen.getByPlaceholderText(/type your argument/i)).toBeEnabled();
    expect(screen.getByText(/Logic: 63/)).toBeInTheDocument();
  });

  it('renders both language selector and End Debate button visibly in the topbar', async () => {
    renderDebateRoom();

    await waitFor(() => {
      expect(screen.getByText('AI will replace all human jobs within 20 years')).toBeInTheDocument();
    });

    const langSelect = screen.getByLabelText('Debate language');
    const endBtn = screen.getByRole('button', { name: /End Debate/i });

    expect(langSelect).toBeVisible();
    expect(endBtn).toBeVisible();
  });

  it('shows calculating state on End Debate click and displays score immediately when judge_verdict arrives', async () => {
    renderDebateRoom();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /End Debate/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /End Debate/i }));

    expect(mockEndDebate).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Calculating Your Score/i)).toBeInTheDocument();

    act(() => {
      latestOnEvent('judge_verdict', {
        winner: 'user',
        userScore: 82,
        aiScore: 68,
        feedback: 'Strong rebuttal and clear evidence.',
        rubric: ['reasoning', 'support', 'engagement', 'clarity'].map((criterion, i) => ({
          criterion, user: i === 0 ? 22 : 20, ai: 17,
        })),
      });
    });

    expect(screen.getByText(/Debate Report Card/i)).toBeInTheDocument();
    expect(screen.getByText('82')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /How each side scored/ })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Reasoning 22 17' })).toBeInTheDocument();
    expect(screen.getByText('68')).toBeInTheDocument();
  });

  it('explains the three saved practice marks and keeps historical rubrics distinct', async () => {
    renderDebateRoom();
    await screen.findByRole('button', { name: /End Debate/i });
    act(() => latestOnEvent('judge_verdict', {
      winner: 'draw', userScore: 68, aiScore: 68,
      rubric: ['reasoning', 'support', 'clarity'].map(criterion => ({ criterion, user: 68, ai: 68 })),
    }));
    expect(screen.getByRole('table', { name: /Mean of three marks/ })).toBeInTheDocument();
    expect(screen.getByText(/Facts and rebuttal quality are unverified/)).toBeInTheDocument();
  });

  it('recovers and shows score via polling without page refresh if judge_verdict socket event is missed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderDebateRoom();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /End Debate/i })).toBeInTheDocument();
    });

    mockApiGet.mockResolvedValue({
      data: {
        debate: {
          _id: 'debate-123',
          userId: 'user-1',
          topicSnapshot: 'AI will replace all human jobs within 20 years',
          format: 'freeform',
          status: 'completed',
          endedAt: new Date().toISOString(),
          judgeScore: {
            winner: 'ai',
            userScore: 79,
            aiScore: 84,
            feedback: 'Solid logic, improve factual citations.',
          },
        },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /End Debate/i }));
    expect(screen.getByText(/Calculating Your Score/i)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    await waitFor(() => {
      expect(screen.getByText(/Debate Report Card/i)).toBeInTheDocument();
    });
    expect(screen.getByText('79')).toBeInTheDocument();
    expect(screen.getByText('84')).toBeInTheDocument();
  });

  it('displays Debate Summary score card when debate_ended arrives without judge_verdict', async () => {
    renderDebateRoom();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /End Debate/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /End Debate/i }));

    act(() => {
      latestOnEvent('debate_ended', {
        winner: 'ai',
        userFinalScore: 42,
        forfeit: true,
        message: 'Debate ended early.',
      });
    });

    expect(screen.getByText(/Debate Summary/i)).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('Debate ended early.')).toBeInTheDocument();
  });

  it('keeps mic button clickable to interrupt TTS after ai_turn_complete and exposes Stop AI Voice', async () => {
    mockHookIsAISpeaking = true;
    renderDebateRoom();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Tap to Speak/i })).toBeInTheDocument();
    });

    act(() => {
      latestOnEvent('ai_text_chunk', { text: 'First point. Second point.', turnId: 't-1' });
      latestOnEvent('ai_turn_complete', {
        fullText: 'First point. Second point.',
        round: 2,
        turnId: 't-1',
      });
    });

    const micBtn = screen.getByRole('button', { name: /Tap to Speak/i });
    expect(micBtn).toBeEnabled();
    expect(screen.getByText(/Tap to Interrupt & Speak/i)).toBeInTheDocument();

    const stopVoiceBtn = screen.getByRole('button', { name: /Stop AI Voice/i });
    fireEvent.click(stopVoiceBtn);
    expect(mockStopAISpeaking).toHaveBeenCalledTimes(1);

    fireEvent.click(micBtn);
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
  });

  it('keeps a queued reply active at 60s and recovers after 150s if completion never arrives', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderDebateRoom();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Tap to Speak/i })).toBeInTheDocument();
    });

    act(() => {
      latestOnEvent('ai_thinking', { language: 'en' });
      latestOnEvent('ai_text_chunk', { text: 'Partial AI response...', turnId: 't-stuck' });
    });

    expect(screen.getByRole('button', { name: /Tap to Speak/i })).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(screen.getByRole('button', { name: /Tap to Speak/i })).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90000);
    });

    expect(mockStopAISpeaking).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Tap to Speak/i })).toBeEnabled();
    expect(mockToast.error).toHaveBeenCalledWith('AI response timed out. You can speak or type again.');

    // User starts a new recording while timed-out turn events arrive late
    fireEvent.click(screen.getByRole('button', { name: /Tap to Speak/i }));
    expect(screen.getByRole('button', { name: /Tap to Submit/i })).toBeInTheDocument();

    act(() => {
      latestOnEvent('ai_text_chunk', { text: 'Late stale token', turnId: 't-stuck' });
      latestOnEvent('ai_turn_complete', {
        fullText: 'Partial AI response... Late stale token',
        round: 2,
        turnId: 't-stuck',
      });
    });

    // Recording phase must remain intact and late stale text must be ignored
    expect(screen.getByRole('button', { name: /Tap to Submit/i })).toBeInTheDocument();
    expect(screen.queryByText(/Late stale token/i)).not.toBeInTheDocument();

    // Next turn starting with ai_thinking works normally
    act(() => {
      latestOnEvent('ai_thinking', { language: 'en' });
      latestOnEvent('ai_text_chunk', { text: 'Next turn reply.', turnId: 't-next' });
      latestOnEvent('ai_turn_complete', { fullText: 'Next turn reply.', round: 3, turnId: 't-next' });
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(screen.getByText('Next turn reply.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tap to Speak/i })).toBeEnabled();
    vi.useRealTimers();
  });
});
