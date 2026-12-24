/* BoxingMMA — Fight Night v1.4 "Deep Fight Engine"
   Renderer/presentation layer. All fight logic lives in src/sim.js —
   a pure, seeded, Node-testable engine (layered damage model, stamina,
   blocking, counters, combos, leg kicks, throws/sprawls, the clinch,
   knockdowns & the count, 3-round scoring, judge cards, ground game,
   tactical AI). This file drives the engine every frame and presents it:
   particles, camera shake, slow-mo finishes, bell audio. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/SkeletonUtils.js';
// M6 cutover: fight authority is the new Fight Engine v2 (session-driven),
// wrapped in the old presenter contract by sim2.js. The old v2 sim remains
// importable at ./sim.js for vocabulary re-exports and A/B comparison.
import { FightSim, BASE_MOVE_STATS, RULES, GROUND, maxStamina } from './sim2.js';
// M9 career: dashboard + persistence, engine policy stays in the sim barrel.
import { careerUI } from './career_ui.js';

/* ------------------------------------------------------------------ */
/* Roster — 8 rigged fighters                                          */
/* ------------------------------------------------------------------ */
const FIGHTERS = [
  { id: 'blue_lightning', name: 'Blue Lightning', style: 'Boxer', glyph: '\u26A1', file: 'blue_lightning_boxer.glb',
    speed: 1.25, power: 0.95, reach: 1.0, blurb: 'Lightning punch combos' },
  { id: 'veteran', name: 'Veteran Boxer', style: 'Boxer', glyph: '\uD83E\uDDB5', file: 'veteran_boxer.glb',
    speed: 1.0, power: 1.05, reach: 1.0, blurb: 'Sharp left hook' },
  { id: 'heavyweight', name: 'Heavyweight Powerhouse', style: 'Boxer', glyph: '\uD83E\uDDB4', file: 'heavyweight_boxer.glb',
    speed: 0.85, power: 1.35, reach: 1.05, blurb: 'Heavy punch combos' },
  { id: 'braided', name: 'Braided Lean-Out', style: 'Boxer', glyph: '\uD83E\uDEE6', file: 'braided_out_boxer.glb',
    speed: 1.1, power: 1.0, reach: 1.0, blurb: 'Counters and uppercuts' },
  { id: 'brazilian', name: 'Brazilian MMA Fighter', style: 'MMA', glyph: '\uD83C\uDDE7\uD83C\uDDF7', file: 'brazilian_mma_fighter.glb',
    speed: 1.1, power: 1.15, reach: 1.15, blurb: 'Flying kicks, takedowns' },
  { id: 'striker', name: 'MMA Striker', style: 'MMA', glyph: '\uD83E\uDD4A', file: 'mma_striker.glb',
    speed: 1.15, power: 1.1, reach: 1.2, blurb: 'Step-in high kicks' },
  { id: 'wrestler', name: 'MMA Wrestler', style: 'MMA', glyph: '\uD83E\uDD3C', file: 'mma_wrestler.glb',
    speed: 0.95, power: 1.25, reach: 0.95, blurb: 'Throws and ground game' },
  { id: 'bjj', name: 'Tattooed BJJ Specialist', style: 'MMA', glyph: '\uD83E\uDD4B', file: 'bjj_specialist.glb',
    speed: 1.0, power: 1.15, reach: 0.9, blurb: 'Elbows and submissions' },
];

/* Real-world sizes, measured from the GLBs (canvas/cage extents) so fighters
   (1.8 m) read correctly against the ring:  scale = raw->meters,
   sink    = meters of base buried below the venue floor (models have tall
             bases; sinking gives a realistic ~1 m platform edge),
   radius  = movement clamp (inscribed in the roped/caged area). */
const ARENAS = [
  { id: 'championship', name: 'Championship Ring', desc: 'Four ropes, bright lights, title fight night.', file: 'championship_ring.glb',
    scale: 4.16, sink: 0.68, radius: 2.8, sizeLabel: 'roped area ~6 m' },
  { id: 'gritty', name: 'Gritty Vintage Ring', desc: 'Worn canvas, smoke and sweat. Old-school boxing.', file: 'gritty_vintage_ring.glb',
    scale: 4.21, sink: 0.64, radius: 2.8, sizeLabel: 'roped area ~6 m' },
  { id: 'octagon', name: 'MMA Caged Octagon', desc: 'Chain-link fence, no ropes, nowhere to run.', file: 'mma_octagon.glb',
    scale: 5.88, sink: 0.52, radius: 4.2, sizeLabel: 'cage ~8.5 m across' },
];

const FACING_OFFSET = 0;
const TARGET_HEIGHT = 1.8;
const CLIP_FPS = 30;

/* ------------------------------------------------------------------ */
/* Moveset — shared attack clips sliced into distinct strikes.         */
/* 7 of 8 rigs are identical (22 bones); clips pool across them.       */
/* Blue Lightning: unique rig, own clips only.                         */
/* ------------------------------------------------------------------ */
const POOL = {
  jab:        ['Punch_Combo', 'heavyweight', 0.00, 0.75],
  cross:      ['Punch_Combo', 'heavyweight', 0.75, 1.55],
  straight:   ['Punch_Combo', 'heavyweight', 1.55, 2.47],
  hook:       ['Left_Hook_from_Guard', 'veteran', null, null],
  uppercut:   ['Counterstrike', 'braided', 0.40, 1.50],
  bodyJab:    ['Counterstrike', 'braided', 2.60, 3.60],
  bodyHook:   ['Counterstrike', 'braided', 4.20, 5.30],
  roundhouse: ['Step_in_High_Kick', 'striker', null, null],
  flyingKick: ['Rising_Flying_Kick', 'brazilian', null, null],
  elbow:      ['Elbow_Strike', 'bjj', null, null],
  knee:       ['Elbow_Strike', 'bjj', 0.90, 1.90],
  legKick:    ['Elbow_Strike', 'bjj', 0.90, 1.90],
  throw:      ['Over_Shoulder_Throw', 'wrestler', null, null],
  gnp:        ['Elbow_Strike', 'bjj', 0.50, 1.20],
};
const POOL_BLUE = {
  jab:      ['Punch_Combo_1', 'blue_lightning', 0.00, 0.70],
  cross:    ['Punch_Combo_1', 'blue_lightning', 0.70, 1.40],
  hook:     ['Punch_Combo_1', 'blue_lightning', 1.40, 2.20],
};

