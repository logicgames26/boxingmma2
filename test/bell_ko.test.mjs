import test from 'node:test';
import assert from 'node:assert/strict';
import * as SIM from '../workspace/sim/index.js';

// Reviewer probe B: a failed second get-up at a nonfinal bell must not start round two.
test('bell KO finalizes in round one without preparing a second round', () => {
  const [a, b] = Object.values(SIM.ROSTER).map(x => ({ ...x, ratings: SIM.ratingsFromStats(x.stats) }));
  const session = SIM.createFightSession(a, b, SIM.DEFAULT_RULES_BOXING, 3);
  const state = session.state;
  session.stepTick();
  state.tick = state.tickRoundEnd;
  state.phase = 'down';
  state.fighters.red.down = { kind: 'hurt', attempts: 1 };
  session.stepTick();
  assert.equal(state.finish?.method, 'KO');
  assert.equal(state.finish?.winner, 'blue');
  session.stepTick();
  assert.equal(session.done, true);
  assert.equal(state.round, 1);
  assert.equal(state.phase, 'over');
  assert.equal(session.result().endRound, 1);
  assert.equal(state.events.filter(e => e.type === 'roundStart').length, 1);
});
