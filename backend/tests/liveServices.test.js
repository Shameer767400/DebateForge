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
