import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useDebateSocket } from '../hooks/useDebateSocket';

const handlers = {};
const mockSocket = {
  connected: true,
  on: vi.fn((event, cb) => {
    handlers[event] = cb;
  }),
  emit: vi.fn(),
  disconnect: vi.fn(),
  connect: vi.fn(),
};

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocket),
}));

describe('useDebateSocket TTS queue & hang recovery', () => {
  let spokenUtterances;
  let mockSynth;

  beforeEach(() => {
    vi.useFakeTimers();
    Object.keys(handlers).forEach((k) => delete handlers[k]);
    mockSocket.on.mockClear();
    mockSocket.emit.mockClear();
    mockSocket.disconnect.mockClear();
    mockSocket.connected = true;
    mockSocket.connect.mockClear();

    spokenUtterances = [];
    mockSynth = {
      speaking: false,
      paused: false,
      pending: false,
      getVoices: vi.fn(() => [
        { name: 'Google US English', lang: 'en-US', localService: false, voiceURI: 'google-en' },
        { name: 'Samantha', lang: 'en-US', localService: true, voiceURI: 'samantha-local' },
      ]),
      speak: vi.fn((utterance) => {
        mockSynth.speaking = true;
        spokenUtterances.push(utterance);
        utterance.onstart?.();
      }),
      cancel: vi.fn(() => {
        mockSynth.speaking = false;
        mockSynth.pending = false;
      }),
      pause: vi.fn(),
      resume: vi.fn(),
      onvoiceschanged: null,
    };

    class MockSpeechSynthesisUtterance {
      constructor(text) {
        this.text = text;
        this.lang = '';
        this.voice = null;
        this.rate = 1;
        this.pitch = 1;
        this.volume = 1;
        this.onstart = null;
        this.onend = null;
        this.onerror = null;
      }
    }

    Object.defineProperty(window, 'speechSynthesis', {
      value: mockSynth,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: MockSpeechSynthesisUtterance,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts text only after joining and blocks it again after disconnect', () => {
    const { result } = renderHook(() => useDebateSocket('debate-123'));
    act(() => handlers.connect());
    expect(result.current.sendText('before join')).toBe(false);
    act(() => handlers.debate_joined({}));
    act(() => { expect(result.current.sendText('joined')).toBe(true); });
    act(() => handlers.disconnect('transport close'));
    expect(result.current.sendText('offline')).toBe(false);
    expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'transcript_direct')).toHaveLength(1);
  });

  it('waits for a stale slot on reconnect without resending a turn or retrying auth errors', () => {
    const onEvent = vi.fn();
    renderHook(() => useDebateSocket('room', { onEvent }));
    act(() => { handlers.connect(); handlers.debate_joined({}); });
    mockSocket.connected = false;
    act(() => {
      handlers.disconnect('ping timeout');
      handlers.connect_error(new Error('Too many connections. Close other tabs.'));
      vi.advanceTimersByTime(3000);
    });
    expect(mockSocket.connect).toHaveBeenCalledTimes(1);
    act(() => { handlers.connect(); handlers.debate_joined({}); });
    expect(onEvent).toHaveBeenCalledWith('room_rejoined', {});
    act(() => {
      handlers.connect_error(new Error('Invalid token'));
      vi.advanceTimersByTime(60000);
    });
    expect(mockSocket.connect).toHaveBeenCalledTimes(1);
    expect(mockSocket.emit.mock.calls.some(([key]) => key === 'transcript_direct')).toBe(false);
  });

  it('chunks long AI responses into <=135 char utterances, prefers local voice, and clears isAISpeaking cleanly', () => {
    const { result } = renderHook(() => useDebateSocket('debate-1', { preferredLang: 'en' }));

    const longResponse =
      "Your argument ignores the fundamental flaw in DebateForge's premise: AI cannot replicate the high-stakes nuance of human group dynamics. " +
      "McKinsey's 2023 report shows that 78% of hiring managers reject candidates who rely solely on digital simulations for soft skills assessment. " +
      'You are committing a hasty generalization by assuming a chatbot can substitute for complex calibration. ' +
      'How do you justify the lack of empirical evidence that AI feedback improves real-world interview performance?';

    act(() => {
      handlers.ai_thinking({ language: 'en' });
      handlers.ai_text_chunk({ text: longResponse, turnId: 'turn-1' });
      handlers.ai_turn_complete({ fullText: longResponse, round: 2, turnId: 'turn-1' });
    });

    expect(result.current.isAISpeaking).toBe(true);
    expect(spokenUtterances.length).toBe(1);
    expect(spokenUtterances[0].voice?.name).toBe('Samantha');
    expect(spokenUtterances[0].text.length).toBeLessThanOrEqual(135);

    // Advance sequentially through all queued chunks until finished
    let guard = 0;
    while (result.current.isAISpeaking && guard < 20) {
      const active = spokenUtterances[spokenUtterances.length - 1];
      act(() => {
        mockSynth.speaking = false;
        active.onend?.();
      });
      guard += 1;
    }

    expect(spokenUtterances.length).toBeGreaterThanOrEqual(4);
    expect(spokenUtterances.every((u) => u.text.length <= 135)).toBe(true);
    expect(spokenUtterances.map((u) => u.text).join(' ')).toContain('empirical evidence');
    expect(result.current.isAISpeaking).toBe(false);
  });

  it('lets the last reply finish when the judge arrives', () => {
    const { result } = renderHook(() => useDebateSocket('last', { preferredLang: 'en' }));
    act(() => {
      handlers.ai_thinking({});
      handlers.ai_turn_complete({ fullText: 'A final rebuttal.', judging: true });
    });
    const before = mockSynth.cancel.mock.calls.length;
    act(() => handlers.judge_verdict({ winner: 'ai' }));
    expect(mockSynth.cancel.mock.calls.length).toBe(before);
    expect(result.current.isAISpeaking).toBe(true);
  });

  it('recovers from utterance.onerror and hangs where Chrome never fires onend', () => {
    const onEvent = vi.fn();
    const { result } = renderHook(() => useDebateSocket('debate-2', { preferredLang: 'en', onEvent }));

    act(() => {
      handlers.ai_text_chunk({ text: 'First sentence finishes. Second sentence hangs.', turnId: 't-2' });
      handlers.ai_turn_complete({ fullText: 'First sentence finishes. Second sentence hangs.', round: 2, turnId: 't-2' });
    });

    expect(result.current.isAISpeaking).toBe(true);
    expect(spokenUtterances.length).toBe(1);

    // Simulate Chrome firing onerror on chunk 1 — must advance to chunk 2, not stall
    act(() => {
      spokenUtterances[0].onerror?.({ error: 'synthesis-failed' });
    });

    expect(spokenUtterances.length).toBe(2);
    expect(spokenUtterances[1].text).toBe('Second sentence hangs.');
    expect(result.current.isAISpeaking).toBe(true);

    expect(onEvent).toHaveBeenCalledWith('voice_unavailable');

    // Simulate Chrome hanging forever on chunk 2 (no onend/onerror ever fired)
    act(() => {
      vi.advanceTimersByTime(10000);
    });

    expect(mockSynth.cancel).toHaveBeenCalled();
    expect(result.current.isAISpeaking).toBe(false);
  });

  it('immediately cancels speech and clears isAISpeaking when voice is disabled or interrupted', () => {
    const { result } = renderHook(() => useDebateSocket('debate-3', { preferredLang: 'en' }));

    act(() => {
      handlers.ai_text_chunk({ text: 'Speaking sentence one. Speaking sentence two.', turnId: 't-3' });
    });

    expect(result.current.isAISpeaking).toBe(true);

    act(() => {
      result.current.setVoiceEnabled(false);
    });

    expect(mockSynth.cancel).toHaveBeenCalled();
    expect(result.current.isAISpeaking).toBe(false);

    act(() => {
      result.current.setVoiceEnabled(true);
      handlers.ai_text_chunk({ text: 'Another spoken turn. Still speaking.', turnId: 't-4' });
    });
    expect(result.current.isAISpeaking).toBe(true);

    act(() => {
      result.current.stopAISpeaking();
    });
    expect(result.current.isAISpeaking).toBe(false);
  });

  it('forwards whitespace-only chunks untrimmed so sentence boundaries match displayed text', () => {
    const { result } = renderHook(() => useDebateSocket('debate-ws', { preferredLang: 'en' }));

    act(() => {
      handlers.ai_thinking({ language: 'en' });
      handlers.ai_text_chunk({ text: 'First point.', turnId: 't-ws' });
      handlers.ai_text_chunk({ text: ' ', turnId: 't-ws' });
      handlers.ai_text_chunk({ text: 'Second point.', turnId: 't-ws' });
    });

    // Whitespace chunk triggered split at "First point. " before ai_turn_complete
    expect(spokenUtterances.length).toBe(1);
    expect(spokenUtterances[0].text).toBe('First point.');

    act(() => {
      mockSynth.speaking = false;
      spokenUtterances[0].onend?.();
      handlers.ai_turn_complete({ fullText: 'First point. Second point.', round: 2, turnId: 't-ws' });
    });

    expect(spokenUtterances.length).toBe(2);
    expect(spokenUtterances[1].text).toBe('Second point.');
    expect(result.current.isAISpeaking).toBe(true);
  });

  it('keeps interrupted turn suppressed across late chunks and ai_turn_complete until next ai_thinking', () => {
    const { result } = renderHook(() => useDebateSocket('debate-stop', { preferredLang: 'en' }));

    // Turn 1 starts streaming non-placeholder chunk, then user clicks Stop AI Voice mid-turn
    act(() => {
      handlers.ai_thinking({ language: 'en' });
      handlers.ai_text_chunk({ text: 'First sentence. ', turnId: 't-int' });
    });
    expect(spokenUtterances.length).toBe(1);

    act(() => {
      result.current.stopAISpeaking();
    });
    expect(result.current.isAISpeaking).toBe(false);

    // Late chunks and ai_turn_complete for the interrupted turn must NOT restart TTS or enqueue fullText
    act(() => {
      handlers.ai_text_chunk({ text: 'More late words. Another sentence. ', turnId: 't-int' });
      handlers.ai_turn_complete({
        fullText: 'First sentence. More late words. Another sentence.',
        round: 2,
        turnId: 't-int',
      });
    });

    expect(spokenUtterances.length).toBe(1);
    expect(result.current.isAISpeaking).toBe(false);

    // Non-English case: interrupted after placeholder before any chunksSpokenRef, then ai_turn_complete arrives
    act(() => {
      handlers.ai_thinking({ language: 'te' });
      handlers.ai_text_chunk({ text: '…', isPlaceholder: true, turnId: 't-te' });
      result.current.stopAISpeaking();
      handlers.ai_turn_complete({ fullText: 'తెలుగు సమాధానం.', round: 3, turnId: 't-te' });
    });
    expect(spokenUtterances.length).toBe(1);
    expect(result.current.isAISpeaking).toBe(false);

    // Next turn starting with ai_thinking clears suppression and speaks normally
    act(() => {
      handlers.ai_thinking({ language: 'en' });
      handlers.ai_text_chunk({ text: 'Fresh next turn.', turnId: 't-fresh' });
      handlers.ai_turn_complete({ fullText: 'Fresh next turn.', round: 4, turnId: 't-fresh' });
      vi.advanceTimersByTime(65);
    });

    expect(spokenUtterances.length).toBe(2);
    expect(spokenUtterances[1].text).toBe('Fresh next turn.');
    expect(result.current.isAISpeaking).toBe(true);
  });
});
