const { Readable } = require('node:stream');
const axios = require('axios');
const OllamaProvider = require('../providers/ollama.provider');
const { sendVerificationEmail } = require('../services/email.service');
const request = require('supertest');
const { app } = require('../server');

afterEach(() => jest.restoreAllMocks());

async function stream(chunks) {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: Readable.from(chunks) });
  const provider = new OllamaProvider();
  let text = '';
  for await (const token of provider.stream({ judging: true }, 'Evaluate this exchange')) text += token;
  return text;
}

test('Ollama preserves JSON and UTF-8 across arbitrary packet boundaries', async () => {
  const bytes = Buffer.from('{"message":{"content":"🎤"}}\n{"done":true}\n');
  const chunks = Array.from(bytes, byte => Buffer.from([byte]));
  expect(await stream(chunks)).toBe('🎤');
  expect(axios.post.mock.calls[0][1].format).toBe('json');
});

test.each(['{"error":"unavailable"}', '{"message":{"content":"partial"}}', '{"done":true}'])(
  'failed or truncated generation cannot become a canned response: %s',
  async line => { await expect(stream([Buffer.from(line)])).rejects.toThrow(); }
);

test('unconfigured delivery never claims an OTP was sent', async () => {
  await expect(sendVerificationEmail('trial@example.com', '123456')).rejects.toThrow();
  const registration = await request(app).post('/api/auth/register').send({
    email: 'trial@example.com', username: 'trialstudent', password: 'TryPilot1!', consentAccepted: true,
  }).expect(201);
  expect(registration.body.verificationEmailSent).toBe(false);
  expect(registration.body.verificationOTP).toBeUndefined();
  await request(app).post('/api/auth/resend-verification-otp')
    .set('Cookie', registration.headers['set-cookie']).send({}).expect(503);
});

test('concurrent requests rotate configured keys and skip cooling keys', () => {
  const provider = new OllamaProvider();
  const keys = ['a', 'b', 'c'];
  const next = () => provider._getNextAvailableKeyIndex(keys);
  expect([next(), next(), next(), next()]).toEqual([0, 1, 2, 0]);
  provider._markKeyLimited(1);
  expect([next(), next()]).toEqual([2, 0]);
  provider._markKeyLimited(2);
  provider._markKeyLimited(0);
  expect(next()).toBe(-1);
});

test('local single debate judges have bounded structured output with full context', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: Readable.from(['{"message":{"content":"{}"},"done":true}']) });
  const provider = new OllamaProvider();
  const session = { judging: true, singleJudge: true, judgeContext: 'round one through round six' };
  for await (const token of provider.stream(session, 'long prompt')) expect(token).toBe('{}');
  const body = axios.post.mock.calls[0][1];
  expect(body.format.required).toContain('feedback');
  expect(body.messages.at(-1).content).toContain(session.judgeContext);
  expect(body.options.num_predict).toBeLessThan(500);
});

test('rate-limited provider waits for Retry-After and retries only once', async () => {
  const { getProvider } = require('../providers');
  const { streamResponse } = require('../services/aiOrchestrator.service');
  const groq = getProvider('groq');
  jest.spyOn(groq, 'isAvailable').mockReturnValue(true);
  jest.spyOn(getProvider('openai'), 'isAvailable').mockReturnValue(false);
  jest.spyOn(getProvider('ollama'), 'isAvailable').mockReturnValue(false);
  const generate = jest.spyOn(groq, 'generate').mockResolvedValueOnce(null).mockResolvedValueOnce('Recovered');
  jest.spyOn(groq, 'rateLimitDelay').mockReturnValue(1000);
  jest.useFakeTimers();
  try {
    const response = streamResponse({}, 'A bus lane').next();
    await jest.advanceTimersByTimeAsync(999);
    expect(generate).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1800);
    expect((await response).value).toBe('Recovered');
    expect(generate).toHaveBeenCalledTimes(2);
  } finally { jest.useRealTimers(); }
});

