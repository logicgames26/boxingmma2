/**
 * sim2.js — M6 cutover bridge (D3 authority flip).
 *
 * The NEW Fight Engine v2 (workspace/sim/index.js — the modules recovered from the bundle;
 * vendor/sim/sim.js is kept only as the reference the engine test compares against)
 * takes over fight authority, wrapped in the OLD FightSim presenter contract
 * so main.js needs only an import swap:
 *   - update(dt, inp, null)   fixed-tick 60 Hz session stepping
 *   - sim.A / sim.B / fighters  per-frame fighter views (x/z/yaw/stance/hp/…)
 *   - sim.events               old event vocabulary (drainEvents untouched)
 *   - sim.outcome              old outcome shape (finishScreen untouched)
 *   - RULES / BASE_MOVE_STATS / GROUND / maxStamina re-exported from sim.js
 *
 * M10 (FEV2-2): the engine's clinch/ground phases are now MAPPED, not
 * ignored — queued strikes become the phase's strike, move intents act
 * (advance = trip/reversal, retreat = break/get-up), ground fighters present
 * through the old down/idle stances, and SUB finishes surface as the old
 * SUBMISSION outcome type.
 * Player control maps onto the M6 session API: queueAction (attacks),
 * setMoveIntent (movement), setGuard (block) — the sim AI still assists with
 * spacing/cadence (hybrid control).
 */
import * as SIM from '/workspace/sim/index.js';
import { BASE_MOVE_STATS, RULES, GROUND, maxStamina } from './sim.js';

export { BASE_MOVE_STATS, RULES, GROUND, maxStamina };

const TICK = 1 / 60; // the engine is a fixed 60 Hz simulation
const RING_HALF_M = 3.55; // workspace/sim state.ts — world-scale reference

/** Game move ids (keyToMove) -> engine move keys. null = no v0 equivalent. */
const OLD_TO_NEW = {
  jab: 'jab',
  cross: 'cross',
  hook: 'leadHook',
  uppercut: 'leadUppercut',
  bodyJab: 'hookBody',
  bodyHook: 'hookBody',
  roundhouse: 'headKick',
  flyingKick: 'headKick',
  elbow: 'leadElbow',
  knee: 'knee',
  legKick: 'legKick',
  throw: null,
};

/** Engine move keys -> old game ids (labels via BASE_MOVE_STATS). */
const NEW_TO_OLD = {
  jab: 'jab',
  cross: 'cross',
  leadHook: 'hook',
  rearHook: 'hook',
  leadUppercut: 'uppercut',
  rearUppercut: 'uppercut',
  hookBody: 'bodyHook',
  legKick: 'legKick',
  bodyKick: 'bodyJab',
  headKick: 'roundhouse',
  knee: 'knee',
  leadElbow: 'elbow',
  rearElbow: 'elbow',
};

/**
 * M7-c: the roster identity is the ENGINE's frozen table (vendor bundle,
 * src/roster.ts) — stats, style and reachScale per fighter id. The old
 * speed/power-multiplier shim below only serves unknown ids.
 *
 * M15 difficulty, made HONEST (D9 revised): the old knob was a hidden
 * ±8-stat inflation on the CPU corner. Now it is two visible parts:
 *  - a SMALL stat delta (easy −5 / normal 0 / hard +4) — the five M15
 *    probes showed pure behavior scalars shape HOW the AI fights (walk-down,
 *    guard time, shot mix) but not AI-vs-AI outcomes; outcomes need ratings;
 *  - behavior scalars (FEV2-6): easy hangs back and mixes light, hard
 *    presses, covers and hunts heavy shots — the part a HUMAN feels.
 * No RNG, applied before session creation, so replays stay byte-identical
 * per (seed, difficulty).
 */
const CPU_HANDICAP = { easy: -5, normal: 0, hard: 4 };
const CPU_BEHAVIOR = {
  easy: { aggression: 0.8, defense: 0.9, risk: 0.8 },
  normal: {},
  hard: { aggression: 1.12, defense: 1.05, risk: 1.15 },
};

function rosterOf(def) {
  const entry = SIM.ROSTER && SIM.ROSTER[def.id];
  if (entry) {
    return { stats: { ...entry.stats }, style: entry.style, discipline: entry.discipline, reachScale: entry.reachScale, quirks: entry.quirks };
  }
  return statsOfDefShim(def);
}

