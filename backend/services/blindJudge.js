'use strict';

const { validTurn } = require('./assessment');

const criteria = [
  ['reasoning', 'logic', 'Reasoning', 'Connect a claim to its consequence and explain why the link holds.'],
  ['support', 'evidence', 'Evidence', 'Give one checkable example or source and explain how it supports your claim.'],
  ['clarity', 'clarity', 'Clarity', 'Put the main claim first, then explain it in a separate sentence.'],
];

// Both sides use the same saved turn measurements. Speaker identity, order,
// fluency of the opponent and the generative model never set the marks.
function practiceVerdict(turns) {
  if (!turns.length || turns.length % 2 || turns.some(t => !validTurn(t.scores))) return null;
  function measure(speaker) {
    const args = turns.filter(t => t.speaker === speaker);
    if (args.length !== turns.length / 2) return null;
    const seen = new Set();
    const unique = [];
    for (const arg of args) {
      const key = arg.content.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, ' ').trim();
      if (!key) return null;
      if (!seen.has(key)) unique.push(arg);
      seen.add(key);
    }
    // Repeating a whole argument earns no additional points.
    const marks = criteria.map(([, field]) =>
      Math.round(unique.reduce((sum, t) => sum + t.scores[field], 0) / args.length));
    return { marks, score: Math.round(marks.reduce((sum, n) => sum + n, 0) / marks.length),
      repeats: args.length - unique.length };
  }
  const user = measure('user'), ai = measure('ai');
  if (!user || !ai) return null;
  const best = user.marks.indexOf(Math.max(...user.marks));
  const next = user.marks.indexOf(Math.min(...user.marks));
  const improvement = user.repeats
    ? 'Replace repeated arguments with new evidence or a response to the other side.'
    : criteria[next][3];
  const strength = criteria[best][2] + ' was your highest practice mark (' + user.marks[best] + '/100).';
  return {
    userScore: user.score, aiScore: ai.score,
    winner: user.score === ai.score ? 'draw' : user.score > ai.score ? 'user' : 'ai',
    rubric: criteria.map(([criterion], i) => ({ criterion, user: user.marks[i], ai: ai.marks[i] })),
    feedback: strength + ' ' + improvement,
    reportCardHeadline: improvement, userStrengths: strength, userWeaknesses: improvement,
    areasToImprove: [improvement],
  };
}
module.exports = { practiceVerdict };
