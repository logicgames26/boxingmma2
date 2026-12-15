// Fight Engine v2 — browser bundle (M6). Source: workspace/sim/src/* (authoritative).

// ../../home/z/my-project/workspace/sim/src/ratings.ts
var RATING_MIN = 40;
var RATING_MAX = 99;
var REFERENCE_REACH_CM = 178;
var REACH_FACTOR_MIN = 0.85;
var REACH_FACTOR_MAX = 1.15;
var CURVE = {
  /** Value at RATING_MIN (40). A minimum rating is 55% as effective as baseline. */
  floor: 0.55,
  /** Linear gain per rating point below the knee. */
  linearSlope: 0.015,
  /** Rating where diminishing returns begin (FIGHT_ENGINE.md: "above 85"). */
  knee: 85,
  /**
   * Extra range granted across the whole knee..max span, delivered with a
   * quadratic ease-out: knee slope = 2*range/span = 0.012 (80% of the linear
   * slope), declining to zero at 99.
   */
  kneeRange: 0.084,
  kneeSpan: 14
  // 99 - 85
};
function curve(rating) {
  const r = clampRating(rating);
  const linear = CURVE.floor + (Math.min(r, CURVE.knee) - RATING_MIN) * CURVE.linearSlope;
  if (r <= CURVE.knee) return linear;
  const over = r - CURVE.knee;
  const eased = CURVE.kneeRange * (1 - (1 - over / CURVE.kneeSpan) * (1 - over / CURVE.kneeSpan));
  return linear + eased;
}
function clampRating(value) {
  if (value < RATING_MIN) return RATING_MIN;
  if (value > RATING_MAX) return RATING_MAX;
  return value;
}
var RATING_REF = 80;
var CURVE_SQUASH = 0.6;
function squash(c) {
  const ref = curve(RATING_REF);
  return ref * (1 + (c / ref - 1) * CURVE_SQUASH);
}
var FATIGUE_FLOORS = {
  speed: 0.69,
  power: 0.72,
  defense: 0.8
};
function fatigueFactor(kind, staminaFrac) {
  const frac = staminaFrac < 0 ? 0 : staminaFrac > 1 ? 1 : staminaFrac;
  const floor = FATIGUE_FLOORS[kind];
  return floor + (1 - floor) * frac;
}
function derivedStrength(power, grappling) {
  return Math.round(0.5 * power + 0.5 * grappling);
}
function ratingsFromStats(stats, options) {
  const kicking = stats.kicking ?? Math.round((stats.power + stats.footwork) / 2);
  const grappling = stats.grappling ?? Math.round((stats.stamina + stats.chin) / 2);
  return {
    speed: clampRating(stats.speed),
    power: clampRating(stats.power),
    strength: clampRating(derivedStrength(stats.power, grappling)),
    stamina: clampRating(stats.stamina),
    chin: clampRating(stats.chin),
    defense: clampRating(stats.guard),
    footwork: clampRating(stats.footwork),
    kicking: clampRating(kicking),
    grappling: clampRating(grappling),
    reachCm: options?.reachCm ?? approxReachCm(options?.reachScale ?? 1)
  };
}
function approxReachCm(reachScale) {
  return REFERENCE_REACH_CM * reachScale;
}
var STAMINA = {
  basePool: 100,
  // units at curve 1.0; pool = basePool * curve(stamina)
  baseRegenPerSec: 2.5
  // out-of-exchange regen at curve 1.0
};
var REF_REACTION_FRAMES = 12;
var DEFENSE_WINDOWS = {
  slipBaseFrames: 5,
  parryBaseFrames: 3,
  blockAbsorbK: 0.6
  // absorb share at curve 1.0
};
function deriveFighter(ratings, staminaFrac = 1) {
  const speedFat = fatigueFactor("speed", staminaFrac);
  const powerFat = fatigueFactor("power", staminaFrac);
  const defFat = fatigueFactor("defense", staminaFrac);
  const cSpeed = squash(curve(ratings.speed));
  const cPower = squash(curve(ratings.power));
  const cStamina = squash(curve(ratings.stamina));
  const cChin = squash(curve(ratings.chin));
  const cDefense = squash(curve(ratings.defense));
  const cFootwork = squash(curve(ratings.footwork));
  const cStrength = squash(curve(ratings.strength));
  const cKicking = squash(curve(ratings.kicking));
  const cGrappling = squash(curve(ratings.grappling));
  const speedEff = cSpeed * speedFat;
  const powerEff = cPower * powerFat;
  const defEff = cDefense * defFat;
  return {
    startupMult: 1 / speedEff,
    recoveryMult: 1 / speedEff,
    comboWindowMult: cSpeed,
    reactionFrames: Math.max(4, Math.round(REF_REACTION_FRAMES / cSpeed)),
    damageMult: powerEff,
    // D8 (decided M5): knockdownForce is Power's OWN curve — super-linear
    // (^1.25) relative to damage, so heavy single hits threaten the canvas
    // disproportionately instead of duplicating damageMult (the M1 port made
    // them identical, which is why Headhunter never scored KOs). Fatigue
    // stays LINEAR on this one (not ^1.25): tired legs slow a puncher, but
    // late-fight knockouts happen to HURT fighters — the defender's stun
    // meter carries that, and compounding fatigue here would kill the
    // late-round KO drama the game wants.
    knockdownForce: Math.pow(cPower, 1.25) * powerFat,
    guardPenetration: cPower,
    staminaPool: STAMINA.basePool * cStamina,
    staminaRegenPerSec: STAMINA.baseRegenPerSec * cStamina,
    chinThreshold: cChin,
    stunLengthMult: 1 / cChin,
    kdRecoveryMult: 1 / cChin,
    blockAbsorb: clamp(DEFENSE_WINDOWS.blockAbsorbK * defEff, 0.2, 0.9),
    slipWindowFrames: Math.max(2, Math.round(DEFENSE_WINDOWS.slipBaseFrames * defEff)),
    parryWindowFrames: Math.max(2, Math.round(DEFENSE_WINDOWS.parryBaseFrames * defEff)),
    moveSpeedMult: cFootwork,
    clinchControl: cStrength,
    pushForce: cStrength,
    tdDefence: cStrength,
    guardBreak: cStrength,
    moveResist: cStrength,
    kickMult: cKicking,
    grappleMult: cGrappling,
    reachFactor: clamp(ratings.reachCm / REFERENCE_REACH_CM, REACH_FACTOR_MIN, REACH_FACTOR_MAX)
  };
}
function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}
function applyModifiers(base, mods = {}) {
  const cl = (v) => Math.max(1, Math.min(99, Math.round(v)));
  return {
    power: cl(base.power + (mods.power ?? 0)),
    speed: cl(base.speed + (mods.speed ?? 0)),
    chin: cl(base.chin + (mods.chin ?? 0)),
    stamina: cl(base.stamina + (mods.stamina ?? 0)),
    footwork: cl(base.footwork + (mods.footwork ?? 0)),
    guard: cl(base.guard + (mods.guard ?? 0))
  };
}
function overallRating(ratings, discipline = "boxing") {
  const boxingKeys = [
    ratings.power,
    ratings.speed,
    ratings.strength,
    ratings.chin,
    ratings.stamina,
    ratings.footwork,
    ratings.defense
  ];
  if (discipline === "boxing") {
    return Math.round(boxingKeys.reduce((a, b) => a + b, 0) / boxingKeys.length);
  }
  return Math.round(
    (boxingKeys.reduce((a, b) => a + b, 0) + ratings.kicking + ratings.grappling) / 9
  );
}

// ../../home/z/my-project/workspace/sim/src/gameplans.ts
var GAMEPLAN_MODS = {
  Balanced: {
    mmaOnly: false,
    forwardSpeedMult: 1,
    lateralSpeedMult: 1,
    jabSpeedMult: 1,
    powerSpeedMult: 1,
    powerDmgMult: 1,
    kickDmgMult: 1,
    takedownMult: 1,
    bodyDrainMult: 1,
    counterDmgMult: 1,
    slipWindowBonusSec: 0,
    punchStaminaMult: 1,
    staminaRegenMult: 1,
    guardAbsorbBonus: 0,
    knockbackMult: 1,
    kdForceMult: 1
  },
  Pressure: {
    mmaOnly: false,
    forwardSpeedMult: 1.14,
    lateralSpeedMult: 0.92,
    jabSpeedMult: 1.04,
    powerSpeedMult: 1.05,
    powerDmgMult: 1.02,
    kickDmgMult: 1.04,
    takedownMult: 1.1,
    bodyDrainMult: 1.18,
    counterDmgMult: 1,
    slipWindowBonusSec: 0,
    punchStaminaMult: 0.88,
    staminaRegenMult: 1,
    guardAbsorbBonus: 0.02,
    knockbackMult: 1.04,
    kdForceMult: 1.1
  },
  Outbox: {
    mmaOnly: false,
    // M6: kicks leaving boxing exposed Outbox's untouchable speed loop
    // (150/150 vs Balanced) — speed edges trimmed so stick-and-move pays
    // for its spacing in volume, not invulnerability.
    forwardSpeedMult: 1.04,
    lateralSpeedMult: 1.08,
    jabSpeedMult: 1.08,
    powerSpeedMult: 0.98,
    powerDmgMult: 0.9,
    kickDmgMult: 1.12,
    takedownMult: 0.9,
    bodyDrainMult: 0.96,
    counterDmgMult: 1,
    slipWindowBonusSec: 0.08,
    punchStaminaMult: 0.94,
    staminaRegenMult: 1.08,
    guardAbsorbBonus: 0,
    knockbackMult: 0.96,
    kdForceMult: 0.85
  },
  Counter: {
    mmaOnly: false,
    forwardSpeedMult: 0.92,
    lateralSpeedMult: 1.06,
    jabSpeedMult: 1.05,
    powerSpeedMult: 1.04,
    powerDmgMult: 0.98,
    kickDmgMult: 1,
    takedownMult: 1,
    bodyDrainMult: 1,
    counterDmgMult: 1.18,
    slipWindowBonusSec: 0.35,
    punchStaminaMult: 0.96,
    staminaRegenMult: 1.04,
    guardAbsorbBonus: 0.06,
    knockbackMult: 1,
    kdForceMult: 1.05
  },
  Headhunter: {
    mmaOnly: false,
    forwardSpeedMult: 1,
    lateralSpeedMult: 0.96,
    jabSpeedMult: 0.96,
    powerSpeedMult: 0.95,
    powerDmgMult: 1.16,
    kickDmgMult: 1.12,
    takedownMult: 0.85,
    bodyDrainMult: 1.04,
    counterDmgMult: 1.06,
    slipWindowBonusSec: 0,
    punchStaminaMult: 1.16,
    staminaRegenMult: 0.9,
    guardAbsorbBonus: -0.02,
    knockbackMult: 1.12,
    kdForceMult: 2.2
  },
  Grappler: {
    mmaOnly: true,
    forwardSpeedMult: 1.1,
    lateralSpeedMult: 0.96,
    jabSpeedMult: 0.98,
    powerSpeedMult: 0.95,
    powerDmgMult: 0.88,
    kickDmgMult: 0.9,
    takedownMult: 1.28,
    bodyDrainMult: 1.05,
    counterDmgMult: 0.95,
    slipWindowBonusSec: 0,
    punchStaminaMult: 1.08,
    staminaRegenMult: 1.06,
    guardAbsorbBonus: 0.02,
    knockbackMult: 0.95,
    kdForceMult: 1
  }
};
var STYLE_BEHAVIOR = {
  Balanced: {
    aggression: 0.6,
    clinchAppetite: 0,
    preferredDistMult: 0.78,
    guardChance: 0.12,
    retreatChance: 0.4,
    bodyWork: 0.5,
    counterPunishChance: 0.3,
    cadenceGap: 10,
    lateralRatio: 0.3,
    moveBias: {}
  },
  // "Cut off the ring, dig hooks to the ribs, drown opponents in volume."
  Pressure: {
    aggression: 0.82,
    clinchAppetite: 0,
    preferredDistMult: 0.7,
    guardChance: 0.06,
    retreatChance: 0.25,
    bodyWork: 0.8,
    counterPunishChance: 0.2,
    cadenceGap: 6,
    lateralRatio: 0.12,
    moveBias: { leadHook: 1.5, rearHook: 1.4, leadUppercut: 1.3, hookBody: 2.6, bodyKick: 1.5, knee: 1.3, jab: 0.9 }
  },
  // "Control distance with a snapping jab, perimeter kicks, clean cardio."
  Outbox: {
    aggression: 0.5,
    clinchAppetite: 0,
    preferredDistMult: 0.86,
    guardChance: 0.18,
    retreatChance: 0.55,
    bodyWork: 0.3,
    counterPunishChance: 0.4,
    cadenceGap: 14,
    lateralRatio: 0.55,
    moveBias: { jab: 2, legKick: 1.6, headKick: 1.2, leadHook: 0.6, rearHook: 0.5, leadUppercut: 0.6, rearUppercut: 0.5, hookBody: 0.5 }
  },
  // "Bait leads behind a tight shell, slip clean, punish openings."
  Counter: {
    aggression: 0.38,
    clinchAppetite: 0,
    preferredDistMult: 0.78,
    guardChance: 0.28,
    retreatChance: 0.45,
    // M7-c matrix: 0.85 punish was an automatic answer to every telegraphed
    // power shot — dialed to 0.65 so the punish is a window, not a wall.
    bodyWork: 0.4,
    counterPunishChance: 0.5,
    cadenceGap: 14,
    lateralRatio: 0.4,
    moveBias: { cross: 1.4, rearHook: 1.3, leadUppercut: 1.2, jab: 0.8 }
  },
  // "Sit down on heavy power shots and head kicks" — patient, not busy:
  // bombs cost 15-23 stamina each with 0.9 regen, so high aggression just
  // gasses it into passivity (M3 probe: 0% KO, 12% wins). Sit-down means
  // fewer, cleaner, heavier commitments.
  Headhunter: {
    // M7-c matrix: patient sparse bombs telegraphed into fast counter/out
    // styles and the archetype lost to everyone (3% vs Counter) — sit-down
    // power needs enough volume and range commitment to make opponents
    // respect it (aggression 0.45->0.52, closer preferred range, busier).
    aggression: 0.52,
    preferredDistMult: 0.8,
    guardChance: 0.14,
    retreatChance: 0.3,
    bodyWork: 0.35,
    counterPunishChance: 0.35,
    cadenceGap: 12,
    lateralRatio: 0.15,
    moveBias: { cross: 1.7, rearHook: 1.8, rearUppercut: 1.6, headKick: 1.8, jab: 0.7, legKick: 0.6 }
  },
  // "Level-change into shots..." — v0: pressure + knee/elbow volume; the
  // takedown/ground slice replaces this stopgap later.
  Grappler: {
    aggression: 0.7,
    clinchAppetite: 0.4,
    preferredDistMult: 0.72,
    guardChance: 0.1,
    retreatChance: 0.2,
    bodyWork: 0.7,
    counterPunishChance: 0.3,
    cadenceGap: 8,
    lateralRatio: 0.2,
    moveBias: { knee: 2, leadElbow: 1.6, rearElbow: 1.4, bodyKick: 1.3, headKick: 0.6, legKick: 1.2 }
  }
};
var DEFAULT_STYLE = "Balanced";
function styleLegalFor(style, discipline) {
  return !GAMEPLAN_MODS[style].mmaOnly || discipline === "mma";
}

