import test from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER } from '../workspace/sim/index.js';
import { createState, DEFAULT_RULES_BOXING } from '../workspace/sim/src/state.js';
import { resolveStrike } from '../workspace/sim/src/resolve.js';

function landHeadShot(health, moveKey = 'cross') {
  const state = createState(ROSTER.heavyweight, ROSTER.braided, DEFAULT_RULES_BOXING);
  const attacker = state.fighters.red;
  const defender = state.fighters.blue;
  attacker.ringX = -0.4;
  defender.ringX = 0.4;
  defender.health = health;
  attacker.action = { moveKey, derived: attacker.derived, recoveryTicks: 10 };
  let rolls = 0;
  resolveStrike(state, attacker, defender, { float() { rolls++; return 0; } });
  assert.equal(state.events.at(-1).type === 'miss', false, 'shot must land');
  return { state, defender, rolls };
}

test('flash knockdown needs post-hit defender health below 85', () => {
  const baseline = landHeadShot(100);
  const damage = 100 - baseline.defender.health;
  assert.ok(damage > 0);
  assert.equal(baseline.defender.down, null, 'fresh fighter must not fall to a lucky roll');
  assert.equal(baseline.rolls, 0, 'healthy fighter must not consume the flash RNG stream');

  const boundary = landHeadShot(85 + damage);
  assert.ok(Math.abs(boundary.defender.health - 85) < 1e-9);
  assert.equal(boundary.defender.down, null, 'exactly 85 is not already hurt enough');
  assert.equal(boundary.rolls, 0);

  const hurt = landHeadShot(84 + damage);
  assert.equal(hurt.defender.down?.kind, 'flash', 'hurt fighter can fall to the lucky roll');
  assert.equal(hurt.rolls, 1);
});

test('jab does not invoke the flash roll even on a hurt defender', () => {
  const jab = landHeadShot(50, 'jab');
  assert.equal(jab.defender.down, null);
  assert.equal(jab.rolls, 0);
});
