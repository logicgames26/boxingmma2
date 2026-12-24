// Fight Engine v2 — module entry point.
//
// Rebuilt from the browser bundle (vendor/sim/sim.js) that the M6 cutover shipped, because
// the TypeScript originals lived only in the cloud sandbox and were never exported. This
// file exposes the same public surface the bundle had, so `import * as SIM from
// './index.js'` behaves as `/vendor/sim/sim.js` did.
//
// The sources are plain JS, not TypeScript: the bundle was already stripped of types. If you
// restore the .ts originals later, replace these files rather than editing them — they are a
// faithful extraction, not a rewrite.
//
// SURFACE is the bundle's own export list. test/surface.test.mjs fails if any name goes
// missing, which is what catches a broken import while splitting modules apart.

import * as ratings from './src/ratings.js';
import * as gameplans from './src/gameplans.js';
import * as state from './src/state.js';
import * as actions from './src/actions.js';
import * as resolve from './src/resolve.js';
import * as grapple from './src/grapple.js';
import * as ai from './src/ai.js';
import * as rng from './src/rng.js';
import * as fight from './src/fight.js';
import * as roster from './src/roster.js';
import * as adapt from './src/adapt.js';
import * as career from './src/career.js';

export * from './src/ratings.js';
export * from './src/gameplans.js';
export * from './src/state.js';
export * from './src/actions.js';
export * from './src/resolve.js';
export * from './src/grapple.js';
export * from './src/ai.js';
export * from './src/rng.js';
export * from './src/fight.js';
export * from './src/roster.js';
export * from './src/adapt.js';
export * from './src/career.js';

export const MODULES = { ratings, gameplans, state, actions, resolve, grapple, ai, rng, fight, roster, adapt, career };

// Public API, as the bundle exported it (pinned by test/surface.test.mjs):
export const SURFACE = [
  "CHAMPION_ID",
  "DEFAULT_RULES_BOXING",
  "DEFAULT_RULES_MMA",
  "DEFAULT_STYLE",
  "FIGHT_FRESHNESS_COST",
  "FRESHNESS_REGEN_PER_WEEK",
  "GAMEPLAN_MODS",
  "LADDER",
  "RETIRE_AGE",
  "ROSTER",
  "STYLE_BEHAVIOR",
  "TRAINING_POINTS_PER_FIGHT",
  "TRAIN_CAP_PER_STAT",
  "advanceWeeks",
  "ageMods",
  "applyModifiers",
  "availableMoves",
  "careerRules",
  "createCareer",
  "createFightSession",
  "deriveFighter",
  "effectsAt",
  "fightResultOf",
  "fightSeed",
  "finishCareerFight",
  "freshnessMods",
  "injuryMods",
  "nextOpponent",
  "opponentRatings",
  "overallRating",
  "playerEffectiveStats",
  "playerRatings",
  "ratingsFromStats",
  "recoverToNextFight",
  "runCareerFight",
  "simulateFight",
  "styleLegalFor",
  "trainPlayer",
  "viewOf"
];
