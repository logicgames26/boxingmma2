import { TICKS_PER_SEC } from './state.js';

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

// public surface (recovered from the bundle)
export {
  sideOf,
  viewFighterOf,
  viewOf,
  effectsAt,
  mapEvent,
  METHOD_MAP,
  statsForSide,
  fightResultOf,
};
