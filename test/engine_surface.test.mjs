// Guards the recovered engine modules against the bundle they came from.
//
// workspace/sim/ was rebuilt from vendor/sim/sim.js because the TypeScript originals only ever
// existed in the cloud sandbox. The split into 12 modules is mechanical, so the real risk is a
// silently broken import — a name that vanishes, or a module that resolves to nothing. This
// test compares the rebuilt engine against the bundle the game still ships: same public
// surface, same numbers on the same seeds.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as SRC from '../workspace/sim/index.js';
import * as BUNDLE from '../vendor/sim/sim.js';

const ids = Object.keys(SRC.ROSTER);
const red = SRC.ROSTER[ids[0]];
const blue = SRC.ROSTER[ids[1]];

test('the rebuilt engine exposes every name the bundle exported', () => {
  const missing = SRC.SURFACE.filter((n) => !(n in SRC));
  assert.deepEqual(missing, [], `missing from workspace/sim: ${missing.join(', ')}`);
  const bundleNames = Object.keys(BUNDLE).filter((k) => k !== 'default').sort();
  assert.deepEqual([...SRC.SURFACE].sort(), bundleNames, 'surface drifted from the bundle');
});

test('roster data is byte-identical to the bundle', () => {
  assert.equal(JSON.stringify(SRC.ROSTER), JSON.stringify(BUNDLE.ROSTER));
  assert.equal(JSON.stringify(SRC.GAMEPLAN_MODS), JSON.stringify(BUNDLE.GAMEPLAN_MODS));
  assert.equal(JSON.stringify(SRC.STYLE_BEHAVIOR), JSON.stringify(BUNDLE.STYLE_BEHAVIOR));
  assert.equal(JSON.stringify(SRC.LADDER), JSON.stringify(BUNDLE.LADDER));
});

test('derived ratings match the bundle for every fighter on the roster', () => {
  for (const id of ids) {
    assert.deepEqual(
      SRC.ratingsFromStats(SRC.ROSTER[id].stats),
      BUNDLE.ratingsFromStats(BUNDLE.ROSTER[id].stats),
      `ratingsFromStats diverged for ${id}`
    );
  }
});

// simulateFight takes RATINGS and a rules object, not a fighter record and a discipline name.
// Getting that wrong throws identically on both sides, which a naive comparison would score
// as "equal" — so build the same inputs the game builds (see src/sim2.js) and compare results.
function fighter(record, side) {
  const ratings = SRC.ratingsFromStats(record.stats, { reachScale: record.reachScale });
  return { name: record.id, ratings, style: record.style, behavior: undefined, quirks: record.quirks, side };
}

test('simulated fights are identical to the bundle, seed for seed', () => {
  for (const [discipline, rules] of [['boxing', SRC.DEFAULT_RULES_BOXING], ['mma', SRC.DEFAULT_RULES_MMA]]) {
    for (const seed of [1, 20261213, 99999]) {
      const run = (M) => M.simulateFight(fighter(red, 'red'), fighter(blue, 'blue'), rules, seed);
      assert.deepEqual(run(SRC), run(BUNDLE), `simulateFight diverged: ${discipline} seed ${seed}`);
    }
  }
});

test('career entry points match the bundle', () => {
  assert.deepEqual(SRC.createCareer({ seed: 7 }), BUNDLE.createCareer({ seed: 7 }));
  assert.deepEqual(SRC.fightSeed(5, 'a', 'b'), BUNDLE.fightSeed(5, 'a', 'b'));
});
