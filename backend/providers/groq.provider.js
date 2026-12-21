'use strict';

/**
 * @fileoverview Groq provider for DebateForge AI debates.
 *
 * Model: qwen/qwen3.8-27b (default; overridden by GROQ_MODEL env)
 * Key advantages:
 *   - FREE tier with generous rate limits
 *   - Ultra-fast inference (~500ms response time)
 *   - Good multilingual support
 *
 * @module providers/groq.provider
 */

const axios = require('axios');
const BaseProvider = require('./base.provider');
const { buildSystemPrompt } = require('../utils/llm.utils');

class GroqProvider extends BaseProvider {
  constructor() {
    super();
    this.keys = this._loadKeys('GROQ_API_KEY', 10);
    this.model = process.env.GROQ_MODEL || 'qwen/qwen3.8-27b';
    this.apiUrl = 'https://api.groq.com/openai/v1/chat/completions';
    this.timeout = 10_000;
    this.nextSlot = 0;
    this.fastUntil = 0;
    this.slowUntil = 0;
  }

  getName() { return 'Groq'; }

  isAvailable() { return this.keys.length > 0; }

  /**
   * Generate debate response using Groq (Llama 3.3 70B).
   * Ultra-fast inference — typically responds in under 1 second.
   */
  async generate(session, userArgument, deadline = Date.now() + 95000) {
    if (!this.isAvailable()) return null;

    const { messages } = this._buildMessages(session, userArgument);

    for (let attempt = 0; attempt < this.keys.length; attempt++) {
      // Five immediate openings, then pace subsequent requests across
      // turns and verdicts. Reserve synchronously so concurrent rooms cannot
      // take the same future slot. A 429 removes the remaining burst credit.
      const now = Date.now();
      const interval = now < this.fastUntil && now >= this.slowUntil ? 3000 : 4000;
      const slot = Math.max(now - 4 * interval, this.nextSlot);
      if (slot > deadline) throw new Error('QUOTA_EXHAUSTED');
      this.nextSlot = slot + interval;
      if (slot > now) await new Promise(resolve => setTimeout(resolve, slot - now));
      const keyIndex = this._getNextAvailableKeyIndex(this.keys);
      if (keyIndex === -1) {
        console.warn(`[GROQ] All ${this.keys.length} keys rate-limited`); // eslint-disable-line no-console
        break;
      }

      const keyLabel = keyIndex === 0 ? 'primary' : `key-${keyIndex + 1}`;

      try {
        const response = await axios.post(this.apiUrl, {
          model: this.model,
          messages,
          max_tokens: session.blind ? 850 : session.judging ? 2400 : 500,
          temperature: session.judging ? 0 : 0.7,
        }, {
          headers: {
            Authorization: `Bearer ${this.keys[keyIndex]}`,
            'Content-Type': 'application/json',
          },
          timeout: this.timeout,
          signal: AbortSignal.timeout(this.timeout),
        });
        // Accelerate only with recent headroom on both provider counters.
        // Any 429 locks the whole process back to conservative pacing.
        const h = response.headers;
        this.fastUntil = Number(h?.['x-ratelimit-remaining-tokens']) >= 12000 &&
          Number(h?.['x-ratelimit-remaining-requests']) >= 40 ? Date.now() + 15000 : 0;

        const text = response.data?.choices?.[0]?.message?.content;
        if (text?.trim()) {
          console.log(`[GROQ] Generated ${text.trim().length} chars via ${keyLabel}`); // eslint-disable-line no-console
          return text.trim();
        }
      } catch (e) {
        const status = e.response?.status;
        console.warn(`[GROQ] ${keyLabel} failed (${status || 'timeout'}): ${(e.response?.data?.error?.message || e.message).slice(0, 120)}`); // eslint-disable-line no-console

        if (status === 429 || status === 401 || status === 403) {
          this._markKeyLimited(keyIndex, e.response);
          if (status === 429) {
            this.slowUntil = Date.now() + 120000;
            this.nextSlot = Math.max(Date.now(), this.nextSlot);
          }
          continue;
        }
        break;
      }
    }

    return null;
  }

  async transcribe(buffer, mimeType) {
    const mime = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
    const ext = new Map([['audio/webm', 'webm'], ['audio/mp4', 'mp4'], ['audio/ogg', 'ogg'],
      ['audio/wav', 'wav'], ['audio/mpeg', 'mp3'], ['audio/m4a', 'm4a']]).get(mime);
    if (!ext || !this.isAvailable()) return '';
    const FormData = require('form-data');
    const form = new FormData();
    form.append('model', 'whisper-large-v3-turbo');
    form.append('file', buffer, { filename: 'speech.' + ext, contentType: mime });
    try {
      const { data } = await axios.post('https://api.groq.com/openai/v1/audio/transcriptions', form, {
        headers: { ...form.getHeaders(), Authorization: 'Bearer ' + this.keys[0] },
        timeout: 15000, maxRedirects: 0,
      });
      return typeof data?.text === 'string' ? data.text.trim().slice(0, 5000) : '';
    } catch {
      return '';
    }
  }

  _buildMessages(session, userArgument) {
    const lang = session.currentLanguage || 'en';
    const langNames = {
      te: 'Telugu', hi: 'Hindi', ta: 'Tamil', kn: 'Kannada',
      ml: 'Malayalam', mr: 'Marathi', bn: 'Bengali', gu: 'Gujarati',
      pa: 'Punjabi', ur: 'Urdu', es: 'Spanish', fr: 'French',
      de: 'German', pt: 'Portuguese', ar: 'Arabic', zh: 'Chinese',
      ja: 'Japanese', ko: 'Korean', ru: 'Russian',
    };
    const history = (session.conversationHistory || []).slice(-6);
    const previousAiReplies = history
      .filter(m => m.role === 'assistant')
      .map(m => m.content)
      .slice(-3);

    // For non-English debates: strongly instruct Groq to respond in target language
    const langInstruction = lang !== 'en' && langNames[lang]
      ? `\n\nIMPORTANT: The user is debating in ${langNames[lang]}. Respond in ${langNames[lang]} if possible.`
      : '';

    const systemPrompt = buildSystemPrompt(session) +
      langInstruction +
      (previousAiReplies.length > 0
        ? `\n\n=== YOUR PREVIOUS RESPONSES (DO NOT REPEAT THESE) ===\n${previousAiReplies.map((r, i) => `Round ${i + 1}: ${r.slice(0, 100)}...`).join('\n')}`
        : '');

    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
      { role: 'user', content: userArgument },
    ];

    return { messages, systemPrompt };
  }
}

module.exports = GroqProvider;
