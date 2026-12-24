import { deriveFighter } from './ratings.js';
import { TICKS_PER_SEC, bearingOf, clamp01, clamp2, clampRing2D, distOf, finishFight, newRoundStats, other, pushEvent } from './state.js';
import { MOVES, ZONE_DMG, ZONE_STUN, moveTicks, strikeRangeM } from './actions.js';
// groundDamageMult lives in grapple.js. It was a bundle-level hoisted function, so the
// extraction had no import to follow — this is the one cross-module call the split broke.
import { groundDamageMult } from './grapple.js';

var STUN_BASE = 14;
var COUNTER_MULT = 1.24;
var DAMAGE_SCALE = 0.5;
var GUARD_DRAIN_SHARE = 0.4;
var KNOCKDOWN_THRESHOLD = 100;
var FLASH_KD_BASE = 0.12;
var FLASH_KD_MAX_HEALTH = 85;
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
  if (move.zone === "head" && move.key !== "jab" && state.phase !== "over" && def.health < FLASH_KD_MAX_HEALTH) {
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

// public surface (recovered from the bundle)
export {
  STUN_BASE,
  COUNTER_MULT,
  DAMAGE_SCALE,
  GUARD_DRAIN_SHARE,
  KNOCKDOWN_THRESHOLD,
  FLASH_KD_BASE,
  FLASH_KD_STUN_REF,
  GETUP_BASE_TICKS,
  GETUP_EFFORT_TICKS,
  GETUP_MIN_SPAN_TICKS,
  GETUP_RETRY_TICKS,
  STUN_AFTER_GETUP,
  STAMINA_AFTER_GETUP,
  PUSH_BASE_M,
  LUNGE_M,
  WHIFF_REFUND_SHARE,
  PARRY_STAGGER_MULT,
  PARRY_STAMINA_REFUND,
  HIT_STUN_MAX_TICKS,
  statsOf,
  freshDerived,
  getUpChance,
  recordTape,
  startStrike,
  tickAction,
  resolveStrike,
  triggerKnockdown,
  attemptGetUp,
  bumpGetUp,
  tickDown,
};