function fighterMoveIds(def) {
  if (def.id === 'blue_lightning') {
    return [
      { id: 'jab' }, { id: 'cross' }, { id: 'hook' },
      { id: 'uppercut', src: 'cross', speed: 1.3 },
      { id: 'bodyJab', src: 'jab', speed: 0.9 },
    ];
  }
  const ids = [
    { id: 'jab' }, { id: 'cross' }, { id: 'straight' }, { id: 'hook' },
    { id: 'uppercut' }, { id: 'bodyJab' }, { id: 'bodyHook' },
  ];
  if (def.style === 'MMA') {
    ids.push({ id: 'roundhouse' }, { id: 'flyingKick' }, { id: 'elbow' }, { id: 'knee' },
      { id: 'legKick' }, { id: 'throw' }, { id: 'gnp' });
  }
  return ids;
}

/* Build moves for a fighter: sim stats + three.js clip + real duration. */
function buildMoves(def, poolClips) {
  const src = def.id === 'blue_lightning' ? POOL_BLUE : POOL;
  return fighterMoveIds(def).map(({ id, src: override, speed }) => {
    const [clipName, sourceFighter, t0, t1] = src[override || id];
    const clip = poolClips.get(`${sourceFighter}/${clipName}`);
    if (!clip) return null;
    let sliced = clip;
    if (t0 !== null && t1 !== null) {
      sliced = THREE.AnimationUtils.subclip(
        clip, `${id}_${clipName}`,
        Math.round(t0 * CLIP_FPS), Math.round(t1 * CLIP_FPS), CLIP_FPS);
    }
    return { ...BASE_MOVE_STATS[id], id, dur: sliced.duration, clip: sliced, speed: speed || 1 };
  }).filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* DOM                                                                 */
/* ------------------------------------------------------------------ */
const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const menuEl = $('menu'), loadingEl = $('loading'), hudEl = $('hud'), resultEl = $('result');
const loadFill = $('load-fill'), loadPct = $('load-pct'), loadLabel = $('load-label');
const koText = $('ko-text'), winnerText = $('winner-text'), cardsEl = $('scorecards');
// M17: down-phase rise meter — the count is the referee's sticky announce;
// this is the player's own fill (riseProgress, one press = 0.2) and it had
// no HUD at all: you mashed blind until 'UP AT n' fired.
const riseMeterEl = document.createElement('div');
riseMeterEl.id = 'rise-meter';
riseMeterEl.innerHTML = '<div class="rise-track"><div id="rise-fill"></div></div><div id="rise-label"></div>';
document.body.appendChild(riseMeterEl);
const riseFillEl = $('rise-fill'), riseLabelEl = $('rise-label');
const toast = $('combo-toast'), vignette = $('vignette'), hintEl = $('controls-hint');
const announceEl = $('announce');
const stFillL = $('st-fill-l'), stFillR = $('st-fill-r');
const roundEl = $('round-label');

/* ------------------------------------------------------------------ */
/* Renderer / scene                                                    */
/* ------------------------------------------------------------------ */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070c);
scene.fog = new THREE.Fog(0x05070c, 26, 60);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ------------------------------------------------------------------ */
/* Model cache + loader                                                */
/* ------------------------------------------------------------------ */
const loader = new GLTFLoader();
const modelCache = new Map();

function loadGLB(url, onProgress) {
  if (modelCache.has(url)) return Promise.resolve(modelCache.get(url));
  return new Promise((res, rej) => {
    loader.load(url, (gltf) => {
      gltf.scene.animations = gltf.animations;
      const entry = { scene: gltf.scene, animations: gltf.animations };
      modelCache.set(url, entry);
      res(entry);
    }, (ev) => { if (ev.total) onProgress?.(ev.loaded / ev.total); },
      (err) => rej(err));
  });
}

function skinnedBox(model, mesh) {
  model.updateMatrixWorld(true);
  if (mesh && typeof mesh.computeBoundingBox === 'function') {
    mesh.computeBoundingBox();
    return mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  }
  if (mesh && !mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  if (mesh) return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  return new THREE.Box3().setFromObject(model);
}

function capTextureSize(root, max = 2048) {
  const seen = new Set();
  root.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) {
      if (!m) continue;
      for (const key of Object.keys(m)) {
        const v = m[key];
        if (v && v.isTexture && v.image && v.image.width && (v.image.width > max || v.image.height > max) && !seen.has(v.uuid)) {
          seen.add(v.uuid);
          try {
            const scale = Math.min(max / v.image.width, max / v.image.height);
            const w = Math.max(1, Math.floor(v.image.width * scale));
            const h = Math.max(1, Math.floor(v.image.height * scale));
            const cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            const ctx = cv.getContext('2d');
            ctx.drawImage(v.image, 0, 0, w, h);
            const tex = new THREE.CanvasTexture(cv);
            tex.colorSpace = v.colorSpace;
            tex.wrapS = v.wrapS; tex.wrapT = v.wrapT;
            tex.flipY = v.flipY;
            tex.offset.copy(v.offset);
            tex.repeat.copy(v.repeat);
            tex.rotation = v.rotation;
            m[key] = tex;
            v.dispose();
          } catch (e) { /* keep original texture */ }
        }
      }
    }
  });
}

function normalizeFighter(model) {
  model.scale.setScalar(1);
  let mesh = null;
  model.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  const box = skinnedBox(model, mesh);
  const size = new THREE.Vector3(); box.getSize(size);
  const s = THREE.MathUtils.clamp(TARGET_HEIGHT / Math.max(size.y, 0.001), 0.05, 5);
  model.scale.setScalar(s);
  const b2 = skinnedBox(model, mesh);
  const c = new THREE.Vector3(); b2.getCenter(c);
  capTextureSize(model);
  model.position.x -= c.x;
  model.position.z -= c.z;
  model.position.y -= b2.min.y;
  const group = new THREE.Group();
  group.add(model);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  return group;
}

function normalizeArena(root, def) {
  root.scale.setScalar(def.scale);
  const b2 = new THREE.Box3().setFromObject(root);
  root.position.x -= (b2.min.x + b2.max.x) / 2;
  root.position.z -= (b2.min.z + b2.max.z) / 2;
  root.position.y -= b2.min.y + def.sink;
  capTextureSize(root);
  root.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; } });
  return root;
}

