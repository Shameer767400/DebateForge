jest.mock('axios', () => ({ post: jest.fn() }));
const axios = require('axios');
const { scoreArgument } = require('../services/scoring.service');
const { validVerdict } = require('../services/assessment');

test.each(['Yes', 'Yes 123'])('unavailable scoring gives no invented scores for %s', async argument => {
  axios.post.mockRejectedValueOnce(new Error('offline'));
  expect(await scoreArgument({ argument })).toEqual({ unavailable: true });
});

test('rejects incomplete scores and preserves real zeroes', async () => {
  const zero = { logic: 0, evidence: 0, clarity: 0, overall: 0 };
  axios.post.mockResolvedValueOnce({ data: { overall: 50 } }).mockResolvedValueOnce({ data: zero });
  expect(await scoreArgument({ argument: 'test' })).toEqual({ unavailable: true });
  expect(await scoreArgument({ argument: 'test' })).toEqual(zero);
  expect(validVerdict({ userScore: 0, aiScore: 80, winner: 'user', feedback: 'ok' })).toBe(false);
});
