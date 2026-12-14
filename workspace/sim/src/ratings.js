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

// public surface (recovered from the bundle)
export {
  RATING_MIN,
  RATING_MAX,
  REFERENCE_REACH_CM,
  REACH_FACTOR_MIN,
  REACH_FACTOR_MAX,
  CURVE,
  curve,
  clampRating,
  RATING_REF,
  CURVE_SQUASH,
  squash,
  FATIGUE_FLOORS,
  fatigueFactor,
  derivedStrength,
  ratingsFromStats,
  approxReachCm,
  STAMINA,
  REF_REACTION_FRAMES,
  DEFENSE_WINDOWS,
  deriveFighter,
  clamp,
  applyModifiers,
  overallRating,
};