/** Legacy fallback (unknown ids): multipliers -> stats, style by id. */
const STYLE_BY_ID = {
  blue_lightning: 'Pressure',
  veteran: 'Counter',
  heavyweight: 'Headhunter',
  braided: 'Outbox',
  brazilian: 'Pressure',
  striker: 'Outbox',
  wrestler: 'Grappler',
  bjj: 'Grappler',
};

function statsOfDefShim(def) {
  const cl = (v) => Math.max(40, Math.min(99, Math.round(v)));
  const isMMA = def.style === 'MMA';
  const stats = {
    power: cl(80 * def.power),
    speed: cl(80 * def.speed),
    chin: 80,
    stamina: 80,
    footwork: cl(80 * (0.75 + 0.25 * def.speed)),
    guard: 80,
  };
  return { stats, style: STYLE_BY_ID[def.id] ?? SIM.DEFAULT_STYLE, discipline: isMMA ? 'mma' : 'boxing', reachScale: def.reach ?? 1.0 };
}

function applyHandicap(stats, delta) {
  const cl = (v) => Math.max(40, Math.min(99, v + delta));
  for (const k of Object.keys(stats)) stats[k] = cl(stats[k]);
  return stats;
}

export class FightSim {
  constructor(opts = {}) {
    const {
      seed = 1234,
      fighters = null, // [{def, moves, isPlayer}] × 2 — player is index 0
      arenaRadius = 2.8,
      rounds = RULES.ROUNDS,
      roundTime = RULES.ROUND_TIME,
      difficulty = 'normal', // engine styles carry difficulty for now
      // M9 career: statsOverride[i] replaces the roster base (career player's
      // own body); fighterMods[i] are additive career modifiers (training,
      // age, freshness, injuries, champ camp ramp) composed by career_ui via
      // SIM.applyModifiers — ratings stay pure (FEV2-1 §3).
      statsOverride = null,
      fighterMods = null,
    } = opts;
    this.arenaRadius = arenaRadius;
    this.rounds = rounds;
    this.roundTime = roundTime;
    this.difficulty = difficulty;
    this.state = 'fighting'; // fighting | break | over (old vocabulary)
    this.round = 1;
    this.roundTimeLeft = roundTime;
    this.ground = null;
    this.clinch = null;
    this.slowMo = 0;
    this.outcome = null;
    this.clock = 0;
    this.events = [];

    if (!fighters || fighters.length < 2) throw new Error('FightSim: two fighters required');
    const [a, b] = fighters;
    const pa = rosterOf(a.def);
    const pb = rosterOf(b.def);
    const baseA = (statsOverride && statsOverride[0]) || pa.stats;
    const baseB = (statsOverride && statsOverride[1]) || pb.stats;
    const modsA = (fighterMods && fighterMods[0]) || {};
    const modsB = (fighterMods && fighterMods[1]) || {};
    const cpuDelta = CPU_HANDICAP[difficulty] ?? 0;
    if (!fighterMods) applyHandicap(pb.stats, cpuDelta); // D9: CPU corner carries the knob (career passes its own mods)
    const rules = pa.discipline === 'mma'
      ? { ...SIM.DEFAULT_RULES_MMA, rounds, roundSeconds: roundTime, threeKdRule: true }
      : { ...SIM.DEFAULT_RULES_BOXING, rounds, roundSeconds: roundTime, threeKdRule: true };
    this._scale = arenaRadius / RING_HALF_M;
    this._redIsPlayer = true; // player corner is always the red side
    this._session = SIM.createFightSession(
      { name: a.def.id, ratings: SIM.ratingsFromStats(SIM.applyModifiers(baseA, modsA), { reachScale: pa.reachScale }), style: pa.style, quirks: pa.quirks },
      { name: b.def.id, ratings: SIM.ratingsFromStats(SIM.applyModifiers(baseB, modsB), { reachScale: pb.reachScale }), style: pb.style, behavior: CPU_BEHAVIOR[difficulty], quirks: pb.quirks },
      rules,
      seed >>> 0,
      { playerSide: 'red' },
    );

    // Per-frame fighter views in the old makeFighter shape.
    this.A = this._makeView(0, a, 'red');
    this.B = this._makeView(1, b, 'blue');
    this.fighters = [this.A, this.B];

    // keyToMove looks up sim.A.moveById[id] to validate old move ids.
    this.A.moveById = Object.fromEntries(Object.keys(BASE_MOVE_STATS).map((id) => [id, { id }]));

    this._acc = 0;
    this._eventCursor = 0; // index into session state.events already drained
    this._downCount = null; // countdown state during the 'down' phase
  }

