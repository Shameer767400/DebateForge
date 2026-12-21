// Real HTTP, Socket.IO, MongoDB and in-process session store. Only external AI/ML is stubbed.
const request = require('supertest');
const { io } = require('socket.io-client');
const { app, server } = require('../server');
const { User } = require('../models');
const initWebSocket = require('../websocket');
const ai = require('../services/aiOrchestrator.service');
const axios = require('axios');

let hub;
const clients = [];
beforeAll(async () => {
  hub = initWebSocket(server);
  app.set('io', hub);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
});
afterEach(() => {
  clients.splice(0).forEach(client => client.disconnect());
  jest.restoreAllMocks();
});
afterAll(async () => { await new Promise(resolve => hub.close(resolve)); });

function receive(client, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error('Timeout waiting for ' + event)), 5000);
    function cleanup() {
      clearTimeout(timer);
      client.off('error', fail).off('connect_error', fail).off(event, done);
    }
    function fail(err) { cleanup(); reject(new Error(err.message)); }
    function done(value) { cleanup(); resolve(value); }
    client.once('error', fail).once('connect_error', fail).once(event, done);
  });
}

async function register(username) {
  const response = await request(app).post('/api/auth/register')
    .send({ username, email: username + '@example.com', password: 'SecurePass1!' }).expect(201);
  return response.headers['set-cookie'].map(v => v.split(';')[0]).join('; ');
}

async function join(cookie, debateId) {
  const client = io('http://127.0.0.1:' + server.address().port, {
    extraHeaders: { Cookie: cookie }, transports: ['websocket'], reconnection: false,
  });
  clients.push(client);
  const joined = receive(client, 'debate_joined');
  client.emit('join_debate', { debateId });
  await joined;
  return client;
}

