import { deriveFighter } from './ratings.js';
import { MIN_SEPARATION_M, MOVE_SPEED_BASE_MPS, TICKS_PER_SEC, applyRoundRecovery, bearingOf, clamp01, clampRing2D, clearGrappleState, createState, distOf, newRoundStats, other, pushEvent, tickRecovery } from './state.js';
import { MOVES, availableMoves, strikeRangeM } from './actions.js';
import { attemptGetUp, bumpGetUp, startStrike, statsOf, tickAction, tickDown } from './resolve.js';
import { tickClinch, tickGround } from './grapple.js';
import { aiDecide } from './ai.js';
import { makeRng } from './rng.js';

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
var JUDGE_BIAS = 0.04;
var JUDGE_ROUND_NOISE = 0.05;
var JUDGE_EVEN_BAND = 0.02;
// Legacy bundle export; rules.judgeNoise remains accepted but no longer scales scoring.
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
  // Three bias draws per fight, in the same judge RNG order as the bundle.
  const judgeBias = [0, 1, 2].map(() => (judgesRng.float() - 0.5) * 2 * JUDGE_BIAS);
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
      if (round > 1) applyRoundRecovery(f, state);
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
    // A failed bell get-up can finish the fight; do not advance or prepare a new round.
    if (state.phase === "over") return;
    cards.push(scoreRound(state, judgeBias, judgesRng));
    pushEvent(state, { type: "roundEnd", actor: "red", note: `round ${round} scored` });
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
  const totalLanded = red.landed + blue.landed;
  const margin = totalLanded ? (red.landed - blue.landed) / totalLanded : 0;
  const out = [];
  for (let j = 0; j < 3; j++) {
    const roundNoise = (judgesRng.float() - 0.5) * 2 * JUDGE_ROUND_NOISE;
    const seen = margin + judgeBias[j] + roundNoise;
    let redPts = 10;
    let bluePts = 10;
    if (seen > JUDGE_EVEN_BAND) bluePts = 9;
    else if (seen < -JUDGE_EVEN_BAND) redPts = 9;
    bluePts -= red.knockdowns;
    redPts -= blue.knockdowns;
    out.push({ red: Math.max(7, redPts), blue: Math.max(7, bluePts) });
  }
  return out;
}

// public surface (recovered from the bundle)
export {
  deriveInjuries,
  JUDGE_BIAS,
  JUDGE_ROUND_NOISE,
  JUDGE_EVEN_BAND,
  JUDGE_ROUND_NOISE_SHARE,
  AI_GETUP_EFFORT_EVERY,
  createFightSession,
  simulateFight,
  tickStep,
  maybeDecide,
  moveFighter,
  scoreRound,
};
