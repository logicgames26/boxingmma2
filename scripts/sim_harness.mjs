/* BoxingMMA — Simulation balance harness (Node, no browser needed).
   Runs AI-vs-AI fights through the real FightSim engine and prints
   outcome distributions so mechanics/balance regressions show up fast.

   Usage: node scripts/sim_harness.mjs [batches] [matchesPerBatch] */
import { FightSim, BASE_MOVE_STATS } from '../src/sim.js';

/* Representative clip durations (seconds) from the current asset pack. */
const DURS = {
  jab: 0.77, cross: 0.73, straight: 0.92, hook: 1.00, uppercut: 1.07,
  bodyJab: 1.00, bodyHook: 1.07, roundhouse: 1.30, flyingKick: 1.50,
  elbow: 2.47, knee: 0.97, legKick: 0.97, throw: 4.30, gnp: 0.70,
};

const ARCHETYPES = {
  Boxer:      { style: 'Boxer', speed: 1.00, power: 1.05, reach: 1.00 },
  PowerBoxer: { style: 'Boxer', speed: 0.85, power: 1.28, reach: 1.05 },
  FastBoxer:  { style: 'Boxer', speed: 1.25, power: 0.95, reach: 1.00 },
  MMA:        { style: 'MMA',   speed: 1.10, power: 1.15, reach: 1.15 },
  Wrestler:   { style: 'MMA',   speed: 0.95, power: 1.25, reach: 0.95 },
  BJJ:        { style: 'MMA',   speed: 1.00, power: 1.15, reach: 0.90 },
};

function makeMoves(style) {
  const ids = ['jab', 'cross', 'straight', 'hook', 'uppercut', 'bodyJab', 'bodyHook'];
  if (style === 'MMA') ids.push('roundhouse', 'flyingKick', 'elbow', 'knee', 'legKick', 'throw', 'gnp');
  return ids.map(id => ({ ...BASE_MOVE_STATS[id], id, dur: DURS[id] }));
}

function runMatch(seed, defA, defB, difficulty, rounds = 3, roundTime = 60) {
  const sim = new FightSim({
    seed,
    fighters: [
      { def: defA, moves: makeMoves(defA.style), isPlayer: false },
      { def: defB, moves: makeMoves(defB.style), isPlayer: false },
    ],
    arenaRadius: 2.8, rounds, roundTime, difficulty,
  });
  let t = 0;
  const dt = 1 / 60;
  let guard = 0;
  const ev = {};
  while (sim.state !== 'over' && guard < 60 * 60 * 15) {
    sim.update(dt, null, null);
    t += dt;
    guard++;
    for (const e of sim.events) ev[e.type] = (ev[e.type] || 0) + 1;
    sim.events.length = 0;
  }
  return {
    t,
    outcome: sim.outcome,
    kdA: sim.A.knockdowns, kdB: sim.B.knockdowns,
    dmgA: Math.round(sim.A.damageDealt), dmgB: Math.round(sim.B.damageDealt),
    subs: sim.A.takedowns + sim.B.takedowns,
    sprawls: (sim.A.sprawls || 0) + (sim.B.sprawls || 0),
    legDmg: [Math.round(sim.A.legDmg), Math.round(sim.B.legDmg)],
    ev,
  };
}

function batch(name, defA, defB, difficulty, n) {
  const stats = { KO: 0, TKO: 0, SUBMISSION: 0, DECISION: 0, DRAW: 0 };
  let totalT = 0, minT = 1e9, maxT = 0, kdTotal = 0, subTotal = 0;
  let aWins = 0, bWins = 0, clinches = 0, sprawls = 0, wobbles = 0, minDmg = 1e9, legChop = 0;
  for (let i = 0; i < n; i++) {
    const r = runMatch(i * 7919 + 13 + n, defA, defB, difficulty);
    stats[r.outcome.type] = (stats[r.outcome.type] || 0) + 1;
    totalT += r.t;
    minT = Math.min(minT, r.t); maxT = Math.max(maxT, r.t);
    kdTotal += r.kdA + r.kdB;
    subTotal += r.subs;
    clinches += r.ev.clinch || 0;
    sprawls += r.ev.sprawl || 0;
    wobbles += r.ev.wobble || 0;
    minDmg = Math.min(minDmg, r.dmgA, r.dmgB);
    legChop += Math.max(r.legDmg[0], r.legDmg[1]);
    if (r.outcome.winner === 0) aWins++;
    else if (r.outcome.winner === 1) bWins++;
  }
  const pct = (v) => `${Math.round(v / n * 100)}%`;
  console.log(
    `${name.padEnd(34)} ${pct(stats.KO)}KO ${pct(stats.TKO)}TKO ${pct(stats.SUBMISSION)}SUB ` +
    `${pct(stats.DECISION)}DEC ${pct(stats.DRAW)}DRAW | avg ${(totalT / n).toFixed(0)}s ` +
    `[${minT.toFixed(0)}-${maxT.toFixed(0)}] kd ${(kdTotal / n).toFixed(1)} td ${(subTotal / n).toFixed(1)} ` +
    `clin ${(clinches / n).toFixed(1)} spr ${(sprawls / n).toFixed(1)} wob ${(wobbles / n).toFixed(1)} ` +
    `leg ${(legChop / n).toFixed(0)} | wins A${Math.round(aWins / n * 100)}%/B${Math.round(bWins / n * 100)}%` +
    (minDmg === 0 ? '  ** ZERO-DAMAGE FIGHT **' : ''));
}

const N = parseInt(process.argv[3] || '150', 10);
const batches = process.argv[2] ? parseInt(process.argv[2], 10) : 1;

console.log(`BoxingMMA sim harness — ${N} matches per line, 3×60s rules\n`);
const defs = Object.entries(ARCHETYPES).map(([k, v]) => ({ name: k, ...v }));
const byName = Object.fromEntries(defs.map(d => [d.name, d]));
const pairs = [
  ['Boxer vs Boxer', 'Boxer', 'Boxer'],
  ['Boxer vs PowerBoxer', 'Boxer', 'PowerBoxer'],
  ['FastBoxer vs Boxer', 'FastBoxer', 'Boxer'],
  ['Boxer vs MMA', 'Boxer', 'MMA'],
  ['MMA vs MMA', 'MMA', 'MMA'],
  ['Wrestler vs Boxer', 'Wrestler', 'Boxer'],
  ['Wrestler vs BJJ', 'Wrestler', 'BJJ'],
];
for (let b = 0; b < batches; b++) {
  const diff = ['easy', 'normal', 'hard'][b % 3];
  console.log(`--- difficulty: ${diff} ---`);
  for (const [name, a, bb] of pairs) {
    batch(`${name}`, byName[a], byName[bb], diff, N);
  }
}

/* sanity assertions on one deterministic batch */
console.log('\nsanity checks:');
const r1 = runMatch(42, byName.Boxer, byName.Boxer, 'normal');
console.log(`  single match: ${r1.outcome.type} in ${r1.t.toFixed(1)}s (kd ${r1.kdA}+${r1.kdB}, dmg ${r1.dmgA}/${r1.dmgB})`);
const ok = r1.t > 8 && r1.dmgA + r1.dmgB > 20;
console.log(`  ${ok ? 'PASS' : 'FAIL'}: fights last and land damage`);
process.exit(ok ? 0 : 1);