test.each(['freeform', 'group_discussion', 'outage', 'judge-outage', 'recover', 'invalid-outage', 'retry', 'transient'])('student pilot from registration through saved history: %s', async mode => {
  const unavailable = mode.endsWith('outage');
  const group = mode === 'group_discussion';
  const cookie = await register('pilotstudent');
  const host = await User.findOne({ username: 'pilotstudent' });
  const start = await request(app).post('/api/debates/start').set('Cookie', cookie)
    .send({ customTopic: 'Cities should fund public transport', side: 'for',
      difficulty: 'beginner', format: group ? mode : 'freeform' }).expect(201);
  const { debateId, roomCode } = start.body;
  const url = '/api/debates/' + debateId;
  const report = { winner: 'user', userScore: 76, aiScore: 68, feedback: 'Compare the costs per trip.' };
  let guestCookie;
  if (group) {
    guestCookie = await register('pilotguest');
    await request(app).post('/api/debates/join-gd').set('Cookie', guestCookie).send({ roomCode }).expect(200);
    await request(app).post(url + '/start-gd').set('Cookie', cookie).send({}).expect(200);
    const guest = await User.findOne({ username: 'pilotguest' });
    report.participantVerdicts = { [host.id]: { ...report }, [guest.id]: { ...report, userScore: 71 } };
  }
  jest.spyOn(axios, 'get').mockResolvedValue({ data: {} });
  let scored = 0;
  const groq = require('../providers').getProvider('groq');
  if (mode === 'retry') jest.replaceProperty(groq, 'keys', ['test-only']);
  let audioCalls = 0;
  jest.spyOn(axios, 'post').mockImplementation(async endpoint => {
    if (mode === 'retry' && endpoint.endsWith('/transcription/transcribe')) throw new Error('STT unavailable');
    if (endpoint === 'https://api.groq.com/openai/v1/audio/transcriptions') audioCalls++;
    if (endpoint.endsWith('/transcription/transcribe') || endpoint.endsWith('/audio/transcriptions')) return { data: { text: 'A bus carries more people.', language: 'en' } };
    if (endpoint.endsWith('/scorer/score')) {
      if (mode === 'outage' || (mode === 'recover' && scored++ < 2) || (mode === 'transient' && scored++ < 1)) throw new Error('scorer down');
      return { data: { logic: 80, evidence: 70, clarity: 75, overall: 75 } };
    }
    return { data: { detected: false } };
  });
  let judgePrompt, attempts = 0;
  jest.spyOn(ai, 'streamResponse').mockImplementation(async function* (session, prompt) {
    if (session.judging && mode === 'judge-outage') throw new Error('judge offline');
    if (session.judging) {
      attempts++;
      if (mode === 'retry' && attempts === 1) { yield '{'; return; }
      if (mode === 'invalid-outage') { yield JSON.stringify({ ...report, winner: 'ai' }); return; }
    }
    if (session.judging) {
      judgePrompt = prompt;
      if (group) yield JSON.stringify(report);
      else {
        const student = JSON.parse(prompt.split('\n')[1]).transcript[0][0];
        const marks = n => ({ reasoning: n, support: n, engagement: n, clarity: n,
          strength: 'Relevant examples', improvement: 'Compare the costs per trip.' });
        yield JSON.stringify({ A: marks(student === 'A' ? 19 : 17), B: marks(student === 'B' ? 19 : 17) });
      }
    }
    else if (prompt === 'Empty reply test') yield '   ';
    else yield 'What about the cost of empty buses?';
  });
  const client = await join(cookie, debateId);
  const updates = [];
  client.on('scores_update', score => updates.push(score.overall));
  const peer = group && await join(guestCookie, debateId);
  if (mode === 'freeform') {
    const rejected = receive(client, 'ai_turn_complete');
    client.emit('transcript_direct', { debateId, text: 'Empty reply test' });
    await expect(rejected).rejects.toThrow('Error generating AI response');
    const saved = await request(app).get(url).set('Cookie', cookie).expect(200);
    expect(saved.body.debate.arguments).toHaveLength(0);
  }
  const event = unavailable ? 'debate_ended' : 'judge_verdict';
  let result;
  for (let i = 1; i <= 6; i++) {
    const speaker = group && i % 2 === 0 ? peer : client;
    if (i === 6) result = receive(client, event);
    // Broadcast delivery order differs across sockets. Drain both before switching speakers.
    const turn = Promise.all(clients.map(c => receive(c, 'ai_turn_complete')));
    if (i === 1) {
      speaker.emit('audio_chunk', { debateId, chunk: Buffer.alloc(2000) });
      speaker.emit('audio_end', { debateId });
    } else speaker.emit('transcript_direct', { debateId, text: 'Passenger capacity argument ' + i });
    for (const ack of await turn) {
      expect(ack.round).toBe(i + 1);
      expect(ack.judging).toBe(i === 6);
    }
  }
  const verdict = await result;
  expect(audioCalls).toBe(mode === 'retry' ? 1 : 0);
  if (['retry', 'invalid-outage'].includes(mode)) expect(attempts).toBe(2);
  const { body: { debate } } = await request(app).get(url).set('Cookie', cookie).expect(200);
  expect(debate.arguments).toHaveLength(12);
  if (!group) expect(updates).toHaveLength(6);
  if (mode === 'transient') {
    expect(scored).toBe(7);
    expect(updates).toEqual(Array(6).fill(75));
  }
  if (mode === 'recover') {
    expect(scored).toBe(8);
    expect(debate.arguments.filter(a => a.speaker === 'user').every(a => a.scores.overall === 75)).toBe(true);
  }
  expect(debate.arguments[0].content).toBe('A bus carries more people.');
  const history = await request(app).get('/api/debates/history').set('Cookie', cookie).expect(200);
  expect(history.body.debates[0].userFinalScore).toBe(unavailable ? null : 76);
  const updated = await User.findById(host.id);
  if (mode === 'recover') expect(updated.totalScoredTurns).toBe(6);
  if (unavailable) {
    expect(judgePrompt).toBeUndefined();
    expect(verdict.winner).toBeNull();
    expect(updated.eloRating).toBe(host.eloRating);
    if (mode === 'outage') expect(updated.totalScoredTurns).toBe(host.totalScoredTurns);
  } else {
    expect(judgePrompt).toContain('Passenger capacity argument 6');
    expect(verdict.userScore).toBe(76);
    expect(updated.wins).toBe(1);
    if (!group) {
      expect(debate.judgeScore.rubric).toHaveLength(4);
      expect(debate.judgeScore.rubric).toEqual(verdict.rubric);
      expect(verdict.rubric.reduce((sum, row) => sum + row.user, 0)).toBe(verdict.userScore);
    }
    if (group) expect(debate.participants[1].judgeScoreSnapshot.userScore).toBe(71);
  }
  const replay = receive(client, event);
  client.emit('end_debate', { debateId });
  expect((await replay).winner).toBe(verdict.winner);
  expect((await User.findById(host.id)).wins).toBe(updated.wins);
});

test('HTTP fallback notifies connected students without recording a loss', async () => {
  const cookie = await register('pilotfallback');
  const { body: { debateId } } = await request(app).post('/api/debates/start').set('Cookie', cookie)
    .send({ customTopic: 'Public transport', side: 'for', difficulty: 'beginner' }).expect(201);
  jest.spyOn(axios, 'get').mockResolvedValue({ data: {} });
  const client = await join(cookie, debateId);
  const ended = receive(client, 'debate_ended');
  await request(app).post('/api/debates/' + debateId + '/end').set('Cookie', cookie).send({}).expect(200);
  expect(await ended).toMatchObject({ winner: null, userFinalScore: null });
  expect((await User.findOne({ username: 'pilotfallback' })).losses).toBe(0);
});

