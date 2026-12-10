import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Fighter } from './fighter.js';
import { AIController } from './ai.js';
import { HUD } from './hud.js';
import { AssetLoader, fitArena, deckHeight } from './loader.js';

const ROUND_TIME = 90;
const WIN_ROUNDS = 2;

/* ---------- tiny WebAudio synth (no audio files needed) ---------- */
class SFX {
  constructor() { this.ctx = null; this.muted = false; }
  ensure() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* */ } }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  tone(freq, dur, type = 'sine', gain = 0.2, slideTo) {
    const ctx = this.ensure(); if (!ctx || this.muted) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur + 0.02);
  }
  noise(dur, gain = 0.25) {
    const ctx = this.ensure(); if (!ctx || this.muted) return;
    const n = ctx.sampleRate * dur, buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = gain;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    src.connect(f).connect(g).connect(ctx.destination); src.start();
  }
  thud() { this.tone(120, 0.16, 'sine', 0.5, 60); this.noise(0.12, 0.3); }
  clank() { this.tone(880, 0.08, 'square', 0.12, 500); }
  whoosh() { this.noise(0.16, 0.12); }
  bell() { this.tone(1320, 0.5, 'sine', 0.25); setTimeout(() => this.tone(1320, 0.7, 'sine', 0.22), 350); }
  koSound() { this.tone(220, 0.7, 'sawtooth', 0.3, 60); this.noise(0.4, 0.3); }
}

export class Game {
  constructor(container, manifest) {
    this.manifest = manifest;
    this.loader = new AssetLoader();
    this.sfx = new SFX();
    this.keys = {};
    this.state = 'menu';          // menu|loading|intro|fight|roundEnd|matchEnd
    this.shakeT = 0;
    this.topView = false;
    this.onProgress = null;
    this.disposables = [];

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e14);
    this.scene.fog = new THREE.Fog(0x0b0e14, 18, 42);

