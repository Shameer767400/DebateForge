const { practiceVerdict } = require('../services/blindJudge');
function turn(speaker, content, n) {
  return { speaker, content, scores: { logic: n, evidence: n, clarity: n, overall: n } };
}
const pair = [turn('user', 'Test a bus lane', 80), turn('ai', 'No', 50)];
test('swapping sides swaps the marks and reversing order preserves them', () => {
  const score = practiceVerdict(pair);
  expect(score).toMatchObject({ userScore: 80, aiScore: 50, winner: 'user' });
  expect(practiceVerdict([...pair].reverse())).toEqual(score);
  const swap = pair.map(t => ({ ...t, speaker: t.speaker === 'user' ? 'ai' : 'user' }));
  expect(practiceVerdict(swap)).toMatchObject({ userScore: 50, aiScore: 80, winner: 'ai' });
  expect(practiceVerdict([pair[0], turn('ai', 'Other reply', 95)]).userScore).toBe(80);
});
test('equal evidence allows draws and repeated turns receive no extra credit', () => {
  expect(practiceVerdict([pair[0], { ...pair[0], speaker: 'ai' }]).winner).toBe('draw');
  expect(practiceVerdict([...pair, turn('user', 'TEST a bus lane!', 80), turn('ai', 'Another', 50)]))
    .toMatchObject({ userScore: 40, aiScore: 50 });
});
test('unpaired, invalid and missing scores cannot decide a result', () => {
  expect(practiceVerdict(pair.slice(1))).toBeNull();
  expect(practiceVerdict([pair[0], turn('ai', 'No', 101)])).toBeNull();
  expect(practiceVerdict([pair[0], { speaker: 'ai' }])).toBeNull();
});
