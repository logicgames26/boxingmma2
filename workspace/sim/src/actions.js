import { REFERENCE_REACH_CM } from './ratings.js';
import { TICKS_PER_SEC } from './state.js';

var MOVES = {
  jab: { key: "jab", label: "Jab", startup: 0.11, active: 0.1, recovery: 0.14, dmgMult: 0.72, stunMult: 0.55, staminaCost: 6.5, reachBonus: 0.16, zone: "head", isKick: false, mmaOnly: false, provenance: "v2-port" },
  cross: { key: "cross", label: "Cross", startup: 0.16, active: 0.12, recovery: 0.22, dmgMult: 1.15, stunMult: 1.05, staminaCost: 9.5, reachBonus: 0.14, zone: "head", isKick: false, mmaOnly: false, provenance: "v2-port" },
  leadHook: { key: "leadHook", label: "Lead Hook", startup: 0.18, active: 0.13, recovery: 0.24, dmgMult: 1.28, stunMult: 1.35, staminaCost: 11, reachBonus: 0.04, zone: "head", isKick: false, mmaOnly: false, provenance: "v2-port" },
  rearHook: { key: "rearHook", label: "Power Hook", startup: 0.21, active: 0.13, recovery: 0.27, dmgMult: 1.42, stunMult: 1.5, staminaCost: 13, reachBonus: 0.04, zone: "head", isKick: false, mmaOnly: false, provenance: "v2-port" },
  leadUppercut: { key: "leadUppercut", label: "Lead Uppercut", startup: 0.19, active: 0.13, recovery: 0.25, dmgMult: 1.32, stunMult: 1.4, staminaCost: 12, reachBonus: -0.02, zone: "head", isKick: false, mmaOnly: false, provenance: "v2-port" },
  rearUppercut: { key: "rearUppercut", label: "Uppercut", startup: 0.22, active: 0.14, recovery: 0.28, dmgMult: 1.48, stunMult: 1.6, staminaCost: 14, reachBonus: -0.02, zone: "head", isKick: false, mmaOnly: false, provenance: "v2-port" },
  // M6: boxing lost its only body-zone moves when the kick mmaOnly bug was
  // fixed (body damage went 0 for everyone and Pressure's body-work identity
  // had no expression). One body punch restores liver-shot texture.
  hookBody: { key: "hookBody", label: "Body Hook", startup: 0.16, active: 0.13, recovery: 0.24, dmgMult: 0.9, stunMult: 0.45, staminaCost: 9, reachBonus: 0.04, zone: "body", isKick: false, mmaOnly: false, provenance: "PROVISIONAL" },
  leadElbow: { key: "leadElbow", label: "Lead Elbow", startup: 0.13, active: 0.09, recovery: 0.2, dmgMult: 1.05, stunMult: 1.15, staminaCost: 10, reachBonus: -0.05, zone: "head", isKick: false, mmaOnly: true, provenance: "v2-port" },
  rearElbow: { key: "rearElbow", label: "Elbow", startup: 0.15, active: 0.09, recovery: 0.22, dmgMult: 1.18, stunMult: 1.25, staminaCost: 11, reachBonus: -0.05, zone: "head", isKick: false, mmaOnly: true, provenance: "v2-port" },
  // MMA kicks use V1's STRIKE_SPECS (BoxingController.ts) for now.
  legKick: { key: "legKick", label: "Leg Kick", startup: 0.16, active: 0.13, recovery: 0.22, dmgMult: 0.96, stunMult: 0.42, staminaCost: 9, reachBonus: 0.34, zone: "legs", isKick: true, mmaOnly: true, provenance: "v1" },
  bodyKick: { key: "bodyKick", label: "Body Kick", startup: 0.21, active: 0.14, recovery: 0.26, dmgMult: 1.34, stunMult: 1.15, staminaCost: 13, reachBonus: 0.38, zone: "body", isKick: true, mmaOnly: true, provenance: "v1" },
  headKick: { key: "headKick", label: "Head Kick", startup: 0.26, active: 0.14, recovery: 0.31, dmgMult: 1.72, stunMult: 1.95, staminaCost: 17, reachBonus: 0.36, zone: "head", isKick: true, mmaOnly: true, provenance: "v1" },
  knee: { key: "knee", label: "Knee", startup: 0.2, active: 0.11, recovery: 0.26, dmgMult: 1.25, stunMult: 1.3, staminaCost: 13, reachBonus: 0.05, zone: "body", isKick: true, mmaOnly: true, provenance: "v1" },
  footStomp: { key: "footStomp", label: "Foot Stomp", startup: 0.17, active: 0.09, recovery: 0.24, dmgMult: 0.8, stunMult: 0.5, staminaCost: 8, reachBonus: -0.02, zone: "legs", isKick: true, mmaOnly: true, provenance: "v1" }
};
var ZONE_DMG = { head: 1, body: 0.85, legs: 0.65 };
var ZONE_STUN = { head: 1, body: 0.7, legs: 0.35 };
var RANGE_BASE_M = 1.1;
var KICK_RANGE_MULT = 1.3;
function availableMoves(discipline) {
  const out = [];
  for (const key of Object.keys(MOVES)) {
    const m = MOVES[key];
    if (!m.mmaOnly || discipline === "mma") out.push(m);
  }
  return out;
}
function moveTicks(move, derived) {
  return {
    startup: Math.max(1, Math.round(move.startup * TICKS_PER_SEC * derived.startupMult)),
    active: Math.max(1, Math.round(move.active * TICKS_PER_SEC)),
    recovery: Math.max(1, Math.round(move.recovery * TICKS_PER_SEC * derived.recoveryMult))
  };
}
function strikeRangeM(f, move) {
  const base = RANGE_BASE_M * (f.ratings.reachCm / REFERENCE_REACH_CM) * (1 + move.reachBonus);
  return move.isKick ? base * KICK_RANGE_MULT : base;
}

// public surface (recovered from the bundle)
export {
  MOVES,
  ZONE_DMG,
  ZONE_STUN,
  RANGE_BASE_M,
  KICK_RANGE_MULT,
  availableMoves,
  moveTicks,
  strikeRangeM,
};
