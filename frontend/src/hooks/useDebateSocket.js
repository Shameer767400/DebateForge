import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

/* ─────────────────────────────────────────────────────────────
   All server-emitted events the hook subscribes to
───────────────────────────────────────────────────────────── */
const SERVER_EVENTS = [
  'debate_joined',
  'transcript_live',
  'transcript_final',
  'fallacy_detected',
  'scores_update',
  'ai_thinking',
  'ai_text_chunk',
  'ai_audio_chunk',
  'ai_translating',
  'ai_turn_complete',
  'debate_ended',
  'phase_update',
  'judge_verdict',
  'ai_translation',
  'user_translation',
  'gd_table_update',
  'gd_starting_countdown',
  'gd_session_started',
  'error',
];

/** Collapses adjacent duplicate words/phrases emitted by Android Chrome SpeechRecognition. */
function collapseConsecutiveRepeats(text) {
  if (!text) return '';
  return text
    .replace(/\b(\S+(?:\s+\S+){0,3})\s+\1\b/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * useDebateSocket
 *
 * Manages:
 *  - Socket.IO connection (WebSocket transport)
 *  - MediaRecorder audio streaming to server
 *  - Web Speech API live transcript (parallel / fallback)
 *  - AudioContext queue playback for AI audio chunks
 *
 * @param {string}   debateId
 * @param {Function} onEvent(eventName, data) — called for every server event
 *
 * @returns {{
 *   connected:      boolean,
 *   startRecording: () => Promise<void>,
 *   stopRecording:  () => void,
 *   endDebate:      () => void,
 *   liveTranscript: string,
 *   isAISpeaking:   boolean,
 *   stopAISpeaking: () => void,
 *   audioSupported: boolean,
 * }}
 */
export function useDebateSocket(debateId, { onEvent, selectedVoiceURI, preferredLang } = {}) {
  /* ── public state ── */
  const [connected,      setConnected]      = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [isAISpeaking,   setIsAISpeaking]   = useState(false);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [audioSupported] = useState(
    () => typeof MediaRecorder !== 'undefined' || 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window
  );

  /* ── internal refs (never cause re-renders) ── */
  const socketRef        = useRef(null);
  const mediaRecRef      = useRef(null);   // MediaRecorder instance
  const recognitionRef   = useRef(null);   // SpeechRecognition instance
  const streamRef        = useRef(null);   // getUserMedia stream
  const audioCtxRef      = useRef(null);   // AudioContext
  const audioQueueRef    = useRef([]);     // Not used for Web Speech API, but keeping for reference or future use
  const sentenceBufRef   = useRef('');     // Buffer for incoming text chunks
  const ttsQueueRef      = useRef([]);     // Managed serial queue of <=135 char speech chunks
  const ttsActiveRef     = useRef(false);  // true while a Web Speech utterance is active
  const ttsGenerationRef = useRef(0);      // incremented on cancel so stale handlers no-op
  const ttsWatchdogRef   = useRef(null);   // per-utterance hang recovery timer
  const ttsKeepaliveRef  = useRef(null);   // Chromium pause/resume keepalive interval
  const lastTtsCancelAtRef = useRef(0);    // tracks recent synth.cancel() to avoid Chrome drop-bug
  const isRecordingRef   = useRef(false);  // track if a recording is actually active
  const usedMediaRecorderRef = useRef(false); // true when this recording session used MediaRecorder
  const detectedLanguageRef  = useRef(preferredLang || 'en'); // updated on transcript_final
  const tzOffsetMinutesRef   = useRef(-new Date().getTimezoneOffset()); // offset minutes: local = UTC + tzOffsetMinutes
  const onEventRef       = useRef(onEvent);
  const selectedVoiceURIRef = useRef(selectedVoiceURI);
  const liveTranscriptRef = useRef('');
  const preferredLangRef = useRef(preferredLang || null);
  const voiceEnabledRef = useRef(true);
  const ttsLanguageOverrideRef = useRef('auto'); // 'auto' or iso 639-1 language code
  const connectCountRef = useRef(0); // tracks reconnections
  const lastErrorTimeRef = useRef(0); // debounce error events
  const spokenUpToRef = useRef(0); // how many chars of AI text we've already spoken (prevent double-flush)
  const shouldKeepRecognizingRef = useRef(false);
  const debateJoinedRef = useRef(false); // true once 'debate_joined' is received — prevents set_language race
  const chunksSpokenRef = useRef(false); // true if any ai_text_chunk had spoken content — prevents double-speak on ai_turn_complete
  const currentTurnIdRef = useRef(null); // tracks active AI turnId for targeted suppression
  const suppressedTurnIdsRef = useRef(new Set()); // interrupted turnIds whose remaining events must not speak
  const ttsTurnSuppressedRef = useRef(false); // true after user/timeout stops current turn until next ai_thinking

  /* keep refs fresh without re-running socket effect */
  useEffect(() => { onEventRef.current = onEvent; }, [onEvent]);
  useEffect(() => { selectedVoiceURIRef.current = selectedVoiceURI; }, [selectedVoiceURI]);
  useEffect(() => { preferredLangRef.current = preferredLang || null; }, [preferredLang]);

  function resolveSocketUrl() {
    const wsUrl = String(process.env.REACT_APP_WS_URL || '').trim();
    const apiUrl = String(process.env.REACT_APP_API_URL || '').trim();

    if (typeof window === 'undefined') {
      return wsUrl || apiUrl || '';
    }

    // In local development, connect directly to the backend's WS_URL
    // instead of relying on Vite's HTTP proxy for WebSocket connections.
    // Vite's proxy can fail on WebSocket upgrade, causing silent disconnects.
    return wsUrl || apiUrl || window.location.origin;
  }

  /* ─────────────────────────────────────────────
     Audio playback helpers
  ───────────────────────────────────────────── */

  function normalizeLangIso(lang) {
    const raw = String(lang || '').trim();
    if (!raw) return 'en';
    // Speech providers often return BCP-47; we store iso-639-1 where possible.
    // e.g. en-US -> en, pt-BR -> pt
    return raw.split('-')[0].toLowerCase();
  }

  function speechRecognitionLangFromIso(iso) {
    const code = normalizeLangIso(iso);
    // Common app languages: map to best-effort BCP-47 tags.
    const map = {
      en: 'en-US',
      hi: 'hi-IN',
      ta: 'ta-IN',
      te: 'te-IN',
      kn: 'kn-IN',
      ml: 'ml-IN',
      mr: 'mr-IN',
      bn: 'bn-IN',
      gu: 'gu-IN',
      pa: 'pa-IN',
      ur: 'ur-PK',
      fr: 'fr-FR',
      de: 'de-DE',
      es: 'es-ES',
      pt: 'pt-PT',
      it: 'it-IT',
      nl: 'nl-NL',
      ru: 'ru-RU',
      ja: 'ja-JP',
      ko: 'ko-KR',
      zh: 'zh-CN',
      ar: 'ar-SA',
      tr: 'tr-TR',
      pl: 'pl-PL',
      sv: 'sv-SE',
      da: 'da-DK',
      sn: 'sn-ZW',
    };
    return map[code] || iso || 'en-US';
  }

  function pickVoiceForLang(voices, targetIso) {
    const target = normalizeLangIso(targetIso);
    if (!Array.isArray(voices) || voices.length === 0) return null;

    // Prefer local OS voices (localService) over remote network voices because
    // Chrome's remote Google voices frequently stall after ~15s (~2 lines).
    return (
      voices.find((x) => x.localService && normalizeLangIso(x.lang) === target) ||
      voices.find((x) => normalizeLangIso(x.lang) === target) ||
      voices.find((x) => x.localService && normalizeLangIso(x.lang).startsWith(target)) ||
      voices.find((x) => normalizeLangIso(x.lang).startsWith(target)) ||
      voices.find((x) => x.localService && (x.lang || '').toLowerCase().startsWith(target)) ||
      voices.find((x) => (x.lang || '').toLowerCase().startsWith(target)) ||
      null
    );
  }

  /** Strip Ollama meta-commentary parentheticals/markdown and clean text for TTS */
  function sanitizeTTSText(raw) {
    return String(raw || '')
      .replace(/\([^)]{0,200}\)/g, '')   // remove (Note: ...) style asides
      .replace(/\[[^\]]{0,200}\]/g, '')   // remove [Note: ...] style asides
      .replace(/[*_`#>~]+/g, ' ')         // strip markdown symbols so TTS reads smoothly
      .replace(/\s{2,}/g, ' ')            // collapse multiple spaces
      .trim();
  }

  /** Split text into <= maxLen chunks at sentence/clause boundaries so Chrome never hits its 15s cutoff. */
  function splitSpeechChunks(text, maxLen = 135) {
    const cleaned = sanitizeTTSText(text);
    if (!cleaned) return [];

    const sentenceParts = cleaned.match(/[^.!?]+(?:[.!?]+|$)/g) || [cleaned];
    const chunks = [];

    for (const rawPart of sentenceParts) {
      let rest = rawPart.trim();
      while (rest.length > maxLen) {
        const minBreak = Math.floor(maxLen * 0.45);
        const slice = rest.slice(0, maxLen + 1);
        let splitIdx = -1;
        for (const sep of ['; ', ': ', ', ', ' — ', ' - ']) {
          const idx = slice.lastIndexOf(sep);
          if (idx >= minBreak) {
            splitIdx = Math.max(splitIdx, idx + sep.length);
          }
        }
        if (splitIdx < minBreak) {
          const spaceIdx = slice.lastIndexOf(' ');
          splitIdx = spaceIdx >= minBreak ? spaceIdx : maxLen;
        }
        const piece = rest.slice(0, splitIdx).trim();
        if (piece) chunks.push(piece);
        rest = rest.slice(splitIdx).trim();
      }
      if (rest) chunks.push(rest);
    }

    return chunks;
  }

  /* Warm up voices for Chrome/Safari */
  useEffect(() => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    if (!synth) return;
    const updateVoices = () => {
      const voices = (synth.getVoices?.() || []).filter((v) => v.lang);
      setAvailableVoices(voices);
    };

    if (synth.onvoiceschanged !== undefined) {
      synth.onvoiceschanged = updateVoices;
    }
    updateVoices();
  }, []);

  const clearTTSTimers = useCallback(() => {
    if (ttsWatchdogRef.current) {
      clearTimeout(ttsWatchdogRef.current);
      ttsWatchdogRef.current = null;
    }
    if (ttsKeepaliveRef.current) {
      clearInterval(ttsKeepaliveRef.current);
      ttsKeepaliveRef.current = null;
    }
  }, []);

  const stopAllTTS = useCallback(({ suppressCurrentTurn = false, resetTurnState = true } = {}) => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    const wasBusy = Boolean(ttsActiveRef.current || synth?.speaking || synth?.pending);
    ttsGenerationRef.current += 1;
    ttsQueueRef.current = [];
    ttsActiveRef.current = false;
    sentenceBufRef.current = '';
    if (suppressCurrentTurn) {
      ttsTurnSuppressedRef.current = true;
      if (currentTurnIdRef.current) {
        suppressedTurnIdsRef.current.add(currentTurnIdRef.current);
      }
    } else if (resetTurnState) {
      ttsTurnSuppressedRef.current = false;
      spokenUpToRef.current = 0;
      chunksSpokenRef.current = false;
    }
    clearTTSTimers();
    if (synth) {
      try {
        synth.cancel();
        if (wasBusy) {
          lastTtsCancelAtRef.current = Date.now();
        }
      } catch { /* ignore */ }
    }
    setIsAISpeaking(false);
  }, [clearTTSTimers]);

  const stopAISpeaking = useCallback(() => {
    stopAllTTS({ suppressCurrentTurn: true, resetTurnState: false });
  }, [stopAllTTS]);

  const pumpTTSQueue = useCallback(() => {
    if (!voiceEnabledRef.current) {
      stopAllTTS();
      return;
    }
    if (ttsActiveRef.current) return;

    const nextText = ttsQueueRef.current[0];
    if (!nextText) {
      clearTTSTimers();
      setIsAISpeaking(false);
      return;
    }

    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    const UtteranceCtor = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null;
    if (!synth || !UtteranceCtor) {
      onEventRef.current?.('voice_unavailable');
      ttsQueueRef.current = [];
      clearTTSTimers();
      setIsAISpeaking(false);
      return;
    }

    // Chrome/Safari often drops an utterance spoken synchronously right after cancel().
    const elapsedSinceCancel = Date.now() - lastTtsCancelAtRef.current;
    if (elapsedSinceCancel < 60) {
      const delayGen = ttsGenerationRef.current;
      setIsAISpeaking(true);
      setTimeout(() => {
        if (delayGen !== ttsGenerationRef.current) return;
        pumpTTSQueue();
      }, 65 - elapsedSinceCancel);
      return;
    }

    ttsQueueRef.current.shift();
    ttsActiveRef.current = true;
    setIsAISpeaking(true);

    const currentGen = ttsGenerationRef.current;
    const utterance = new UtteranceCtor(nextText);
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];

    const detectedLangIso = normalizeLangIso(detectedLanguageRef.current);
    const overrideLangIso = ttsLanguageOverrideRef.current !== 'auto'
      ? normalizeLangIso(ttsLanguageOverrideRef.current)
      : null;
    const langIso = overrideLangIso || detectedLangIso || 'en';

    utterance.lang = speechRecognitionLangFromIso(langIso);

    let preferredVoice = null;
    if (selectedVoiceURIRef.current) {
      preferredVoice = voices.find((v) => v.voiceURI === selectedVoiceURIRef.current) || null;
    }
    if (!preferredVoice) {
      preferredVoice = pickVoiceForLang(voices, langIso);
    }
    preferredVoice = preferredVoice || voices.find((v) => v.localService) || voices[0] || null;
    if (preferredVoice) utterance.voice = preferredVoice;

    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    let settled = false;
    const finishUtterance = () => {
      if (settled || currentGen !== ttsGenerationRef.current) return;
      settled = true;
      clearTTSTimers();
      ttsActiveRef.current = false;
      pumpTTSQueue();
    };

    utterance.onend = finishUtterance;
    utterance.onerror = (e) => {
      if (currentGen === ttsGenerationRef.current && !['canceled', 'interrupted'].includes(e.error)) {
        onEventRef.current?.('voice_unavailable');
      }
      finishUtterance();
    };

    // Desktop Chromium keepalive nudge so speechSynthesis doesn't silently pause
    const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isMobile && typeof synth.pause === 'function' && typeof synth.resume === 'function') {
      ttsKeepaliveRef.current = setInterval(() => {
        if (currentGen !== ttsGenerationRef.current) return;
        try {
          if (synth.speaking && !synth.paused) {
            synth.pause();
            synth.resume();
          }
        } catch { /* ignore */ }
      }, 9000);
    }

    // Hard failsafe watchdog: if the browser hangs mid-utterance and never fires onend/onerror,
    // cancel the stuck utterance and either continue to remaining chunks or unlock the mic.
    const maxWaitMs = Math.max(9000, Math.min(20000, nextText.length * 140));
    ttsWatchdogRef.current = setTimeout(() => {
      if (settled || currentGen !== ttsGenerationRef.current) return;
      console.warn('[TTS Watchdog] Utterance timed out; recovering queue');
      try {
        synth.cancel();
        lastTtsCancelAtRef.current = Date.now();
      } catch { /* ignore */ }
      finishUtterance();
    }, maxWaitMs);

    try {
      if (synth.paused && typeof synth.resume === 'function') {
        synth.resume();
      }
      if (process.env.NODE_ENV === 'development') {
        console.log(`[TTS] Speaking chunk (${preferredVoice?.name || 'default'} / ${langIso}): ${nextText.length} chars`);
      }
      synth.speak(utterance);
    } catch (err) {
      onEventRef.current?.('voice_unavailable');
      finishUtterance();
    }
  }, [clearTTSTimers, stopAllTTS]);

  const enqueueSpeechText = useCallback((text) => {
    if (!voiceEnabledRef.current) return;
    const chunks = splitSpeechChunks(text, 135);
    if (chunks.length === 0) return;
    ttsQueueRef.current.push(...chunks);
    pumpTTSQueue();
  }, [pumpTTSQueue]);

  const handleAiTextChunk = useCallback((text) => {
    if (!text) return;
    sentenceBufRef.current += text;

    const sentenceEndRe = /[.!?]+(?=\s|$)/g;
    let consumedEnd = 0;
    let match;
    while ((match = sentenceEndRe.exec(sentenceBufRef.current)) !== null) {
      const endIdx = match.index + match[0].length;
      const nextChar = sentenceBufRef.current[endIdx];
      const fullEnd = nextChar && /\s/.test(nextChar) ? endIdx + 1 : endIdx;
      const sentence = sentenceBufRef.current.slice(consumedEnd, fullEnd);
      consumedEnd = fullEnd;
      if (sentence.trim()) {
        enqueueSpeechText(sentence);
      }
    }

    if (consumedEnd > 0) {
      sentenceBufRef.current = sentenceBufRef.current.slice(consumedEnd);
    }
  }, [enqueueSpeechText]);

  /* ─────────────────────────────────────────────
     Socket setup / teardown
  ───────────────────────────────────────────── */
  useEffect(() => {
    if (!debateId) return;

    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    const socket = io(resolveSocketUrl(), {
      path: '/socket.io',
      transports: ['polling', 'websocket'],
      withCredentials: true, // Send HTTP-only cookie with handshake
      auth: {
        token: token || undefined,
      },
    });

    socketRef.current = socket;
    let joinedBefore = false;
    let retryTimer;
    let slotRetries = 0;
    const slotDelays = [3000, 6000, 12000, 20000, 20000];

    socket.on('connect', () => {
      clearTimeout(retryTimer);
      debateJoinedRef.current = false;
      setConnected(false);
      const isReconnect = connectCountRef.current > 0;
      connectCountRef.current += 1;
      // Always (re)join — handles both initial join and reconnections.
      // Send the actual preferredLang (never null when user has selected one).
      const langToSend = preferredLangRef.current || null;
      socket.emit('join_debate', {
        debateId,
        preferredLang: langToSend,
        tzOffsetMinutes: tzOffsetMinutesRef.current,
      });
      // On reconnect: re-send the language preference so the backend session
      // picks it up immediately even if the session was reset.
      if (isReconnect && langToSend && langToSend !== 'en') {
        setTimeout(() => {
          socket.emit('set_language', { debateId, lang: langToSend });
        }, 500);
      }
    });

    socket.on('disconnect', (reason) => {
      if (process.env.NODE_ENV === 'development') {
        console.log('[useDebateSocket] disconnected:', reason);
      }
      debateJoinedRef.current = false;
      setConnected(false);
      stopAllTTS();
    });

    socket.on('connect_error', (err) => {
      console.error('[useDebateSocket] connect_error:', err?.message || err);
      debateJoinedRef.current = false;
      setConnected(false);
      stopAllTTS();
      // Middleware denials stop Socket.IO's automatic transport retries.
      // A dropped connection may still occupy a slot until heartbeat expiry.
      clearTimeout(retryTimer);
      if (joinedBefore && err?.message === 'Too many connections. Close other tabs.' &&
          slotRetries < slotDelays.length) {
        retryTimer = setTimeout(() => {
          if (socketRef.current === socket && !socket.connected && !socket.active) socket.connect();
        }, slotDelays[slotRetries++]);
        return;
      }
      onEventRef.current?.('error', {
        message: `Socket connection failed: ${err?.message || 'unknown error'}`,
      });
    });

    /* subscribe to all server events */
    SERVER_EVENTS.forEach((event) => {
      socket.on(event, (data) => {
        if (event === 'debate_joined') {
          if (joinedBefore) onEventRef.current?.('room_rejoined', {});
          joinedBefore = true;
          slotRetries = 0;
          debateJoinedRef.current = true;
          setConnected(true);
        }
        if (event === 'debate_ended' || event === 'judge_verdict') {
          isRecordingRef.current = false;
          shouldKeepRecognizingRef.current = false;
          if (event === 'debate_ended') stopAllTTS();
          if (recognitionRef.current) {
            try { recognitionRef.current.abort(); } catch { /* ignore */ }
            recognitionRef.current = null;
          }
          streamRef.current?.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
          if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
            try { mediaRecRef.current.stop(); } catch { /* ignore */ }
          }
          mediaRecRef.current = null;
        }

        if (event === 'transcript_final') {
          const lang = data?.language;
          if (lang) detectedLanguageRef.current = lang;
        }

        /* Browser-based TTS — speak incoming text chunks as sentences form */
        if (event === 'ai_thinking') {
          // New AI turn starting — clear prior turn suppression and cancel any leftover speech
          currentTurnIdRef.current = null;
          stopAllTTS({ suppressCurrentTurn: false, resetTurnState: true });
        }

        if (event === 'ai_text_chunk') {
          const chunkText = data.text ?? data.chunk ?? '';
          const chunkTurnId = data.turnId || null;
          const isTurnSuppressed =
            ttsTurnSuppressedRef.current ||
            Boolean(chunkTurnId && suppressedTurnIdsRef.current.has(chunkTurnId));

          if (chunkTurnId && ttsTurnSuppressedRef.current) {
            suppressedTurnIdsRef.current.add(chunkTurnId);
          } else if (chunkTurnId && !isTurnSuppressed) {
            currentTurnIdRef.current = chunkTurnId;
          }

          // Skip placeholder dots; forward nonempty chunks verbatim (preserving whitespace delimiters)
          if (!data.isPlaceholder && chunkText && !isTurnSuppressed) {
            handleAiTextChunk(chunkText);
            if (chunkText.trim()) {
              chunksSpokenRef.current = true;
            }
          }
        }

        /* Flush any remaining text when the turn is done.
           For non-English debates, the sentence buffer is empty (raw chunks
           were suppressed). In that case, speak the full translated text.
           IMPORTANT: Only speak fullText if we HAVEN'T already spoken chunks
           and the current turn was not interrupted/suppressed. */
        if (event === 'ai_turn_complete') {
          if (data?.detectedLanguage) {
            detectedLanguageRef.current = data.detectedLanguage;
          }
          const completeTurnId = data?.turnId || null;
          const isTurnSuppressed =
            ttsTurnSuppressedRef.current ||
            Boolean(completeTurnId && suppressedTurnIdsRef.current.has(completeTurnId));

          if (!isTurnSuppressed) {
            const remaining = sentenceBufRef.current;
            if (remaining && remaining.trim()) {
              enqueueSpeechText(remaining);
            } else if (data?.fullText && !chunksSpokenRef.current) {
              enqueueSpeechText(data.fullText);
            }
          }
          sentenceBufRef.current = '';
          spokenUpToRef.current = 0;
          chunksSpokenRef.current = false;
          currentTurnIdRef.current = null;
        }

        /* Propagate every event to caller (debounce errors) */
        if (event === 'error') {
          stopAllTTS();
          const now = Date.now();
          if (now - lastErrorTimeRef.current < 3000) return; // suppress flood
          lastErrorTimeRef.current = now;
        }
        onEventRef.current?.(event, data);
      });
    });

    return () => {
      clearTimeout(retryTimer);
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
      debateJoinedRef.current = false;
      stopAllTTS();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debateId]);

  /* ─────────────────────────────────────────────
     Recording helpers
  ───────────────────────────────────────────── */

  /** Sets up Web Speech API for live transcript. Safe if not supported. */
  const startSpeechRecognition = useCallback((baseText = '') => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }

    const recognition       = new SR();
    recognition.continuous      = true;
    recognition.interimResults  = true;
    if (preferredLangRef.current) {
      recognition.lang = speechRecognitionLangFromIso(preferredLangRef.current);
    }

    let sessionFinal = baseText ? `${baseText.trim()} ` : '';

    recognition.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const result = e.results[i];
        const chunk = result[0]?.transcript || '';
        if (result.isFinal) {
          sessionFinal += `${chunk.trim()} `;
        } else {
          interim += chunk;
        }
      }
      const rawDisplay = `${sessionFinal}${interim}`.trim();
      const display = collapseConsecutiveRepeats(rawDisplay);
      setLiveTranscript(display);
      liveTranscriptRef.current = display;
    };

    recognition.onerror = (e) => {
      if (process.env.NODE_ENV === 'development') {
        console.warn('[SpeechRecognition error]:', e.error);
      }
      /* On mobile, 'not-allowed' means the user denied mic permission.
         'network' means the speech recognition service is unavailable.
         In both cases, don't keep retrying — it creates an infinite loop. */
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        shouldKeepRecognizingRef.current = false;
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      if (!shouldKeepRecognizingRef.current || !isRecordingRef.current) return;
      const preserved = liveTranscriptRef.current || '';
      setTimeout(() => {
        if (!shouldKeepRecognizingRef.current || !isRecordingRef.current) return;
        try {
          startSpeechRecognition(preserved);
        } catch (err) {
          console.warn('[SpeechRecognition restart failed]:', err);
        }
      }, 150);
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
    } catch (err) {
      console.warn('[SpeechRecognition start failed]:', err);
    }
  }, []);

  /** PRIMARY path: MediaRecorder + parallel SpeechRecognition */
  const startRecordingWithMediaRecorder = useCallback(async () => {
    isRecordingRef.current = true;
    usedMediaRecorderRef.current = true;

    /* Mobile-friendly audio constraints:
       - echoCancellation/noiseSuppression help on mobile
       - channelCount:1 avoids stereo issues on some Android devices
       - sampleRate:16000 is optimal for speech and widely supported */
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: { ideal: 16000 },
    };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    streamRef.current = stream;

    /* Negotiate MIME type with broad mobile compatibility:
       1. audio/webm;codecs=opus  — Chrome Android, desktop Chrome/Firefox
       2. audio/mp4               — Safari iOS/macOS (no WebM support)
       3. audio/webm              — older Chrome
       4. '' (browser default)    — ultimate fallback */
    let mimeType = '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/mp4',
      'audio/webm',
      'audio/aac',
      'audio/ogg;codecs=opus',
    ];
    for (const candidate of candidates) {
      if (MediaRecorder.isTypeSupported(candidate)) {
        mimeType = candidate;
        break;
      }
    }
    const recOptions = mimeType ? { mimeType } : {};
    const rec        = new MediaRecorder(stream, recOptions);
    mediaRecRef.current = rec;

    const socket = socketRef.current;

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0 && socket) {
        socket.emit('audio_chunk', { debateId, chunk: e.data });
      }
    };

    rec.onerror = (e) => {
      console.error('[MediaRecorder error]:', e.error || e);
      /* On error, try to fall back to SpeechRecognition-only */
    };

    // NOTE: Do NOT emit audio_end here.
    // stopRecording() handles submission to avoid sending both
    // audio_end AND transcript_direct (which caused duplicate AI responses).
    rec.onstop = () => {};

    /* Use timeslice on mobile to get periodic data chunks
       instead of one giant blob at stop. This prevents mobile browsers
       from dropping audio data when the recording session is long. */
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
      rec.start(1000);  // 1-second chunks on mobile
    } else {
      rec.start();      // single blob on desktop (avoids Safari timeslice bugs)
    }

    /* Parallel live transcript */
    startSpeechRecognition();
  }, [debateId, startSpeechRecognition]);

  /** FALLBACK path: SpeechRecognition only → emit transcript_direct on final result */
  const startRecordingFallback = useCallback((baseText = '') => {
    isRecordingRef.current = true;
    usedMediaRecorderRef.current = false;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    // Prevent duplicate concurrent SpeechRecognition instances
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }

    const recognition       = new SR();
    recognition.continuous      = true;
    recognition.interimResults  = true;
    if (preferredLangRef.current) {
      recognition.lang = speechRecognitionLangFromIso(preferredLangRef.current);
    }

    /* Track only newly finalized indices (e.resultIndex) so prior results
       are never re-appended on subsequent onresult events. */
    let sessionFinal = baseText ? `${baseText.trim()} ` : '';

    recognition.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const result = e.results[i];
        const chunk = result[0]?.transcript || '';
        if (result.isFinal) {
          sessionFinal += `${chunk.trim()} `;
        } else {
          interim += chunk;
        }
      }
      const rawDisplay = `${sessionFinal}${interim}`.trim();
      const display = collapseConsecutiveRepeats(rawDisplay);
      setLiveTranscript(display);
      liveTranscriptRef.current = display;
    };

    recognition.onerror = (e) => {
      console.warn('[useDebateSocket] SpeechRecognition fallback error:', e.error);
      /* Stop retrying on permission errors */
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        shouldKeepRecognizingRef.current = false;
        onEventRef.current?.('error', {
          message: 'Microphone permission denied. Please allow mic access in your browser settings and try again.',
        });
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      if (!shouldKeepRecognizingRef.current || !isRecordingRef.current) return;
      /* On Android Chrome, SpeechRecognition stops after a speech pause.
         Restart it while preserving already-finalized text as baseText. */
      const preserved = liveTranscriptRef.current || '';
      setTimeout(() => {
        if (!shouldKeepRecognizingRef.current || !isRecordingRef.current) return;
        try {
          startRecordingFallback(preserved);
        } catch (err) {
          console.warn('[useDebateSocket] SpeechRecognition fallback restart failed:', err);
        }
      }, 150);
    };

    recognition.start();
    recognitionRef.current = recognition;
  }, [debateId]);

  /* ─────────────────────────────────────────────
     Public API
  ───────────────────────────────────────────── */

  const startRecording = useCallback(async () => {
    // NOTE: Do NOT call startSpeechRecognition() here.
    // startRecordingWithMediaRecorder() already calls it internally,
    // so calling it here too would create duplicate SpeechRecognition instances.
    try {
      shouldKeepRecognizingRef.current = true;
      stopAISpeaking();

      /* On mobile, resume AudioContext on user gesture (required by iOS/Android) */
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        try { await audioCtxRef.current.resume(); } catch { /* ignore */ }
      }

      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const hasSpeechRecognition = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;

      /* ── MOBILE: use SpeechRecognition-only mode ──
         On mobile browsers, running MediaRecorder (getUserMedia) and
         SpeechRecognition simultaneously causes a mic conflict — the
         SpeechRecognition gets no audio because getUserMedia grabs
         exclusive mic access on mobile. Since the ML transcription
         service handles server-side audio-to-text, and SpeechRecognition
         gives us the transcript directly, we skip MediaRecorder on mobile
         to avoid the conflict. This also avoids the extra bandwidth of
         streaming raw audio chunks over mobile data. */
      if (isMobile && hasSpeechRecognition) {
        startRecordingFallback();
        return;
      }

      /* Check if getUserMedia is available (HTTPS required on mobile) */
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (hasSpeechRecognition) {
          startRecordingFallback();
          return;
        }
        onEventRef.current?.('error', {
          message: 'Microphone not available. Please use HTTPS or allow mic access in your browser settings.',
        });
        return;
      }

      /* ── DESKTOP: use MediaRecorder + parallel SpeechRecognition ── */
      if (typeof MediaRecorder !== 'undefined') {
        await startRecordingWithMediaRecorder();
      } else if (hasSpeechRecognition) {
        startRecordingFallback();
      } else {
        onEventRef.current?.('error', {
          message: 'Voice input is not supported in this browser. Please type your argument instead.',
        });
      }
    } catch (err) {
      console.error('[startRecording error]:', err);

      /* Provide mobile-specific error messages */
      const errName = err?.name || '';
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        onEventRef.current?.('error', {
          message: isMobile
            ? 'Microphone permission denied. On mobile, go to your browser settings → Site Settings → Microphone → Allow for this site, then reload.'
            : 'Microphone access denied. Please allow mic access in your browser and try again.',
        });
        return;
      }

      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        onEventRef.current?.('error', {
          message: 'No microphone detected. Please connect a microphone or use text input.',
        });
        return;
      }

      if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        onEventRef.current?.('error', {
          message: isMobile
            ? 'Microphone is in use by another app. Please close other apps using the mic and try again.'
            : 'Microphone is busy. Close other apps using it and try again.',
        });
        return;
      }

      /* Generic fallback: try SpeechRecognition */
      if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
        console.warn('[startRecording] MediaRecorder failed, falling back to SpeechRecognition');
        startRecordingFallback();
      } else {
        onEventRef.current?.('error', {
          message: 'Microphone access failed. Please allow mic access or use text input.',
        });
      }
    }
  }, [startRecordingWithMediaRecorder, startRecordingFallback, stopAISpeaking]);

  /** Send a typed text argument via the transcript_direct event */
  const sendText = useCallback((text) => {
    if (!text?.trim() || !socketRef.current?.connected || !debateJoinedRef.current) return false;
    stopAISpeaking();
    socketRef.current.emit('transcript_direct', { debateId, text: text.trim() });
    return true;
  }, [debateId, stopAISpeaking]);

  const stopRecording = useCallback(() => {
    /* Only emit audio_end if a recording was actually active */
    const wasRecording = isRecordingRef.current;
    isRecordingRef.current = false;
    shouldKeepRecognizingRef.current = false;

    // Cancel any ongoing AI TTS so it doesn't play over the user's next turn
    stopAISpeaking();

    const recorder = mediaRecRef.current;
    const finalTranscript = liveTranscriptRef.current?.trim();

    /* Release mic stream */
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    /* Stop speech recognition and send the final text directly */
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }

    // MediaRecorder emits its final blob asynchronously after stop().
    // Emitting audio_end too early causes the backend to see an empty buffer,
    // which makes the AI never take its turn.
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => {
        socketRef.current?.emit('audio_end', {
          debateId,
          transcriptFallback: finalTranscript || '',
          mimeType: recorder.mimeType || 'audio/webm',
        });
      };
      try {
        recorder.stop();
      } catch {
        socketRef.current?.emit('audio_end', {
          debateId,
          transcriptFallback: finalTranscript || '',
          mimeType: recorder.mimeType || 'audio/webm',
        });
      }
      mediaRecRef.current = null;
      setLiveTranscript('');
      liveTranscriptRef.current = '';
      return;
    }

    /* SpeechRecognition-only fallback: wait briefly for the final transcript */
    setTimeout(() => {
      const delayedTranscript = liveTranscriptRef.current?.trim();

      if (delayedTranscript) {
        if (process.env.NODE_ENV === 'development') {
          console.log('[useDebateSocket] Sending transcript_direct (length):', delayedTranscript.length);
        }
        sendText(delayedTranscript);
      } else if (wasRecording) {
        // Trigger server-side error handling for transcript_direct fallback.
        socketRef.current?.emit('transcript_direct', { debateId, text: '' });
      }
      setLiveTranscript('');
      liveTranscriptRef.current = '';
    }, 400);

  }, [debateId, sendText, stopAISpeaking]);

  const endDebate = useCallback(() => {
    // Cancel all TTS playback immediately when ending the debate
    stopAllTTS();
    if (!socketRef.current?.connected) {
      return false;
    }
    socketRef.current.emit('end_debate', { debateId, tzOffsetMinutes: tzOffsetMinutesRef.current });
    return true;
  }, [debateId, stopAllTTS]);

  /** Notify server of language change mid-debate */
  const setLanguage = useCallback((lang) => {
    preferredLangRef.current = lang;
    if (recognitionRef.current && lang && lang !== 'auto') {
      try {
        recognitionRef.current.lang = speechRecognitionLangFromIso(lang);
      } catch (err) {
        console.warn('[useDebateSocket] Failed to update recognition.lang:', err);
      }
    }
    socketRef.current?.emit('set_language', { debateId, lang: lang || 'auto' });
  }, [debateId]);

  /** Notify all peers in GD Waiting Room that 3s start countdown began */
  const broadcastGDCountdown = useCallback((seconds = 3) => {
    socketRef.current?.emit('gd_starting_countdown', { debateId, seconds });
  }, [debateId]);

  /** Allow callers to toggle voice output without forcing a socket reconnect. */
  const setVoiceEnabled = useCallback((enabled) => {
    const isOn = !!enabled;
    voiceEnabledRef.current = isOn;
    if (!isOn) {
      stopAllTTS({ suppressCurrentTurn: false, resetTurnState: false });
    }
  }, [stopAllTTS]);

  /** Allow callers to override detected TTS language (iso639-1 code or 'auto'). */
  const setTtsLanguageOverride = useCallback((langOrAuto) => {
    ttsLanguageOverrideRef.current = langOrAuto === 'auto' ? 'auto' : (langOrAuto || 'en');
  }, []);

  /* ─────────────────────────────────────────────
     Cleanup on unmount
  ───────────────────────────────────────────── */
  useEffect(() => {
    return () => {
      mediaRecRef.current?.state !== 'inactive' && mediaRecRef.current?.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      try { recognitionRef.current?.stop(); } catch { /* ignore */ }
      try { audioCtxRef.current?.close(); } catch { /* ignore */ }
      stopAllTTS();
    };
  }, [stopAllTTS]);

  return {
    connected,
    startRecording,
    stopRecording,
    endDebate,
    sendText,
    broadcastGDCountdown,
    setLanguage,
    setVoiceEnabled,
    setTtsLanguageOverride,
    stopAISpeaking,
    liveTranscript,
    isAISpeaking,
    audioSupported,
    availableVoices,
  };
}
