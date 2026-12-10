/* BoxingMMA — Fight Simulation Engine v1.4
   Pure, deterministic fight logic: stamina, layered damage model (hurt /
   body / leg), blocking, counters, combo chains, leg kicks, throws vs
   sprawls, the clinch, knockdowns & the count, 3-round scoring with judge
   cards, ground game and tactical AI. No three.js / DOM here — the renderer
   (main.js) drives this engine and reads its state + event stream. */

/* ------------------------------------------------------------------ */
/* Deterministic RNG                                                   */
/* ------------------------------------------------------------------ */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Move catalogue — logical stats (durations come from the clips and   */
/* are merged in by main.js at build time).                            */
/*   dmg: base damage      cost: stamina cost                          */
/*   target: 'head'|'body'|'legs' — body shots trade HP for stamina    */
/*           drain, leg kicks build mobility damage                    */
/*   stun: seconds the defender is wobbled on a clean hit              */
/*   heavy: partial guard pierce + bigger knockdown chance             */
/* ------------------------------------------------------------------ */
export const BASE_MOVE_STATS = {
  jab:        { label: 'Jab',             dmg: 5,  reach: 1.55, cd: 0.50, hitT: 0.55, knock: 0.8, kind: 'punch', target: 'head', cost: 4,  stun: 0.14 },
  cross:      { label: 'Cross',           dmg: 8,  reach: 1.70, cd: 0.85, hitT: 0.50, knock: 1.2, kind: 'punch', target: 'head', cost: 7,  stun: 0.18 },
  straight:   { label: 'Straight',        dmg: 9,  reach: 1.75, cd: 0.95, hitT: 0.55, knock: 1.2, kind: 'punch', target: 'head', cost: 7,  stun: 0.20 },
  hook:       { label: 'Hook',            dmg: 10, reach: 1.50, cd: 1.05, hitT: 0.50, knock: 1.5, kind: 'punch', target: 'head', cost: 9,  stun: 0.22 },
  uppercut:   { label: 'Uppercut',        dmg: 12, reach: 1.40, cd: 1.25, hitT: 0.60, knock: 1.8, kind: 'punch', target: 'head', cost: 11, stun: 0.30, heavy: true },
  bodyJab:    { label: 'Body Jab',        dmg: 4,  reach: 1.50, cd: 0.80, hitT: 0.50, knock: 0.4, kind: 'punch', target: 'body', cost: 6,  stun: 0.12, staminaDmg: 7 },
  bodyHook:   { label: 'Body Hook',       dmg: 6,  reach: 1.50, cd: 0.95, hitT: 0.50, knock: 0.6, kind: 'punch', target: 'body', cost: 8,  stun: 0.15, staminaDmg: 10 },
  roundhouse: { label: 'Roundhouse Kick', dmg: 11, reach: 1.95, cd: 1.50, hitT: 0.60, knock: 2.0, kind: 'kick',  target: 'head', cost: 13, stun: 0.32, heavy: true },
  flyingKick: { label: 'Flying Kick',     dmg: 14, reach: 2.40, cd: 2.80, hitT: 0.55, knock: 2.6, kind: 'kick',  target: 'head', cost: 18, stun: 0.40, heavy: true },
  elbow:      { label: 'Elbow',           dmg: 7,  reach: 1.30, cd: 0.90, hitT: 0.45, knock: 1.0, kind: 'elbow', target: 'head', cost: 8,  stun: 0.26, heavy: true },
  knee:       { label: 'Knee',            dmg: 9,  reach: 1.25, cd: 1.05, hitT: 0.50, knock: 1.0, kind: 'knee',  target: 'body', cost: 9,  stun: 0.18, staminaDmg: 8 },
  legKick:    { label: 'Low Kick',        dmg: 5,  reach: 2.00, cd: 0.90, hitT: 0.50, knock: 0.4, kind: 'kick',  target: 'legs', cost: 7,  stun: 0.08, staminaDmg: 3 },
  throw:      { label: 'Throw',           dmg: 4,  reach: 1.50, cd: 3.00, hitT: 0.55, knock: 0.0, kind: 'throw', target: 'body', cost: 16, stun: 0.00 },
  gnp:        { label: 'Ground & Pound',  dmg: 6,  reach: 1.30, cd: 0.85, hitT: 0.50, knock: 0.0, kind: 'ground', target: 'head', cost: 5,  stun: 0.10 },
};

/* Ground game constants */
export const GROUND = {
  POS_NAMES: ['MOUNT', 'SIDE CONTROL', 'BACK MOUNT'],
  SUB_NAMES: ['ARMBAR', 'ARM-TRIANGLE', 'REAR-NAKED CHOKE'],
  ESCAPE_TARGET: 8,           // mash presses to escape open guard / mount
  ESCAPE_TARGET_SUBMIT: 12,   // presses needed while caught in a submission
  SUBMIT_WINDOW: 3.5,         // seconds before the tap-out
  PASS_CD: 0.9,
  REF_STANDUP: 6.0,           // seconds of ground inactivity before the ref restarts
};

/* Knockdown / round constants */
export const RULES = {
  ROUNDS: 3,
  ROUND_TIME: 60,
  BREAK_TIME: 8,
  CORNER_HEAL: 12,            // HP recovered in the corner
  CORNER_BODY_HEAL: 14,       // cutman works on the body damage
  CORNER_LEG_HEAL: 18,        // and shakes out the legs
  MAX_HP: 100,
  KD_CHANCE_BASE: 0.10,       // knockdown probability floor
  KD_HURT_ZONE: 0.34,         // HP fraction below which knockdowns can happen
  KD_PER_MISSING_HP: 0.3,     // chance per missing HP fraction in the hurt zone
  KD_HEAVY_BONUS: 0.10,
  TKO_KNOCKDOWNS: 3,          // three-knockdown rule (per round, classical)
  COUNT_STEP: 0.45,           // seconds per referee count
  RISE_AT_COUNT: 4,           // earliest count a fighter may rise on
  COUNT_OUT_AT: 7.5,          // not up by this count = fight over
  MASH_PER_PRESS: 0.20,       // rising progress per mash press
  COUNTER_MULT: 1.35,
  BLOCK_REDUCE: 0.72,         // damage multiplier while guarding
  BLOCK_HEAVY_REDUCE: 0.55,   // heavy shots pierce the guard more
  /* layered damage model */
  HURT_DECAY: 5,              // the wobble wears off at 5/s
  BODY_DECAY: 0.8,            // body damage barely heals during the fight
  LEG_DECAY: 2,
  WOBBLE_HURT: 38,            // hurt level where fighters start stumbling
  /* combos */
  CHAIN_WINDOW: 1.2,          // seconds between strikes to keep a combo alive
  CHAIN_CD_FACTOR: 0.62,      // cooldown multiplier while chaining
  CHAIN_HURT_BONUS: 1.25,     // flurries rock people faster
  /* clinch */
  THROW_SUCCESS: 0.62,        // base success of a clean throw
  CLINCH_DIST: 0.85,          // fighters lock up at this range
  CLINCH_BREAK_TARGET: 6,     // movement presses to push off
  CLINCH_REF_BREAK: 4.0,      // seconds of clinch inactivity before the ref steps in
  CLINCH_DRAIN: 2.2,          // stamina/s burned holding the clinch
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const EMPTY_INPUT = { fwd: 0, side: 0, run: false, blockHeld: false, move: null, groundAction: null, mash: false };

function makeFighter(side, def, moves, isPlayer) {
  return {
    side, def, moves, isPlayer,
    moveById: Object.fromEntries(moves.map(m => [m.id, m])),
    x: side === 0 ? 0 : 0, z: side === 0 ? -1.8 : 1.8,
    yaw: side === 0 ? Math.PI : 0,
    vx: 0, vz: 0,               // smoothed movement velocity (footwork inertia)
    hp: RULES.MAX_HP, maxHp: RULES.MAX_HP, stamina: 100,
    knockX: 0, knockZ: 0,
    stance: 'stand',            // stand | down | rising | clinch | groundTop | groundBottom | out
    move: null,                 // { id, t, dur, hitDone }
    queued: null,               // combo: next strike queued mid-swing
    chainN: 0, lastLandT: -9,   // combo chain tracking
    cooldown: 0,
    blockHeld: false, blocking: false,
    stun: 0,
    /* layered damage */
    hurt: 0,                    // recent head trauma (decays, drives knockdowns)
    bodyDmg: 0,                 // accumulated body damage (caps the gas tank)
    legDmg: 0,                  // leg kicks (slow the fighter down)
    wobbleT: 0,
    knockdowns: 0,
    kdImmunity: 0,
    downCount: 0,               // referee count (float 0..10)
    riseProgress: 0,
    lyingT: 0,
    roundDamage: [],            // damage dealt per round
    roundControl: [],
    damageDealt: 0, strikesThrown: 0, strikesLanded: 0,
    takedowns: 0, sprawls: 0, groundControl: 0,
    aiTimer: 0, aiIntent: 'approach', aiStrafe: 1, aiGroundTimer: 0,
  };
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

function facingOf(f, other) {
  // forward vector = +Z rotated by yaw
  const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
  const dx = other.x - f.x, dz = other.z - f.z;
  const len = Math.hypot(dx, dz) || 1;
  return (fx * dx + fz * dz) / len;
}

function staminaSpeed(f) {
  if (f.stamina < 25) return 0.75;
  if (f.stamina < 50) return 0.85;
  return 1.0;
}

/* effective gas tank: body damage physically caps stamina */
export function maxStamina(f) { return Math.max(55, 100 - f.bodyDmg * 0.2); }

/* attack/move speed with gas tank + wobble + leg damage folded in */
function speedScaleOf(f) {
  return clamp(staminaSpeed(f) * (1 - f.hurt / 250) * (1 - f.legDmg / 300), 0.6, 1);
}

/* ------------------------------------------------------------------ */
/* FightSim                                                            */
/* ------------------------------------------------------------------ */
export class FightSim {
  constructor(opts = {}) {
    const {
      seed = 1234,
      fighters = null,          // [{def, moves, isPlayer}] × 2
      arenaRadius = 2.8,
      rounds = RULES.ROUNDS,
      roundTime = RULES.ROUND_TIME,
      difficulty = 'normal',
    } = opts;
    this.rng = mulberry32(seed);
    this.arenaRadius = arenaRadius;
    this.rounds = rounds;
    this.roundTime = roundTime;
    this.state = 'fighting';    // fighting | break | over
    this.round = 1;
    this.roundTimeLeft = roundTime;
    this.clock = 0;              // monotonic fight clock (AI timers depend on it)
    this.breakTimeLeft = 0;
    this.outcome = null;        // { type:'KO'|'TKO'|'SUBMISSION'|'DECISION'|'DRAW', winner, cards }
    this.ground = null;
    this.clinch = null;         // { a, b, inactive, breakA, breakB }
    this.slowMo = 0;            // presentation hook (renderer reads)
    this.events = [];
    const [a, b] = fighters;
    this.A = makeFighter(0, a.def, a.moves, a.isPlayer ?? true);
    this.B = makeFighter(1, b.def, b.moves, b.isPlayer ?? false);
    this.fighters = [this.A, this.B];
    // one controller per side so AI state never collides between fighters
    this.aiFor = [new AIController({ difficulty, rng: this.rng }), new AIController({ difficulty, rng: this.rng })];
    this.ai = this.aiFor[1];   // legacy reference (escape params of the CPU side)
    this._faceInit();
  }

  _faceInit() {
    const [A, B] = this.fighters;
    A.yaw = Math.atan2(B.x - A.x, B.z - A.z);
    B.yaw = Math.atan2(A.x - B.x, A.z - B.z);
  }

  emit(type, data = {}) { this.events.push({ type, ...data, t: this.clock }); }
  /* monotonic seconds since the fight started — countdown-free, safe for timers */
  now() { return this.clock; }

  /* ---------------- main entry ---------------- */
  update(dt, inputA, inputB) {
    if (this.state === 'over') return;
    this._lastInputs = [inputA, inputB];
    this.clock += dt;
    if (this.state === 'break') { this._updateBreak(dt); return; }

    // clock
    this.roundTimeLeft -= dt;
    if (this.roundTimeLeft <= 0) {
      this._endRound();
      return;
    }

    const inputs = [inputA, inputB];
    for (const f of this.fighters) {
      const opp = this.fighters[1 - f.side];
      const inp = f.isPlayer ? inputs[f.side] : this.aiFor[f.side].update(dt, this, f, opp);
      f._inp = inp;                      // cached: clinch/ground phases reuse it
      this._updateFighter(f, opp, inp, dt);
    }
    if (this.clinch) this._updateClinch(dt);
    if (this.ground) this._updateGround(dt);
  }

  /* ---------------- break between rounds ---------------- */
  _endRound() {
    this._scoreRound();
    if (this.ground) { this._standUp('BELL — FIGHTERS SEPARATED'); }
    if (this.clinch) { this._breakClinch('BELL — REFEREE SEPARATES THEM'); }
    if (this.round >= this.rounds) { this._decision(); return; }
    this.round += 1;
    this.roundTimeLeft = this.roundTime;
    this.state = 'break';
    this.breakTimeLeft = RULES.BREAK_TIME;
    for (const f of this.fighters) {
      f.hp = clamp(f.hp + RULES.CORNER_HEAL, 0, f.maxHp);
      f.stamina = 100;
      f.bodyDmg = Math.max(0, f.bodyDmg - RULES.CORNER_BODY_HEAL);
      f.legDmg = Math.max(0, f.legDmg - RULES.CORNER_LEG_HEAL);
      f.hurt = 0;
      f.vx = 0; f.vz = 0;
      f.stance = 'stand'; f.move = null; f.queued = null; f.cooldown = 0; f.stun = 0;
      f.knockX = 0; f.knockZ = 0; f.lyingT = 0;
      f.x = f.side === 0 ? 0 : 0;
      f.z = f.side === 0 ? -1.8 : 1.8;
    }
    this._faceInit();
    this.emit('bell', { round: this.round, kind: 'end' });
    this.emit('break', { round: this.round });
  }

  _updateBreak(dt) {
    this.breakTimeLeft -= dt;
    if (this.breakTimeLeft <= 0) {
      this.state = 'fighting';
      this.emit('bell', { round: this.round, kind: 'start' });
    }
  }

  /* ---------------- per-fighter update ---------------- */
  _updateFighter(f, opp, inp, dt) {
    if (f.stance === 'out') return;
    if (f.stance === 'clinch') return;   // handled by _updateClinch

    /* layered damage recovery */
    f.hurt = Math.max(0, f.hurt - RULES.HURT_DECAY * dt);
    f.bodyDmg = Math.max(0, f.bodyDmg - RULES.BODY_DECAY * dt);
    f.legDmg = Math.max(0, f.legDmg - RULES.LEG_DECAY * dt);
    if (f.wobbleT > 0) f.wobbleT -= dt;

    // knockback impulse
    if (f.knockX || f.knockZ) {
      f.x += f.knockX * dt; f.z += f.knockZ * dt;
      const decay = Math.max(0, 1 - dt * 5);
      f.knockX *= decay; f.knockZ *= decay;
      if (Math.abs(f.knockX) < 0.01) f.knockX = 0;
      if (Math.abs(f.knockZ) < 0.01) f.knockZ = 0;
    }

    if (f.stance === 'down') { this._updateDown(f, inp, dt); return; }
    if (f.stance === 'rising') {
      // getting up on wobbly legs — opponent is frozen by the referee
      f.riseProgress -= dt;
      if (f.riseProgress <= 0) f.stance = 'stand';
      return;
    }

    if (f.stance === 'groundTop' || f.stance === 'groundBottom') return; // handled in _updateGround

    /* ---- standing fighter ---- */
    // renderer reads speedScale to slow clips as the tank empties / legs wear out
    f.speedScale = speedScaleOf(f);

    // referee neutralizes the scorer while the opponent is down or rising
    if (opp.stance === 'down' || opp.stance === 'rising') {
      const targetYaw = Math.atan2(opp.x - f.x, opp.z - f.z);
      let d = targetYaw - f.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      f.yaw += d * Math.min(1, dt * 10);
      f.stamina = clamp(f.stamina + 7 * dt, 0, maxStamina(f));
      f.move = null;
      f.vx = 0; f.vz = 0;
      return;
    }

    if (f.cooldown > 0) f.cooldown -= dt;
    if (f.kdImmunity > 0) f.kdImmunity -= dt;
    if (f.stun > 0) {
      f.stun -= dt;
      f.vx = 0; f.vz = 0;
      this._clampToArena(f);
      return;
    }

    f.blocking = !!inp.blockHeld && f.stamina > 4 && !f.move;

    /* movement — velocity-smoothed footwork (inertia), slowed by hurt/legs */
    const canMove = !f.move && !f.blocking;
    const moveMult = (1 - f.hurt / 300) * (1 - f.legDmg / 250) * (f.wobbleT > 0 ? 0.55 : 1);
    let tvx = 0, tvz = 0;
    if (canMove && (inp.fwd !== 0 || inp.side !== 0)) {
      const running = inp.run && f.stamina > 12;
      let speed = (running ? 3.3 : 1.7) * f.def.speed * staminaSpeed(f) * moveMult;
      if (inp.fwd < 0) speed *= 0.72;   // back-pedal slower
      const ax = opp.x - f.x, az = opp.z - f.z;
      const alen = Math.hypot(ax, az) || 1;
      const nx = ax / alen, nz = az / alen;
      const sx = -nz, sz = nx;
      let vx = nx * inp.fwd + sx * inp.side;
      let vz = nz * inp.fwd + sz * inp.side;
      const vlen = Math.hypot(vx, vz) || 1;
      tvx = (vx / vlen) * speed;
      tvz = (vz / vlen) * speed;
      if (running) f.stamina -= 6 * dt;
      f.running = !!running;
    } else {
      f.running = false;
    }
    const vk = 1 - Math.exp(-dt * 9);    // footwork inertia
    f.vx += (tvx - f.vx) * vk;
    f.vz += (tvz - f.vz) * vk;
    if (Math.abs(f.vx) + Math.abs(f.vz) > 0.25) {
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      f.moving = true;
    } else {
      f.moving = false;
    }
    // stumble: a rocked fighter's legs betray them
    if (f.hurt > RULES.WOBBLE_HURT && f.wobbleT <= 0 && this.rng() < dt * 0.5) {
      f.wobbleT = 0.35;
      this.emit('wobble', { side: f.side });
    }

    // stamina regen (body damage caps the tank)
    if (!f.move) {
      const rate = f.blocking ? 0 : (f.moving ? 4 : 7);
      f.stamina = clamp(f.stamina + rate * dt, 0, maxStamina(f));
    }

    // face the opponent
    const targetYaw = Math.atan2(opp.x - f.x, opp.z - f.z);
    let d = targetYaw - f.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    f.yaw += d * Math.min(1, dt * 10);

    /* attack input — a strike pressed mid-swing (past the hit frame) queues
       as a combo follow-up and fires the instant the swing ends */
    if (inp.move) {
      const mv = f.moveById[inp.move];
      if (mv && f.stamina >= mv.cost) {
        if (!f.move && f.cooldown <= 0 && !f.blocking) {
          this._startMove(f, mv.id);
        } else if (mv && f.move && f.move.t > mv.hitT * mv.dur) {
          f.queued = mv.id;
        }
      } else if (mv && f.stamina < mv.cost && f.isPlayer) {
        this.emit('gassed', { side: f.side });
      }
    }

    // move progression
    if (f.move) {
      f.move.t += dt * speedScaleOf(f);
      const mv = f.moveById[f.move.id];
      const hitAt = mv.hitT * mv.dur;
      if (!f.move.hitDone && f.move.t >= hitAt) {
        f.move.hitDone = true;
        this._resolveStrike(f, opp, mv);
        // a landed throw (or the fight ending) consumes the attacker's move
        if (this.state === 'over' || !f.move || f.stance !== 'stand') return;
      }
      if (f.move.t >= mv.dur) {
        f.move = null;
        const chainFactor = f.chainN >= 2 ? Math.max(0.45, Math.pow(RULES.CHAIN_CD_FACTOR, f.chainN - 1)) : 1;
        f.cooldown = mv.cd * speedScaleOf(f) * chainFactor;
        // fire the queued combo follow-up immediately
        if (f.queued) {
          const qmv = f.moveById[f.queued];
          f.queued = null;
          if (qmv && f.stamina >= qmv.cost) {
            this._startMove(f, qmv.id);
          }
        }
      }
    }
    this._clampToArena(f);
  }

  _startMove(f, id) {
    const mv = f.moveById[id];
    if (!mv) return;
    f.stamina = Math.max(0, f.stamina - mv.cost);
    f.move = { id, t: 0, dur: mv.dur, hitDone: false };
    f.strikesThrown += 1;
    this.emit('move', { side: f.side, id });
  }

  _clampToArena(f) {
    if (f.stance === 'groundBottom' || f.stance === 'groundTop' || f.stance === 'clinch') return;
    const r = Math.hypot(f.x, f.z);
    const maxR = this.arenaRadius - 0.4;
    if (r > maxR) { f.x *= maxR / r; f.z *= maxR / r; }
  }

  _keepOffOpponent(f, opp) {
    if (opp.stance === 'down' || opp.stance === 'groundBottom' || opp.stance === 'clinch') return;
    const d = dist(f, opp);
    const minD = 1.05;
    if (d < minD) {
      const dx = f.x - opp.x, dz = f.z - opp.z;
      const len = Math.hypot(dx, dz) || 1;
      const push = (minD - d) / len;
      f.x += dx * push; f.z += dz * push;
    }
  }

  /* ---------------- strike resolution ---------------- */
  _resolveStrike(att, def, mv) {
    const reach = mv.reach * att.def.reach;
    const d = dist(att, def);
    const face = facingOf(att, def);
    const minFace = mv.kind === 'throw' ? 0.5 : 0.35;

    // whiff (range/facing checked again at the hit frame) — combo chain resets
    if (def.stance !== 'stand' || d > reach || face < minFace) {
      this.emit('whiff', { side: att.side, id: mv.id });
      att.chainN = 0;
      return;
    }

    /* --- combo chain bookkeeping --- */
    if (this.clock - att.lastLandT < RULES.CHAIN_WINDOW) att.chainN += 1;
    else att.chainN = 1;
    att.lastLandT = this.clock;
    // judges reward volume too
    const rIdx = this.round - 1;
    att.roundStrikes = att.roundStrikes || [];
    att.roundStrikes[rIdx] = (att.roundStrikes[rIdx] || 0) + 1;

    /* --- throw: beat the defender to the mat, or lock up in a clinch --- */
    if (mv.kind === 'throw') {
      def.hp = Math.max(0, def.hp - mv.dmg * att.def.power);
      this._creditDamage(att, mv.dmg * att.def.power);
      const sprawlSkill = (def.def.style === 'MMA' ? 0.14 : 0.06)
        + (def.legDmg > 40 ? 0.08 : 0);   // chopped legs can't sprawl
      const success = clamp(RULES.THROW_SUCCESS
        + (att.stamina - def.stamina) / 300
        + def.hurt / 300
        - sprawlSkill
        + (def.blocking ? -0.12 : 0), 0.25, 0.9);
      if (this.rng() < success) {
        att.takedowns += 1;
        this._startGround(att, def);
        if (def.hp <= 0) {
          // thrown to the mat at zero HP — out cold on impact
          this._finish(att, def, 'KO', { onMat: true });
        }
      } else {
        // defender sprawls / ties up: clinch
        def.sprawls += 1;
        att.stamina = Math.max(0, att.stamina - 4);
        this._startClinch(def, att);
        this.emit('sprawl', { side: def.side });
      }
      return;
    }

    /* --- blocking --- */
    const blocked = def.blocking && def.stance === 'stand';
    const counter = !blocked && !!def.move && def.move.t < mv.hitT * mv.dur * 0.9;

    let reduction = 1;
    if (blocked) {
      reduction = mv.heavy ? RULES.BLOCK_HEAVY_REDUCE : RULES.BLOCK_REDUCE;
      // boxers are slip-and-block specialists: their guard is a touch tighter
      if (def.def.style === 'Boxer') reduction *= 0.92;
      const blockCost = mv.cost * 0.7;
      def.stamina -= blockCost;
      if (def.stamina <= 0) {
        def.stamina = 0;
        def.blocking = false;
        def.stun = 1.25;                       // guard broken
        def.move = null;
        this.emit('guardbreak', { side: def.side });
        reduction = 1;                          // pierced
      }
    }

      /* damage */
      const varr = 0.9 + this.rng() * 0.25;
      let dmg = mv.dmg * att.def.power * varr * reduction * (att.stamina < 25 ? 0.75 : 1);
      if (counter) dmg *= RULES.COUNTER_MULT;
      // boxers carry a tighter defence overall (slip, roll, chin)
      if (!blocked && def.def.style === 'Boxer') dmg *= 0.94;
    let hpDmg = mv.target === 'body' ? dmg * 0.6 : (mv.target === 'legs' ? dmg * 0.5 : dmg);
    const stDmg = (mv.staminaDmg || 0) * (blocked ? 0.4 : 1);

    def.hp = Math.max(0, def.hp - hpDmg);
    def.stamina = clamp(def.stamina - stDmg, 0, maxStamina(def));
    this._creditDamage(att, hpDmg);
    att.strikesLanded += 1;

    /* layered damage accumulation on clean contact */
    if (!blocked) {
      const flurry = att.chainN >= 2 ? RULES.CHAIN_HURT_BONUS : 1;
      if (mv.target === 'head') {
        def.hurt = Math.min(100, def.hurt + hpDmg * 1.4 * flurry);
      } else if (mv.target === 'body') {
        def.bodyDmg = Math.min(100, def.bodyDmg + hpDmg * 1.5);
        def.hurt = Math.min(100, def.hurt + hpDmg * 0.5 * flurry);
      } else if (mv.target === 'legs') {
        def.legDmg = Math.min(100, def.legDmg + dmg * 2.4);
        def.hurt = Math.min(100, def.hurt + dmg * 0.5 * flurry);
      }
    }

    // knockback + wobble (leg kicks barely shove)
    const dx = def.x - att.x, dz = def.z - att.z;
    const len = Math.hypot(dx, dz) || 1;
    const k = mv.knock * (blocked ? 0.4 : 1);
    def.knockX += (dx / len) * k;
    def.knockZ += (dz / len) * k;

    if (!blocked) {
      // a clean hit disrupts an in-flight attack
      if (def.move && def.move.t < def.moveById[def.move.id].hitT * def.moveById[def.move.id].dur * 0.95) {
        def.move = null;
        def.queued = null;
        def.cooldown = 0.35;
      }
      def.stun = Math.max(def.stun, mv.stun * (counter ? 1.6 : 1));
    }

    this.emit('hit', {
      side: att.side, id: mv.id, dmg: Math.round(hpDmg),
      blocked, counter, x: (att.x + def.x) / 2, z: (att.z + def.z) / 2,
      heavy: !!mv.heavy, ko: false,
    });

    /* --- knockdown / KO checks --- */
    if (def.hp <= 0) {
      // 0 HP = dropped: referee 10-count, rise on wobbly legs or it's over
      this._knockdown(att, def, { ko: false, zeroHp: true });
      return;
    }
    if (def.stance === 'stand' && !blocked && def.kdImmunity <= 0 && def.hp < def.maxHp * RULES.KD_HURT_ZONE) {
      const missing = (def.maxHp * RULES.KD_HURT_ZONE - def.hp) / def.maxHp;
      const chance = (RULES.KD_CHANCE_BASE
        + missing * RULES.KD_PER_MISSING_HP
        + (mv.heavy ? RULES.KD_HEAVY_BONUS : 0)) * (1 + def.hurt / 150);
      if (this.rng() < chance) {
        this._knockdown(att, def, { ko: false });
        return;
      }
    }
  }

  _creditDamage(f, dmg) {
    f.damageDealt += dmg;
    const idx = this.round - 1;
    f.roundDamage[idx] = (f.roundDamage[idx] || 0) + dmg;
  }

  /* ---------------- knockdowns & the count ---------------- */
  _knockdown(att, def, { ko }) {
    if (ko) {
      def.stance = 'out';
      def.hp = 0;
      this.emit('knockdown', { side: def.side, by: att.side, ko: true });
      this._finish(att, def, 'KO', { knockdown: true });
      return;
    }
    def.stance = 'down';
    def.move = null;
    def.queued = null;
    def.stun = 0;
    def.downCount = 0;
    def.riseProgress = 0;
    def.knockdowns += 1;
    def.hurt = Math.min(100, def.hurt + 10);
    // per-knockdown "heart": how fast this fighter scrambles up this time
    def.riseRate = this.aiFor[def.side].params.riseMash * (0.55 + this.rng() * 0.9);
    this._kdBookkeeping(def.side);
    // push the scorer back to neutral
    const dx = att.x - def.x, dz = att.z - def.z;
    const len = Math.hypot(dx, dz) || 1;
    att.knockX += (dx / len) * 2.2;
    att.knockZ += (dz / len) * 2.2;
    att.chainN = 0;
    this.emit('knockdown', { side: def.side, by: att.side, ko: false, kdNumber: def.knockdowns });

    // three knockdowns in the same round — the referee saves them (classical rule)
    if ((def.kdByRound?.[this.round - 1] || 0) >= RULES.TKO_KNOCKDOWNS) {
      this.emit('tko', { side: def.side, reason: 'three knockdowns in the round' });
      this._finish(att, def, 'TKO', { reason: 'three-knockdown rule' });
    }
  }

  _updateDown(f, inp, dt) {
    const prevCount = Math.floor(f.downCount);
    f.downCount += dt / RULES.COUNT_STEP;
    const count = Math.floor(f.downCount);
    if (count !== prevCount && count <= 10) this.emit('count', { side: f.side, count });

    // mash to rise (player mashes by hand; AI presses at its heart rate)
    const mashing = inp.mash || inp.move || inp.fwd !== 0;
    if (mashing && count >= RULES.RISE_AT_COUNT) {
      f.riseProgress += RULES.MASH_PER_PRESS;
      f.stamina = clamp(f.stamina - 1.5, 0, 100);
    }
    const canStand = count >= RULES.RISE_AT_COUNT && f.riseProgress >= 1.0;
    if (canStand) {
      // beat the count
      f.stance = 'rising';
      f.riseProgress = 0.9;           // get-up period (referee protects both)
      f.hp = clamp(f.hp + 30, 1, f.maxHp);
      f.stamina = clamp(f.stamina + 14, 0, maxStamina(f));
      f.knockX = 0; f.knockZ = 0;
      f.kdImmunity = 3.0;             // brief grace before knockdowns can roll again
      f.hurt = Math.max(f.hurt, 25);  // they rise shaken
      this.emit('rise', { side: f.side, count: Math.floor(f.downCount) });
    } else if (f.downCount >= RULES.COUNT_OUT_AT) {
      // counted out
      f.stance = 'out';
      const att = this.fighters[1 - f.side];
      this._finish(att, f, 'KO', { countedOut: true });
    }
  }

  /* ---------------- clinch warfare ---------------- */
  _startClinch(f1, f2) {
    // pull them to clinch range around their midpoint
    const mx = (f1.x + f2.x) / 2, mz = (f1.z + f2.z) / 2;
    const dx = f2.x - f1.x, dz = f2.z - f1.z;
    const len = Math.hypot(dx, dz) || 1;
    const half = RULES.CLINCH_DIST / 2;
    f1.x = clamp(mx - (dx / len) * half, -this.arenaRadius + 0.5, this.arenaRadius - 0.5);
    f1.z = clamp(mz - (dz / len) * half, -this.arenaRadius + 0.5, this.arenaRadius - 0.5);
    f2.x = clamp(mx + (dx / len) * half, -this.arenaRadius + 0.5, this.arenaRadius - 0.5);
    f2.z = clamp(mz + (dz / len) * half, -this.arenaRadius + 0.5, this.arenaRadius - 0.5);
    for (const f of [f1, f2]) {
      f.stance = 'clinch';
      f.move = null; f.queued = null; f.cooldown = 0.35;
      f.vx = 0; f.vz = 0; f.knockX = 0; f.knockZ = 0;
      f.blocking = false;
    }
    f1.yaw = Math.atan2(f2.x - f1.x, f2.z - f1.z);
    f2.yaw = Math.atan2(f1.x - f2.x, f1.z - f2.z);
    this.clinch = { a: f1, b: f2, inactive: 0, breakA: 0, breakB: 0 };
    this.emit('clinch', {});
  }

  _breakClinch(msg) {
    if (!this.clinch) return;
    const { a, b } = this.clinch;
    const dx = a.x - b.x, dz = a.z - b.z;
    const len = Math.hypot(dx, dz) || 1;
    a.knockX += (dx / len) * 1.6; a.knockZ += (dz / len) * 1.6;
    b.knockX -= (dx / len) * 1.6; b.knockZ -= (dz / len) * 1.6;
    a.stance = 'stand'; b.stance = 'stand';
    a.cooldown = 0.5; b.cooldown = 0.5;
    a.stagger = 0.3; b.stagger = 0.3;
    this.clinch = null;
    if (msg) this.emit('clinchbreak', { msg });
  }

  _updateClinch(dt) {
    const c = this.clinch;
    const { a, b } = c;

    // hold position at clinch range
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const err = len - RULES.CLINCH_DIST;
    if (Math.abs(err) > 0.02) {
      const fix = err * Math.min(1, dt * 6) / len;
      a.x += dx * fix * 0.5; a.z += dz * fix * 0.5;
      b.x -= dx * fix * 0.5; b.z -= dz * fix * 0.5;
    }
    a.yaw = Math.atan2(b.x - a.x, b.z - a.z);
    b.yaw = Math.atan2(a.x - b.x, a.z - b.z);
    a.moving = b.moving = false;

    // holding a clinch is work
    a.stamina = clamp(a.stamina - RULES.CLINCH_DRAIN * dt, 0, maxStamina(a));
    b.stamina = clamp(b.stamina - RULES.CLINCH_DRAIN * dt, 0, maxStamina(b));
    a.hurt = Math.max(0, a.hurt - RULES.HURT_DECAY * 0.5 * dt);
    b.hurt = Math.max(0, b.hurt - RULES.HURT_DECAY * 0.5 * dt);

    const resolveOne = (f, o, inp) => {
      if (f.cooldown > 0) f.cooldown -= dt;
      if (f.stun > 0) { f.stun -= dt; return; }
      // pushing off: movement presses build the break meter
      const presses = (inp.fwd !== 0 || inp.side !== 0 || inp.mash) ? 1 : 0;
      const meter = f === c.a ? 'breakA' : 'breakB';
      c[meter] = Math.max(0, c[meter] + presses - dt * 0.5);
      if (c[meter] >= RULES.CLINCH_BREAK_TARGET) {
        this._breakClinch((f.def.name || ('FIGHTER ' + (f.side + 1))).toUpperCase() + ' PUSHES OFF');
        return;
      }
      // strikes from the lock-up
      if (inp.move && f.cooldown <= 0 && f.stamina >= 3) {
        if (inp.move === 'throw') {
          // trip from the clinch
          const success = clamp(0.5 + o.hurt / 300 - (o.blocking ? 0.1 : 0)
            + (f.def.style === 'MMA' ? 0.08 : 0), 0.3, 0.85);
          if (this.rng() < success) {
            f.takedowns += 1;
            this.clinch = null;
            o.stance = 'stand'; f.stance = 'stand';
            this._startGround(f, o);
          } else {
            f.stamina = Math.max(0, f.stamina - 5);
            f.cooldown = 0.8;
            this.emit('tripfail', { side: f.side });
          }
          return;
        }
        // short punch / knee from the lock-up
        const mv = f.moveById[inp.move];
        const id = (mv && (inp.move === 'knee' || inp.move === 'jab' || inp.move === 'elbow')) ? inp.move : 'jab';
        const cmv = f.moveById[id] || f.moveById.jab;
        const cost = id === 'knee' ? 6 : 3;
        if (f.stamina >= cost) {
          f.stamina -= cost;
          f.cooldown = id === 'knee' ? 0.8 : 0.55;
          const land = this.rng() < 0.85;
          if (land) {
            const dmgBase = (id === 'knee' ? 8 : 4) * f.def.power * (0.9 + this.rng() * 0.2);
            const isBody = id === 'knee';
            const dmg = isBody ? dmgBase * 0.6 : dmgBase;
            o.hp = Math.max(0, o.hp - dmg);
            this._creditDamage(f, dmg);
            f.strikesLanded += 1;
            if (isBody) {
              o.bodyDmg = Math.min(100, o.bodyDmg + dmg * 1.5);
              o.stamina = clamp(o.stamina - 6, 0, maxStamina(o));
            }
            o.hurt = Math.min(100, o.hurt + dmg * (isBody ? 0.5 : 1.0));
            this.emit('hit', { side: f.side, id, dmg: Math.round(dmg), x: (f.x + o.x) / 2, z: (f.z + o.z) / 2, blocked: false, counter: false, heavy: false, ko: false, clinch: true });
            if (o.hp <= 0) {
              // dropped from the lock-up: out on the spot
              o.stance = 'out';
              this.clinch = null;
              f.stance = 'stand';
              this._finish(f, o, 'KO', { inClinch: true });
            }
          } else {
            this.emit('whiff', { side: f.side, id });
          }
        }
      }
      if (inp.groundAction === 'break') {
        const meter2 = f === c.a ? 'breakA' : 'breakB';
        c[meter2] += 1.5;
      }
    };

    const beforeA = c.a.stance, beforeB = c.b.stance;
    resolveOne(a, b, a._inp || EMPTY_INPUT);
    if (!this.clinch) return;   // break/finish during a's resolution
    resolveOne(b, a, b._inp || EMPTY_INPUT);
    if (!this.clinch) return;
    if (beforeA !== 'clinch' || beforeB !== 'clinch') return;

    // inactivity — the referee steps in
    const active = (a._inp?.move || b._inp?.move ||
      (!a.isPlayer && this.aiFor[a.side].lastClinchAct > this.clock - 0.6) ||
      (!b.isPlayer && this.aiFor[b.side].lastClinchAct > this.clock - 0.6));
    if (active) c.inactive = 0; else c.inactive += dt;
    if (c.inactive >= RULES.CLINCH_REF_BREAK) {
      this._breakClinch('REFEREE SEPARATES THEM');
    }
  }

  /* ---------------- ground game ---------------- */
  _startGround(top, bottom) {
    bottom.stance = 'groundBottom';
    top.stance = 'groundTop';
    bottom.move = null; bottom.cooldown = 0;
    top.move = null; top.cooldown = 0.6;
    this.ground = {
      top, bottom, pos: 0, escape: 0,
      submitActive: false, submitT: 0,
      inactive: 0,
    };
    this.emit('takedown', { topSide: top.side, bottomSide: bottom.side });
  }

  _standUp(msg) {
    const { top, bottom } = this.ground;
    const g = this.ground;
    // separate them a little
    const dx = top.x - bottom.x, dz = top.z - bottom.z;
    const len = Math.hypot(dx, dz) || 1;
    const push = 0.8 / len;
    top.x += dx * push * 0.5; top.z += dz * push * 0.5;
    bottom.x -= dx * push * 0.5; bottom.z -= dz * push * 0.5;
    this._clampToArena(top); this._clampToArena(bottom);
    top.stance = 'stand'; bottom.stance = 'stand';
    top.yaw = Math.atan2(bottom.x - top.x, bottom.z - top.z);
    bottom.yaw = Math.atan2(top.x - bottom.x, top.z - bottom.z);
    top.cooldown = 1.0; bottom.cooldown = 1.0;
    this.ground = null;
    if (msg) this.emit('standup', { msg });
  }

  _updateGround(dt) {
    const g = this.ground;
    const { top, bottom } = g;

    // control time scores (per-round for the judges + career total)
    top.groundControl += dt;
    top.roundControl = top.roundControl || [];
    top.roundControl[this.round - 1] = (top.roundControl[this.round - 1] || 0) + dt;

    // the top grappler stays facing their opponent
    top.yaw = Math.atan2(bottom.x - top.x, bottom.z - top.z);

    // bottom fighter settles onto the mat (presentation reads lyingT)
    if (bottom.lyingT < 1) bottom.lyingT = Math.min(1, bottom.lyingT + dt / 0.45);

    // the top fighter leans (presentation flag)
    top.groundLean = g.submitActive ? 2 : 1;

    /* struggle */
    const bottomInput = bottom._inp || EMPTY_INPUT;
    if (g.submitActive) {
      g.submitT -= dt;
      if (bottomInput.mash) g.escape += 1;
      // a caught fighter panics — but only a fresh one can scramble hard;
      // submissions are a tired fighter's nightmare
      if (!bottom.isPlayer) {
        const panic = 0.65 + (bottom.stamina / 100) * 0.5 + (bottom.hp / bottom.maxHp) * 0.5;
        g.escape += this.aiFor[bottom.side].params.escapeRate * panic * dt;
      }
      if (g.escape >= GROUND.ESCAPE_TARGET_SUBMIT) {
        this._standUp('ESCAPED THE SUBMISSION!');
        return;
      }
      if (g.submitT <= 0) {
        this.emit('tapout', { side: bottom.side, by: top.side, sub: GROUND.SUB_NAMES[g.pos] });
        this._finish(top, bottom, 'SUBMISSION', { sub: GROUND.SUB_NAMES[g.pos] });
        return;
      }
    } else {
      if (bottomInput.mash) g.escape += 1;
      if (!bottom.isPlayer) g.escape += this.aiFor[bottom.side].params.escapeRate * dt;
      if (g.escape >= GROUND.ESCAPE_TARGET) {
        this._standUp('ESCAPED!');
        return;
      }
    }

    /* top fighter actions */
    const topInput = top._inp || EMPTY_INPUT;
    const acting = topInput.groundAction;
    if (acting) g.inactive = 0; else g.inactive += dt;
    if (g.inactive >= GROUND.REF_STANDUP) {
      this._standUp('REFEREE RESTART');
      return;
    }

    if (top.cooldown > 0) top.cooldown -= dt;
    if (top.stun > 0) { top.stun -= dt; return; }
    if (!g.submitActive && top.cooldown <= 0 && top.stamina >= 5) {
      if (acting === 'gnp') {
        const mv = top.moveById.gnp;
        if (mv && top.stamina >= mv.cost) {
          top.stamina -= mv.cost;
          top.move = { id: 'gnp', t: 0, dur: mv.dur, hitDone: false };
        }
      } else if (acting === 'pass') {
        if (g.pos >= 2) { /* already back mount */ }
        else {
          g.pos += 1;
          top.cooldown = GROUND.PASS_CD;
          this.emit('pass', { side: top.side, pos: g.pos });
        }
      } else if (acting === 'submit') {
        if (g.pos < 1) { this.emit('submitfail', { side: top.side, reason: 'position' }); }
        else {
          g.submitActive = true;
          // a fresh defender survives longer in the hold; a drained one fades
          g.submitT = GROUND.SUBMIT_WINDOW
            + (bottom.hp / bottom.maxHp) * 1.6
            + (bottom.stamina / 100) * 1.0;
          g.escape = 0;
          top.cooldown = GROUND.SUBMIT_WINDOW + 0.5;
          this.emit('submitlock', { side: top.side, pos: g.pos });
        }
      }
    }

    // gnp move progression (reuse strike resolution against the grounded body)
    if (top.move) {
      const mv = top.moveById[top.move.id];
      top.move.t += dt;
      if (!top.move.hitDone && top.move.t >= mv.hitT * mv.dur) {
        top.move.hitDone = true;
        const dmg = mv.dmg * top.def.power * (0.9 + this.rng() * 0.25);
        bottom.hp = Math.max(0, bottom.hp - dmg);
        this._creditDamage(top, dmg);
        top.strikesLanded += 1;
        this.emit('hit', { side: top.side, id: 'gnp', dmg: Math.round(dmg), x: bottom.x, z: bottom.z, heavy: false, ko: false, grounded: true });
        if (bottom.hp <= 0) {
          bottom.stance = 'out';
          this._finish(top, bottom, 'KO', { onMat: true });
          return;
        }
      }
      if (top.move.t >= mv.dur) {
        top.move = null;
        top.cooldown = mv.cd;
      }
    }

    // stamina: top burns slowly holding position, bottom scrambles
    top.stamina = clamp(top.stamina - 1.2 * dt, 0, maxStamina(top));
    bottom.stamina = clamp(bottom.stamina - 0.6 * dt, 0, maxStamina(bottom));
    if (top.stamina <= 0 && !g.submitActive) {
      // exhausted top fighter gets bucked off
      this._standUp('SWEEP — ' + (bottom.def.name || 'FIGHTER ' + (bottom.side + 1)).toUpperCase() + ' BACK TO THE FEET');
    }
  }

  /* ---------------- scoring / results ---------------- */
  _scoreRound() {
    // per-round damage is tracked live in _creditDamage; ground control here
    const idx = this.round - 1;
    for (const f of this.fighters) {
      f.roundDamage[idx] = f.roundDamage[idx] || 0;
      f.roundControl = f.roundControl || [];
      f.roundControl[idx] = f.roundControl[idx] || 0;
    }
  }

  _decision() {
    // judge cards: 3 judges, tiny per-judge bias
    const cards = [];
    let aRounds = 0, bRounds = 0;
    for (let j = 0; j < 3; j++) {
      const judgeCards = [];
      for (let r = 0; r < this.rounds; r++) {
        let aPts = this.A.roundDamage[r] || 0;
        let bPts = this.B.roundDamage[r] || 0;
        // knockdowns this round = 8-point swings; ground control + volume score
        aPts += (this.A.kdByRound?.[r] || 0) * 8 + (this.A.roundControl?.[r] || 0) * 0.5
          + (this.A.roundStrikes?.[r] || 0) * 0.4;
        bPts += (this.B.kdByRound?.[r] || 0) * 8 + (this.B.roundControl?.[r] || 0) * 0.5
          + (this.B.roundStrikes?.[r] || 0) * 0.4;
        const bias = (this.rng() - 0.5) * 0.6;
        aPts += bias; bPts -= bias;
        let scoreA = 10, scoreB = 10;
        if (aPts > bPts * 1.15) { scoreB = (aPts > bPts * 1.8) ? 8 : 9; aRounds++; }
        else if (bPts > aPts * 1.15) { scoreA = (bPts > aPts * 1.8) ? 8 : 9; bRounds++; }
        else { aRounds += 0.5; bRounds += 0.5; }  // even round
        judgeCards.push([scoreA, scoreB]);
      }
      cards.push(judgeCards);
    }
    let winner = null;
    if (aRounds > bRounds) winner = this.A;
    else if (bRounds > aRounds) winner = this.B;
    this.outcome = winner
      ? { type: 'DECISION', winner: winner.side, cards, aRounds, bRounds }
      : { type: 'DRAW', winner: null, cards, aRounds, bRounds };
    this.state = 'over';
    this.emit('decision', { outcome: this.outcome });
  }

  _finish(winner, loser, type, extra = {}) {
    if (this.state === 'over') return;
    this.outcome = { type, winner: winner.side, ...extra };
    this.state = 'over';
    this.emit('over', { outcome: this.outcome, loserSide: loser.side });
  }

  /* knockdown round bookkeeping — called from _knockdown */
  _kdBookkeeping(defSide) {
    const f = this.fighters[defSide];
    f.kdByRound = f.kdByRound || {};
    f.kdByRound[this.round - 1] = (f.kdByRound[this.round - 1] || 0) + 1;
  }
}

/* ------------------------------------------------------------------ */
/* AI — produces the same input shape the player produces.             */
/* Input: { fwd, side, run, blockHeld, move, groundAction, mash }      */
/* v1.4: combo sequences, ring cutting, hurt pursuit, punish windows,  */
/* adaptive aggression based on the scorecards, clinch game.           */
/* ------------------------------------------------------------------ */
export class AIController {
  constructor({ difficulty = 'normal', rng = Math.random } = {}) {
    this.rng = rng;
    const P = {
      easy:   { react: 0.45, aggr: 0.55, block: 0.15, counter: 0.08, escapeRate: 2.0, breathe: 0.5, riseMash: 3.5, combo: 0.15 },
      normal: { react: 0.75, aggr: 0.85, block: 0.35, counter: 0.18, escapeRate: 2.8, breathe: 0.8, riseMash: 5.0, combo: 0.35 },
      hard:   { react: 0.95, aggr: 0.95, block: 0.55, counter: 0.32, escapeRate: 3.6, breathe: 1.0, riseMash: 6.5, combo: 0.5 },
    }[difficulty];
    this.params = P;
    this.decideTimer = 0;
    this.intent = 'approach';
    this.strafe = 1;
    this.blockUntil = 0;
    this.groundTimer = 0;
    this.comboSeq = null;
    this.comboIdx = 0;
    this.lastClinchAct = 0;
    this.clinchTimer = 0;
  }

  update(dt, sim, me, opp) {
    const now = sim.now();
    const inp = { fwd: 0, side: 0, run: false, blockHeld: false, move: null, groundAction: null, mash: false };
    // a finished combo sequence resets so the next attack decision starts fresh
    if (this.comboSeq && this.comboIdx >= this.comboSeq.length && !me.move) {
      this.comboSeq = null;
    }

    /* grounded states */
    if (me.stance === 'down') {
      // beat the count: mash rate = per-knockdown heart (fall back to params)
      const rate = me.riseRate || this.params.riseMash;
      me.aiTimer = (me.aiTimer || 0) + dt * rate;
      if (me.aiTimer >= 1) { me.aiTimer -= 1; inp.mash = true; }
      return inp;
    }
    if (me.stance === 'groundBottom') {
      // the struggle is modelled by escapeRate in the sim — no mash presses
      return inp;
    }
    if (me.stance === 'groundTop') {
      this.groundTimer -= dt;
      if (this.groundTimer <= 0) {
        this.groundTimer = 0.55 + this.rng() * 0.3;
        const roll = this.rng();
        if (sim.ground.pos === 0) inp.groundAction = 'pass';
        else if (roll < 0.35) inp.groundAction = 'gnp';
        else if (roll < 0.55) inp.groundAction = 'pass';
        else inp.groundAction = 'submit';
      }
      return inp;
    }

    /* clinch game: knees, short punches, trips, or push off when drained */
    if (me.stance === 'clinch') {
      this.clinchTimer -= dt;
      if (this.clinchTimer <= 0) {
        this.clinchTimer = 0.5 + this.rng() * 0.35;
        this.lastClinchAct = now;
        const roll = this.rng();
        if (me.stamina < 30) {
          inp.fwd = -1;                    // push off (break meter)
        } else if (roll < 0.45 && me.moveById.knee) {
          inp.move = 'knee';
        } else if (roll < 0.72) {
          inp.move = 'jab';
        } else if (me.moveById.throw) {
          inp.move = 'throw';              // trip
        } else {
          inp.move = 'jab';
        }
      }
      return inp;
    }

    if (me.stance !== 'stand') return inp;

    const d = Math.hypot(opp.x - me.x, opp.z - me.z);
    const lowTank = me.stamina < 30 * this.params.breathe;

    /* adaptive aggression: chase the scorecards when behind (but never
       coast on a lead — that read as passive and produced draws) */
    const rIdx = sim.round - 1;
    const myPts = (me.roundDamage[rIdx] || 0) + (me.kdByRound?.[rIdx] || 0) * 8;
    const oppPts = (opp.roundDamage[rIdx] || 0) + (opp.kdByRound?.[rIdx] || 0) * 8;
    const behind = oppPts - myPts;
    const aggr = this.params.aggr * (behind > 25 ? 1.35 : (behind < -25 ? 0.9 : 1));

    /* hurt pursuit: a rocked opponent gets swarmed; a nearly-done one too */
    const oppHurt = opp.hurt > 45 || opp.stun > 0.15 || opp.hp < opp.maxHp * 0.2;

    /* reactions — blocking (relaxed while swarming a hurt opponent) */
    if (opp.move && !oppHurt && d < (opp.moveById[opp.move.id]?.reach || 2) * opp.def.reach + 0.3) {
      const mv = opp.moveById[opp.move.id];
      const startup = mv ? opp.move.t < mv.hitT * mv.dur : false;
      if (startup) {
        // boxers read kicks especially well (they live in the pocket)
        const kickRead = me.def.style === 'Boxer' && mv.kind === 'kick' ? 2.2 : 1;
        if (this.rng() < this.params.block * kickRead * dt * 22) {
          this.blockUntil = now + (mv.hitT * mv.dur - opp.move.t) + 0.15;
        }
      }
    }
    if (now < this.blockUntil) inp.blockHeld = true;

    /* decisions */
    this.decideTimer -= dt;
    if (this.decideTimer <= 0) {
      this.decideTimer = 0.22 + this.rng() * 0.2;
      const roll = this.rng();
      if (oppHurt) this.intent = 'rush';
      else if (lowTank) this.intent = roll < 0.6 * this.params.breathe ? 'retreat' : (roll < 0.85 ? 'strafe' : 'poke');
      // boxers box on the outside: jab-and-move at poke range instead of
      // walking into kicks and power shots (jab effective reach ≈ 1.75)
      else if (me.def.style === 'Boxer' && d > 1.45 && d < 1.85 && !oppHurt) {
        this.intent = roll < 0.45 ? 'strafe' : (roll < 0.75 ? 'poke' : 'attack');
      }
      else if (d > 3.4) this.intent = 'chase';
      else if (d > 2.2) this.intent = roll < 0.7 * aggr ? 'chase' : (roll < 0.85 ? 'strafe' : 'retreat');
      else if (d > 1.45) this.intent = roll < 0.5 * aggr ? 'attack' : (roll < 0.8 ? 'strafe' : 'retreat');
      else this.intent = roll < 0.2 / aggr ? 'retreat' : (roll < 0.4 ? 'strafe' : 'attack');
      if (me.def.style === 'MMA' && d < 1.6 && roll > 0.92 && me.moveById.throw) this.intent = 'takedown';
      if (roll > 0.5) this.strafe = this.rng() < 0.5 ? -1 : 1;
    }

    /* punish window: opponent recovering from a big swing — attack now */
    if (!me.move && me.cooldown <= 0 && opp.cooldown > 0.8 && !opp.move && d < 1.9 && me.stun <= 0) {
      const punish = this._pickStrike(sim, me, opp, d, true);
      if (punish && me.stamina >= punish.cost) { inp.move = punish.id; return inp; }
    }

    /* act on intent */
    if (me.move || me.stun > 0 || me.cooldown > 0) {
      // keep feeding the combo: queue the next strike mid-swing
      if (me.move && this.comboSeq && this.comboIdx < this.comboSeq.length) {
        const next = me.moveById[this.comboSeq[this.comboIdx]];
        if (next && me.stamina >= next.cost && me.move.t > next.hitT * next.dur) {
          inp.move = this.comboSeq[this.comboIdx];
          this.comboIdx += 1;
        }
      }
      return inp;
    }
    switch (this.intent) {
      case 'rush': {
        inp.fwd = 1;
        inp.run = d > 2.2 && me.stamina > 20;
        const m = this._pickStrike(sim, me, opp, d, true);
        if (m && me.stamina >= m.cost) inp.move = m.id;
        break;
      }
      case 'chase': {
        inp.fwd = 1;
        // slip inside the shot: boxers dash in while the opponent swings
        inp.run = (d > 3.6 && me.stamina > 30)
          || (me.def.style === 'Boxer' && !!opp.move && me.stamina > 25 && d > 1.6);
        // ring cutting: a cornered opponent gets their exit angled off
        const oppR = Math.hypot(opp.x, opp.z);
        if (oppR > sim.arenaRadius - 1.0) inp.side = this.strafe;
        break;
      }
      case 'retreat': inp.fwd = -1; break;
      case 'strafe': inp.fwd = 0.15; inp.side = this.strafe; break;
      case 'poke': inp.move = 'jab'; break;
      case 'takedown': {
        const th = me.moveById.throw;
        if (th && d <= th.reach * me.def.reach + 0.2 && me.stamina >= th.cost) inp.move = 'throw';
        else this.intent = 'chase';
        break;
      }
      case 'attack': {
        // start a combo sequence sometimes, otherwise a single pick
        if (!this.comboSeq && this.rng() < this.params.combo) {
          this.comboSeq = this._pickCombo(me);
          this.comboIdx = 0;
        }
        let m = null;
        if (this.comboSeq && this.comboIdx < this.comboSeq.length) {
          m = me.moveById[this.comboSeq[this.comboIdx]];
          if (m) this.comboIdx += 1; else { this.comboSeq = null; }
        }
        if (!m) m = this._pickStrike(sim, me, opp, d);
        if (m && me.stamina >= m.cost) inp.move = m.id;
        else { this.intent = 'chase'; this.comboSeq = null; }
        break;
      }
    }
    return inp;
  }

  _pickCombo(me) {
    const has = (id) => !!me.moveById[id];
    const seqs = [
      ['jab', 'cross'],
      ['jab', 'jab', 'cross'],
      ['jab', 'cross', 'hook'],
      ['cross', 'hook'],
      ['jab', 'bodyHook'],
    ];
    if (has('legKick')) seqs.push(['legKick', 'cross'], ['legKick', 'jab', 'cross']);
    if (has('elbow')) seqs.push(['jab', 'elbow']);
    const ok = seqs.filter(s => s.every(has));
    return ok.length ? ok[Math.floor(this.rng() * ok.length)] : null;
  }

  _pickStrike(sim, me, opp, d, fast = false) {
    const mma = me.def.style === 'MMA';
    const inRange = (m) => m && d <= m.reach * me.def.reach + 0.2;
    const opt = (ids) => {
      const list = ids.map(id => me.moveById[id]).filter(inRange);
      return list.length ? list[Math.floor(this.rng() * list.length)] : null;
    };
    // counter window: opponent mid-startup — throw the fastest counter
    if (opp.move && this.rng() < this.params.counter) {
      const fast2 = opt(['jab', 'cross', 'elbow']);
      if (fast2) return fast2;
    }
    if (fast) return opt(['jab', 'cross', 'hook', 'elbow']);
    if (d > 2.1) {
      if (mma) {
        // mix in the low kick to chop the lead leg
        const roll = this.rng();
        if (roll < 0.3) return opt(['legKick']);
        return opt(['roundhouse', 'roundhouse', 'flyingKick']);
      }
      return null;
    }
    if (d > 1.5) return mma && this.rng() < 0.25 ? opt(['legKick']) : opt(['cross', 'straight', 'jab', 'roundhouse']);
    const close = ['hook', 'uppercut', 'bodyJab', 'bodyHook', 'jab'];
    if (mma) close.push('elbow', 'knee', 'elbow');
    return opt(close);
  }
}