// ../../home/z/my-project/workspace/sim/src/state.ts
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
function applyRoundRecovery(f) {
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

// ../../home/z/my-project/workspace/sim/src/actions.ts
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
  // PROVISIONAL kick family — v2 constants pending re-measurement; the batch
  // gates (plan step 5) tune these before any balance verdict.
  legKick: { key: "legKick", label: "Leg Kick", startup: 0.17, active: 0.1, recovery: 0.26, dmgMult: 0.85, stunMult: 0.7, staminaCost: 12, reachBonus: 0.1, zone: "legs", isKick: true, mmaOnly: true, provenance: "PROVISIONAL" },
  bodyKick: { key: "bodyKick", label: "Body Kick", startup: 0.22, active: 0.11, recovery: 0.3, dmgMult: 1.15, stunMult: 1, staminaCost: 16, reachBonus: 0.08, zone: "body", isKick: true, mmaOnly: true, provenance: "PROVISIONAL" },
  headKick: { key: "headKick", label: "Head Kick", startup: 0.3, active: 0.12, recovery: 0.38, dmgMult: 1.65, stunMult: 1.75, staminaCost: 20, reachBonus: 0.05, zone: "head", isKick: true, mmaOnly: true, provenance: "PROVISIONAL" },
  knee: { key: "knee", label: "Knee", startup: 0.16, active: 0.1, recovery: 0.24, dmgMult: 1.1, stunMult: 1.1, staminaCost: 13, reachBonus: -0.05, zone: "body", isKick: true, mmaOnly: true, provenance: "PROVISIONAL" },
  footStomp: { key: "footStomp", label: "Foot Stomp", startup: 0.1, active: 0.08, recovery: 0.16, dmgMult: 0.45, stunMult: 0.3, staminaCost: 6, reachBonus: 0.02, zone: "legs", isKick: true, mmaOnly: true, provenance: "PROVISIONAL" }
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

// ../../home/z/my-project/workspace/sim/src/resolve.ts
var STUN_BASE = 14;
var COUNTER_MULT = 1.24;
var DAMAGE_SCALE = 0.5;
var GUARD_DRAIN_SHARE = 0.4;
var KNOCKDOWN_THRESHOLD = 100;
var FLASH_KD_BASE = 0.12;
var FLASH_KD_STUN_REF = 12;
var GETUP_BASE_TICKS = 240;
var GETUP_EFFORT_TICKS = 18;
var GETUP_MIN_SPAN_TICKS = 120;
var GETUP_RETRY_TICKS = 150;
var STUN_AFTER_GETUP = 45;
var STAMINA_AFTER_GETUP = 12;
var PUSH_BASE_M = 0.06;
var LUNGE_M = 0.08;
var WHIFF_REFUND_SHARE = 0.45;
var PARRY_STAGGER_MULT = 1.4;
var PARRY_STAMINA_REFUND = 2;
var HIT_STUN_MAX_TICKS = 90;
function statsOf(state, f) {
  while (f.roundStats.length < state.round) f.roundStats.push(newRoundStats());
  return f.roundStats[state.round - 1];
}
function freshDerived(f) {
  return deriveFighter(f.ratings, clamp01(f.stamina / f.staminaPool));
}
function getUpChance(dd) {
  const norm = clamp01((dd.chinThreshold - 0.55) / (1.309 - 0.55));
  return clamp2(0.45 + 0.5 * norm, 0.15, 0.95);
}
function recordTape(def, move, dmg) {
  def.tape.strikes++;
  if (move.key === "jab") def.tape.jabs++;
  else if (move.isKick) def.tape.kicks++;
  else def.tape.powerHands++;
  def.tape.damageDealt += dmg;
}
function startStrike(state, f, move) {
  if (f.action || f.down || state.tick <= f.hitStunUntilTick) return;
  const d = freshDerived(f);
  const t = moveTicks(move, d);
  const mods = f.mods;
  const isPunch = !move.isKick;
  const cost = move.staminaCost * (isPunch ? mods.punchStaminaMult : 1);
  f.stamina = Math.max(0, f.stamina - cost);
  f.guardUp = false;
  f.intent = "hold";
  const speedMod = isPunch ? move.key === "jab" ? mods.jabSpeedMult : mods.powerSpeedMult : 1;
  const startupTicks = Math.max(1, Math.round(move.startup * TICKS_PER_SEC * d.startupMult / speedMod));
  f.action = {
    moveKey: move.key,
    zone: move.zone,
    phase: "startup",
    phaseEndTick: state.tick + startupTicks,
    startupTicks,
    activeTicks: t.active,
    recoveryTicks: t.recovery,
    hitResolved: false,
    derived: d
  };
}
function tickAction(state, f, resolveRng) {
  const a = f.action;
  if (!a) return;
  if (state.tick < a.phaseEndTick) return;
  if (a.phase === "startup") {
    a.phase = "active";
    a.phaseEndTick = state.tick + a.activeTicks;
    if (!a.hitResolved) {
      a.hitResolved = true;
      resolveStrike(state, f, state.fighters[other(f.side)], resolveRng);
    }
  } else if (a.phase === "active") {
    a.phase = "recovery";
    a.phaseEndTick = state.tick + a.recoveryTicks;
  } else {
    f.action = null;
    f.nextDecisionTick = state.tick + Math.max(2, Math.round(f.derived.reactionFrames * 0.6));
  }
}
function resolveStrike(state, atk, def, resolveRng) {
  if (state.phase === "over") return;
  const action = atk.action;
  const move = MOVES[action.moveKey];
  const d = action.derived;
  const stats = statsOf(state, atk);
  const defStats = statsOf(state, def);
  stats.thrown++;
  const dist = distOf(state);
  if (dist > strikeRangeM(atk, move) + LUNGE_M) {
    stats.missed++;
    atk.stamina = Math.min(atk.staminaPool, atk.stamina + move.staminaCost * WHIFF_REFUND_SHARE);
    pushEvent(state, { type: "miss", actor: atk.side, target: def.side, move: move.key, dist });
    return;
  }
  const counter = def.action !== null && def.action.phase === "startup";
  const dd = def.derived;
  const styleDmg = (move.isKick ? atk.mods.kickDmgMult : move.key === "jab" ? 1 : atk.mods.powerDmgMult) * (counter ? atk.mods.counterDmgMult : 1);
  const zoneDmgMod = move.zone === "body" ? atk.mods.bodyDrainMult : 1;
  const raw = DAMAGE_SCALE * move.dmgMult * d.damageMult * ZONE_DMG[move.zone] * zoneDmgMod * styleDmg * (counter ? COUNTER_MULT : 1);
  const stunBase = move.stunMult * STUN_BASE * ZONE_STUN[move.zone] * d.damageMult / dd.chinThreshold * styleDmg * zoneDmgMod;
  if (state.phase === "ground") {
    const gRaw = raw * groundDamageMult(state, atk.side);
    const gStun = stunBase * 0.5;
    def.health -= gRaw;
    if (move.zone === "body") def.bodyDamage = Math.min(100, def.bodyDamage + gRaw);
    def.stunMeter = Math.min(100, def.stunMeter + gStun);
    stats.landed++;
    stats.damage += gRaw;
    stats.stunApplied += gStun;
    recordTape(def, move, gRaw);
    const gHealthRed = Math.max(0, state.fighters.red.health);
    const gHealthBlue = Math.max(0, state.fighters.blue.health);
    pushEvent(state, {
      type: "strike",
      actor: atk.side,
      target: def.side,
      move: move.key,
      zone: move.zone,
      dmg: gRaw,
      stun: gStun,
      counter: false,
      dist,
      healthRed: gHealthRed,
      healthBlue: gHealthBlue,
      note: "ground"
    });
    if (def.health <= 0 || def.stunMeter >= KNOCKDOWN_THRESHOLD) {
      finishFight(state, atk.side, "TKO", "ground and pound stoppage");
    }
    return;
  }
  if (state.tick <= def.parryUntilTick && !move.isKick) {
    defStats.parried++;
    const stagger = Math.max(2, Math.round(action.recoveryTicks * PARRY_STAGGER_MULT));
    atk.action = null;
    atk.hitStunUntilTick = state.tick + stagger;
    atk.nextDecisionTick = state.tick + stagger;
    def.stamina = Math.min(def.staminaPool, def.stamina + PARRY_STAMINA_REFUND);
    pushEvent(state, { type: "parry", actor: def.side, target: atk.side, move: move.key });
    return;
  }
  const healthRed = Math.max(0, state.fighters.red.health);
  const healthBlue = Math.max(0, state.fighters.blue.health);
  if (def.guardUp) {
    const absorb = clamp2(dd.blockAbsorb + def.mods.guardAbsorbBonus, 0, 0.92);
    const chip = raw * (1 - absorb);
    const stunAdd2 = stunBase * 0.25;
    def.health -= chip;
    def.stamina = Math.max(0, def.stamina - move.staminaCost * GUARD_DRAIN_SHARE);
    def.stunMeter += stunAdd2;
    stats.blocked++;
    stats.damage += chip;
    stats.stunApplied += stunAdd2;
    recordTape(def, move, chip);
    pushEvent(state, {
      type: "block",
      actor: atk.side,
      target: def.side,
      move: move.key,
      zone: move.zone,
      dmg: chip,
      stun: stunAdd2,
      counter,
      dist,
      healthRed,
      healthBlue
    });
    if (def.health <= 0 || def.stunMeter >= KNOCKDOWN_THRESHOLD) {
      triggerKnockdown(state, atk, def);
    }
    return;
  }
  def.health -= raw;
  if (move.zone === "body") def.bodyDamage = Math.min(100, def.bodyDamage + raw);
  if (move.zone === "legs") def.legDamage = Math.min(100, def.legDamage + raw);
  const stunAdd = stunBase;
  def.stunMeter += stunAdd;
  const hitStunTicks = Math.min(
    Math.round((6 + 12 * move.stunMult) * dd.stunLengthMult),
    HIT_STUN_MAX_TICKS
  );
  def.hitStunUntilTick = state.tick + hitStunTicks;
  const heavyShot = def.action !== null && (MOVES[def.action.moveKey]?.dmgMult ?? 0) >= 1.3;
  if (def.action && (def.action.phase === "startup" && hitStunTicks >= 12 && !heavyShot || hitStunTicks >= 18)) {
    def.action = null;
    def.nextDecisionTick = state.tick + hitStunTicks;
  }
  const bearing = bearingOf(state);
  const dirS = atk.side === "red" ? 1 : -1;
  const push = PUSH_BASE_M * move.dmgMult * d.pushForce / dd.moveResist * atk.mods.knockbackMult * (counter ? COUNTER_MULT : 1);
  const pushed = clampRing2D(def.ringX + bearing.x * dirS * push, def.ringZ + bearing.z * dirS * push);
  def.ringX = pushed.x;
  def.ringZ = pushed.z;
  stats.landed++;
  stats.damage += raw;
  stats.stunApplied += stunAdd;
  recordTape(def, move, raw);
  pushEvent(state, {
    type: "strike",
    actor: atk.side,
    target: def.side,
    move: move.key,
    zone: move.zone,
    dmg: raw,
    stun: stunAdd,
    counter,
    dist,
    healthRed,
    healthBlue
  });
  if (move.zone === "head" && move.key !== "jab" && state.phase !== "over") {
    const flashP = Math.max(
      0,
      Math.min(
        0.5,
        FLASH_KD_BASE * (d.knockdownForce - 1) * atk.mods.kdForceMult * (stunAdd / FLASH_KD_STUN_REF) * (1 + 0.5 * (def.stunMeter / KNOCKDOWN_THRESHOLD))
      )
    );
    if (resolveRng.float() < flashP) {
      triggerKnockdown(
        state,
        atk,
        def,
        def.health > 55 && def.stunMeter < 45 ? "flash" : "hurt"
      );
      return;
    }
  }
  if (def.health <= 0 || def.stunMeter >= KNOCKDOWN_THRESHOLD) {
    triggerKnockdown(state, atk, def);
  }
}
function triggerKnockdown(state, atk, def, kind = "hurt") {
  if (state.phase === "over") return;
  def.health = Math.max(0, def.health);
  def.action = null;
  def.guardUp = false;
  def.hitStunUntilTick = 0;
  def.knockdownsThisRound++;
  def.knockdownsTotal++;
  statsOf(state, atk).knockdowns++;
  const dd = freshDerived(def);
  const ticksToAttempt = Math.max(
    30,
    Math.round(
      GETUP_BASE_TICKS * (kind === "flash" ? 0.45 : 1) * dd.kdRecoveryMult * (1 + 0.15 * (def.knockdownsThisRound - 1))
    )
  );
  def.down = { sinceTick: state.tick, getUpReadyTick: state.tick + ticksToAttempt, attempts: 0, kind, effort: 0 };
  state.phase = "down";
  pushEvent(state, {
    type: "knockdown",
    actor: atk.side,
    target: def.side,
    kind,
    healthRed: state.fighters.red.health,
    healthBlue: state.fighters.blue.health
  });
  if (state.rules.threeKdRule && def.knockdownsThisRound >= 3) {
    finishFight(state, atk.side, "TKO", "three-knockdown rule");
  }
}
function attemptGetUp(state, f, resolveRng, note) {
  const down = f.down;
  let p = getUpChance(freshDerived(f));
  if (down.kind === "flash") p = Math.min(0.9, p + 0.1);
  if (f.health <= 0) p *= 0.5;
  if (resolveRng.chance(p)) {
    f.down = null;
    f.stunMeter = Math.min(f.stunMeter, STUN_AFTER_GETUP);
    f.stamina = Math.max(0, f.stamina - STAMINA_AFTER_GETUP);
    f.nextDecisionTick = state.tick + Math.max(4, Math.round(f.derived.reactionFrames));
    state.phase = "standing";
    pushEvent(state, { type: "getUp", actor: f.side, note });
  } else {
    down.attempts++;
    if (down.attempts >= 2) {
      finishFight(state, other(f.side), "KO", "failed get-up");
    } else {
      down.kind = "hurt";
      down.getUpReadyTick = state.tick + GETUP_RETRY_TICKS;
    }
  }
}
function bumpGetUp(state, f) {
  if (state.phase !== "down" || !f.down) return;
  f.down.effort++;
  const floor = f.down.sinceTick + GETUP_MIN_SPAN_TICKS;
  const shrunk = Math.max(floor, f.down.getUpReadyTick - GETUP_EFFORT_TICKS);
  f.down.getUpReadyTick = Math.min(f.down.getUpReadyTick, shrunk);
}
function tickDown(state, f, resolveRng) {
  if (!f.down) return;
  if (state.tick < f.down.getUpReadyTick) return;
  attemptGetUp(state, f, resolveRng);
}

// ../../home/z/my-project/workspace/sim/src/grapple.ts
var CLINCH_RANGE_M = 0.9;
var CLINCH_STALL_TICKS = 6 * TICKS_PER_SEC;
var GROUND_STALL_TICKS = 8 * TICKS_PER_SEC;
var TRIP_BASE = 0.26;
var GROUND_DMG_MULT = 0.45;
var MOUNT_DMG_MULT = 0.75;
var PASS_RATE_PER_SEC = 9;
var SUB_BASE = 0.05;
var TD_STUN = 8;
var COST_TRIP = 8;
var COST_BREAK = 6;
var COST_GETUP = 10;
var COST_REVERSAL = 14;
var COST_SUB = 12;
var SEPARATE_M = 0.8;
var POSTURE_BOOST = 25;
var POSTURE_BOOST_MOUNT = 30;
var MOUNT_STRIKE_RIDE = 8;
var POSTURE_COST = 3;
var STRIKE_PASS_COST = 5;
var BOTTOM_STRIKE_MULT = 0.3;
var BOTTOM_SUB_MULT = 0.55;
var PASS_DEFENSE_COST = 8;
var BACK_DMG_MULT = 0.85;
var BACK_SUB_BONUS = 0.15;
var BACK_ESCAPE_MULT = 0.3;
var BACK_SWEEP_MULT = 0.3;
var GROUND_PUNCHES = [MOVES.jab, MOVES.cross, MOVES.leadHook, MOVES.rearHook];
function stamFrac(f) {
  return f.stamina / f.staminaPool;
}
function pinToContact(state, separation = MIN_SEPARATION_M) {
  const bearing = bearingOf(state);
  const mid = {
    x: (state.fighters.red.ringX + state.fighters.blue.ringX) / 2,
    z: (state.fighters.red.ringZ + state.fighters.blue.ringZ) / 2
  };
  const red = clampRing2D(mid.x - bearing.x * separation / 2, mid.z - bearing.z * separation / 2);
  const blue = clampRing2D(mid.x + bearing.x * separation / 2, mid.z + bearing.z * separation / 2);
  state.fighters.red.ringX = red.x;
  state.fighters.red.ringZ = red.z;
  state.fighters.blue.ringX = blue.x;
  state.fighters.blue.ringZ = blue.z;
}
function separate(state) {
  pinToContact(state, SEPARATE_M);
}
function tryClinchEntry(state, f, aiRng) {
  const def = state.fighters[other(f.side)];
  const p = clamp2(
    (0.32 + 0.25 * (stamFrac(f) - stamFrac(def)) + (f.mods.takedownMult - 1) * 0.5) * (0.55 + 0.45 * (def.health / 100)),
    // a fresh defender sprawls
    0.08,
    0.55
  );
  if (!aiRng.chance(p)) return false;
  state.phase = "clinch";
  state.clinch = { sinceTick: state.tick, lastActionTick: state.tick };
  pinToContact(state);
  pushEvent(state, { type: "clinchEntry", actor: f.side, target: def.side });
  return true;
}
function clinchDecide(state, f, aiRng, resolveRng, player) {
  const t = state.tick;
  const clinch = state.clinch;
  const beh = STYLE_BEHAVIOR[f.style];
  const def = state.fighters[other(f.side)];
  const isGrappler = beh.clinchAppetite > 0;
  if (player && f.side === player.side) {
    if (player.queued !== null) {
      player.queued = null;
      startStrike(state, f, MOVES.knee);
      clinch.lastActionTick = t;
      f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames));
      return;
    }
    if (player.moveIntent === "advance") {
      player.moveIntent = null;
      attemptTrip(state, f, def, resolveRng);
      f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 6;
      return;
    }
    if (player.moveIntent === "retreat") {
      player.moveIntent = null;
      attemptBreak(state, f, def, resolveRng);
      f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 6;
      return;
    }
  }
  if (f.action !== null || state.tick <= f.hitStunUntilTick) return;
  if (t < f.nextDecisionTick) return;
  if (f.health < 32 || f.stunMeter > 70) {
    if (aiRng.chance(0.5)) {
      attemptBreak(state, f, def, resolveRng);
      f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 10;
      return;
    }
  }
  const roll = aiRng.float();
  if (isGrappler) {
    if (roll < 0.42) {
      attemptTrip(state, f, def, resolveRng);
    } else if (roll < 0.82) {
      startStrike(state, f, MOVES.knee);
      clinch.lastActionTick = t;
    } else {
      if (stamFrac(f) < 0.3 && aiRng.chance(0.5)) attemptBreak(state, f, def, resolveRng);
    }
  } else {
    if (roll < 0.18) {
      attemptBreak(state, f, def, resolveRng);
    } else if (roll < 0.38) {
      startStrike(state, f, MOVES.knee);
      clinch.lastActionTick = t;
    }
  }
  f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames)) + aiRng.int(8) + beh.cadenceGap;
}
function attemptTrip(state, att, def, resolveRng) {
  const clinch = state.clinch;
  clinch.lastActionTick = state.tick;
  const p = clamp2(
    TRIP_BASE * att.mods.takedownMult * (0.7 + 0.6 * stamFrac(att)) * (1.15 - 0.5 * stamFrac(def)) * (def.stunMeter > 50 ? 1.25 : 1),
    0.05,
    0.65
  );
  att.stamina = Math.max(0, att.stamina - COST_TRIP);
  if (resolveRng.float() < p) {
    state.phase = "ground";
    state.clinch = null;
    state.ground = {
      top: att.side,
      position: "half",
      sinceTick: state.tick,
      lastActionTick: state.tick,
      passMeter: 0
    };
    def.stunMeter = Math.min(100, def.stunMeter + TD_STUN);
    pinToContact(state);
    pushEvent(state, { type: "takedown", actor: att.side, target: def.side });
  }
}
function attemptBreak(state, f, def, resolveRng) {
  const clinch = state.clinch;
  clinch.lastActionTick = state.tick;
  const p = clamp2(0.45 + 0.25 * (stamFrac(f) - stamFrac(def)), 0.2, 0.75);
  f.stamina = Math.max(0, f.stamina - COST_BREAK);
  if (resolveRng.float() < p) {
    state.phase = "standing";
    state.clinch = null;
    separate(state);
    pushEvent(state, { type: "clinchBreak", actor: f.side, target: def.side });
  }
}
function tickClinch(state, aiRed, aiBlue, resolveRng, player) {
  state.tick++;
  const firstSide = (state.tick + state.round) % 2 === 0 ? "red" : "blue";
  const secondSide = other(firstSide);
  tickActionSafe(state, state.fighters[firstSide], resolveRng);
  tickActionSafe(state, state.fighters[secondSide], resolveRng);
  if (state.phase !== "clinch") return;
  clinchDecide(state, state.fighters[firstSide], firstSide === "red" ? aiRed : aiBlue, resolveRng, player);
  if (state.phase !== "clinch") return;
  clinchDecide(state, state.fighters[secondSide], secondSide === "red" ? aiRed : aiBlue, resolveRng, player);
  if (state.phase !== "clinch") return;
  if (state.tick - state.clinch.lastActionTick > CLINCH_STALL_TICKS) {
    state.phase = "standing";
    state.clinch = null;
    separate(state);
    pushEvent(state, { type: "clinchBreak", actor: "red", note: "ref restart" });
    return;
  }
  tickRecoveryGround(state, state.fighters.red, 0.5);
  tickRecoveryGround(state, state.fighters.blue, 0.5);
}
function attemptGetUpGround(state, def, resolveRng) {
  const ground = state.ground;
  ground.lastActionTick = state.tick;
  const mountPenalty = ground.position === "back" ? BACK_ESCAPE_MULT : ground.position === "mount" ? 0.48 : 1;
  const p = clamp2(
    (0.3 + 0.2 * stamFrac(def) + 2e-3 * (def.health - 50)) * mountPenalty,
    0.05,
    0.55
  );
  def.stamina = Math.max(0, def.stamina - COST_GETUP);
  if (resolveRng.float() < p) {
    state.phase = "standing";
    state.ground = null;
    separate(state);
    pushEvent(state, { type: "standUp", actor: def.side, note: "escaped to the feet" });
  }
}
function attemptSweep(state, def, resolveRng) {
  const ground = state.ground;
  ground.lastActionTick = state.tick;
  const top = state.fighters[ground.top];
  const grapBonus = STYLE_BEHAVIOR[def.style].clinchAppetite > 0 ? 1.2 : 1;
  const p = clamp2(
    (0.11 + 0.12 * (stamFrac(def) - stamFrac(top)) + 1e-3 * top.stunMeter) * (ground.position === "back" ? BACK_SWEEP_MULT : ground.position === "mount" ? 0.5 : 1) * grapBonus,
    0.03,
    0.25
  );
  def.stamina = Math.max(0, def.stamina - COST_REVERSAL);
  if (resolveRng.float() < p) {
    ground.top = def.side;
    ground.position = "half";
    ground.passMeter = 0;
    ground.lastActionTick = state.tick;
    top.stunMeter = Math.min(100, top.stunMeter + TD_STUN);
    pushEvent(state, { type: "groundControl", actor: def.side, note: "sweep" });
  } else {
    ground.passMeter = Math.max(0, ground.passMeter - PASS_DEFENSE_COST);
  }
}
function attemptSubmission(state, att, def, resolveRng) {
  const ground = state.ground;
  ground.lastActionTick = state.tick;
  const isGrappler = STYLE_BEHAVIOR[att.style].clinchAppetite > 0;
  const isBottom = att.side !== ground.top;
  const p = clamp2(
    (SUB_BASE + 0.12 * (1 - def.health / 100) + (!isBottom && ground.position === "back" ? BACK_SUB_BONUS : !isBottom && ground.position === "mount" ? 0.08 : 0) + (isGrappler ? 0.04 : 0) + 0.1 * (stamFrac(att) - stamFrac(def))) * (isBottom ? BOTTOM_SUB_MULT : 1),
    0.02,
    0.35
  );
  att.stamina = Math.max(0, att.stamina - COST_SUB);
  if (resolveRng.float() < p) {
    finishFight(state, att.side, "SUB", `submission from ${ground.position}`);
    return;
  }
  pushEvent(state, {
    type: "submissionAttempt",
    actor: att.side,
    target: def.side,
    note: isBottom ? "guard sub defended" : "defended"
  });
  ground.passMeter = Math.max(0, ground.passMeter - 20);
}
function groundDecide(state, f, aiRng, resolveRng, player) {
  const t = state.tick;
  const ground = state.ground;
  const beh = STYLE_BEHAVIOR[f.style];
  const isTop = f.side === ground.top;
  const def = state.fighters[other(f.side)];
  if (player && f.side === player.side) {
    if (player.queued !== null) {
      player.queued = null;
      const move = aiRng.weighted(GROUND_PUNCHES, () => 1);
      startStrike(state, f, move);
      ground.lastActionTick = t;
      if (!isTop && ground.position === "half") {
        ground.passMeter = Math.max(0, ground.passMeter - PASS_DEFENSE_COST);
      }
      f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames));
      return;
    }
    if (!isTop && player.moveIntent === "retreat") {
      player.moveIntent = null;
      attemptGetUpGround(state, f, resolveRng);
      f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 8;
      return;
    }
    if (!isTop && player.moveIntent === "advance") {
      player.moveIntent = null;
      attemptSweep(state, f, resolveRng);
      f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 10;
      return;
    }
    if (!isTop && (player.moveIntent === "strafeL" || player.moveIntent === "strafeR")) {
      player.moveIntent = null;
      if (ground.position === "half" && state.fighters[ground.top].health < 90) {
        attemptSubmission(state, f, state.fighters[ground.top], resolveRng);
      }
      f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 12;
      return;
    }
    if (isTop && player.moveIntent === "advance") {
      player.moveIntent = null;
      if (ground.position !== "back") {
        ground.passMeter = Math.min(
          100,
          ground.passMeter + (ground.position === "mount" ? POSTURE_BOOST_MOUNT : POSTURE_BOOST)
        );
        ground.lastActionTick = t;
        f.stamina = Math.max(0, f.stamina - POSTURE_COST);
        if (ground.passMeter >= 100) {
          if (ground.position === "half") landMount(state, f);
          else landBack(state, f);
        }
      }
      f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 6;
      return;
    }
  }
  if (f.action !== null || state.tick <= f.hitStunUntilTick) return;
  if (t < f.nextDecisionTick) return;
  if (isTop) {
    const roll = aiRng.float();
    let wStrike = 0.5;
    let wPosture = 0.3;
    let wSub = 0.15;
    if (beh.clinchAppetite > 0) {
      wPosture += 0.15;
      wSub += 0.05;
    }
    if (def.health < 60) {
      wStrike += 0.15;
      wSub += 0.1;
      if (ground.position === "mount") wPosture += 0.2;
    }
    if (ground.position === "back") {
      wSub = 0.45;
      wStrike = 0.3;
    }
    if (stamFrac(f) < 0.3) wPosture = Math.max(0, wPosture - 0.15);
    if (ground.position === "back") wPosture = 0;
    const wHold = Math.max(0.1, 1 - wStrike - wPosture - wSub);
    const pick = roll * (wStrike + wPosture + wSub + wHold);
    if (pick < wSub && def.health < (ground.position === "back" ? 90 : 70)) {
      attemptSubmission(state, f, def, resolveRng);
    } else if (pick < wSub + wStrike) {
      const move = aiRng.weighted(GROUND_PUNCHES, () => 1);
      startStrike(state, f, move);
      ground.lastActionTick = t;
      if (ground.position === "mount") {
        ground.passMeter = Math.min(100, ground.passMeter + MOUNT_STRIKE_RIDE);
        if (ground.passMeter >= 100) landBack(state, f);
      } else {
        ground.passMeter = Math.max(0, ground.passMeter - STRIKE_PASS_COST);
      }
    } else if (pick < wSub + wStrike + wPosture && ground.position !== "back") {
      ground.passMeter = Math.min(
        100,
        ground.passMeter + (ground.position === "mount" ? POSTURE_BOOST_MOUNT : POSTURE_BOOST)
      );
      ground.lastActionTick = t;
      f.stamina = Math.max(0, f.stamina - POSTURE_COST);
      if (ground.passMeter >= 100) {
        if (ground.position === "half") landMount(state, f);
        else landBack(state, f);
      }
    }
  } else {
    const roll = aiRng.float();
    const inGuard = ground.position === "half";
    if (roll < 0.3) {
      attemptGetUpGround(state, f, resolveRng);
    } else if (roll < 0.45) {
      attemptSweep(state, f, resolveRng);
    } else if (inGuard && roll < 0.68) {
      const move = aiRng.weighted(GROUND_PUNCHES, () => 1);
      startStrike(state, f, move);
      ground.lastActionTick = t;
      ground.passMeter = Math.max(0, ground.passMeter - PASS_DEFENSE_COST);
    } else if (inGuard && roll < 0.78 && state.fighters[ground.top].health < 70) {
      attemptSubmission(state, f, state.fighters[ground.top], resolveRng);
    }
  }
  f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames)) + aiRng.int(10) + beh.cadenceGap;
}
function landMount(state, top) {
  const ground = state.ground;
  ground.position = "mount";
  ground.passMeter = 0;
  ground.lastActionTick = state.tick;
  pushEvent(state, { type: "groundControl", actor: top.side, note: "mount" });
}
function landBack(state, top) {
  const ground = state.ground;
  ground.position = "back";
  ground.passMeter = 0;
  ground.lastActionTick = state.tick;
  pushEvent(state, { type: "groundControl", actor: top.side, note: "back" });
}
function tickGround(state, aiRed, aiBlue, resolveRng, player) {
  state.tick++;
  const ground = state.ground;
  const firstSide = (state.tick + state.round) % 2 === 0 ? "red" : "blue";
  const secondSide = other(firstSide);
  tickActionSafe(state, state.fighters[firstSide], resolveRng);
  tickActionSafe(state, state.fighters[secondSide], resolveRng);
  if (state.phase !== "ground") return;
  groundDecide(state, state.fighters[firstSide], firstSide === "red" ? aiRed : aiBlue, resolveRng, player);
  if (state.phase !== "ground") return;
  groundDecide(state, state.fighters[secondSide], secondSide === "red" ? aiRed : aiBlue, resolveRng, player);
  if (state.phase !== "ground") return;
  const bottom = state.fighters[other(ground.top)];
  if (bottom.health <= 5 || bottom.stunMeter >= 100) {
    finishFight(state, ground.top, "TKO", "ground and pound stoppage");
    return;
  }
  if (state.tick - ground.lastActionTick > GROUND_STALL_TICKS) {
    state.phase = "standing";
    state.ground = null;
    separate(state);
    pushEvent(state, { type: "standUp", actor: "red", note: "ref stand-up" });
    return;
  }
  const top = state.fighters[ground.top];
  if (ground.position !== "back" && top.action === null && state.tick > top.hitStunUntilTick) {
    ground.passMeter = Math.min(100, ground.passMeter + PASS_RATE_PER_SEC / TICKS_PER_SEC);
    if (ground.passMeter >= 100) {
      if (ground.position === "half") landMount(state, top);
      else landBack(state, top);
    }
  }
  tickRecoveryGround(state, state.fighters.red, 0.7);
  tickRecoveryGround(state, state.fighters.blue, 0.7);
}
function tickActionSafe(state, f, resolveRng) {
  if (f.action !== null) tickAction(state, f, resolveRng);
}
function tickRecoveryGround(state, f, rateShare) {
  if (state.tick > f.hitStunUntilTick) {
    f.stunMeter = Math.max(0, f.stunMeter - STUN_DECAY_PER_SEC / TICKS_PER_SEC * rateShare);
  }
  const idle = f.action === null && state.tick > f.hitStunUntilTick;
  if (idle && f.stamina < f.staminaPool) {
    f.stamina = Math.min(
      f.staminaPool,
      f.stamina + f.derived.staminaRegenPerSec / TICKS_PER_SEC * rateShare * f.mods.staminaRegenMult
    );
  }
}
function groundDamageMult(state, atkSide) {
  if (state.phase !== "ground" || state.ground === null) return 1;
  if (atkSide !== state.ground.top) {
    return state.ground.position === "half" ? BOTTOM_STRIKE_MULT : 0;
  }
  return state.ground.position === "back" ? BACK_DMG_MULT : state.ground.position === "mount" ? MOUNT_DMG_MULT : GROUND_DMG_MULT;
}