  _makeView(idx, entry, side) {
    return {
      def: entry.def,
      isPlayer: entry.isPlayer ?? idx === 0,
      side: idx === 0 ? 1 : -1,
      x: 0, z: 0, yaw: idx === 0 ? Math.PI : 0,
      stance: 'idle', groundLean: 0,
      blocking: false, moving: false, running: false, move: null,
      hp: 100, maxHp: 100, stamina: 100, bodyDmg: 0, legDmg: 0,
      _risingT: 0,
    };
  }

  get roundTimeFrac() { return 0; }

  update(dt, inp, _other) {
    // Old contract: events accumulated this frame are drained once.
    this.events.length = 0;
    this.clock += dt;
    if (this.state !== 'fighting') { this._refreshViews(dt); return; }

    const session = this._session;
    this._acc += Math.min(dt, 0.5);
    let steps = 0;
    while (this._acc >= TICK && steps < 8 && !session.done) {
      // M19 fix: the press contract is ONE bump per keydown. The same inp
      // object rides every substep of this frame, so its event-shaped fields
      // (mash; queued moves stay by-value so re-buffering is harmless) must
      // be consumed on the FIRST substep only — otherwise a throttled frame
      // turns one keypress into up to 8 presses.
      this._applyPlayerInput(steps === 0 ? inp : { ...inp, mash: false });
      session.stepTick();
      this._acc -= TICK;
      steps++;
      this._drainEngineEvents();
    }
    if (session.done) this._assembleOutcome();

    this.round = session.state.round;
    const secLeft = (session.state.tickRoundEnd - session.state.tick) / 60;
    this.roundTimeLeft = Math.max(0, secLeft);
    // A finish sets phase first; the session scores and assembles on its next tick.
    // Keep the presenter stepping until result() is actually available.
    if (session.done) this.state = 'over';
    this._refreshViews(dt);
  }

  _applyPlayerInput(inp) {
    const session = this._session;
    if (!inp) return;
    // M18: down-phase agency — each discrete press pulls the engine's
    // get-up window earlier (bounded in resolve.ts; the attempt stays the
    // engine's roll). The v1 "mash to rise" mechanic, finally real.
    if (inp.mash && this._session.state.phase === 'down') session.bumpGetUp();
    // Attack: buffered at the session (consumed at the next decision point).
    if (inp.move) {
      const key = OLD_TO_NEW[inp.move];
      if (key) session.queueAction(key);
    }
    // Movement: the ring is a plane again (M8) — W/S drives, A/D strafes.
    // v0 keeps one intent at a time: lateral applies when not driving.
    // M14: diagonals — forward/back plus side in one intent (W+D etc.);
    // the engine blends and normalizes, so angling off costs speed.
    if (inp.fwd > 0) {
      session.setMoveIntent(inp.side > 0 ? 'advanceR' : inp.side < 0 ? 'advanceL' : 'advance');
    } else if (inp.fwd < 0) {
      session.setMoveIntent(inp.side > 0 ? 'retreatR' : inp.side < 0 ? 'retreatL' : 'retreat');
    } else if (inp.side > 0) session.setMoveIntent('strafeR');
    else if (inp.side < 0) session.setMoveIntent('strafeL');
    else session.setMoveIntent(null);
    // Guard.
    session.setGuard(!!inp.blockHeld);
  }

  _world(f) {
    return { x: f.ringX * this._scale, z: (f.ringZ ?? 0) * this._scale };
  }

  _drainEngineEvents() {
    const state = this._session.state;
    const evs = state.events;
    while (this._eventCursor < evs.length) {
      const ev = evs[this._eventCursor++];
      this._mapEvent(ev);
    }
  }

