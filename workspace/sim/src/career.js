import { applyModifiers, ratingsFromStats } from './ratings.js';
import { DEFAULT_RULES_BOXING } from './state.js';
import { simulateFight } from './fight.js';
import { ROSTER, entry } from './roster.js';
import { fightResultOf } from './adapt.js';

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

// public surface (recovered from the bundle)
export {
  LADDER,
  CHAMPION_ID,
  TRAINING_POINTS_PER_FIGHT,
  TRAIN_CAP_PER_STAT,
  FIGHT_FRESHNESS_COST,
  FRESHNESS_REGEN_PER_WEEK,
  FRESHNESS_SOFT_LIMIT,
  RETIRE_AGE,
  ZERO,
  DEFAULT_BASE,
  cloneStats,
  ageMods,
  freshnessMods,
  injuryMods,
  combine,
  createCareer,
  nextOpponent,
  playerEffectiveStats,
  playerRatings,
  opponentRatings,
  trainPlayer,
  advanceWeeks,
  fightSeed,
  careerRules,
  runCareerFight,
  finishCareerFight,
  recoverToNextFight,
};
