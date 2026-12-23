import { STYLE_BEHAVIOR } from './gameplans.js';
import { clamp01, distOf, other } from './state.js';
import { MOVES, availableMoves, strikeRangeM } from './actions.js';
import { startStrike } from './resolve.js';
import { CLINCH_RANGE_M, tryClinchEntry } from './grapple.js';

var OPENING_BOXING_AGGRESSION_MULT = 0.5;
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
  // Ease into boxing's opening minute; later rounds and MMA retain their normal pace.
  if (state.rules.discipline === "boxing" && state.round === 1 && t < state.tickRoundEnd / 3) {
    gate *= OPENING_BOXING_AGGRESSION_MULT;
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

// public surface (recovered from the bundle)
export {
  BASE_MOVE_WEIGHTS,
  aiDecide,
  clampC,
  cadence,
  pickMove,
};