const _ray = new THREE.Raycaster();
function surfaceHeightAt(arenaRoot, x, z) {
  _ray.set(new THREE.Vector3(x, 12, z), new THREE.Vector3(0, -1, 0));
  const hits = _ray.intersectObject(arenaRoot, true);
  return hits.length ? hits[0].point.y : 0;
}

/* ------------------------------------------------------------------ */
/* Audio — synthesized bell/thump, no assets                           */
/* ------------------------------------------------------------------ */
let audioCtx = null;
function initAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { audioCtx = null; }
}
function bellSound(times = 2) {
  if (!audioCtx) return;
  for (let i = 0; i < times; i++) {
    const t = audioCtx.currentTime + i * 0.3;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(660, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.5);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + 0.6);
  }
}
function thump(freq = 110, dur = 0.16, vol = 0.4) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audioCtx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

/* ------------------------------------------------------------------ */
/* Particles — one pooled THREE.Points burst system                    */
/* ------------------------------------------------------------------ */
const PART_N = 72;
const partPos = new Float32Array(PART_N * 3);
const partCol = new Float32Array(PART_N * 3);
const partVel = [];
const partLife = new Float32Array(PART_N);
for (let i = 0; i < PART_N; i++) { partVel.push(new THREE.Vector3()); partPos[i * 3 + 1] = -100; }
const partGeom = new THREE.BufferGeometry();
partGeom.setAttribute('position', new THREE.BufferAttribute(partPos, 3));
partGeom.setAttribute('color', new THREE.BufferAttribute(partCol, 3));
const partMat = new THREE.PointsMaterial({ size: 0.085, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false });
const points = new THREE.Points(partGeom, partMat);
points.frustumCulled = false;
let partCursor = 0;

function burst(x, y, z, color, n = 10, power = 1) {
  for (let i = 0; i < n; i++) {
    const idx = partCursor; partCursor = (partCursor + 1) % PART_N;
    partPos[idx * 3] = x; partPos[idx * 3 + 1] = y; partPos[idx * 3 + 2] = z;
    partCol[idx * 3] = color.r; partCol[idx * 3 + 1] = color.g; partCol[idx * 3 + 2] = color.b;
    partVel[idx].set((Math.random() - 0.5) * 2.4, Math.random() * 2.2 + 0.6, (Math.random() - 0.5) * 2.4).multiplyScalar(power);
    partLife[idx] = 0.5 + Math.random() * 0.25;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PART_N; i++) {
    if (partLife[i] <= 0) continue;
    partLife[i] -= dt;
    if (partLife[i] <= 0) { partPos[i * 3 + 1] = -100; continue; }
    partVel[i].y -= 7.5 * dt;
    partPos[i * 3] += partVel[i].x * dt;
    partPos[i * 3 + 1] += partVel[i].y * dt;
    partPos[i * 3 + 2] += partVel[i].z * dt;
  }
  partGeom.attributes.position.needsUpdate = true;
  partGeom.attributes.color.needsUpdate = true;
}
const COL_HIT = new THREE.Color(0xffd54a);
const COL_BLOCK = new THREE.Color(0xdfe8ff);
const COL_HEAVY = new THREE.Color(0xff5a3c);

/* ------------------------------------------------------------------ */
/* Actor — three.js presentation of one sim fighter                    */
/* ------------------------------------------------------------------ */
class Actor {
  constructor(def, root, moves, loco) {
    this.def = def;
    this.root = root;
    this.moves = moves;
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const m of moves) {
      const a = this.mixer.clipAction(m.clip);
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = false;
      this.actions[m.id] = a;
    }
    this.actions.walk = this.mixer.clipAction(loco.walk);
    this.actions.run = this.mixer.clipAction(loco.run);
    this.actions.walk.play();
    this.actions.walk.setEffectiveTimeScale(0.0001);
    this.actions.run.stop();
    this.locoState = 'idle';
    this.lastMoveKey = null;
    this.fallT = 0;          // 0 upright → 1 flat on the canvas
    this.ySurface = 0;
    this.lastCastX = 1e9; this.lastCastZ = 1e9;
    this._t = 0;             // presentation clock (wiggle/sway)
  }

  playMove(id, speedScale) {
    const a = this.actions[id];
    if (!a) return;
    a.reset();
    a.setEffectiveTimeScale(speedScale || 1);
    a.setEffectiveWeight(1);
    a.play();
  }

  update(dt, s, arenaRoot) {
    this._t += dt;
    // surface height (raycast cached until the fighter moves meaningfully)
    if (Math.abs(s.x - this.lastCastX) > 0.35 || Math.abs(s.z - this.lastCastZ) > 0.35) {
      this.ySurface = surfaceHeightAt(arenaRoot, s.x, s.z);
      this.lastCastX = s.x; this.lastCastZ = s.z;
    }
    this.root.position.set(s.x, this.ySurface, s.z);
    this.root.rotation.y = s.yaw + FACING_OFFSET;

    // fall / rise / lean visuals driven by sim stance
    const downLike = (s.stance === 'down' || s.stance === 'out' || s.stance === 'groundBottom');
    if (downLike) this.fallT = Math.min(1, this.fallT + dt / 0.45);
    else if (s.stance === 'rising') this.fallT = Math.max(0, this.fallT - dt / 0.75);
    else this.fallT = Math.max(0, this.fallT - dt / 0.4);

    if (s.stance === 'groundTop') {
      // M12: kneel over the fallen body — deeper up the torso in mount,
      // root dropped so the pitched body reads as over, not tipped.
      const target = s.groundLean === 3 ? -1.02 : s.groundLean === 2 ? -1.14 : -0.96;
      this.root.rotation.x += (target - this.root.rotation.x) * Math.min(1, dt * 8);
      this.root.rotation.z += (0 - this.root.rotation.z) * Math.min(1, dt * 8);
      this.root.position.y -= 0.22;
    } else if (s.stance === 'groundBottom') {
      // supine under control: keep the fall pitch AND add a struggle wiggle,
      // stronger while acting (M13: prone face-down when the back is taken)
      const fallTarget = s.groundLean === 3 ? 1.45 : -1.48;
      this.root.rotation.x += (fallTarget * this.fallT - this.root.rotation.x) * Math.min(1, dt * 12);
      const amp = s.move ? 0.1 : 0.03;
      this.root.rotation.z += (Math.sin(this._t * (s.move ? 9 : 5)) * amp - this.root.rotation.z) * Math.min(1, dt * 6);
    } else if (s.stance === 'clinch') {
      // locked up: lean into the tie-up, sway with the struggle
      this.root.rotation.x += (-0.18 - this.root.rotation.x) * Math.min(1, dt * 8);
      this.root.rotation.z += (Math.sin(this._t * 2.3) * 0.035 - this.root.rotation.z) * Math.min(1, dt * 6);
    } else if (s.blocking) {
      this.root.rotation.x += (-0.09 - this.root.rotation.x) * Math.min(1, dt * 10);
    } else {
      this.root.rotation.x += (-1.48 * this.fallT - this.root.rotation.x) * Math.min(1, dt * 12);
    }

    // locomotion state machine
    const want = s.move ? 'attack' : (s.running ? 'run' : (s.moving ? 'walk' : 'idle'));
    if (want !== this.locoState && want !== 'attack') {
      const cur = this.locoState === 'idle' ? this.actions.walk : this.actions[this.locoState];
      const next = want === 'idle' ? this.actions.walk : this.actions[want];
      if (cur && next && cur !== next) cur.fadeOut(0.15);
      if (next) {
        next.reset();
        next.setEffectiveTimeScale(want === 'idle' ? 0.0001
          : want === 'walk' ? this.def.speed * 1.15
          : this.def.speed * 0.95);
        next.fadeIn(0.15);
        next.play();
      }
      this.locoState = want;
    } else if (want === 'idle' && this.locoState === 'idle') {
      this.actions.walk.setEffectiveTimeScale(0.0001);
    }

    // strike clips start when the sim starts a move
    const key = s.move ? s.move.id : null;
    if (key && key !== this.lastMoveKey) this.playMove(key, s.speedScale || 1);
    this.lastMoveKey = key;

    this.mixer.update(dt);
  }

  resetVisual() {
    this.root.rotation.set(0, this.root.rotation.y, 0);
    this.fallT = 0;
    this.lastMoveKey = null;
    this.locoState = 'idle';
  }
}

