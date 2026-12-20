'use strict';

const score = value => Number.isFinite(value) && value >= 0 && value <= 100;

function validTurn(scores) {
  return ['logic', 'evidence', 'clarity', 'overall'].every(key => score(scores?.[key]));
}

function validVerdict(result, forfeit = false) {
  if (!score(result?.userScore) || !score(result?.aiScore) ||
      typeof result.feedback !== 'string' || !result.feedback.trim()) return false;
  const expected = forfeit || result.aiScore > result.userScore ? 'ai'
    : result.userScore > result.aiScore ? 'user' : 'draw';
  return result.winner === expected;
}

// One conditional write keeps retries and the HTTP timeout from replacing a verdict.
async function closeUnranked(Debate, debateId, userId, durationSecs = 0) {
  return Debate.findOneAndUpdate(
    { _id: debateId, userId, endedAt: null, status: { $ne: 'completed' } },
    { status: 'completed', endedAt: new Date(), durationSecs, winner: null, userFinalScore: null },
    { returnDocument: 'after' }
  );
}

module.exports = { validTurn, validVerdict, closeUnranked };
