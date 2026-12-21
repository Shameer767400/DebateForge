const { blindJudge } = require('../services/blindJudge');
const turns = [
  { speaker: 'user', speakerUserId: 'private-id', content: 'Test this for a month.', scores: { overall: 77 } },
  { speaker: 'ai', content: 'No.' },
];
const marks = n => ({ reasoning: n, engagement: n, clarity: n, support: n, strength: 'Focus', improvement: 'Discuss cost' });
test.each(['A','B'])('maps anonymous marks for %s and calculates the result on the server', label => {
  const { prompt, verdict } = blindJudge('Bus routes', turns, label);
  expect(prompt).not.toMatch(/private-id|overall|userScore|aiScore|77/);
  const other = label === 'A' ? 'B' : 'A';
  const result = { [label]: marks(20), [other]: marks(10), winner: 'ai' };
  expect(verdict(result)).toMatchObject({ userScore: 80, aiScore: 40, winner: 'user' });
  expect(verdict({ ...result, [label]: marks(0) }).winner).toBe('ai');
  expect(verdict({ A: marks(10), B: marks(10) }).winner).toBe('draw');
  expect(verdict({ A: marks(26), B: marks(20) })).toBeNull();
  expect(verdict({ A: marks(10) })).toBeNull();
});