/* ------------------------------------------------------------------ */
/* Game state                                                          */
/* ------------------------------------------------------------------ */
let P = null, C = null, arenaRoot = null, arenaDef = null;
let sim = null;
let state = 'menu';             // menu | loading | fight | over
let camMode = 0;
let playerSel = null, arenaSel = 'championship', difficulty = 'normal';
let slowmoT = 0;
let shakeT = 0, shakeAmp = 0;
let mashLatch = false;
const keys = {};

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyC' && state === 'fight') { camMode = (camMode + 1) % 2; return; }
  if (state !== 'fight' || !sim) return;
  if (e.code === 'Space') e.preventDefault();
  const atkCodes = ['Space', 'KeyJ', 'KeyK', 'KeyU', 'KeyI', 'KeyL', 'KeyH', 'KeyO', 'KeyP', 'KeyE', 'KeyN', 'KeyG'];
  if (atkCodes.includes(e.code)) {
    const f = sim.A;
    if (f.stance === 'down' || f.stance === 'groundBottom') mashLatch = true;
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

function keyToMove(code) {
  const map = {
    Space: 'jab', KeyJ: 'jab', KeyK: 'cross', KeyU: 'hook', KeyI: 'uppercut',
    KeyL: 'bodyJab', KeyH: 'bodyHook', KeyO: 'roundhouse', KeyP: 'flyingKick',
    KeyE: 'elbow', KeyN: 'knee', KeyV: 'legKick', KeyG: 'throw',
  };
  const id = map[code];
  return id && sim?.A.moveById[id] ? sim.A.moveById[id] : null;
}

/* Player input for the sim */
function playerInput() {
  const f = sim.A;
  const inp = { fwd: 0, side: 0, run: false, blockHeld: false, move: null, groundAction: null, mash: false };
  if (f.stance === 'clinch') {
    // lock-up: short punches, knees, elbows, trips — movement presses push off
    mashLatch = false;
    inp.fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    inp.side = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (keys.Space || keys.KeyJ) inp.move = 'jab';
    else if (keys.KeyN) inp.move = 'knee';
    else if (keys.KeyE) inp.move = 'elbow';
    else if (keys.KeyG) inp.move = 'throw';
    return inp;
  }
  // M18: DOWN — the engine owns the count; the player's presses feed
  // session.bumpGetUp() (window pulls earlier, bounded — see resolve.ts).
  // Queued attacks are still cleared engine-side during the count.
  if (f.stance === 'down') {
    // M18: DOWN — each keydown of an attack/movement key latches ONE press
    // (keydown handler); the shim forwards it to the engine's bumpGetUp,
    // pulling the get-up window earlier (bounded). The prompt is honest now.
    const mash = mashLatch;
    mashLatch = false;
    return { fwd: 0, side: 0, run: false, blockHeld: false, move: null, groundAction: null, mash };
  }
  // M12: ground stances (groundTop/groundBottom) fall through to the
  // generic path — the engine's M10/M11 player mapping consumes the same
  // intents and queued strikes (top: J punch, W posture; bottom: J guard
  // strike, W sweep, S get-up, A/D guard sub). The old groundAction/mash
  // vocab was dead: this bridge only forwards move/intents.
  mashLatch = false;
  inp.fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  inp.side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  inp.run = !!(keys.ShiftLeft || keys.ShiftRight);
  inp.blockHeld = !!keys.KeyB;
  // held attack keys auto-repeat; the sim's cooldown gates make that a jab
  // rhythm rather than a button-mash exploit
  for (const code of ['Space', 'KeyJ', 'KeyK', 'KeyU', 'KeyI', 'KeyL', 'KeyH', 'KeyO', 'KeyP', 'KeyE', 'KeyN', 'KeyV', 'KeyG']) {
    if (keys[code]) {
      const m = keyToMove(code);
      if (m) { inp.move = m.id; break; }
    }
  }
  return inp;
}

/* ------------------------------------------------------------------ */
/* Menu                                                                */
/* ------------------------------------------------------------------ */
function movesSummary(def) {
  return fighterMoveIds(def)
    .filter(m => BASE_MOVE_STATS[m.id].kind !== 'ground')
    .map(m => BASE_MOVE_STATS[m.id].label).join(' · ');
}

function buildMenu() {
  const roster = $('roster');
  roster.innerHTML = '';
  FIGHTERS.forEach(f => {
    const el = document.createElement('div');
    el.className = 'fighter-card';
    el.dataset.id = f.id;
    el.innerHTML = `
      <div class="fc-glyph">${f.glyph}</div>
      <div class="fc-name">${f.name}</div>
      <div class="fc-style">${f.style}</div>
      <div class="fc-stats">
        <div class="stat">SPD<b>${f.speed.toFixed(2)}</b></div>
        <div class="stat">PWR<b>${f.power.toFixed(2)}</b></div>
        <div class="stat">RCH<b>${f.reach.toFixed(2)}</b></div>
      </div>
      <div class="fc-moves">${movesSummary(f)}</div>`;
    el.onclick = () => {
      playerSel = f;
      roster.querySelectorAll('.fighter-card').forEach(c => c.classList.remove('selected'));
      el.classList.add('selected');
      const btn = $('fight-btn');
      btn.disabled = false;
      btn.textContent = `FIGHT AS ${f.name.toUpperCase()}`;
    };
    roster.appendChild(el);
  });

  const arenaRow = $('arenas');
  arenaRow.innerHTML = '';
  ARENAS.forEach(a => {
    const el = document.createElement('div');
    el.className = 'arena-card' + (a.id === arenaSel ? ' selected' : '');
    el.innerHTML = `<div class="ac-name">${a.name}</div><div class="ac-desc">${a.desc}</div>
      <div class="ac-size">${a.sizeLabel}</div>`;
    el.onclick = () => {
      arenaSel = a.id;
      arenaRow.querySelectorAll('.arena-card').forEach(c => c.classList.remove('selected'));
      el.classList.add('selected');
    };
    arenaRow.appendChild(el);
  });

  const diffRow = $('difficulty');
  diffRow.innerHTML = '';
  ['easy', 'normal', 'hard'].forEach(d => {
    const el = document.createElement('div');
    el.className = 'diff-card' + (d === difficulty ? ' selected' : '');
    el.textContent = d.toUpperCase();
    el.onclick = () => {
      difficulty = d;
      diffRow.querySelectorAll('.diff-card').forEach(c => c.classList.remove('selected'));
      el.classList.add('selected');
    };
    diffRow.appendChild(el);
  });
}
buildMenu();

$('fight-btn').onclick = () => { initAudio(); if (playerSel) startFight(); };
$('rematch-btn').onclick = () => resetMatch();
$('menu-btn').onclick = () => backToMenu();
careerUI.init({
  startFight: (plan) => { initAudio(); startFight(plan); },
  showMenu: () => backToMenu(),
});

/* ---------------- fight setup ---------------- */
function setProgress(p) {
  loadFill.style.width = `${Math.round(p * 100)}%`;
  loadPct.textContent = `${Math.round(p * 100)}%`;
}

let careerPlan = null; // M9: active career fight plan (null = exhibition)
let baseHint = ''; // M10: static controls hint; the phase chip appends to it
let lastPhaseLabel = '';

async function startFight(career = null) {
  careerPlan = career;
  state = 'loading';
  $('career')?.classList.add('hidden');
  menuEl.classList.add('hidden');
  resultEl.classList.add('hidden');
  hudEl.classList.add('hidden');

  // M9: a career plan pins the opponent, seed, rounds and rating mods;
  // exhibition keeps the random draw.
  const cpuDef = career
    ? FIGHTERS.find(f => f.id === career.opponentId)
    : FIGHTERS[Math.floor(Math.random() * FIGHTERS.length)];
  // M9: career flow skips the roster select — the prospect wears the
  // Lightning rig (the game's "YOU" model) under the career name.
  const playerDef = career
    ? FIGHTERS.find(f => f.id === 'blue_lightning')
    : playerSel;
  arenaDef = ARENAS.find(a => a.id === arenaSel);

  loadingEl.classList.remove('hidden');
  $('load-label').textContent = 'Loading the roster\u2026';
  setProgress(0);

  const fighterFiles = FIGHTERS.map(f => `/assets/fighters/${f.file}`);
  const tasks = [
    ...fighterFiles.map(u => [u, 0.075]),
    [`/assets/arenas/${arenaDef.file}`, 0.4],
  ];
  const prog = new Array(tasks.length).fill(0);
  const loaded = tasks.map(([url, w], i) =>
    loadGLB(url, (f) => { prog[i] = f * w; setProgress(prog.reduce((a, b) => a + b, 0)); }));

  let results;
  try {
    results = await Promise.all(loaded);
  } catch (e) {
    console.error('Failed to load assets:', e);
    loadLabel.textContent = 'Asset load failed \u2014 check the server log';
    return;
  }
  setProgress(1);

  const fighterEntries = results.slice(0, FIGHTERS.length);
  const arenaModel = results[FIGHTERS.length];

  const poolClips = new Map();
  FIGHTERS.forEach((def, i) => {
    for (const c of fighterEntries[i].animations) {
      poolClips.set(`${def.id}/${c.name}`, c);
    }
  });

  for (const obj of [...scene.children]) scene.remove(obj);
  buildLights();

  arenaRoot = normalizeArena(arenaModel.scene, arenaDef);
  scene.add(arenaRoot);
  scene.add(points);

  const playerEntry = fighterEntries[FIGHTERS.findIndex(f => f.id === playerDef.id)];
  const cpuEntry = fighterEntries[FIGHTERS.findIndex(f => f.id === cpuDef.id)];

  const pMoves = buildMoves(playerDef, poolClips);
  const cMoves = buildMoves(cpuDef, poolClips);
  const loco = (entry) => ({
    walk: entry.animations.find(c => /walk/i.test(c.name)) || entry.animations[0],
    run: entry.animations.find(c => /run/i.test(c.name)) || entry.animations[0],
  });

  // the simulation engine
  sim = new FightSim({
    seed: career ? career.seed : (Date.now() % 100000) | 0,
    fighters: [
      { def: playerDef, moves: pMoves, isPlayer: true },
      { def: cpuDef, moves: cMoves, isPlayer: false },
    ],
    arenaRadius: arenaDef.radius,
    difficulty: career ? 'normal' : difficulty,
    rounds: career ? career.rounds : undefined,
    statsOverride: career ? career.statsOverride : undefined,
    fighterMods: career ? career.fighterMods : undefined,
  });

  const pRoot = normalizeFighter(SkeletonUtils.clone(playerEntry.scene));
  const cRoot = normalizeFighter(SkeletonUtils.clone(cpuEntry.scene));
  P = new Actor(playerDef, pRoot, pMoves, loco(playerEntry));
  C = new Actor(cpuDef, cRoot, cMoves, loco(cpuEntry));
  scene.add(pRoot, cRoot);
  arenaRoot.updateMatrixWorld(true);

  $('hp-name-l').textContent = `${career ? career.playerName : playerDef.name} (YOU)`;
  $('hp-name-r').textContent = `${cpuDef.name} (CPU)`;
  baseHint = playerDef.style === 'MMA'
    ? 'WASD move \u00b7 B block \u00b7 J jab \u00b7 K cross \u00b7 U hook \u00b7 I uppercut \u00b7 L/H body \u00b7 O kick \u00b7 P flying kick \u00b7 E elbow \u00b7 N knee \u00b7 V low kick \u00b7 G throw \u00b7 Clinch: J punch \u00b7 N knee \u00b7 G trip \u00b7 WASD break \u00b7 C camera'
    : 'WASD move \u00b7 B block \u00b7 J jab \u00b7 K cross \u00b7 U hook \u00b7 I uppercut \u00b7 L/H body shots \u00b7 C camera';

  updateHUD();
  snapCamera();
  hudEl.classList.remove('hidden');
  loadingEl.classList.add('hidden');
  state = 'fight';
  bellSound(3);
  announce('ROUND 1 \u2014 FIGHT!', 1.4);
}

function buildLights() {
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(45, 48),
    new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.95, metalness: 0 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x201a14, 0.85);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(6, 12, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -12; key.shadow.camera.right = 12;
  key.shadow.camera.top = 12; key.shadow.camera.bottom = -12;
  key.shadow.camera.far = 40;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x88aaff, 0.6);
  rim.position.set(-8, 6, -8);
  scene.add(rim);
}

