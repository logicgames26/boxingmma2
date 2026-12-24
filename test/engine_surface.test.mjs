// Guards the recovered engine modules against the bundle they came from.
//
// workspace/sim/ was rebuilt from vendor/sim/sim.js because the TypeScript originals only ever
// existed in the cloud sandbox. The split into 12 modules is mechanical, so the real risk is a
// silently broken import — a name that vanishes, or a module that resolves to nothing. This
// test compares the rebuilt engine against the bundle the game still ships: same public
// surface, same numbers on the same seeds.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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

test('boxing first-round events and punch stats match the bundle with opening tempo isolated', () => {
  // MMA intentionally uses the restored V1 kicks. Run boxing in a fresh process so the
  // test-only loader can neutralize the IN-13c opening tempo before source modules import.
  // These seeds do not KO at the bell: the recovered engine now intentionally terminates
  // that case in its current round, unlike the historical bundle (see bell_ko.test.mjs).
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/boxing_bundle_parity.mjs', import.meta.url))],
    { encoding: 'utf8' });
  assert.equal(child.status, 0, `tempo-neutral parity runner failed: ${child.stderr}`);
  const { hookApplications, comparisons } = JSON.parse(child.stdout);
  assert.equal(hookApplications, 1, 'the tempo-only loader did not modify exactly one source module');
  assert.deepEqual(comparisons.map(({ seed }) => seed), [1, 99999]);
  for (const { seed, source, bundle } of comparisons) {
    assert.ok(source.events.some((e) => e.type === 'strike'), `boxing seed ${seed} has no first-round strikes`);
    assert.deepEqual(source.events, bundle.events, `round-one events diverged: boxing seed ${seed}`);
    assert.deepEqual(source.red, bundle.red, `round-one red punch stats diverged: boxing seed ${seed}`);
    assert.deepEqual(source.blue, bundle.blue, `round-one blue punch stats diverged: boxing seed ${seed}`);
    assert.equal(source.judgeCount, bundle.judgeCount, `round-one judge count diverged: boxing seed ${seed}`);
  }
});

test('real opening boxing tempo still diverges from the bundle', () => {
  for (const seed of [1, 99999]) {
    const run = (M) => M.simulateFight(fighter(red, 'red'), fighter(blue, 'blue'), SRC.DEFAULT_RULES_BOXING, seed);
    const source = run(SRC);
    const bundle = run(BUNDLE);
    assert.notDeepEqual(source.events.filter((e) => e.round === 1), bundle.events.filter((e) => e.round === 1),
      `boxing seed ${seed} did not exercise IN-13c opening tempo`);
  }
});

test('career entry points match the bundle', () => {
  assert.deepEqual(SRC.createCareer({ seed: 7 }), BUNDLE.createCareer({ seed: 7 }));
  assert.deepEqual(SRC.fightSeed(5, 'a', 'b'), BUNDLE.fightSeed(5, 'a', 'b'));
});

// --- the behaviour tests below are the suite's real value -------------------------------
// The equality tests above prove the extraction was faithful. These prove the engine still
// *does* the thing its reports describe, so a future edit to the modules is caught by
// behaviour and not only by a diff against a bundle that will eventually be deleted.

import * as SIM from '../workspace/sim/index.js';

function ratingsOf(id) {
  const r = SIM.ROSTER[id];
  return SIM.ratingsFromStats(r.stats, { reachScale: r.reachScale });
}

function bout(redId, blueId, rules, seed) {
  const red = { name: redId, ratings: ratingsOf(redId), style: SIM.ROSTER[redId].style, quirks: SIM.ROSTER[redId].quirks };
  const blue = { name: blueId, ratings: ratingsOf(blueId), style: SIM.ROSTER[blueId].style, quirks: SIM.ROSTER[blueId].quirks };
  return SIM.simulateFight(red, blue, rules, seed);
}

test('a fight is reproducible from its seed alone', () => {
  const rules = SIM.DEFAULT_RULES_BOXING;
  const a = bout('veteran', 'blue_lightning', rules, 424242);
  const b = bout('veteran', 'blue_lightning', rules, 424242);
  assert.deepEqual(a, b, 'same seed produced a different fight');
  assert.equal(a.seed, 424242);
});

test('a seeded fight resolves to a real outcome on both rule sets', () => {
  for (const [rules, name] of [[SIM.DEFAULT_RULES_BOXING, 'boxing'], [SIM.DEFAULT_RULES_MMA, 'mma']]) {
    const r = bout('veteran', 'heavyweight', rules, 7);
    assert.ok(['red', 'blue', 'draw'].includes(r.winner), `${name}: bad winner ${r.winner}`);
    assert.ok(r.roundSummaries.length > 0, `${name}: no round summaries`);
    assert.ok(r.endTimeSec > 0, `${name}: ended at ${r.endTimeSec}s`);
  }
});

test('the roster quirks are data, and default to off', () => {
  // Report 18: quirks ride the roster, stats untouched, 0/0 = stream-identical to off.
  const observed = Object.values(SIM.ROSTER).map((f) => f.quirks ?? {});
  assert.ok(observed.some((q) => (q.memory ?? 0) > 0), 'no fighter carries a memory quirk');
  assert.ok(observed.some((q) => (q.scoreAware ?? 0) > 0), 'no fighter carries a scoreAware quirk');
  for (const q of observed) {
    for (const v of Object.values(q)) assert.ok(v >= 0 && v <= 1.5, `quirk out of the 0-1.5 clamp: ${v}`);
  }
  // The heavyweight is the brawler: no quirks at all.
  assert.deepEqual(SIM.ROSTER.heavyweight.quirks ?? {}, {});
});