test('admin readiness checks the real scorer route and rejects an outage', async () => {
  const cookie = await register('readinessuser');
  await User.updateOne({ username: 'readinessuser' }, { role: 'admin' });
  const post = jest.spyOn(axios, 'post').mockRejectedValueOnce(new Error('503'))
    .mockResolvedValueOnce({ data: { logic: 70, clarity: 65, evidence: 60, overall: 65 } });
  const probe = () => request(app).get('/api/status/ml').set('Cookie', cookie);
  await probe().expect(503, { status: 'degraded', scoring: 'unavailable' });
  await probe().expect(200, { status: 'healthy', scoring: 'ready' });
  expect(post.mock.calls[0][0]).toMatch(/\/scorer\/score$/);
});

test('lobby readiness shares one score probe and uses no debate', async () => {
  const cookie = await register('lobbyprobe');
  const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { logic: 70, clarity: 65, evidence: 60, overall: 65 } });
  const probe = () => request(app).get('/api/debates/scoring-ready').set('Cookie', cookie);
  await Promise.all([probe().expect(200, { ready: true }), probe().expect(200, { ready: true })]);
  expect(post).toHaveBeenCalledTimes(1);
  expect((await request(app).get('/api/debates/history').set('Cookie', cookie)).body.debates).toHaveLength(0);
});

test('five independent accounts retain their own turns, recovered scores and verdicts through simultaneous rounds', async () => {
  const ids = [1, 2, 3, 4, 5];
  jest.spyOn(axios, 'get').mockResolvedValue({ data: {} });
  const retried = new Set();
  jest.spyOn(axios, 'post').mockImplementation(async (url, body) => {
    if (!url.endsWith('/scorer/score')) return { data: { detected: false } };
    if (body.turn_number === 3 && !retried.has(body.topic)) {
      retried.add(body.topic);
      throw new Error('temporary scorer outage');
    }
    return { data: { logic: 60, evidence: 70, clarity: 80, overall: 70 } };
  });
  jest.spyOn(ai, 'streamResponse').mockImplementation(async function* (session, prompt) {
    if (!session.judging) { yield 'Reply to ' + prompt; return; }
    const { topic, transcript } = JSON.parse(prompt.split('\n')[1]);
    const n = Number(topic.slice(-1));
    const mark = score => ({ reasoning: score, support: score, engagement: score, clarity: score,
      strength: 'Specific claim', improvement: 'Give another example' });
    const student = transcript[0][0];
    yield JSON.stringify({ [student]: mark(10 + n), [student === 'A' ? 'B' : 'A']: mark(13) });
  });
  const rooms = await Promise.all(ids.map(async id => {
    const cookie = await register('parallel' + id);
    const { body: { debateId } } = await request(app).post('/api/debates/start').set('Cookie', cookie)
      .send({ customTopic: 'Fund school project ' + id, side: 'for', difficulty: 'beginner', format: 'freeform' }).expect(201);
    const client = await join(cookie, debateId);
    const scores = [];
    client.on('scores_update', data => scores.push(data.overall));
    return { id, cookie, debateId, client, scores };
  }));
  for (let turn = 1; turn <= 6; turn++) {
    await Promise.all(rooms.map(async room => {
      const { client, id, debateId } = room;
      const reply = receive(client, 'ai_turn_complete');
      const verdict = turn === 6 && receive(client, 'judge_verdict');
      const text = 'Project ' + id + ' proposal ' + turn;
      client.emit('transcript_direct', { debateId, text });
      expect(await reply).toMatchObject({ fullText: 'Reply to ' + text, round: turn + 1 });
      if (verdict) expect(await verdict).toMatchObject({
        userScore: 4 * (10 + id), winner: id === 3 ? 'draw' : id > 3 ? 'user' : 'ai',
      });
    }));
  }
  expect(retried.size).toBe(5);
  await Promise.all(rooms.map(async ({ cookie, debateId, id, scores }) => {
    expect(scores).toEqual(Array(6).fill(70));
    const { body: { debates } } = await request(app).get('/api/debates/history').set('Cookie', cookie).expect(200);
    expect(debates).toHaveLength(1);
    expect(debates[0]).toMatchObject({ _id: debateId, totalRounds: 6, userFinalScore: 4 * (10 + id) });
    const { body: { debate } } = await request(app).get('/api/debates/' + debateId).set('Cookie', cookie).expect(200);
    expect(debate.arguments).toHaveLength(12);
    expect(debate.arguments.every(a => a.content.includes('Project ' + id + ' proposal'))).toBe(true);
  }));
});
