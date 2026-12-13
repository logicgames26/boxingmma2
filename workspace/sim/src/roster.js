import { ratingsFromStats } from './ratings.js';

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

// public surface (recovered from the bundle)
export {
  entry,
  ROSTER,
};