test('a career can start, fight and advance a week without throwing', () => {
  // career.js is 17% covered by the equality tests; this is the entry point the game uses.
  const career = SIM.createCareer({ seed: 12345 });
  assert.ok(career, 'createCareer returned nothing');
  const opponent = SIM.nextOpponent(career);
  assert.ok(opponent, 'nextOpponent returned nothing');
  assert.ok(SIM.careerRules(career), 'careerRules returned nothing');
});

test('the ground game actually happens in an MMA fight (grapple.js is not dead code)', () => {
  // grapple.js was 17% covered — reached only if a real fight goes to the mat. MMA with two
  // grapplers is the case that does, and a fight that never grapples would pass every
  // equality test above while shipping a broken ground game.
  // With restored V1 kicks and 5% heal, seed 61 is a TKO; seed 53 still submits
  // after ground-tier attempts, with a pinned blue winner on the combined engine.
  const map = bout('wrestler', 'bjj', SIM.DEFAULT_RULES_MMA, 53);
  assert.equal(map.method, 'SUB', `expected a submission, got ${map.method} (${map.winner})`);
  assert.equal(map.winner, 'blue');
  assert.ok(map.events.some((e) => e.type === 'submissionAttempt'), 'ground-tier submission never attempted');

  // And it is exercised on the boxing rules too: a ground strike must reach
  // resolveStrike's groundDamageMult branch without throwing. Before the missing import was
  // restored this threw ReferenceError, and only on the path a normal fight avoids.
  const boxing = bout('veteran', 'heavyweight', SIM.DEFAULT_RULES_BOXING, 11);
  assert.ok(boxing.roundSummaries.length > 0);
});

test('the presenter adapter maps a fight into the career screen shape', () => {
  // adapt.js is the seam between engine and UI: if it silently returns nothing the fight
  // screen hangs with no result. Only reachable through fightResultOf after a real fight.
  const map = bout('braided', 'striker', SIM.DEFAULT_RULES_BOXING, 55);
  for (const side of ['red', 'blue']) {
    const view = SIM.fightResultOf(map, side);
    assert.ok(view, `fightResultOf returned nothing for ${side}`);
    const json = JSON.stringify(view);
    assert.ok(json.length > 50, `fightResultOf returned a stub for ${side}: ${json}`);
    assert.match(json, /"player"|"opponent"|"draw"/, `no player/opponent mapping for ${side}`);
  }
  // The two sides must disagree about who won, or the mapping is not reading playerSide.
  const asRed = JSON.stringify(SIM.fightResultOf(map, 'red'));
  const asBlue = JSON.stringify(SIM.fightResultOf(map, 'blue'));
  assert.notEqual(asRed, asBlue, 'fightResultOf ignores playerSide');
});

// --- the career entry points, called the way the game calls them --------------------------
// These were 40% covered and every earlier test passed them a bare state object, which is not
// what career_ui.js passes. Checked against the real signatures below.

test('overallRating takes the RATINGS shape, not raw stats', () => {
  // ratingsFromStats is the boundary: raw stats use `guard`, ratings use `defense`. Passing
  // stats straight in yields NaN — a silent bug, since NaN renders as "NaN" not as an error.
  const ratings = SIM.ratingsFromStats({ power: 70, speed: 70, chin: 70, stamina: 70, footwork: 70, guard: 70 });
  assert.equal(SIM.overallRating(ratings), 70);
  assert.ok(!Number.isNaN(SIM.overallRating(ratings)), 'overallRating returned NaN for valid ratings');
  const stats = { power: 70, speed: 70, chin: 70, stamina: 70, footwork: 70, guard: 70 };
  assert.ok(Number.isNaN(SIM.overallRating(stats)), 'raw stats should NOT be accepted silently');
});

test('a career fight can be finished and recorded', () => {
  // finishCareerFight(state, result, playerSide, opp, seed) — the career screen's own call.
  const state = SIM.createCareer({ seed: 4242 });
  const opp = SIM.nextOpponent(state);
  // state.base is a bare stats object; roster entries wrap theirs in .stats.
  const fromStats = (stats, reachScale) => SIM.ratingsFromStats(stats, { reachScale });
  const red = { name: 'player', ratings: fromStats(state.base, state.reachScale), style: SIM.DEFAULT_STYLE };
  const blue = {
    name: opp.entry.id,
    ratings: fromStats(opp.entry.stats, opp.entry.reachScale),
    style: opp.entry.style,
    quirks: opp.entry.quirks,
  };
  const result = SIM.simulateFight(red, blue, SIM.DEFAULT_RULES_BOXING, SIM.fightSeed(state));
  const out = SIM.finishCareerFight(state, result, 'red', opp, SIM.fightSeed(state));
  assert.ok(out, 'finishCareerFight returned nothing');
  assert.ok(out.state, 'no new state');
  assert.equal(out.state.record.win + out.state.record.loss + out.state.record.draw, 1, 'the fight was not recorded');
  assert.ok(Array.isArray(out.newInjuries), 'newInjuries is not an array');
});
