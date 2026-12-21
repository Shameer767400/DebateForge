'use strict';

/**
 * @fileoverview Ollama provider — local LLM fallback for DebateForge.
 *
 * Model: llama3 (configurable via OLLAMA_MODEL env)
 * Runs locally — no API key required, no rate limits.
 * Supports true streaming via chunked HTTP response.
 *
 * Used as the last-resort fallback when all cloud providers fail.
 *
 * @module providers/ollama.provider
 */

const axios = require('axios');
const { createInterface } = require('node:readline');
const BaseProvider = require('./base.provider');
const { buildSystemPrompt } = require('../utils/llm.utils');

// Constrain local single-speaker output so concurrent judges spend time on the
// transcript rather than generating long prose or whitespace in JSON mode.
const { schema } = require('../services/blindJudge');
const score = { type: 'integer', minimum: 0, maximum: 100 };
const report = {
  type: 'object',
  properties: {
    userScore: score, aiScore: score, winner: { enum: ['user', 'ai', 'draw'] },
    feedback: { type: 'string' }, userStrengths: { type: 'string' },
    userWeaknesses: { type: 'string' }, areasToImprove: { type: 'array', items: { type: 'string' } },
  },
  required: ['userScore', 'aiScore', 'winner', 'feedback', 'userStrengths', 'userWeaknesses', 'areasToImprove'],
  additionalProperties: false,
};

class OllamaProvider extends BaseProvider {
  constructor() {
    super();
    this.baseUrl = process.env.OLLAMA_URL || 'http://localhost:11434';
    this.model = process.env.OLLAMA_MODEL || 'llama3';
  }

  getName() { return 'Ollama (Local)'; }

  /**
   * Ollama is available if the server is reachable.
   * Always returns true — availability is checked at runtime.
   */
  isAvailable() { return true; }

  /**
   * Generate a complete debate response using local Ollama.
   */
  async generate(session, userArgument) {
    try {
      const { messages } = this._buildMessages(session, userArgument);

      const response = await axios.post(
        `${this.baseUrl}/api/chat`,
        {
          model: this.model,
          messages,
          ...(session.judging ? { format: session.blind ? schema : session.singleJudge ? report : 'json' } : {}),
          stream: false,
          options: {
            temperature: session.judging ? 0 : 0.7,
            num_predict: session.judging ? (session.singleJudge ? 420 : 2400) : 160,
            top_p: 0.92,
            repeat_penalty: 1.25,
            seed: session.judging ? 42 : Math.floor(Math.random() * 2147483647),
          },
        },
        { timeout: 60_000 }
      );

      return response.data?.message?.content?.trim() || null;
    } catch (e) {
      const isConnRefused = e.code === 'ECONNREFUSED' || e.message?.includes('ECONNREFUSED');
      if (isConnRefused) {
        throw new Error('AI_SERVICE_OFFLINE');
      }
      console.error(`[OLLAMA] Error: ${e.message}`); // eslint-disable-line no-console
      return null;
    }
  }

  /**
   * Stream debate response chunks via Ollama's streaming API.
   * True streaming — yields individual text tokens as they arrive.
   */
  async *stream(session, userArgument) {
    const { messages } = this._buildMessages(session, userArgument);

    try {
      const response = await axios.post(
        `${this.baseUrl}/api/chat`,
        {
          model: this.model,
          messages,
          ...(session.judging ? { format: session.blind ? schema : session.singleJudge ? report : 'json' } : {}),
          stream: true,
          options: {
            temperature: session.judging ? 0 : 0.7,
            num_predict: session.judging ? (session.singleJudge ? 420 : 2400) : 160,
            top_p: 0.92,
            repeat_penalty: 1.25,
            seed: session.judging ? 42 : Math.floor(Math.random() * 2147483647),
          },
        },
        { responseType: 'stream', timeout: 120_000 }
      );

      // TCP chunks can split both JSON lines and multibyte characters.
      let hasContent = false;
      const lines = createInterface({ input: response.data, crlfDelay: Infinity });
      for await (const line of lines) {
        if (!line.trim()) continue;
        const parsed = JSON.parse(line);
        if (parsed.error) throw new Error('Ollama generation failed');
        const content = parsed.message?.content;
        if (content) {
          if (content.trim()) hasContent = true;
          yield content;
        }
        if (parsed.done && hasContent) return;
      }
      throw new Error('Incomplete Ollama response');
    } catch (e) {
      const isConnRefused = e.code === 'ECONNREFUSED' || e.message?.includes('ECONNREFUSED');
      if (isConnRefused) {
        throw new Error('AI_SERVICE_OFFLINE');
      }
      console.error(`[OLLAMA] Streaming error: ${e.message}`); // eslint-disable-line no-console
      throw e;
    }
  }

  _buildMessages(session, userArgument) {
    if (session.blind && session.judging) {
      const systemPrompt = buildSystemPrompt(session);
      return { systemPrompt, messages: [
        { role: 'system', content: systemPrompt }, { role: 'user', content: userArgument },
      ] };
    }
    if (session.singleJudge && session.judging) {
      const systemPrompt = buildSystemPrompt(session);
      return { systemPrompt, messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: (session.judgeContext || userArgument) +
          '\nScore each side from 0 to 100. Higher score wins, equal scores draw, forfeits lose. Write one short sentence per field and one specific improvement. Keep the report under 85 words.' },
      ] };
    }
    const history = (session.conversationHistory || []).slice(-6);
    const previousAiReplies = history
      .filter(m => m.role === 'assistant')
      .map(m => m.content)
      .slice(-3);

    const systemPrompt = buildSystemPrompt(session) +
      (!session.judging ? '\nGive one focused rebuttal and a question in at most 35 words.' : '') +
      (previousAiReplies.length > 0
        ? `\n\n=== YOUR PREVIOUS RESPONSES (DO NOT REPEAT THESE) ===\n${previousAiReplies.map((r, i) => `Round ${i + 1}: ${r.slice(0, 100)}...`).join('\n')}`
        : '');

    return {
      messages: [
        { role: 'system', content: systemPrompt },
        ...history.map(m => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
        { role: 'user', content: userArgument },
      ],
      systemPrompt,
    };
  }
}

module.exports = OllamaProvider;
