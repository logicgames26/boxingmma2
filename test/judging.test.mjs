import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRound, JUDGE_BIAS, JUDGE_ROUND_NOISE, JUDGE_EVEN_BAND } from '../workspace/sim/src/fight.js';

const state = (red, blue, judgeNoise = 0.25) => ({
  round: 1, rules: { judgeNoise }, fighters: {
    red: { roundStats: [{ landed: red.landed, damage: red.damage ?? 0, knockdowns: red.knockdowns ?? 0 }] },
    blue: { roundStats: [{ landed: blue.landed, damage: blue.damage ?? 0, knockdowns: blue.knockdowns ?? 0 }] },
  },
});
const rng = { float: () => 0.5 };

test('landed punches, not damage, determine the round and judgeNoise does not scale judging', () => {
  for (const judgeNoise of [0, 100]) {
    assert.deepEqual(scoreRound(state({ landed: 12, damage: 1 }, { landed: 8, damage: 100 }, judgeNoise), [0, 0, 0], rng),
      Array(3).fill(null).map(() => ({ red: 10, blue: 9 })));
  }
});

test('even band, independent fight bias and round noise produce ten-all rounds', () => {
  assert.equal(JUDGE_BIAS, 0.04);
  assert.equal(JUDGE_ROUND_NOISE, 0.05);
  assert.equal(JUDGE_EVEN_BAND, 0.02);
  const zero = state({ landed: 0 }, { landed: 0 });
  assert.deepEqual(scoreRound(zero, [0, JUDGE_EVEN_BAND, -JUDGE_EVEN_BAND], rng),
    Array(3).fill(null).map(() => ({ red: 10, blue: 10 })));
  assert.deepEqual(scoreRound(zero, [0, 0, 0], { float: () => 1 }),
    Array(3).fill(null).map(() => ({ red: 10, blue: 9 })));
});

test('knockdown points are deducted after judging with a seven-point floor', () => {
  assert.deepEqual(scoreRound(state({ landed: 10, knockdowns: 4 }, { landed: 0, knockdowns: 1 }), [0, 0, 0], rng),
    Array(3).fill(null).map(() => ({ red: 9, blue: 7 })));
});
