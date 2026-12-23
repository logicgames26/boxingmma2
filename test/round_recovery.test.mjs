import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoundRecovery } from '../workspace/sim/src/state.js';

const fighter = (health) => ({ health, stamina: 50, staminaPool: 100, stunMeter: 20, bodyDamage: 12, legDamage: 9 });

test('between-round recovery heals living fighters by 15 hp, capped at 100', () => {
  const state = { phase: 'standing' };
  const hurt = fighter(63);
  const nearFull = fighter(94);
  applyRoundRecovery(hurt, state);
  applyRoundRecovery(nearFull, state);
  assert.equal(hurt.health, 78);
  assert.equal(nearFull.health, 100);
});

test('between-round recovery never revives a knocked-out fighter', () => {
  const knockedOut = fighter(0);
  applyRoundRecovery(knockedOut, { phase: 'over' });
  assert.equal(knockedOut.health, 0);
});

test('between-round recovery does not heal after a fight is over', () => {
  const finished = fighter(45);
  applyRoundRecovery(finished, { phase: 'over' });
  assert.equal(finished.health, 45);
});