/* ---------------- HUD ---------------- */
function updateHUD() {
  // M10: phase chip — controls change in the clinch and on the floor.
  const label = sim && sim.phaseLabel ? sim.phaseLabel : '';
  if (label !== lastPhaseLabel) {
    lastPhaseLabel = label;
    const chip = label === 'CLINCH'
      ? ' \u00b7 CLINCH: J knee \u00b7 W trip \u00b7 S break'
      : label.startsWith('GROUND')
        ? ' \u00b7 ' + label + ': J punch \u00b7 W posture/sweep \u00b7 S get up \u00b7 A/D guard sub'
        : '';
    hintEl.textContent = baseHint + chip;
  }
  if (!sim) return;
  const [A, B] = sim.fighters;
  $('hp-fill-l').style.width = `${clampPct(A.hp / A.maxHp * 100)}%`;
  $('hp-fill-r').style.width = `${clampPct(B.hp / B.maxHp * 100)}%`;
  stFillL.style.width = `${clampPct(A.stamina / maxStamina(A) * 100)}%`;
  stFillR.style.width = `${clampPct(B.stamina / maxStamina(B) * 100)}%`;
  stFillL.classList.toggle('low', A.stamina < 25);
  stFillR.classList.toggle('low', B.stamina < 25);
  $('timer').textContent = Math.max(0, Math.ceil(sim.roundTimeLeft));
  roundEl.textContent = `R${sim.round}/${sim.rounds}`;

  // M17: down-phase meter — honest presentation of the engine's own down
  // state: the REFEREE COUNT (elapsed seconds on the canvas, which the old
  // shim faked with `roundClock mod 10`) and the engine's get-up window
  // progress (sinceTick -> getUpReadyTick; attempts can still fail). The
  // fighter's rise is engine-driven — the meter observes, it does not ask
  // the player to mash (no such mechanic exists engine-side).
  const me = A.isPlayer ? A : B;
  const di = sim.downInfo;
  if (me.stance === 'down' && di) {
    riseMeterEl.classList.add('show');
    riseFillEl.style.width = `${clampPct(di.progress * 100)}%`;
    riseMeterEl.classList.toggle('locked', di.kind === 'flash');
    riseLabelEl.textContent = di.kind === 'flash'
      ? `FLASH — COUNT ${di.count}`
      : `COUNT ${di.count} — WORKING TO RISE · SPACE HELPS`;
  } else {
    riseMeterEl.classList.remove('show');
  }
}
function clampPct(v) { return Math.max(0, Math.min(100, v)); }