// ../../home/z/my-project/workspace/sim/src/ai.ts
var BASE_MOVE_WEIGHTS = {
  jab: 30,
  cross: 16,
  leadHook: 12,
  rearHook: 7,
  leadUppercut: 7,
  rearUppercut: 5,
  hookBody: 6,
  legKick: 10,
  bodyKick: 5,
  headKick: 2,
  knee: 4
};
function aiDecide(state, f, aiRng) {
  const beh = STYLE_BEHAVIOR[f.style];
  const t = state.tick;
  const opp = state.fighters[other(f.side)];
  const dist = distOf(state);
  const frac = clamp01(f.stamina / f.staminaPool);
  if (f.guardUp && t > f.guardUntilTick) f.guardUp = false;
  let gate = beh.aggression;
  let riskMul = f.behavior.risk;
  let hurtAdj = 0;
  if (f.quirks.scoreAware > 0) {
    const progress = t / Math.max(1, state.tickRoundEnd);
    if (progress > 0.6) {
      const downDiff = f.knockdownsTotal - opp.knockdownsTotal;
      if (downDiff > 0) {
        gate = Math.min(0.95, gate + 0.12 * f.quirks.scoreAware);
        hurtAdj = 0.25 * f.quirks.scoreAware;
        riskMul = Math.min(2, riskMul * (1 + 0.5 * f.quirks.scoreAware));
      } else if (downDiff < 0 && progress > 0.75) {
        gate = Math.max(0.05, gate - 0.1 * f.quirks.scoreAware);
        riskMul = Math.max(0.3, riskMul * (1 - 0.3 * f.quirks.scoreAware));
      }
    }
  }
  if (f.health < 32 / f.behavior.aggression * (1 - hurtAdj) || f.stunMeter > 70) {
    if (aiRng.chance(0.7)) {
      f.guardUp = true;
      f.guardUntilTick = t + Math.round((45 + aiRng.int(45)) * f.behavior.defense);
      f.intent = "hold";
      f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames));
      return;
    }
  }
  if (frac < 0.22) {
    f.intent = "hold";
    if (aiRng.chance(0.45)) {
      f.guardUp = true;
      f.guardUntilTick = t + Math.round((30 + aiRng.int(30)) * f.behavior.defense);
    } else if (dist <= strikeRangeM(f, MOVES.jab) && aiRng.chance(0.12)) {
      startStrike(state, f, MOVES.jab);
    }
    f.nextDecisionTick = t + Math.max(8, Math.round(f.derived.reactionFrames)) + aiRng.int(12) + 10;
    return;
  }
  const oppCommitting = opp.action !== null && opp.action.phase === "startup";
  if (oppCommitting && aiRng.chance(beh.counterPunishChance)) {
    const punish = pickMove(state, f, aiRng, dist, frac, opp.guardUp, beh, riskMul);
    startStrike(state, f, punish);
    if (f.action !== null && dist > strikeRangeM(f, punish)) f.intent = "advance";
    f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames)) + aiRng.int(6) + cadence(beh, f);
    return;
  }
  if (beh.clinchAppetite > 0 && dist <= CLINCH_RANGE_M && aiRng.chance(beh.clinchAppetite)) {
    opp.tape.clinchShots++;
    if (tryClinchEntry(state, f, aiRng)) {
      f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames));
      return;
    }
    f.nextDecisionTick = t + Math.max(6, Math.round(f.derived.reactionFrames)) + 8;
    return;
  }
  let desired = strikeRangeM(f, MOVES.jab) * beh.preferredDistMult * (2 - f.behavior.aggression) * (1 + 0.3 * (f.behavior.defense - 1));
  if (f.quirks.memory > 0 && f.tape.strikes >= 10) {
    const jabShare = f.tape.jabs / f.tape.strikes;
    const powerShare = f.tape.powerHands / f.tape.strikes;
    if (powerShare >= 0.45 && powerShare >= jabShare) desired *= 1 + 0.15 * f.quirks.memory;
    else if (jabShare >= 0.45 && jabShare > powerShare) desired *= 1 - 0.12 * f.quirks.memory;
  }
  if (dist > desired + 0.08) {
    f.intent = "advance";
  } else if (dist < desired - 0.35) {
    f.intent = aiRng.chance(clampC(beh.retreatChance * (2 - f.behavior.aggression))) ? aiRng.chance(beh.lateralRatio) ? aiRng.chance(0.5) ? "strafeL" : "strafeR" : "retreat" : "hold";
  } else if (aiRng.chance(beh.lateralRatio * 0.35)) {
    f.intent = aiRng.chance(0.5) ? "strafeL" : "strafeR";
  } else {
    f.intent = "hold";
  }
  if (!aiRng.chance(clampC(gate * f.behavior.aggression))) {
    if (aiRng.chance(clampC(beh.guardChance * f.behavior.defense))) {
      f.guardUp = true;
      f.guardUntilTick = t + Math.round((30 + aiRng.int(60)) * f.behavior.defense);
    }
    f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames)) + aiRng.int(6) + cadence(beh, f);
    return;
  }
  const move = pickMove(state, f, aiRng, dist, frac, opp.guardUp, beh, riskMul);
  if (aiRng.chance(clampC(beh.guardChance * f.behavior.defense * 0.5))) {
    f.guardUp = true;
    f.guardUntilTick = t + Math.round((30 + aiRng.int(60)) * f.behavior.defense);
  } else {
    startStrike(state, f, move);
    if (f.action !== null && dist > strikeRangeM(f, move)) f.intent = "advance";
  }
  f.nextDecisionTick = t + Math.max(4, Math.round(f.derived.reactionFrames)) + aiRng.int(6) + cadence(beh, f);
}
var clampC = (v) => Math.max(0.02, Math.min(0.95, v));
var cadence = (beh, f) => Math.max(beh.cadenceGap * 0.3, beh.cadenceGap * (2 - Math.min(f.behavior.aggression, 1.5)));
function pickMove(state, f, aiRng, dist, frac, oppGuardUp, beh, riskMul) {
  const candidates = availableMoves(state.rules.discipline).filter(
    (m) => (BASE_MOVE_WEIGHTS[m.key] ?? 0) > 0
  );
  return aiRng.weighted(candidates, (m) => {
    const bias = beh.moveBias[m.key] ?? 1;
    let w = (BASE_MOVE_WEIGHTS[m.key] ?? 0) * bias;
    const outOfPunchRange = dist > strikeRangeM(f, m);
    if (m.isKick && outOfPunchRange) w *= 3;
    if (!m.isKick && outOfPunchRange) w *= 0.2;
    if (frac < 0.5 && m.staminaCost >= 11) w *= 0.5;
    if (oppGuardUp && !m.isKick) w *= 0.8;
    if (m.zone === "body") w *= 1 + beh.bodyWork;
    if (m.staminaCost >= 11) w *= riskMul;
    return w;
  });
}

