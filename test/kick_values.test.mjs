import test from 'node:test';
import assert from 'node:assert/strict';
import { availableMoves } from '../workspace/sim/index.js';

const fields = ['startup', 'active', 'recovery', 'staminaCost', 'dmgMult', 'stunMult', 'reachBonus'];
// BoxingController.ts STRIKE_SPECS: V1 timings, cost, damage, stun and reach.
const v1 = {
  legKick: [0.16, 0.13, 0.22, 9, 0.96, 0.42, 0.34],
  bodyKick: [0.21, 0.14, 0.26, 13, 1.34, 1.15, 0.38],
  headKick: [0.26, 0.14, 0.31, 17, 1.72, 1.95, 0.36],
  knee: [0.2, 0.11, 0.26, 13, 1.25, 1.3, 0.05],
  footStomp: [0.17, 0.09, 0.24, 8, 0.8, 0.5, -0.02],
};

test('MMA kick family matches V1 strike specs, field for field', () => {
  const mma = new Map(availableMoves('mma').map(move => [move.key, move]));
  for (const [key, values] of Object.entries(v1)) {
    const move = mma.get(key);
    assert.ok(move?.isKick && move.mmaOnly, `${key} must remain MMA-only`);
    for (const [index, field] of fields.entries()) {
      assert.equal(move[field], values[index], `${key}.${field}`);
    }
  }
});

test('boxing still excludes the kick family', () => {
  const boxing = new Set(availableMoves('boxing').map(move => move.key));
  for (const key of Object.keys(v1)) assert.equal(boxing.has(key), false, key);
});