let toastTimer = null;
function showToast(text, sticky = false) {
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => toast.classList.remove('show'), 1100);
}
function hideToast() { clearTimeout(toastTimer); toast.classList.remove('show'); }

let announceTimer = null;
function announce(text, secs = 1.2, cls = '') {
  announceEl.textContent = text;
  announceEl.className = cls;
  announceEl.classList.add('show');
  clearTimeout(announceTimer);
  if (secs > 0) announceTimer = setTimeout(() => announceEl.classList.remove('show'), secs * 1000);
}
function announceSticky(text, cls = '') { announce(text, 0, cls); }

function flashVignette() {
  vignette.classList.add('hurt');
  setTimeout(() => vignette.classList.remove('hurt'), 320);
}

/* ---------------- sim events → presentation ---------------- */
function drainEvents() {
  if (!sim) return;
  for (const ev of sim.events) {
    switch (ev.type) {
      case 'hit': {
        const y = 1.35;
        burst(ev.x, y, ev.z, ev.blocked ? COL_BLOCK : (ev.heavy || ev.counter ? COL_HEAVY : COL_HIT),
          ev.blocked ? 6 : 10, ev.blocked ? 0.7 : 1);
        if (ev.counter) shake(0.16, 0.4);
        else if (ev.heavy) shake(0.12, 0.35);
        if (!ev.blocked && (ev.heavy || ev.counter)) thump(95, 0.18, 0.5);
        else if (!ev.blocked) thump(140, 0.1, 0.3);
        if (sim.fighters[1 - ev.side].isPlayer) flashVignette();
        if (sim.fighters[ev.side].isPlayer) {
          showToast(ev.counter ? 'COUNTER!' : ev.blocked ? 'BLOCKED' : `${BASE_MOVE_STATS[ev.id]?.label || ev.id} \u2014 HIT!`);
        }
        break;
      }
      case 'knockdown': {
        const f = sim.fighters[ev.side];
        burst(f.x, 1.0, f.z, COL_HEAVY, 16, 1.4);
        shake(0.3, 0.6);
        thump(70, 0.3, 0.7);
        if (!ev.ko) announce('KNOCKDOWN!', 1.6, 'big');
        break;
      }
      case 'count':
        announceSticky(String(ev.count), 'count');
        break;
      case 'rise':
        announce(`UP AT ${ev.count}`, 1.2, 'big');
        break;
      case 'takedown':
        shake(0.2, 0.5);
        thump(80, 0.25, 0.6);
        if (sim.ground?.top.isPlayer) showToast('TAKEDOWN! J pound \u00b7 K pass \u00b7 S submit', true);
        else showToast('TAKEDOWN! MASH SPACE TO ESCAPE!', true);
        break;
      case 'pass': {
        const posName = GROUND.POS_NAMES[ev.pos];
        if (sim.ground?.top.isPlayer) showToast(`${posName} \u2014 S to submit`, true);
        else showToast(`${posName} \u2014 ESCAPE!`, true);
        break;
      }
      case 'submitlock': {
        const sub = GROUND.SUB_NAMES[ev.pos] || 'SUBMISSION';
        if (sim.ground?.bottom.isPlayer) announceSticky(`${sub} LOCKED IN \u2014 MASH SPACE!`, 'danger');
        else announce(`${sub} ATTEMPT!`, 1.6, 'big');
        break;
      }
      case 'clinch':
        if (sim.A.stance === 'clinch') showToast('CLINCH! J punch \u00b7 N knee \u00b7 G trip \u00b7 WASD push off', true);
        else showToast('CLINCHED UP!', true);
        break;
      case 'clinchbreak':
        hideToast();
        announce(ev.msg, 1.1);
        break;
      case 'sprawl':
        if (sim.fighters[ev.side].isPlayer) announce('SPRAWLED \u2014 CLINCH!', 1.2, 'big');
        break;
      case 'tripfail':
        showToast('TRIP DEFENDED!');
        break;
      case 'wobble':
        if (sim.fighters[ev.side].isPlayer) {
          flashVignette();
          showToast('YOU\u2019RE HURT \u2014 HOLD ON!');
        } else {
          showToast('HE\u2019S ROCKED \u2014 SWARM!');
        }
        break;
      case 'submitfail':
        showToast('PASS TO SIDE CONTROL FIRST (K)');
        break;
      case 'standup':
        hideToast();
        announce(ev.msg, 1.4);
        break;
      case 'guardbreak':
        announce('GUARD BROKEN!', 1.4, 'danger');
        thump(60, 0.25, 0.6);
        break;
      case 'gassed':
        if (sim.fighters[ev.side].isPlayer) showToast('GASSED \u2014 NO STAMINA!');
        break;
      case 'bell':
        bellSound(ev.kind === 'end' ? 2 : 1);
        break;
      case 'break':
        announceSticky(`CORNER \u2014 END OF ROUND ${ev.round - 1}`, 'break');
        break;
      case 'over':
      case 'decision':
        finishScreen();
        break;
    }
  }
  sim.events.length = 0;
}

