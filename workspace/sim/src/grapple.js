import { STYLE_BEHAVIOR } from './gameplans.js';
import { MIN_SEPARATION_M, STUN_DECAY_PER_SEC, TICKS_PER_SEC, bearingOf, clamp2, clampRing2D, finishFight, other, pushEvent } from './state.js';
import { MOVES } from './actions.js';
import { startStrike, tickAction } from './resolve.js';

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

// public surface (recovered from the bundle)
export {
  CLINCH_RANGE_M,
  CLINCH_STALL_TICKS,
  GROUND_STALL_TICKS,
  TRIP_BASE,
  GROUND_DMG_MULT,
  MOUNT_DMG_MULT,
  PASS_RATE_PER_SEC,
  SUB_BASE,
  TD_STUN,
  COST_TRIP,
  COST_BREAK,
  COST_GETUP,
  COST_REVERSAL,
  COST_SUB,
  SEPARATE_M,
  POSTURE_BOOST,
  POSTURE_BOOST_MOUNT,
  MOUNT_STRIKE_RIDE,
  POSTURE_COST,
  STRIKE_PASS_COST,
  BOTTOM_STRIKE_MULT,
  BOTTOM_SUB_MULT,
  PASS_DEFENSE_COST,
  BACK_DMG_MULT,
  BACK_SUB_BONUS,
  BACK_ESCAPE_MULT,
  BACK_SWEEP_MULT,
  GROUND_PUNCHES,
  stamFrac,
  pinToContact,
  separate,
  tryClinchEntry,
  clinchDecide,
  attemptTrip,
  attemptBreak,
  tickClinch,
  attemptGetUpGround,
  attemptSweep,
  attemptSubmission,
  groundDecide,
  landMount,
  landBack,
  tickGround,
  tickActionSafe,
  tickRecoveryGround,
  groundDamageMult,
};