// ../../home/z/my-project/workspace/sim/src/rng.ts
var IMUL = Math.imul;
function hash32(path) {
  let h = 2166136261;
  for (let i = 0; i < path.length; i++) {
    h = h ^ path.charCodeAt(i);
    h = IMUL(h, 16777619);
  }
  return h >>> 0;
}
function splitmix32(a) {
  let state = a | 0;
  return function() {
    state = state + 2654435769 | 0;
    let t = state ^ state >>> 16;
    t = IMUL(t, 569420461) | 0;
    t = t ^ t >>> 15;
    t = IMUL(t, 1935289751) | 0;
    t = t ^ t >>> 15;
    return t >>> 0;
  };
}
function rotl(x, k) {
  return (x << k | x >>> 32 - k) >>> 0;
}
var Xoshiro = class _Xoshiro {
  path;
  /** Original root seed, carried unchanged so fork keys stay path-only. */
  rootSeed;
  s0;
  s1;
  s2;
  s3;
  constructor(seed, path, rootSeed) {
    this.path = path;
    this.rootSeed = rootSeed;
    const next = splitmix32(seed | 0);
    this.s0 = next() >>> 0;
    this.s1 = next() >>> 0;
    this.s2 = next() >>> 0;
    this.s3 = next() >>> 0;
    if ((this.s0 | this.s1 | this.s2 | this.s3) === 0) this.s3 = 1;
  }
  nextU32() {
    const r = IMUL(rotl(IMUL(this.s1, 5), 7), 9) >>> 0;
    const t = this.s1 << 9 >>> 0;
    this.s2 = (this.s2 ^ this.s0) >>> 0;
    this.s3 = (this.s3 ^ this.s1) >>> 0;
    this.s1 = (this.s1 ^ this.s2) >>> 0;
    this.s0 = (this.s0 ^ this.s3) >>> 0;
    this.s2 = (this.s2 ^ t) >>> 0;
    this.s3 = rotl(this.s3, 11);
    return r;
  }
  float() {
    return this.nextU32() / 4294967296;
  }
  int(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    return Math.floor(this.float() * maxExclusive);
  }
  chance(p) {
    if (p >= 1) return true;
    if (p <= 0) return false;
    return this.float() < p;
  }
  pick(items) {
    return items[this.int(items.length)];
  }
  weighted(items, weight) {
    let total = 0;
    for (let i = 0; i < items.length; i++) {
      const w = weight(items[i]);
      if (w > 0) total += w;
    }
    if (total <= 0) return items[this.int(items.length)];
    let roll = this.float() * total;
    for (let i = 0; i < items.length; i++) {
      const w = weight(items[i]);
      if (w <= 0) continue;
      roll -= w;
      if (roll < 0) return items[i];
    }
    return items[items.length - 1];
  }
  fork(label) {
    const childPath = this.path + "/" + label;
    const childSeed = IMUL(this.rootSeed ^ hash32(childPath), 2654435761) >>> 0;
    return new _Xoshiro(childSeed, childPath, this.rootSeed);
  }
};
function makeRng(seed) {
  const s = seed | 0;
  return new Xoshiro(IMUL(s ^ hash32("root"), 2654435761) >>> 0, "", s);
}