    this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 120);
    this.camera.position.set(0, 2.4, 8);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.35).texture;
    this.scene.environmentIntensity = 0.5;

    const hemi = new THREE.HemisphereLight(0x8fa3c7, 0x1a1d26, 0.5);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(5, 9, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -9; key.shadow.camera.right = 9;
    key.shadow.camera.top = 9; key.shadow.camera.bottom = -9;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0004;
    const spot = new THREE.SpotLight(0xfff2d8, 260, 22, 0.55, 0.65, 1.6);
    spot.position.set(0, 11, 0);
    spot.target.position.set(0, 0, 0);
    this.scene.add(hemi, key, spot, spot.target);

    // faint outer floor so the arena doesn't float in the void
    this.outerFloor = new THREE.Mesh(
      new THREE.CircleGeometry(30, 48),
      new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 1 })
    );
    this.outerFloor.rotation.x = -Math.PI / 2;
    this.outerFloor.receiveShadow = true;
    this.scene.add(this.outerFloor);

    this.arenaGroup = null;
    this.arena = null;
    this.player = null;
    this.cpu = null;
    this.ai = null;
    this.spark = null;

    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
    addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'KeyC') this.topView = !this.topView;
      if (e.code === 'KeyM') this.sfx.muted = !this.sfx.muted;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /* ---------------- setup / teardown ---------------- */

  disposeFight() {
    for (const f of [this.player, this.cpu]) {
      if (f && f.pivot) this.scene.remove(f.pivot);
    }
    if (this.arenaGroup) this.scene.remove(this.arenaGroup);
    if (this.spark) this.scene.remove(this.spark);
    this.player = this.cpu = this.ai = null;
    this.arenaGroup = null;
    this.spark = null;
    HUD.assetWarn(null);
  }

  async startFight(sel, onProgress) {
    this.onProgress = onProgress;
    this.disposeFight();
    this.state = 'loading';
    HUD.hideResult(); HUD.hideBanner();
    HUD.showFightHud(false);

    const pDef = this.manifest.fighters.find(f => f.id === sel.player);
    const oDef = this.manifest.fighters.find(f => f.id === sel.opp);
    const arenaDef = this.manifest.arenas.find(a => a.id === sel.arena);
    const step = (frac, label) => this.onProgress && this.onProgress(frac, label);

    // arena
    let arenaUrl = arenaDef.file, arenaTried = [];
    this.arenaGroup = new THREE.Group();
    try {
      step(0.05, arenaDef.name);
      const gltf = await this.loader.loadGLB(arenaUrl, (f) => step(0.05 + f * 0.3, arenaDef.name));
      this.arenaGroup.add(gltf.scene);
      arenaTried.push(arenaUrl);
    } catch (e) {
      // try other variants listed in manifest
      const alt = Object.values(arenaDef.variants).map(v => v.file).find(f => f !== arenaUrl);
      if (!alt) throw e;
      const gltf = await this.loader.loadGLB(alt, (f) => step(0.05 + f * 0.3, arenaDef.name));
      this.arenaGroup.add(gltf.scene);
      arenaTried.push(alt);
    }
    const fit = fitArena(this.arenaGroup, arenaDef.targetFloor);
    this.scene.add(this.arenaGroup);
    this.arenaGroup.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; } });
    let deckY = deckHeight(this.arenaGroup, fit.box.getSize(new THREE.Vector3()).x / 2);
    // lift the arena so the fighting surface sits at apron height, above the outer floor
    const lift = 1.05 - deckY;
    this.arenaGroup.position.y += lift;
    this.arenaGroup.updateMatrixWorld(true);
    deckY = 1.05;
    this.arena = { def: arenaDef, deckY, halfSpan: fit.box.getSize(new THREE.Vector3()).x / 2 - 0.35 };
    step(0.4, 'fighters');

    // fighters
    this.player = new Fighter(pDef, -1);
    await this.player.load(this.loader, (f) => step(0.4 + f * 0.3, pDef.name));
    this.cpu = new Fighter(oDef, +1);
    await this.cpu.load(this.loader, (f) => step(0.7 + f * 0.3, oDef.name));
    this.scene.add(this.player.pivot, this.cpu.pivot);
    if (!this.player.real || !this.cpu.real) {
      HUD.assetWarn('Some GLB assets are missing — run scripts/fetch_assets.py. Placeholder dummies in the ring.');
    }

    // hit spark
    this.spark = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd66e, transparent: true, opacity: 0 })
    );
    this.scene.add(this.spark);

    this.ai = new AIController(sel.difficulty);
    this.sel = sel;
    this.pips = { p: 0, c: 0 };
    this.round = 0;
    this.state = 'roundGap';
    this.stateT = 0;
    this.camPos = new THREE.Vector3(0, 2.4, 8);
    step(1, 'ready');
  }

  beginRound() {
    this.round++;
    const mid = 0;
    const startX = Math.max(1.6, this.arena.halfSpan * 0.42);
    this.player.resetRound(mid - startX);
    this.cpu.resetRound(mid + startX);
    this.player.pivot.position.set(this.player.x, this.arena.deckY, 0);
    this.cpu.pivot.position.set(this.cpu.x, this.arena.deckY, 0);
    this.timer = ROUND_TIME;
    this.state = 'intro';
    this.stateT = 0;
    HUD.setNames(this.player.def.name, this.cpu.def.name);
    HUD.setPips(this.pips.p, this.pips.c);
    HUD.setHealth('L', 100, 100); HUD.setHealth('R', 100, 100);
    HUD.setTimer(this.timer);
    HUD.showFightHud(true);
    this.sfx.bell();
    HUD.banner(`ROUND ${this.round}`, 'Get ready', 1500);
  }

  /* ---------------- input ---------------- */

  playerIntent() {
    const k = this.keys;
    let move = 0;
    if (k.KeyD || k.ArrowRight) move += 1;
    if (k.KeyA || k.ArrowLeft) move -= 1;
    return {
      move,
      run: !!(k.KeyW || k.ArrowUp),
      attack: !!(k.KeyJ || k.Space),
      block: !!(k.KeyK || k.KeyL || k.ShiftLeft)
    };
  }

  /* ---------------- main loop ---------------- */

  tick() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.state === 'menu' || this.state === 'loading') { this.renderer.render(this.scene, this.camera); return; }

    if (this.state === 'roundGap') { this.stateT += dt; if (this.stateT > 0.9) this.beginRound(); }
    if (this.state === 'intro') {
      this.stateT += dt;
      const busy = this.updateFighters(dt, { move: 0, run: false, attack: false, block: false }, { move: 0, run: false, attack: false, block: false });
      if (this.stateT > 1.6) {
        this.state = 'fight';
        HUD.banner('FIGHT!', null, 900);
        this.sfx.whoosh();
      }
      this.updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.state === 'fight') this.updateFight(dt);
    if (this.state === 'roundEnd') {
      this.stateT += dt;
      const pi = { move: 0, run: false, attack: false, block: false };
      this.updateFighters(dt, pi, pi);
      if (this.stateT > 2.9) {
        if (this.pips.p >= WIN_ROUNDS || this.pips.c >= WIN_ROUNDS) this.endMatch();
        else { this.state = 'roundGap'; this.stateT = 0; }
      }
    }
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateFight(dt) {
    this.timer -= dt;
    HUD.setTimer(this.timer);

    const pi = this.playerIntent();
    const dist0 = Math.abs(this.cpu.x - this.player.x);
    const ci = this.ai.update(dt, this.cpu, this.player, dist0, this.player.state === 'attack');
    // consume edge-triggered attack keys
    if (pi.attack && !this._jHeld) pi.attack = true; else if (!pi.attack) { /* noop */ }
    this._jHeld = this.keys.KeyJ || this.keys.Space;

    this.updateFighters(dt, pi, ci);
    this.resolveHits();
    this.updateHud();

    if (this.player.state === 'ko' || this.cpu.state === 'ko') {
      this.endRound(this.player.state === 'ko' ? 'c' : 'p', 'KO!');
      return;
    }
    if (this.timer <= 0) {
      const pw = this.player.health, cw = this.cpu.health;
      this.endRound(pw === cw ? null : (pw > cw ? 'p' : 'c'), 'TIME!');
    }
  }

  updateFighters(dt, pi, ci) {
    const bounds = this.arena ? this.arena.halfSpan : 4;
    const minSep = 1.05;

    for (const [f, intent] of [[this.player, pi], [this.cpu, ci]]) {
      if (!f) continue;
      // locomotion
      const canMove = ['idle', 'walk', 'run'].includes(f.state);
      let vx = 0;
      if (canMove && intent.move !== 0) {
        const spd = (intent.run ? 3.1 : 1.55) * f.def.stats.speed;
        vx = intent.move * spd;
        f.x += vx * dt;
      }
      // attack lunge forward
      if (f.state === 'attack') {
        const prof = f.profile;
        const frac = f.attackT / f.attackDur;
        const lo = prof.hits[0] - 0.35, hi = prof.hits[prof.hits.length - 1];
        if (frac > lo && frac < hi) {
          f.x += Math.sign((this.cpu === f ? this.player.x : this.cpu.x) - f.x || f.side) * prof.lunge * dt;
        }
      }
      // knockback
      f.x += f.knockVel * dt;
      f.x = THREE.MathUtils.clamp(f.x, -bounds, bounds);
      f.pivot.position.x = f.x;
      f.pivot.position.y = this.arena ? this.arena.deckY : 0;
      f.update(dt, intent);
    }
    // separation
    if (this.player && this.cpu) {
      const d = this.cpu.x - this.player.x;
      const ad = Math.abs(d);
      if (ad < minSep) {
        const push = (minSep - ad) / 2 * Math.sign(d || 1);
        this.player.x -= push; this.cpu.x += push;
        this.player.pivot.position.x = this.player.x;
        this.cpu.pivot.position.x = this.cpu.x;
      }
    }
    // spark decay
    if (this.spark) {
      const m = this.spark.material;
      m.opacity = Math.max(0, m.opacity - dt * 4);
      this.spark.scale.setScalar(1 + (0.16 - m.opacity) * 2);
    }
    return true;
  }

  resolveHits() {
    const pairs = [[this.player, this.cpu, 'L'], [this.cpu, this.player, 'R']];
    for (const [atk, def] of pairs) {
      if (!atk || !def || atk.state !== 'attack') continue;
      const hits = atk.collectHits();
      for (const hIdx of hits) {
        const dist = Math.abs(def.x - atk.x);
        const reach = atk.def.stats.reach * atk.profile.reachMul;
        const dir = Math.sign(def.x - atk.x) || 1;
        const facing = Math.sign(atk.x - def.x) === dir;
        if (dist > reach + 0.3 || !facing) { this.sfx.whoosh(); continue; }
        if (def.invulnerable) { HUD.banner('', 'DODGED!', 500); this.sfx.whoosh(); continue; }
        const blocked = def.blocking && facing;
        const perHit = atk.def.stats.damage;
        const dmg = perHit * (blocked ? 0.15 : 1);
        const kb = (atk.def.stats.knockback || 0.5) * (blocked ? 0.4 : 1);
        const res = def.takeHit(dmg, kb, dir);
        this.shakeT = blocked ? 0.12 : 0.3;
        if (blocked) {
          this.sfx.clank();
          this.flashSpark(atk.x + dir * 0.7, 0xbfd4ff);
        } else {
          this.sfx.thud();
          this.flashSpark(atk.x + dir * 0.8, 0xffd66e);
          HUD.flash();
        }
        if (res === 'ko') {
          this.sfx.koSound();
          HUD.banner('K.O.!', `${(def === this.cpu ? this.player : this.cpu).def.name} wins the round`, 2600);
        }
      }
    }
  }

  flashSpark(x, color) {
    if (!this.spark) return;
    this.spark.material.color.setHex(color);
    this.spark.material.opacity = 0.9;
    this.spark.position.set(x, (this.arena.deckY || 0) + 1.35, 0);
    this.spark.scale.setScalar(1);
  }

  updateHud() {
    HUD.setHealth('L', this.player.health, this.player.health);
    HUD.setHealth('R', this.cpu.health, this.cpu.health);
  }

  endRound(winner, how) {
    this.state = 'roundEnd';
    this.stateT = 0;
    if (winner === 'p') { this.pips.p++; this.player.winRound(); }
    if (winner === 'c') { this.pips.c++; this.cpu.winRound(); }
    HUD.setPips(this.pips.p, this.pips.c);
    if (how === 'TIME!') {
      const name = winner === null ? 'Draw' : (winner === 'p' ? this.player.def.name : this.cpu.def.name);
      HUD.banner('TIME!', winner === null ? 'Even round — no point' : `${name} takes the round`, 2600);
    }
  }

  endMatch() {
    this.state = 'matchEnd';
    const win = this.pips.p > this.pips.c;
    HUD.result(win ? 'VICTORY' : 'DEFEAT',
      `${this.player.def.name} ${this.pips.p} — ${this.pips.c} ${this.cpu.def.name}`);
    HUD.showFightHud(false);
    HUD.hideBanner();
  }

  /* ---------------- camera ---------------- */

  updateCamera(dt) {
    if (!this.player || !this.cpu) return;
    const mid = (this.player.x + this.cpu.x) / 2;
    const dist = Math.abs(this.cpu.x - this.player.x);
    let want;
    if (this.topView) {
      want = new THREE.Vector3(mid, 10.5, 4.2);
    } else {
      want = new THREE.Vector3(mid * 0.92, 2.15 + dist * 0.14, THREE.MathUtils.clamp(4.6 + dist * 0.9, 6.2, 10.6));
    }
    this.camPos.lerp(want, Math.min(1, dt * 3.2));
    this.camera.position.copy(this.camPos);
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const s = this.shakeT * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    const look = new THREE.Vector3(mid, (this.arena ? this.arena.deckY : 0) + 1.25, 0);
    this.camera.lookAt(look);
  }
}