  _mapEvent(ev) {
    const idxOf = (side) => (side === 'red' ? 0 : 1);
    const f = (side) => this.fighters[idxOf(side)];
    switch (ev.type) {
      case 'strike':
      case 'block': {
        const t = f(ev.target);
        const w = { x: t.x, z: t.z };
        this.events.push({
          type: 'hit',
          side: idxOf(ev.actor),
          id: NEW_TO_OLD[ev.move] ?? ev.move,
          x: w.x, z: w.z,
          blocked: ev.type === 'block',
          heavy: (ev.dmg ?? 0) >= 3.5,
          counter: ev.counter === true,
        });
        break;
      }
      case 'knockdown':
        // M17: the referee count is REAL now — elapsed seconds since the
        // fighter hit the canvas (the old ticker showed
        // `roundClock mod 10`, i.e. the ROUND TIMER as the count), and the
        // meter progress is the engine's own get-up window.
        try {
          // state.fighters is keyed 'red'/'blue' (an object, NOT an array) —
          // the first draft indexed it with a 0/1 side number and the case
          // THREW before setting _downCount (caught by the in-case probe).
          const dState = this._session.state.fighters[ev.target].down;
          this._downCount = {
            side: idxOf(ev.target),
            startTick: this._session.state.tick,
            nextAt: this._session.state.tick + 60,
            value: 0,
            kind: dState ? dState.kind : 'hurt',
          };
          this.events.push({ type: 'knockdown', side: idxOf(ev.target), ko: false });
        } catch (e) {
          (window.__kdProbe = window.__kdProbe || []).push('THROW: ' + e.message);
        }
        break;
      case 'getUp': {
        // M17: the REAL count they rose at (was hardcoded 8).
        const dc = this._downCount;
        const risenAt = dc ? Math.max(1, Math.floor((this._session.state.tick - dc.startTick) / 60) + 1) : 1;
        this._downCount = null;
        this.events.push({ type: 'rise', count: Math.min(risenAt, 10) });
        break;
      }
      case 'ko':
      case 'tko':
        this._downCount = null; // M17: the count ends when the fight does
        this.events.push({ type: 'over', msg: '' });
        break;
      case 'roundStart':
        this._downCount = null; // M17: no count carries across a round
        break;
      case 'roundStart':
        this.events.push({ type: 'bell', kind: 'start' });
        break;
      case 'roundEnd':
        if (!this._session.done) this.events.push({ type: 'bell', kind: 'end' });
        break;
      case 'decision':
        this.events.push({ type: 'decision' });
        break;
      default:
        break; // fightStart and internal events: no presenter effect
    }
  }

  _assembleOutcome() {
    if (this.outcome) return;
    const r = this._session.result();
    this.simResult = r; // M9: the raw SimResult — career records from it
    const winnerIdx = r.winner === 'red' ? 0 : r.winner === 'blue' ? 1 : null;
    // Old card shape: per judge, an array of [a, b] points per round.
    const cards = [];
    const nJudges = (r.roundSummaries[0]?.cards.length) ?? 0;
    for (let j = 0; j < nJudges; j++) {
      cards.push(r.roundSummaries.map((rs) => {
        const c = rs.cards[j];
        return [c.red, c.blue];
      }));
    }
    if (r.winner === 'draw') {
      this.outcome = { type: 'DRAW', winner: null, cards };
    } else if (r.method === 'SUB') {
      // M10: submission finish -> the old SUBMISSION presentation type.
      this.outcome = { type: 'SUBMISSION', winner: winnerIdx, cards, note: r.finish ? r.finish.note : undefined };
    } else if (r.method === 'KO' || r.method === 'TKO') {
      this.outcome = { type: r.method, winner: winnerIdx, cards, note: r.finish ? r.finish.note : undefined };
    } else {
      this.outcome = { type: 'DECISION', winner: winnerIdx, method: r.method, cards };
    }
  }