// ../../home/z/my-project/workspace/sim/src/fight.ts
function deriveInjuries(state, method) {
  const out = [];
  for (const side of ["red", "blue"]) {
    const f = state.fighters[side];
    const dealt = statsOf(state, f).damage;
    if (f.knockdownsTotal >= 2 || f.health <= 30 && method !== "DRAW") {
      out.push({ kind: "cut", side, weeksOut: f.knockdownsTotal >= 3 ? 3 : 2 });
    } else if (f.health <= 45 && method !== "DRAW") {
      out.push({ kind: "cut", side, weeksOut: 1 });
    }
    if (dealt >= 75) out.push({ kind: "hand", side, weeksOut: 2 });
    else if (dealt >= 55) out.push({ kind: "hand", side, weeksOut: 1 });
    if (f.legDamage >= 80) out.push({ kind: "leg", side, weeksOut: 2 });
    else if (f.legDamage >= 55) out.push({ kind: "leg", side, weeksOut: 1 });
  }
  return out;
}
var JUDGE_ROUND_NOISE_SHARE = 0.25;
var AI_GETUP_EFFORT_EVERY = 30;
function createFightSession(red, blue, rules, seed, opts = {}) {
  const rng = makeRng(seed);
  const aiRed = rng.fork("ai").fork("red");
  const aiBlue = rng.fork("ai").fork("blue");
  const resolveRng = rng.fork("resolve");
  const judgesRng = rng.fork("judges");
  const state = createState(red, blue, rules);
  const playerSide = opts.playerSide ?? null;
  const player = playerSide ? { side: playerSide, queued: null, moveIntent: null, guardUp: false } : null;
  const judgeBias = [0, 1, 2].map(() => (judgesRng.float() - 0.5) * 2 * rules.judgeNoise);
  const cards = [];
  let round = 1;
  let roundPrepared = false;
  let final = null;
  function prepareRound() {
    state.round = round;
    state.tickRoundEnd = round * rules.roundSeconds * TICKS_PER_SEC;
    if (player) player.queued = null;
    for (const side of ["red", "blue"]) {
      const f = state.fighters[side];
      if (round > 1) applyRoundRecovery(f);
      f.derived = deriveFighter(f.ratings, clamp01(f.stamina / f.staminaPool));
      f.nextDecisionTick = state.tick + 1 + Math.round(f.derived.reactionFrames * 0.5);
      f.roundStats.push(newRoundStats());
    }
    clearGrappleState(state);
    pushEvent(state, { type: "roundStart", actor: "red" });
    roundPrepared = true;
  }
  function closeRound() {
    if (state.phase === "down") {
      const downFighter = state.fighters.red.down !== null ? state.fighters.red : state.fighters.blue;
      attemptGetUp(state, downFighter, resolveRng, "saved by the bell?");
    }
    if (state.phase !== "over") {
      cards.push(scoreRound(state, judgeBias, judgesRng));
      pushEvent(state, { type: "roundEnd", actor: "red", note: `round ${round} scored` });
    }
    roundPrepared = false;
    round++;
  }
  function ensureFinishRoundScored() {
    if (state.phase === "over" && cards.length < round) {
      cards.push(scoreRound(state, judgeBias, judgesRng));
      pushEvent(state, { type: "roundEnd", actor: "red", note: `round ${round} scored` });
    }
  }
  function assemble() {
    let winner;
    let method;
    if (state.finish !== null) {
      winner = state.finish.winner;
      method = state.finish.method;
    } else {
      let judgesRed = 0;
      let judgesBlue = 0;
      let judgesEven = 0;
      for (let j = 0; j < 3; j++) {
        let redPts = 0;
        let bluePts = 0;
        for (const judgeRound of cards) {
          redPts += judgeRound[j].red;
          bluePts += judgeRound[j].blue;
        }
        if (redPts > bluePts) judgesRed++;
        else if (bluePts > redPts) judgesBlue++;
        else judgesEven++;
      }
      if (judgesEven >= 2 || judgesRed === judgesBlue) {
        winner = "draw";
        method = "DRAW";
      } else {
        winner = judgesRed > judgesBlue ? "red" : "blue";
        const judgesFor = winner === "red" ? judgesRed : judgesBlue;
        method = judgesFor === 3 ? "UD" : judgesEven >= 1 ? "MD" : "SD";
      }
      pushEvent(state, {
        type: "decision",
        actor: winner === "draw" ? "red" : winner,
        note: `judges ${judgesRed}-${judgesBlue}-${judgesEven} (red-blue-even)`
      });
    }
    const roundSummaries = [];
    for (let r = 1; r <= state.round; r++) {
      roundSummaries.push({
        round: r,
        red: state.fighters.red.roundStats[r - 1],
        blue: state.fighters.blue.roundStats[r - 1],
        cards: cards[r - 1] ?? []
      });
    }
    return {
      seed,
      winner,
      method,
      endRound: state.round,
      endTimeSec: state.tick / TICKS_PER_SEC,
      roundSummaries,
      events: state.events,
      injuries: deriveInjuries(state, method)
    };
  }
  const session = {
    state,
    get done() {
      return final !== null;
    },
    stepTick() {
      if (final !== null) return;
      if (!roundPrepared) {
        prepareRound();
        return;
      }
      if (state.phase === "over") {
        ensureFinishRoundScored();
        final = assemble();
        return;
      }
      if (state.tick >= state.tickRoundEnd) {
        closeRound();
        if (round > rules.rounds) {
          ensureFinishRoundScored();
          final = assemble();
        }
        return;
      }
      tickStep(state, aiRed, aiBlue, resolveRng, player);
    },
    result() {
      if (final === null) throw new Error("fight not done: keep calling stepTick()");
      return final;
    },
    get playerSide() {
      return playerSide;
    },
    queueAction(moveKey) {
      if (player) player.queued = moveKey;
    },
    setMoveIntent(intent) {
      if (player) player.moveIntent = intent;
    },
    setGuard(up) {
      if (player) player.guardUp = up;
    },
    bumpGetUp() {
      if (player && state.phase === "down") bumpGetUp(state, state.fighters[player.side]);
    }
  };
  return session;
}
function simulateFight(red, blue, rules, seed) {
  const session = createFightSession(red, blue, rules, seed);
  while (!session.done) session.stepTick();
  return session.result();
}
function tickStep(state, aiRed, aiBlue, resolveRng, player) {
  state.tick++;
  if (player && state.phase === "down") player.queued = null;
  if (state.phase === "down") {
    const downFighter = state.fighters.red.down !== null ? state.fighters.red : state.fighters.blue;
    const stander = state.fighters[other(downFighter.side)];
    tickRecovery(state, stander);
    if (!(player && downFighter.side === player.side) && state.tick > downFighter.down.sinceTick && (state.tick - downFighter.down.sinceTick) % AI_GETUP_EFFORT_EVERY === 0) {
      bumpGetUp(state, downFighter);
    }
    tickDown(state, downFighter, resolveRng);
    return;
  }
  if (state.phase === "over") return;
  if (state.phase === "clinch") {
    tickClinch(state, aiRed, aiBlue, resolveRng, player);
    return;
  }
  if (state.phase === "ground") {
    tickGround(state, aiRed, aiBlue, resolveRng, player);
    return;
  }
  if (player && player.guardUp) {
    const pf = state.fighters[player.side];
    pf.guardUp = true;
    pf.guardUntilTick = state.tick + 12;
  }
  const firstSide = (state.tick + state.round) % 2 === 0 ? "red" : "blue";
  const secondSide = other(firstSide);
  tickAction(state, state.fighters[firstSide], resolveRng);
  if (state.phase === "over") return;
  tickAction(state, state.fighters[secondSide], resolveRng);
  if (state.phase === "over") return;
  maybeDecide(state, state.fighters[firstSide], firstSide === "red" ? aiRed : aiBlue, player);
  maybeDecide(state, state.fighters[secondSide], secondSide === "red" ? aiRed : aiBlue, player);
  if (player && player.moveIntent !== null) {
    const pf = state.fighters[player.side];
    if (pf.down === null && state.tick > pf.hitStunUntilTick) pf.intent = player.moveIntent;
  }
  moveFighter(state, state.fighters[firstSide]);
  moveFighter(state, state.fighters[secondSide]);
  tickRecovery(state, state.fighters.red);
  tickRecovery(state, state.fighters.blue);
}
function maybeDecide(state, f, aiRng, player) {
  if (f.action !== null) return;
  if (f.down !== null) return;
  if (state.tick <= f.hitStunUntilTick) return;
  if (state.tick < f.nextDecisionTick) return;
  if (player && f.side === player.side && player.queued !== null) {
    const move = MOVES[player.queued];
    const legal = move !== void 0 && availableMoves(state.rules.discipline).includes(move);
    player.queued = null;
    if (legal) {
      const dist = distOf(state);
      startStrike(state, f, move);
      if (f.action !== null && dist > strikeRangeM(f, move)) f.intent = "advance";
      f.nextDecisionTick = state.tick + Math.max(4, Math.round(f.derived.reactionFrames));
      return;
    }
  }
  aiDecide(state, f, aiRng);
}
function moveFighter(state, f) {
  if (f.down !== null || state.tick <= f.hitStunUntilTick) return;
  if (f.action !== null && f.action.phase !== "startup") return;
  if (f.intent === "hold" || f.intent === null) return;
  const opp = state.fighters[other(f.side)];
  const bearing = bearingOf(state);
  const s = f.side === "red" ? 1 : -1;
  const speed = MOVE_SPEED_BASE_MPS * f.derived.moveSpeedMult * (1 - 0.25 * (f.legDamage / 100)) / TICKS_PER_SEC;
  let vx = 0;
  let vz = 0;
  const blendDiag = (fx, fz, side, mag) => {
    const lm = speed * 0.75 * f.mods.lateralSpeedMult;
    const sx = -bearing.z * s * side * lm;
    const sz = bearing.x * s * side * lm;
    const len = Math.hypot(fx + sx, fz + sz) || 1;
    return { x: (fx + sx) * (mag / len), z: (fz + sz) * (mag / len) };
  };
  const diagSide = f.intent === "advanceL" || f.intent === "retreatL" ? 1 : f.intent === "advanceR" || f.intent === "retreatR" ? -1 : 0;
  if (f.intent === "advance" || f.intent === "advanceL" || f.intent === "advanceR") {
    const m = speed * f.mods.forwardSpeedMult * (f.guardUp ? 0.5 : 1);
    const fx = bearing.x * s * m;
    const fz = bearing.z * s * m;
    if (diagSide !== 0) {
      const b = blendDiag(fx, fz, diagSide, m);
      vx = b.x;
      vz = b.z;
    } else {
      vx = fx;
      vz = fz;
    }
  } else if (f.intent === "retreat" || f.intent === "retreatL" || f.intent === "retreatR") {
    const m = speed * 0.85 * f.mods.lateralSpeedMult;
    const fx = -bearing.x * s * m;
    const fz = -bearing.z * s * m;
    if (diagSide !== 0) {
      const b = blendDiag(fx, fz, diagSide, m);
      vx = b.x;
      vz = b.z;
    } else {
      vx = fx;
      vz = fz;
    }
  } else {
    const m = speed * 0.75 * f.mods.lateralSpeedMult;
    const dirS = f.intent === "strafeL" ? 1 : -1;
    vx = -bearing.z * s * dirS * m;
    vz = bearing.x * s * dirS * m;
  }
  const clamped = clampRing2D(f.ringX + vx, f.ringZ + vz);
  let nx = clamped.x;
  let nz = clamped.z;
  const dx = nx - opp.ringX;
  const dz = nz - opp.ringZ;
  const dOpp = Math.hypot(dx, dz);
  if (dOpp < MIN_SEPARATION_M && dOpp > 0) {
    const sep = clampRing2D(opp.ringX + dx / dOpp * MIN_SEPARATION_M, opp.ringZ + dz / dOpp * MIN_SEPARATION_M);
    nx = sep.x;
    nz = sep.z;
  }
  f.ringX = nx;
  f.ringZ = nz;
}
function scoreRound(state, judgeBias, judgesRng) {
  const red = statsOf(state, state.fighters.red);
  const blue = statsOf(state, state.fighters.blue);
  const out = [];
  for (let j = 0; j < 3; j++) {
    const roundNoise = (judgesRng.float() - 0.5) * 2 * state.rules.judgeNoise * JUDGE_ROUND_NOISE_SHARE;
    const skew = judgeBias[j] + roundNoise;
    const rScore = red.damage * (1 + skew);
    const bScore = blue.damage * (1 - skew);
    let redPts = 10;
    let bluePts = 10;
    if (rScore > bScore) bluePts = 9;
    else if (bScore > rScore) redPts = 9;
    bluePts -= red.knockdowns;
    redPts -= blue.knockdowns;
    out.push({ red: Math.max(7, redPts), blue: Math.max(7, bluePts) });
  }
  return out;
}

