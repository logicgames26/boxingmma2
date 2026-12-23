import { deriveFighter } from './ratings.js';
import { DEFAULT_STYLE, GAMEPLAN_MODS } from './gameplans.js';

var TICKS_PER_SEC = 60;
var RING_HALF_M = 3.55;
var MIN_SEPARATION_M = 0.35;
var MOVE_SPEED_BASE_MPS = 1.55;
var emptyRead = () => ({
  strikes: 0,
  jabs: 0,
  powerHands: 0,
  kicks: 0,
  clinchShots: 0,
  damageDealt: 0
});
function normalizeQuirks(q) {
  const cl = (v) => Math.max(0, Math.min(1.5, v ?? 0));
  return { memory: cl(q?.memory), scoreAware: cl(q?.scoreAware) };
}
function normalizeBehavior(b) {
  const cl = (v) => Math.max(0.5, Math.min(1.6, v ?? 1));
  return { aggression: cl(b?.aggression), defense: cl(b?.defense), risk: cl(b?.risk) };
}
var DEFAULT_RULES_BOXING = {
  discipline: "boxing",
  rounds: 12,
  roundSeconds: 180,
  threeKdRule: false,
  // M5 (G-judge): 0.25 + forced 10-9s splits close rounds into real SDs
  // (mirror fights split 2-1 — pathological only because mirrors have zero
  // signal), while a +8 damage edge (~20%) still beats the ±12.5% bias and
  // decides cards. Narrower noise (0.10) made judges resolve a 5% edge into
  // a 72% win share — too sharp. The gate series owns the final value.
  judgeNoise: 0.25
};
var DEFAULT_RULES_MMA = {
  discipline: "mma",
  rounds: 5,
  roundSeconds: 300,
  threeKdRule: false,
  judgeNoise: 0.25
};
function newRoundStats() {
  return { thrown: 0, landed: 0, blocked: 0, parried: 0, missed: 0, damage: 0, stunApplied: 0, knockdowns: 0 };
}
function other(side) {
  return side === "red" ? "blue" : "red";
}
function distOf(state) {
  const dx = state.fighters.blue.ringX - state.fighters.red.ringX;
  const dz = state.fighters.blue.ringZ - state.fighters.red.ringZ;
  return Math.hypot(dx, dz);
}
function bearingOf(state) {
  const dx = state.fighters.blue.ringX - state.fighters.red.ringX;
  const dz = state.fighters.blue.ringZ - state.fighters.red.ringZ;
  const len = Math.hypot(dx, dz);
  if (len === 0) return { x: 1, z: 0 };
  return { x: dx / len, z: dz / len };
}
function clampRing2D(x, z) {
  const len = Math.hypot(x, z);
  if (len <= RING_HALF_M || len === 0) return { x, z };
  return { x: x / len * RING_HALF_M, z: z / len * RING_HALF_M };
}
function clamp01(v) {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}
function clamp2(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}
function createFighter(side, input, rules) {
  const derived = deriveFighter(input.ratings, 1);
  const style = input.style ?? DEFAULT_STYLE;
  return {
    side,
    name: input.name,
    ratings: input.ratings,
    style,
    mods: GAMEPLAN_MODS[style],
    health: 100,
    stunMeter: 0,
    stamina: derived.staminaPool,
    staminaPool: derived.staminaPool,
    bodyDamage: 0,
    legDamage: 0,
    ringX: side === "red" ? -1 : 1,
    ringZ: 0,
    intent: "hold",
    behavior: normalizeBehavior(input.behavior),
    quirks: normalizeQuirks(input.quirks),
    tape: emptyRead(),
    guardUp: false,
    guardUntilTick: 0,
    parryUntilTick: -1,
    action: null,
    hitStunUntilTick: 0,
    down: null,
    knockdownsThisRound: 0,
    knockdownsTotal: 0,
    nextDecisionTick: 1,
    derived,
    roundStats: []
  };
}
function createState(red, blue, rules) {
  const state = {
    tick: 0,
    round: 1,
    tickRoundEnd: rules.roundSeconds * TICKS_PER_SEC,
    phase: "standing",
    rules,
    fighters: {
      red: createFighter("red", red, rules),
      blue: createFighter("blue", blue, rules)
    },
    events: [],
    finish: null,
    clinch: null,
    ground: null
  };
  pushEvent(state, { type: "fightStart", actor: "red" });
  return state;
}
function pushEvent(state, ev) {
  state.events.push({
    tick: state.tick,
    round: state.round,
    timeSec: state.tick / TICKS_PER_SEC,
    ...ev
  });
}
function finishFight(state, winner, method, note) {
  if (state.phase === "over") return;
  state.finish = { winner, method, note };
  state.phase = "over";
  state.clinch = null;
  state.ground = null;
  pushEvent(state, {
    type: method === "KO" ? "ko" : method === "TKO" ? "tko" : "submission",
    actor: winner,
    target: other(winner),
    note
  });
}
function tickRecovery(state, f) {
  if (state.tick > f.hitStunUntilTick) {
    f.stunMeter = Math.max(0, f.stunMeter - STUN_DECAY_PER_SEC / TICKS_PER_SEC);
  }
  const idle = f.action === null && state.tick > f.hitStunUntilTick;
  if (idle && f.stamina < f.staminaPool) {
    const bodyPenalty = 1 - 0.3 * (f.bodyDamage / 100);
    const guardDrag = f.guardUp ? 0.5 : 1;
    f.stamina = Math.min(
      f.staminaPool,
      f.stamina + f.derived.staminaRegenPerSec / TICKS_PER_SEC * bodyPenalty * guardDrag * f.mods.staminaRegenMult
    );
  }
}
var STUN_DECAY_PER_SEC = 1.6;
function clearGrappleState(state) {
  state.clinch = null;
  state.ground = null;
  state.phase = "standing";
}
var ROUND_HEALTH_RECOVERY = 0.15;
function applyRoundRecovery(f, state) {
  if (state.phase === "over" || f.health <= 0) return;
  f.health = Math.min(100, f.health + 100 * ROUND_HEALTH_RECOVERY);
  f.stamina = Math.min(f.staminaPool, f.stamina + f.staminaPool * 0.35);
  f.stunMeter = f.stunMeter * 0.4;
  f.bodyDamage = Math.max(0, f.bodyDamage - 8);
  f.legDamage = Math.max(0, f.legDamage - 6);
  f.action = null;
  f.down = null;
  f.hitStunUntilTick = 0;
  f.knockdownsThisRound = 0;
  f.intent = "hold";
}

// public surface (recovered from the bundle)
export {
  TICKS_PER_SEC,
  RING_HALF_M,
  MIN_SEPARATION_M,
  MOVE_SPEED_BASE_MPS,
  emptyRead,
  normalizeQuirks,
  normalizeBehavior,
  DEFAULT_RULES_BOXING,
  DEFAULT_RULES_MMA,
  newRoundStats,
  other,
  distOf,
  bearingOf,
  clampRing2D,
  clamp01,
  clamp2,
  createFighter,
  createState,
  pushEvent,
  finishFight,
  tickRecovery,
  STUN_DECAY_PER_SEC,
  clearGrappleState,
  ROUND_HEALTH_RECOVERY,
  applyRoundRecovery,
};