  _refreshViews(dt) {
    // M10/M11: HUD phase chip (main.js appends control hints for the phase);
    // M11 adds the ground position (HALF/MOUNT) to the label.
    const st = this._session.state.phase;
    const pos = st === 'ground' && this._session.state.ground
      ? ' · ' + this._session.state.ground.position.toUpperCase() : '';
    this.phaseLabel = st === 'clinch' ? 'CLINCH' : st === 'ground' ? 'GROUND' + pos : '';
    const session = this._session;
    const state = session.state;
    for (const [view, side] of [[this.A, 'red'], [this.B, 'blue']]) {
      const eng = state.fighters[side];
      const opp = state.fighters[side === 'red' ? 'blue' : 'red'];
      const w = this._world(eng);
      view.x = w.x;
      view.z = w.z;
      // Old facing convention: yaw looks from this fighter toward the other
      // (forward = +Z rotated by yaw; old sim used atan2(dx, dz)).
      const dx = opp.ringX - eng.ringX;
      view.yaw = Math.atan2(dx, 0.001);

      const done = session.done;
      const downed = eng.down !== null;
      if (done) {
        const lost = this.outcome && this.outcome.winner !== null &&
          (side === 'red' ? this.outcome.winner === 1 : this.outcome.winner === 0);
        view.stance = lost ? 'out' : 'idle';
      } else if (downed) {
        view.stance = 'down';
      } else if (state.phase === 'ground') {
        // M12/M13: real ground presentation — the bottom lies in guard
        // (half/mount) or goes face-down prone with the back taken; the top
        // kneels over them or sits behind their hips.
        const g = state.ground;
        view.groundLean = g.position === 'back' ? 3 : g.position === 'mount' ? 2 : 1;
        if (g.top !== side) {
          view.stance = 'groundBottom';
          if (g.position === 'back') {
            view.yaw += Math.PI; // back taken: the bottom turns away
          }
        } else {
          view.stance = 'groundTop';
          // Slide along the facing line: hips (half) -> chest (mount) ->
          // behind the prone body (back).
          const d = Math.hypot(opp.ringX - eng.ringX, opp.ringZ - eng.ringZ) || 0.001;
          const ux = (opp.ringX - eng.ringX) / d;
          const uz = (opp.ringZ - eng.ringZ) / d;
          const slide = g.position === 'back' ? -0.18 : g.position === 'mount' ? 0.62 : 0.34;
          view.x = w.x + ux * slide;
          view.z = w.z + uz * slide;
        }
      } else if (state.phase === 'clinch') {
        // M12: the lock-up — both fighters lean into the tie-up.
        view.stance = 'clinch';
      } else if (view._risingT > 0) {
        view.stance = 'rising';
        view._risingT = Math.max(0, view._risingT - dt);
      } else {
        view.stance = 'idle';
      }
      view.blocking = eng.guardUp;
      view.moving = eng.intent !== 'hold' && !downed;
      view.running = eng.intent === 'advance' && !downed;
      view.move = eng.action ? (NEW_TO_OLD[eng.action.moveKey] ?? eng.action.moveKey) : null;

      view.hp = Math.max(0, eng.health);
      view.maxHp = 100;
      view.stamina = (eng.stamina / eng.staminaPool) * 100;
      view.bodyDmg = eng.bodyDamage;
      view.legDmg = eng.legDamage;

      // M17: countdown drama while a fighter is on the canvas. The count
      // number is the referee's (elapsed seconds since the knockdown) — the
      // old ticker emitted `roundClock mod 10`, the ROUND TIMER pretending
      // to be a count. Progress tracks the engine's get-up window every
      // frame (sinceTick -> getUpReadyTick; the attempt itself is rolled).
      if (this._downCount && this._downCount.side === (side === 'red' ? 0 : 1) && state.phase === 'down') {
        const eng = state.fighters[side];
        if (eng.down) {
          this._downCount.startTick = Math.min(this._downCount.startTick, eng.down.sinceTick);
          const elapsed = state.tick - eng.down.sinceTick;
          this._downCount.value = Math.min(10, Math.floor(elapsed / 60) + 1);
          const span = Math.max(1, eng.down.getUpReadyTick - eng.down.sinceTick);
          this._downCount.progress = Math.max(0, Math.min(1, elapsed / span));
          this._downCount.kind = eng.down.kind;
          if (state.tick >= this._downCount.nextAt) {
            this.events.push({ type: 'count', count: this._downCount.value });
            this._downCount.nextAt = state.tick + 60;
          }
        }
      }
    }
  }

  /** M17: honest down-phase data for the presenter meter (null when nobody
   * is down). count = the referee's count; progress = the engine's get-up
   * window fill; kind = flash (fast, near-automatic) | hurt (full count). */
  get downInfo() {
    const dc = this._downCount;
    if (!dc) return null;
    return { side: dc.side, count: dc.value, progress: dc.progress ?? 0, kind: dc.kind };
  }
}
