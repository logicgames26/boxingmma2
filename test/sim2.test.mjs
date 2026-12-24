/**
 * sim2.test.mjs — M6-d headless integration test for the cutover bridge.
 * sim2.js imports '/workspace/sim/index.js' (browser-absolute); for node we copy
 * it to a temp file with that specifier rewritten to the engine's real path,
 * then exercise the old FightSim contract end to end.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'src', 'sim2.js'), 'utf8');
const engine = join(here, '..', 'workspace', 'sim', 'index.js');
const patched = src.replace(
  "import * as SIM from '/workspace/sim/index.js';",
  `import * as SIM from ${JSON.stringify(pathToFileURL(engine).href)};`,
);
// The './sim.js' relative import must keep resolving, so the temp copy lives
// in src/ and is removed once the module graph is loaded.
const srcFile = join(here, '..', 'src', 'sim2.testable.mjs');
writeFileSync(srcFile, patched);
const mod = await import(pathToFileURL(srcFile).href);
rmSync(srcFile);
const { FightSim, RULES, maxStamina } = mod;

const DEF = { id: 'veteran', name: 'Veteran Boxer', style: 'Boxer', speed: 1.0, power: 1.05, reach: 1.0 };
const DEF2 = { id: 'heavyweight', name: 'Heavyweight', style: 'Boxer', speed: 0.85, power: 1.35, reach: 1.05 };

function makeSim() {
  return new FightSim({
    seed: 4242,
    fighters: [{ def: DEF, moves: [], isPlayer: true }, { def: DEF2, moves: [], isPlayer: false }],
    arenaRadius: 2.8,
    rounds: 3,
    roundTime: 60,
  });
}

test('bridge exposes the old FightSim surface', () => {
  const s = makeSim();
  assert.equal(s.state, 'fighting');
  assert.equal(s.round, 1);
  assert.equal(s.rounds, 3);
  assert.equal(s.roundTimeLeft, 60);
  assert.equal(s.fighters.length, 2);
  assert.equal(s.A.isPlayer, true);
  assert.equal(s.B.isPlayer, false);
  assert.ok(s.A.moveById.jab, 'keyToMove needs sim.A.moveById');
  assert.equal(typeof maxStamina({ bodyDmg: 0 }), 'number');
});

test('update() steps the 60 Hz session and maps events to old vocabulary', () => {
  const s = makeSim();
  const drained = [];
  for (let i = 0; i < 60 * 40; i++) {
    s.update(1 / 60, { fwd: 1, move: 'jab', blockHeld: false }, null);
    drained.push(...s.events); // old contract: frame-drained, so accumulate
  }
  assert.ok(s.clock > 0 || s.roundTimeLeft < 60, 'clock advanced');
  const oldVocab = new Set(drained.map((e) => e.type));
  for (const t of oldVocab) {
    assert.ok(['hit', 'knockdown', 'rise', 'count', 'bell', 'over', 'decision'].includes(t), `old vocab only, got ${t}`);
  }
  if (s._session.state.events.some((e) => e.type === 'strike')) {
    assert.ok(oldVocab.has('hit'), 'strikes map to hit events');
  }
  // Player jabs queued through the bridge reached the engine.
  const playerStrikes = s._session.state.events.filter((e) => e.type === 'strike' && e.actor === 'red');
  assert.ok(playerStrikes.length > 0, 'queued jabs should land eventually');
  assert.ok(playerStrikes.every((e) => NEW_TO_OLD_KEYS().includes(e.move) || e.move === 'jab'), 'mapped move keys');
  // Views stay in the old shape.
  assert.ok(['idle', 'down', 'rising', 'out', 'win'].includes(s.A.stance), `stance ${s.A.stance}`);
  assert.ok(s.A.hp <= 100 && s.A.hp >= 0);
  assert.ok(s.A.stamina <= 100 && s.A.stamina >= 0);
  assert.ok(Number.isFinite(s.A.x) && Number.isFinite(s.A.z));
});

function NEW_TO_OLD_KEYS() {
  return ['jab', 'cross', 'hook', 'uppercut', 'bodyHook', 'bodyJab', 'roundhouse', 'legKick', 'knee', 'elbow'];
}

test('a full fight assembles the old outcome shape with old-shaped cards', () => {
  const s = makeSim();
  for (let i = 0; i < 60 * 60 * 12 && !s._session.done; i++) s.update(1 / 60, null, null);
  assert.equal(s.state, 'over');
  assert.ok(s.outcome, 'outcome assembled');
  assert.ok(['KO', 'TKO', 'DECISION', 'DRAW'].includes(s.outcome.type), `outcome type ${s.outcome.type}`);
  if (s.outcome.type === 'DECISION') {
    assert.ok(s.outcome.winner === 0 || s.outcome.winner === 1);
    assert.equal(s.outcome.cards.length, 3, 'three judges');
    assert.equal(s.outcome.cards[0].length, 3, 'three rounds');
    for (const judge of s.outcome.cards) {
      for (const [a, b] of judge) {
        assert.ok(Number.isInteger(a) && Number.isInteger(b) && a >= 7 && b >= 7 && a <= 10 && b <= 10, `card points ${a}-${b}`);
      }
    }
  }
  // Engine result and old outcome agree on the winner.
  const r = s._session.result();
  if (r.winner !== 'draw' && s.outcome.type !== 'DRAW') {
    assert.equal(s.outcome.winner, r.winner === 'red' ? 0 : 1);
  }
});

for (const [seed, method] of [[2, 'TKO'], [4, 'TKO'], [5, 'SUBMISSION']]) {
  for (const hz of [60, 30, 15]) {
    test(`stoppage seed ${seed} at ${hz} Hz publishes its ${method} outcome`, () => {
      const s = new FightSim({ seed, roundTime: 300, fighters: ['wrestler', 'bjj'].map(id => ({ def: { id } })) });
      for (let frame = 0; frame < hz * 300 * 4 && s.state !== 'over'; frame++) s.update(1 / hz, null, null);
      assert.equal(s.state, 'over', 'fight did not end within four rounds');
      assert.equal(s._session.state.finish?.method, method === 'SUBMISSION' ? 'SUB' : method);
      assert.equal(s.outcome?.type, method);
      assert.equal(s.outcome?.winner, s._session.state.finish.winner === 'red' ? 0 : 1);
      assert.equal(s._session.done, true);
    });
  }
}

test('world mapping keeps fighters inside the old arena radius', () => {
  const s = makeSim();
  for (let i = 0; i < 60 * 20; i++) s.update(1 / 60, { fwd: 1 }, null);
  for (const f of [s.A, s.B]) {
    assert.ok(Math.abs(f.x) <= s.arenaRadius + 0.01, `x ${f.x} within arena`);
    assert.equal(f.z, 0, 'v0 lane is the x axis');
  }
});