// ../../home/z/my-project/workspace/sim/src/roster.ts
function entry(id, name, discipline, stats, style, reachScale, quirks) {
  return { id, name, discipline, stats, style, reachScale, ratings: ratingsFromStats(stats, { reachScale }), quirks };
}
var ROSTER = {
  // M7-c: profiles preserve each fighter's identity while keeping the
  // matrix in band. The heavyweight freezes as a PRESSURE swarmer: the
  // current 1D engine prices patient bombers out of every fast matchup
  // (traced: he jab-spars from denial range, then dies on the stun chain
  // while out-landing). His low gas tank is the counterweight the fast
  // styles exploit late. Known structural limit (Report 09): in one
  // dimension, forward drive outruns retreat and glass cannons cannot
  // escape trades with 96 power — the ring-cut/lateral slice is the real
  // fix and lands post-M7.
  blue_lightning: entry(
    "blue_lightning",
    "Blue Lightning",
    "boxing",
    { power: 74, speed: 88, chin: 82, stamina: 82, footwork: 90, guard: 78 },
    "Pressure",
    1,
    { memory: 0.5, scoreAware: 1.2 }
  ),
  veteran: entry(
    "veteran",
    "Veteran Boxer",
    "boxing",
    { power: 84, speed: 80, chin: 84, stamina: 80, footwork: 80, guard: 84 },
    "Counter",
    1,
    { memory: 1.2, scoreAware: 1.1 }
  ),
  heavyweight: entry(
    "heavyweight",
    "Heavyweight Powerhouse",
    "boxing",
    { power: 96, speed: 78, chin: 90, stamina: 72, footwork: 72, guard: 80 },
    "Pressure",
    1.05
  ),
  braided: entry(
    "braided",
    "Braided Lean-Out",
    "boxing",
    { power: 78, speed: 84, chin: 82, stamina: 86, footwork: 88, guard: 74 },
    "Outbox",
    1,
    { memory: 0.8 }
  ),
  brazilian: entry(
    "brazilian",
    "Brazilian MMA Fighter",
    "mma",
    { power: 90, speed: 88, chin: 82, stamina: 84, footwork: 86, guard: 78 },
    "Pressure",
    1.15,
    { memory: 0.9, scoreAware: 0.8 }
  ),
  striker: entry(
    "striker",
    "MMA Striker",
    "mma",
    { power: 88, speed: 88, chin: 78, stamina: 82, footwork: 88, guard: 76 },
    "Outbox",
    1.2,
    { memory: 0.6, scoreAware: 0.6 }
  ),
  wrestler: entry(
    "wrestler",
    "MMA Wrestler",
    "mma",
    { power: 94, speed: 76, chin: 86, stamina: 88, footwork: 74, guard: 82 },
    "Grappler",
    0.95,
    { memory: 0.4 }
  ),
  bjj: entry(
    "bjj",
    "Tattooed BJJ Specialist",
    "mma",
    { power: 90, speed: 80, chin: 80, stamina: 86, footwork: 78, guard: 80 },
    "Grappler",
    0.9,
    { memory: 0.9, scoreAware: 0.4 }
  )
};