test('five rooms get an opening burst then share paced slots for all 30 turns and five verdicts', async () => {
  const Groq = require('../providers/groq.provider');
  const provider = new Groq();
  provider.keys = ['test'];
  const starts = [];
  jest.spyOn(axios, 'post').mockImplementation(async () => {
    starts.push(Date.now());
    return { data: { choices: [{ message: { content: 'ok' } }] } };
  });
  jest.useFakeTimers();
  try {
    const rooms = Array.from({ length: 5 }, async () => {
      for (let i = 0; i < 7; i++) expect(await provider.generate({ judging: i === 6 }, 'argument')).toBe('ok');
    });
    await jest.advanceTimersByTimeAsync(125000);
    await Promise.all(rooms);
    expect(starts).toHaveLength(35);
    expect(new Set(starts.slice(0, 5)).size).toBe(1);
    starts.slice(5).forEach((t, i) => expect(t - starts[i + 4]).toBeGreaterThanOrEqual(4000));
  } finally { jest.useRealTimers(); }
});

test('a second 429 during recovery waits again without emitting a duplicate reply', async () => {
  const { getProvider } = require('../providers');
  const { streamResponse } = require('../services/aiOrchestrator.service');
  const groq = getProvider('groq');
  jest.spyOn(groq, 'isAvailable').mockReturnValue(true);
  for (const key of ['openai','ollama']) jest.spyOn(getProvider(key), 'isAvailable').mockReturnValue(false);
  const generate = jest.spyOn(groq, 'generate').mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce('Recovered');
  jest.spyOn(groq, 'rateLimitDelay').mockReturnValue(1000);
  jest.useFakeTimers();
  try {
    const stream = streamResponse({}, 'A bus lane');
    const response = stream.next();
    await jest.advanceTimersByTimeAsync(8500);
    expect((await response).value).toBe('Recovered');
    expect((await stream.next()).done).toBe(true);
    expect(generate).toHaveBeenCalledTimes(3);
  } finally { jest.useRealTimers(); }
});

test('recent provider headroom reduces pacing and a 429 restores the conservative interval', async () => {
  const Groq = require('../providers/groq.provider');
  const provider = new Groq();
  provider.keys = ['test'];
  const headers = { 'x-ratelimit-remaining-tokens': '15000', 'x-ratelimit-remaining-requests': '80' };
  const request = jest.spyOn(axios, 'post').mockResolvedValue({ headers, data: { choices: [{ message: { content: 'ok' } }] } });
  jest.useFakeTimers();
  try {
    await provider.generate({}, 'first');
    const start = Date.now();
    provider.nextSlot = start;
    await provider.generate({}, 'second');
    expect(provider.nextSlot - start).toBe(3000);
    request.mockRejectedValueOnce({ response: { status: 429, headers: { 'retry-after': '1' } }, message: 'quota' });
    const limited = provider.generate({}, 'third');
    await jest.advanceTimersByTimeAsync(3000);
    expect(await limited).toBeNull();
    const retry = provider.generate({}, 'fourth');
    await jest.advanceTimersByTimeAsync(3000);
    expect(await retry).toBe('ok');
    expect(provider.nextSlot - Date.now()).toBe(4000);
  } finally { jest.useRealTimers(); }
});

test('local judging requests the anonymous rubric and only supplies the debate transcript once', async () => {
  const provider = new OllamaProvider();
  jest.spyOn(axios, 'post').mockResolvedValue({ data: Readable.from(['{"message":{"content":"{}"},"done":true}']) });
  const session = { judging: true, singleJudge: true, blind: true, judgeContext: 'Anonymous transcript' };
  for await (const token of provider.stream(session, 'Extended cloud instructions')) expect(token).toBe('{}');
  const body = axios.post.mock.calls[0][1];
  expect(body.format.required).toEqual(['A', 'B']);
  expect(body.format.properties.A).toEqual(body.format.properties.B);
  expect(body.messages.at(-1).content).toContain('Anonymous transcript');
  expect(body.messages.at(-1).content).not.toContain('Extended cloud instructions');
  const { messages } = provider._buildMessages({
    conversationHistory: [{ role: 'assistant', content: 'Earlier reply' }],
  }, 'Current proposal');
  expect(JSON.stringify(messages).match(/Earlier reply/g)).toHaveLength(1);
});