function shake(amp, dur) {
  shakeAmp = Math.max(shakeAmp, amp);
  shakeT = Math.max(shakeT, dur);
}

/* ---------------- finish / results ---------------- */
function finishScreen() {
  if (state === 'over') return;
  state = 'over';
  hideToast();
  announceEl.classList.remove('show');
  slowmoT = 1.2;
  const oc = sim.outcome;
  if (!oc) { koText.textContent = ''; winnerText.textContent = ''; return; }
  const [A, B] = sim.fighters;
  const nameOf = (side) => side === 0 ? (careerPlan ? careerPlan.playerName : A.def.name) : B.def.name;
  switch (oc.type) {
    case 'KO':
      koText.textContent = 'K.O.';
      winnerText.textContent = `${nameOf(oc.winner).toUpperCase()} WINS \u2014 ROUND ${sim.round}`;
      break;
    case 'TKO':
      koText.textContent = 'T.K.O.';
      // M10: the note says WHY (three-knockdown rule vs ground stoppage).
      winnerText.textContent = `${nameOf(oc.winner).toUpperCase()} WINS \u2014 ${oc.note ? oc.note.toUpperCase() : 'THREE-KNOCKDOWN RULE'}`;
      break;
    case 'SUBMISSION':
      koText.textContent = 'TAP OUT!';
      winnerText.textContent = oc.sub
        ? `${nameOf(oc.winner).toUpperCase()} WINS BY ${oc.sub}`
        : `${nameOf(oc.winner).toUpperCase()} WINS BY SUBMISSION`;
      break;
    case 'DECISION': {
      koText.textContent = 'DECISION';
      // M6 fix: this counted judges won by card side A regardless of who
      // won — blue-side decisions printed "0 OF 3 JUDGES". Count the
      // winner's judges; renderCards stays player-opponent oriented.
      const aCards = oc.cards.filter(jc => {
        const [a, b] = jc.reduce((acc, [x, y]) => [acc[0] + x, acc[1] + y], [0, 0]);
        return oc.winner === 0 ? a > b : b > a;
      }).length;
      winnerText.textContent = `${nameOf(oc.winner).toUpperCase()} WINS BY DECISION \u2014 ${aCards} OF ${oc.cards.length} JUDGES`;
      renderCards(oc.cards);
      break;
    }
    case 'DRAW':
      koText.textContent = 'DRAW';
      winnerText.textContent = 'MAJORITY DRAW \u2014 SEE THE SCORECARDS';
      renderCards(oc.cards);
      break;
  }
  // M9: career recording — the raw SimResult flows into the career layer,
  // which writes the aftermath line and swaps REMATCH for the dashboard.
  if (careerPlan && sim.simResult) {
    careerUI.onFightEnd(sim.simResult);
  } else {
    $('career-line')?.classList.add('hidden');
    $('career-after-btn')?.classList.add('hidden');
    $('rematch-btn').classList.remove('hidden');
  }
  resultEl.classList.remove('hidden');
}