// ../../home/z/my-project/workspace/sim/src/adapt.ts
function sideOf(side) {
  return side === "red" ? "player" : "opponent";
}
function viewFighterOf(f, state) {
  return {
    health: Math.max(0, f.health),
    maxHealth: 100,
    stamina: f.stamina,
    maxStamina: f.staminaPool,
    // v0 has no depleting guard pool (blocking drains stamina instead); the
    // meter is full and isGuarding carries the binary state. Integration
    // slice can deepen this if the HUD wants a draining guard bar.
    guard: 100,
    maxGuard: 100,
    stunMeter: f.stunMeter,
    isStunned: state.tick <= f.hitStunUntilTick,
    isGuarding: f.guardUp,
    isBodyTarget: false,
    // v0: no body-target toggle yet
    isClinching: false,
    // v0: no clinch yet
    guardBroken: false,
    knockdowns: f.knockdownsTotal,
    comboCount: 0,
    lastActionLabel: f.action?.moveKey ?? ""
  };
}
function viewOf(state) {
  const downFighter = state.fighters.red.down !== null ? state.fighters.red : state.fighters.blue.down !== null ? state.fighters.blue : null;
  let getUpProgress = 0;
  if (downFighter !== null) {
    const span = Math.max(1, downFighter.down.getUpReadyTick - downFighter.down.sinceTick);
    getUpProgress = Math.max(0, Math.min(100, (state.tick - downFighter.down.sinceTick) / span * 100));
  }
  let bannerText = null;
  for (const ev of state.events) {
    if (ev.tick !== state.tick) continue;
    if (ev.type === "roundStart") bannerText = `Round ${state.round}`;
    else if (ev.type === "knockdown") bannerText = "Down!";
    else if (ev.type === "ko") bannerText = "KO!";
    else if (ev.type === "tko") bannerText = "TKO";
    else if (ev.type === "submission") bannerText = "SUBMITTED";
  }
  return {
    phase: state.phase === "over" ? "finished" : downFighter !== null ? "knockdown" : "fighting",
    round: state.round,
    totalRounds: state.rules.rounds,
    clockSeconds: Math.max(0, (state.tickRoundEnd - state.tick) / TICKS_PER_SEC),
    knockdownCount: state.fighters.red.knockdownsTotal + state.fighters.blue.knockdownsTotal,
    knockdownTarget: downFighter !== null ? sideOf(downFighter.side) : null,
    getUpProgress,
    player: viewFighterOf(state.fighters.red, state),
    opponent: viewFighterOf(state.fighters.blue, state),
    bannerText
  };
}
function effectsAt(state) {
  const out = [];
  for (const ev of state.events) {
    if (ev.tick !== state.tick) continue;
    const mapped = mapEvent(ev);
    if (mapped !== null) out.push(mapped);
  }
  return out;
}
function mapEvent(ev) {
  const actor = sideOf(ev.actor);
  switch (ev.type) {
    case "strike":
      return {
        kind: "strike",
        actor,
        target: sideOf(ev.target),
        move: ev.move,
        zone: ev.zone,
        dmg: ev.dmg ?? 0,
        stun: ev.stun ?? 0,
        counter: ev.counter === true
      };
    case "block":
      return {
        kind: "block",
        actor,
        target: sideOf(ev.target),
        move: ev.move,
        zone: ev.zone,
        dmg: ev.dmg ?? 0,
        counter: ev.counter === true
      };
    case "parry":
      return { kind: "parry", actor, target: sideOf(ev.target), move: ev.move };
    case "miss":
      return { kind: "miss", actor, target: sideOf(ev.target), move: ev.move };
    case "knockdown":
      return { kind: "knockdown", actor, target: sideOf(ev.target) };
    case "getUp":
      return { kind: "getUp", actor };
    case "ko":
    case "tko":
      return { kind: "finish", winner: sideOf(ev.actor), method: ev.type.toUpperCase() };
    case "decision":
      return null;
    // final result flows through fightResultOf
    case "roundStart":
      return { kind: "roundStart", round: ev.round };
    case "roundEnd":
      return { kind: "roundEnd", round: ev.round };
    default:
      return null;
  }
}
var METHOD_MAP = {
  KO: "KO",
  TKO: "TKO",
  SUB: "Submission",
  UD: "Unanimous Decision",
  SD: "Split Decision",
  MD: "Split Decision",
  // v2 has no "Majority" name; nearest presenter value
  DRAW: "Draw"
};
function statsForSide(result, side, events) {
  let thrown = 0;
  let landed = 0;
  let blocked = 0;
  let damage = 0;
  let knockdowns = 0;
  for (const rs of result.roundSummaries) {
    const s = side === "red" ? rs.red : rs.blue;
    thrown += s.thrown;
    landed += s.landed;
    blocked += s.blocked;
    damage += s.damage;
    knockdowns += s.knockdowns;
  }
  let jabLanded = 0;
  let bodyLanded = 0;
  let countersLanded = 0;
  for (const ev of events) {
    if (ev.type !== "strike" || ev.actor !== side) continue;
    if (ev.move === "jab") jabLanded++;
    if (ev.zone === "body") bodyLanded++;
    if (ev.counter === true) countersLanded++;
  }
  return {
    thrown,
    landed,
    powerLanded: landed - jabLanded,
    bodyLanded,
    countersLanded,
    knockdownsScored: knockdowns,
    totalDamageDealt: Math.round(damage * 10) / 10,
    blockedHits: blocked
  };
}
function fightResultOf(result, playerSide = "red") {
  const oppSide = playerSide === "red" ? "blue" : "red";
  const winner = result.winner === "draw" ? "draw" : result.winner === playerSide ? "player" : "opponent";
  const judgeRed = [0, 0, 0];
  const judgeBlue = [0, 0, 0];
  const roundHistory = [];
  for (let i = 0; i < result.roundSummaries.length; i++) {
    const rs = result.roundSummaries[i];
    if (rs.cards.length === 0) continue;
    for (let j = 0; j < rs.cards.length; j++) {
      judgeRed[j] += rs.cards[j].red;
      judgeBlue[j] += rs.cards[j].blue;
    }
    let playerWon = 0;
    let oppWon = 0;
    for (const c of rs.cards) {
      const p = playerSide === "red" ? c.red : c.blue;
      const o = playerSide === "red" ? c.blue : c.red;
      if (p > o) playerWon++;
      else if (o > p) oppWon++;
    }
    roundHistory.push({
      round: rs.round,
      playerPoints: playerWon >= 2 ? 10 : 9,
      opponentPoints: oppWon >= 2 ? 10 : 9,
      playerThrown: playerSide === "red" ? rs.red.thrown : rs.blue.thrown,
      opponentThrown: playerSide === "red" ? rs.blue.thrown : rs.red.thrown,
      playerLanded: playerSide === "red" ? rs.red.landed : rs.blue.landed,
      opponentLanded: playerSide === "red" ? rs.blue.landed : rs.red.landed,
      playerDamageDealt: Math.round((playerSide === "red" ? rs.red.damage : rs.blue.damage) * 10) / 10,
      opponentDamageDealt: Math.round((playerSide === "red" ? rs.blue.damage : rs.red.damage) * 10) / 10,
      playerKnockdowns: playerSide === "red" ? rs.red.knockdowns : rs.blue.knockdowns,
      opponentKnockdowns: playerSide === "red" ? rs.blue.knockdowns : rs.red.knockdowns,
      // A round with no cards never reached the bell (KO/TKO mid-round).
      endedEarly: rs.cards.length === 0
    });
  }
  let lastRoundStartSec = 0;
  for (const ev of result.events) {
    if (ev.type === "roundStart") lastRoundStartSec = ev.timeSec;
  }
  return {
    winner,
    method: METHOD_MAP[result.method],
    roundEnded: result.endRound,
    timeInRound: Math.max(0, result.endTimeSec - lastRoundStartSec),
    playerStats: statsForSide(result, playerSide, result.events),
    opponentStats: statsForSide(result, oppSide, result.events),
    scorecards: judgeRed.map((r, j) => [r, judgeBlue[j]]),
    roundHistory,
    injuries: {
      player: result.injuries.filter((i) => i.side === playerSide).map((i) => ({ kind: i.kind, weeksOut: i.weeksOut })),
      opponent: result.injuries.filter((i) => i.side !== playerSide).map((i) => ({ kind: i.kind, weeksOut: i.weeksOut }))
    }
  };
}