function renderCards(cards) {
  if (!cards) { cardsEl.innerHTML = ''; return; }
  let html = '<div class="cards-title">JUDGES\u2019 SCORECARDS</div><table><tr><th></th>';
  for (let r = 0; r < sim.rounds; r++) html += `<th>R${r + 1}</th>`;
  html += '<th>TOTAL</th></tr>';
  for (let j = 0; j < cards.length; j++) {
    let aT = 0, bT = 0;
    html += `<tr><td>JUDGE ${j + 1}</td>`;
    for (const [a, b] of cards[j]) { aT += a; bT += b; html += `<td>${a}\u2013${b}</td>`; }
    html += `<td><b>${aT}\u2013${bT}</b></td></tr>`;
  }
  html += '</table>';
  cardsEl.innerHTML = html;
}

function resetMatch() {
  resultEl.classList.add('hidden');
  cardsEl.innerHTML = '';
  hideToast();
  announceEl.classList.remove('show');
  const [a, b] = sim.fighters;
  sim = new FightSim({
    seed: (Date.now() % 100000) | 0,
    fighters: [
      { def: a.def, moves: P.moves, isPlayer: true },
      { def: b.def, moves: C.moves, isPlayer: false },
    ],
    arenaRadius: arenaDef.radius,
    difficulty,
  });
  P.resetVisual(); C.resetVisual();
  P.lastCastX = 1e9; P.lastCastZ = 1e9;
  C.lastCastX = 1e9; C.lastCastZ = 1e9;
  slowmoT = 0; shakeT = 0; mashLatch = false;
  updateHUD();
  snapCamera();
  state = 'fight';
  bellSound(3);
  announce('ROUND 1 \u2014 FIGHT!', 1.4);
}

function backToMenu() {
  state = 'menu';
  careerPlan = null;
  careerUI.exit();
  $('career')?.classList.add('hidden');
  careerUI.refreshMenuButtons();
  resultEl.classList.add('hidden');
  hudEl.classList.add('hidden');
  hideToast();
  announceEl.classList.remove('show');
  menuEl.classList.remove('hidden');
}

/* ---------------- camera ---------------- */
const _mid = new THREE.Vector3(), _camTarget = new THREE.Vector3();
function computeCameraWant() {
  const pPos = P.root.position, cPos = C.root.position;
  _mid.addVectors(pPos, cPos).multiplyScalar(0.5);
  const sep = pPos.distanceTo(cPos);
  const feetY = Math.min(pPos.y, cPos.y);
  const r = arenaDef?.radius ?? 3.0;
  const grounded = !!(sim?.ground);
  let want, targetY;
  if (camMode === 0) {
    const axis = cPos.clone().sub(pPos).setY(0).normalize();
    const side = new THREE.Vector3(-axis.z, 0, axis.x);
    const dist = Math.min(r * (grounded ? 1.2 : 1.55) + sep * 0.7, r * 2.3);
    want = _mid.clone().add(side.multiplyScalar(dist));
    want.y = feetY + r * (grounded ? 0.75 : 1.05) + sep * 0.15;
    targetY = feetY + (grounded ? 0.55 : 1.15);
  } else {
    const behind = pPos.clone().sub(cPos).setY(0).normalize();
    want = pPos.clone().add(behind.multiplyScalar(r * 1.35));
    want.y = feetY + r * 0.75;
    targetY = feetY + 1.35;
  }
  const maxR = r * 1.6;
  const rr = Math.hypot(want.x, want.z);
  if (rr > maxR) { want.x *= maxR / rr; want.z *= maxR / rr; }
  return { want, target: _mid.clone().setY(targetY) };
}

function updateCamera(dt) {
  const { want, target } = computeCameraWant();
  const k = 1 - Math.exp(-dt * 4.5);
  camera.position.lerp(want, k);
  _camTarget.lerp(target, k);
  camera.lookAt(_camTarget);
  if (shakeT > 0) {
    shakeT -= dt;
    const a = shakeAmp * Math.max(0, shakeT / 0.6);
    camera.position.x += (Math.random() - 0.5) * a;
    camera.position.y += (Math.random() - 0.5) * a;
    camera.position.z += (Math.random() - 0.5) * a;
    if (shakeT <= 0) shakeAmp = 0;
  }
}

function snapCamera() {
  const { want, target } = computeCameraWant();
  camera.position.copy(want);
  _camTarget.copy(target);
  camera.lookAt(_camTarget);
}

/* ---------------- main loop ---------------- */
const clock = new THREE.Clock();

function step(dt) {
  if (state === 'fight' && sim) {
    const inp = playerInput();
    sim.update(dt, inp, null);           // side 1 is AI, driven inside the sim
    drainEvents();
    if (sim.state === 'over' && state === 'fight') finishScreen();
    P.update(dt, sim.A, arenaRoot);
    C.update(dt, sim.B, arenaRoot);
    // M17: back-mount contact — the sim keeps the takedown-entry separation
    // (often ~0.75 m); pull the rider onto the hips so the hooks read.
    if (sim.ground && sim.ground.pos === 2) {
      const rider = sim.ground.top.isPlayer ? P : C;
      const bed = sim.ground.bottom.isPlayer ? P : C;
      const dx = rider.root.position.x - bed.root.position.x;
      const dz = rider.root.position.z - bed.root.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.3) {
        rider.root.position.x = bed.root.position.x + (dx / d) * 0.3;
        rider.root.position.z = bed.root.position.z + (dz / d) * 0.3;
      }
    }
    updateHUD();
    updateCamera(dt);
  } else if (state === 'over' && sim) {
    P.update(dt, sim.A, arenaRoot);
    C.update(dt, sim.B, arenaRoot);
    updateCamera(dt);
  }
}

function tick() {
  requestAnimationFrame(tick);
  const dtReal = Math.min(clock.getDelta(), 0.5);
  slowmoT = Math.max(0, slowmoT - dtReal);
  const dt = dtReal * (slowmoT > 0 ? 0.35 : 1) * (window.__game?.timeScale || 1);
  const steps = Math.max(1, Math.min(8, Math.ceil(dt / 0.05)));
  const sdt = dt / steps;
  for (let i = 0; i < steps; i++) step(sdt);
  updateParticles(dtReal);
  renderer.render(scene, camera);
}
tick();

// debug/testing handle
window.__game = {
  get sim() { return sim; },
  get P() { return P; }, get C() { return C; },
  get camera() { return camera; }, get state() { return state; },
  get arena() { return arenaRoot; },
  get ground() { return sim?.ground ?? null; },
  get moves() { return sim ? sim.A.moves.map(m => m.id) : []; },
  get difficulty() { return difficulty; },
  timeScale: 1,
};