// ../../home/z/my-project/workspace/sim/src/career.ts
var LADDER = ["braided", "heavyweight", "blue_lightning", "veteran"];
var CHAMPION_ID = "veteran";
var TRAINING_POINTS_PER_FIGHT = 3;
var TRAIN_CAP_PER_STAT = 6;
var FIGHT_FRESHNESS_COST = 28;
var FRESHNESS_REGEN_PER_WEEK = 7;
var FRESHNESS_SOFT_LIMIT = 50;
var RETIRE_AGE = 40;
var ZERO = { power: 0, speed: 0, chin: 0, stamina: 0, footwork: 0, guard: 0 };
var DEFAULT_BASE = { power: 76, speed: 82, chin: 80, stamina: 82, footwork: 84, guard: 78 };
function cloneStats(s) {
  return { ...s };
}
function ageMods(age) {
  const m = cloneStats(ZERO);
  if (age > 30) m.speed = -Math.min(8, age - 30);
  if (age > 30) m.footwork = -Math.min(8, age - 30);
  if (age > 33) m.chin = -Math.min(6, age - 33);
  if (age > 36) m.power = -Math.min(5, age - 36);
  return m;
}
function freshnessMods(freshness) {
  const m = cloneStats(ZERO);
  if (freshness < FRESHNESS_SOFT_LIMIT) {
    m.stamina = -Math.min(4, Math.floor((FRESHNESS_SOFT_LIMIT - freshness) / 10));
  }
  return m;
}
function injuryMods(injuries) {
  const m = cloneStats(ZERO);
  for (const inj of injuries) {
    if (inj.weeksLeft <= 0) continue;
    if (inj.kind === "cut") m.chin = Math.max(m.chin, 0) - Math.min(4, inj.weeksLeft);
    if (inj.kind === "hand") m.power = Math.max(m.power, 0) - Math.min(5, inj.weeksLeft * 2);
    if (inj.kind === "leg") m.footwork = Math.max(m.footwork, 0) - Math.min(6, inj.weeksLeft * 2);
  }
  return m;
}
function combine(...parts) {
  const out = cloneStats(ZERO);
  for (const p of parts) {
    for (const k of Object.keys(out)) out[k] += p[k];
  }
  return out;
}
function createCareer(seed, name = "The Prospect", base = DEFAULT_BASE, reachScale = 1) {
  return {
    seed,
    name,
    base: cloneStats(base),
    reachScale,
    age: 24,
    week: 1,
    record: { win: 0, loss: 0, draw: 0, ko: 0 },
    ladderIndex: 0,
    isChampion: false,
    titleDefenses: 0,
    freshness: 100,
    injuries: [],
    pendingTrainingPts: 0,
    trainingMods: cloneStats(ZERO),
    fights: 0,
    nextFightWeek: 8,
    history: [],
    retired: false
  };
}
function nextOpponent(state) {
  if (state.retired) throw new Error("career retired");
  if (state.isChampion) {
    const idx = LADDER.length - 1 - state.titleDefenses % (LADDER.length - 1);
    const entry3 = ROSTER[LADDER[idx]];
    const ramp = Math.min(6, state.titleDefenses);
    const mods = cloneStats(ZERO);
    for (const k of Object.keys(mods)) mods[k] = ramp;
    return { entry: entry3, mods, isTitleShot: false, isDefense: true, weeksAway: state.nextFightWeek - state.week };
  }
  const entry2 = ROSTER[LADDER[state.ladderIndex]];
  return {
    entry: entry2,
    mods: cloneStats(ZERO),
    isTitleShot: state.ladderIndex === LADDER.length - 1,
    isDefense: false,
    weeksAway: state.nextFightWeek - state.week
  };
}
function playerEffectiveStats(state) {
  return applyModifiers(
    state.base,
    combine(state.trainingMods, ageMods(state.age), freshnessMods(state.freshness), injuryMods(state.injuries))
  );
}
function playerRatings(state) {
  return ratingsFromStats(playerEffectiveStats(state), { reachScale: state.reachScale });
}
function opponentRatings(opp) {
  return ratingsFromStats(applyModifiers(opp.entry.stats, opp.mods), { reachScale: opp.entry.reachScale });
}
function trainPlayer(state, stat, points) {
  const spend = Math.max(0, Math.min(state.pendingTrainingPts, Math.round(points)));
  if (spend === 0) return state;
  const room = TRAIN_CAP_PER_STAT - state.trainingMods[stat];
  const applied = Math.min(spend, room);
  const next = { ...state, trainingMods: cloneStats(state.trainingMods), pendingTrainingPts: state.pendingTrainingPts - applied };
  next.trainingMods[stat] += applied;
  return next;
}
function advanceWeeks(state, weeks) {
  let s = { ...state, injuries: state.injuries.map((i) => ({ ...i })) };
  for (let w = 0; w < weeks; w++) {
    s.week += 1;
    s.injuries = s.injuries.map((i) => ({ ...i, weeksLeft: i.weeksLeft - 1 })).filter((i) => i.weeksLeft > 0);
    s.freshness = Math.min(100, s.freshness + FRESHNESS_REGEN_PER_WEEK);
    if (s.week % 52 === 0) s.age += 1;
  }
  if (s.age >= RETIRE_AGE) s.retired = true;
  return s;
}
function fightSeed(state) {
  return (state.seed ^ (state.fights + 1) * 2654435761) >>> 0 || 1;
}
function careerRules(state) {
  const isTitle = state.isChampion || nextOpponent(state).isTitleShot;
  return { ...DEFAULT_RULES_BOXING, rounds: isTitle ? 5 : 3 };
}
function runCareerFight(state) {
  const opp = nextOpponent(state);
  const playerSide = "red";
  const seed = fightSeed(state);
  const result = simulateFight(
    { name: state.name, ratings: playerRatings(state), style: "Pressure" },
    { name: opp.entry.name, ratings: opponentRatings(opp), style: opp.entry.style },
    careerRules(state),
    seed
  );
  return finishCareerFight(state, result, playerSide, opp, seed);
}
function finishCareerFight(state, result, playerSide, opp, seed) {
  const adapted = fightResultOf(result, playerSide);
  const won = adapted.winner === "player";
  const drew = adapted.winner === "draw";
  const koWin = won && ["KO", "TKO"].includes(adapted.method);
  const newInjuries = adapted.injuries.player.map((i) => ({
    kind: i.kind,
    weeksLeft: i.weeksOut
  }));
  let s = {
    ...state,
    record: {
      win: state.record.win + (won ? 1 : 0),
      loss: state.record.loss + (!won && !drew ? 1 : 0),
      draw: state.record.draw + (drew ? 1 : 0),
      ko: state.record.ko + (koWin ? 1 : 0)
    },
    freshness: Math.max(0, state.freshness - FIGHT_FRESHNESS_COST),
    injuries: [...state.injuries, ...newInjuries],
    fights: state.fights + 1,
    pendingTrainingPts: state.pendingTrainingPts + TRAINING_POINTS_PER_FIGHT,
    history: [
      ...state.history,
      {
        week: state.week,
        age: state.age,
        opponentId: opp.entry.id,
        won,
        method: adapted.method,
        titleShot: opp.isTitleShot,
        titleDefense: opp.isDefense
      }
    ]
  };
  const weeksOut = Math.max(0, ...newInjuries.map((i) => i.weeksOut));
  const gap = 8 + weeksOut;
  s.nextFightWeek = s.week + gap;
  if (won) {
    if (opp.isTitleShot) {
      s.isChampion = true;
      s.ladderIndex = LADDER.length - 1;
    } else if (opp.isDefense) {
      s.titleDefenses += 1;
    } else {
      s.ladderIndex = Math.min(LADDER.length - 1, s.ladderIndex + 1);
    }
  }
  void seed;
  return { result, adapted, playerSide, state: s, newInjuries };
}
function recoverToNextFight(state) {
  return advanceWeeks(state, Math.max(0, state.nextFightWeek - state.week));
}
export {
  CHAMPION_ID,
  DEFAULT_RULES_BOXING,
  DEFAULT_RULES_MMA,
  DEFAULT_STYLE,
  FIGHT_FRESHNESS_COST,
  FRESHNESS_REGEN_PER_WEEK,
  GAMEPLAN_MODS,
  LADDER,
  RETIRE_AGE,
  ROSTER,
  STYLE_BEHAVIOR,
  TRAINING_POINTS_PER_FIGHT,
  TRAIN_CAP_PER_STAT,
  advanceWeeks,
  ageMods,
  applyModifiers,
  availableMoves,
  careerRules,
  createCareer,
  createFightSession,
  deriveFighter,
  effectsAt,
  fightResultOf,
  fightSeed,
  finishCareerFight,
  freshnessMods,
  injuryMods,
  nextOpponent,
  opponentRatings,
  overallRating,
  playerEffectiveStats,
  playerRatings,
  ratingsFromStats,
  recoverToNextFight,
  runCareerFight,
  simulateFight,
  styleLegalFor,
  trainPlayer,
  viewOf
};
