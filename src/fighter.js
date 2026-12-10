import * as THREE from 'three';
import { normalizeFighter, stabilizeRoot } from './loader.js';

/* Meshy rig models appear authored facing +Z. If a model shows its back, flip this to Math.PI. */
export const MODEL_FORWARD_FLIP = 0;

/* Attack profiles per manifest attackType. Times are fractions of clip duration. */
export const ATTACKS = {
  punch:   { hits: [0.44],                  invuln: null,          lunge: 0.8,  reachMul: 1.0 },
  kick:    { hits: [0.48],                  invuln: null,          lunge: 1.4,  reachMul: 1.0 },
  throw:   { hits: [0.55],                  invuln: null,          lunge: 1.6,  reachMul: 1.0 },
  combo:   { hits: [0.34, 0.50, 0.66],      invuln: null,          lunge: 0.6,  reachMul: 1.0 },
  counter: { hits: [0.52],                  invuln: [0.0, 0.40],   lunge: 1.0,  reachMul: 1.0 }
};

function makePlaceholder(def) {
  const g = new THREE.Group();
  const hue = [...def.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue / 360, 0.35, 0.55), roughness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd8b090, roughness: 0.8 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.5, 6, 12), mat);
  torso.position.y = 1.15; torso.name = 'torso';
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), skin);
  head.position.y = 1.62; head.name = 'head';
  const armGeo = new THREE.CapsuleGeometry(0.07, 0.42, 4, 8);
  const armL = new THREE.Mesh(armGeo, mat); armL.name = 'armL';
  armL.position.set(-0.34, 1.18, 0.05); armL.rotation.z = 0.5;
  const armR = new THREE.Mesh(armGeo, mat); armR.name = 'armR';
  armR.position.set(0.34, 1.18, 0.05); armR.rotation.z = -0.5;
  const legGeo = new THREE.CapsuleGeometry(0.09, 0.45, 4, 8);
  const legL = new THREE.Mesh(legGeo, mat); legL.position.set(-0.12, 0.35, 0);
  const legR = new THREE.Mesh(legGeo, mat); legR.position.set(0.12, 0.35, 0);
  g.add(torso, head, armL, armR, legL, legR);
  g.userData.parts = { armL, armR };
  return g;
}

export class Fighter {
  constructor(def, side) {
    this.def = def;
    this.side = side;              // -1 = player (left, faces +X), +1 = CPU (right, faces -X)
    this.real = false;
    this.health = 100;
    this.state = 'idle';           // idle|walk|run|attack|block|hit|ko|win
    this.stateT = 0;               // time in current state
    this.attackT = 0;
    this.attackDur = 1;
    this.hitIdx = 0;               // next hit fraction index to fire
    this.knockVel = 0;
    this.blocking = false;
    this.pips = 0;
    this.flashT = 0;
    this.x = 0;
    this.walkPhase = 0;
    this.idleTime = 0;
  }

  async load(loader, onProg) {
    let gltf = null;
    try {
      gltf = await loader.loadGLB(this.def.model, onProg);
      this.real = true;
    } catch (e) {
      console.warn('[fighter] model missing, using placeholder:', this.def.model, e && e.message);
    }
    this.root = gltf ? gltf.scene : makePlaceholder(this.def);
    normalizeFighter(this.root, 1.8);

    this.pivot = new THREE.Group();
    this.pivot.add(this.root);
    this.setFacingBase();
    this.root.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
    });

    if (this.real) {
      this.mixer = new THREE.AnimationMixer(this.root);
      const clips = gltf.animations || [];
      for (const c of clips) stabilizeRoot(c);
      const byName = (re) => clips.find((c) => re.test(c.name));
      const walkClip = byName(/walk/i);
      const runClip = byName(/run/i);
      const atkClip = byName(new RegExp(this.def.special.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))
        || clips[clips.length - 1];
      this.attackDur = atkClip ? atkClip.duration : 0.8;
      this.aIdle = walkClip ? this.mixer.clipAction(walkClip) : null;
      this.aRun = runClip ? this.mixer.clipAction(runClip) : this.aIdle;
      this.aAtk = atkClip ? this.mixer.clipAction(atkClip) : null;
      if (this.aIdle) { this.aIdle.play(); this.aIdle.timeScale = 0.12; }
      if (this.aRun && this.aRun !== this.aIdle) this.aRun.play();
      if (this.aAtk) { this.aAtk.setLoop(THREE.LoopOnce, 1); this.aAtk.clampWhenFinished = true; }
    }
    return this;
  }

  setFacingBase() {
    this.pivot.rotation.y = (this.side === -1 ? Math.PI / 2 : -Math.PI / 2) + MODEL_FORWARD_FLIP;
  }

  get profile() { return ATTACKS[this.def.attackType] || ATTACKS.punch; }
  get inAttack() { return this.state === 'attack'; }
  get invulnerable() {
    if (this.state !== 'attack') return false;
    const f = this.attackT / this.attackDur;
    const iv = this.profile.invuln;
    return !!(iv && f >= iv[0] && f <= iv[1]);
  }

  startAttack() {
    if (this.state === 'attack' || this.state === 'hit' || this.state === 'ko' || this.state === 'win') return false;
    this.state = 'attack';
    this.stateT = 0;
    this.attackT = 0;
    this.hitIdx = 0;
    if (this.aAtk) {
      this.aAtk.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    }
    return true;
  }

  /** Hit fractions crossed since last call. */
  collectHits() {
    if (this.state !== 'attack') return [];
    const out = [];
    const f = this.attackT / this.attackDur;
    const hits = this.profile.hits;
    while (this.hitIdx < hits.length && f >= hits[this.hitIdx]) { out.push(this.hitIdx); this.hitIdx++; }
    return out;
  }

  takeHit(dmg, kb, dir) {
    this.health = Math.max(0, this.health - dmg);
    this.knockVel += kb * dir;
    this.flashT = 0.14;
    this.setEmissive(0x7a1c1c);
    if (this.health <= 0) {
      this.state = 'ko'; this.stateT = 0;
      return 'ko';
    }
    if (this.state !== 'attack') { this.state = 'hit'; this.stateT = 0; }
    return 'hit';
  }

  setEmissive(hex) {
    this.root.traverse((o) => {
      if (o.isMesh && o.material && 'emissive' in o.material) {
        if (!o.userData._em0) o.userData._em0 = o.material.emissive.getHex();
        o.material.emissive.setHex(hex);
      }
    });
  }

  clearKO() {
    this.root.rotation.set(0, 0, 0);
    this.root.position.set(0, 0, 0);
  }

  winRound() { this.state = 'win'; this.stateT = 0; }

  resetRound(x) {
    this.health = 100;
    this.state = 'idle'; this.stateT = 0;
    this.knockVel = 0; this.attackT = 0; this.hitIdx = 0;
    this.clearKO();
    this.setEmissive(o => o); // no-op guard
    this.setEmissive(0x000000);
    if (this.aAtk) this.aAtk.stop();
    if (this.aIdle) { this.aIdle.timeScale = 0.12; }
    this.x = x;
  }

  update(dt, intent) {
    this.stateT += dt;
    // knockback decay
    this.knockVel *= Math.pow(0.0008, dt);
    if (Math.abs(this.knockVel) < 0.01) this.knockVel = 0;

    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.setEmissive(0x000000);
    }

    // attack progress
    if (this.state === 'attack') {
      this.attackT += dt;
      if (this.attackT >= this.attackDur) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'hit') {
      if (this.stateT >= 0.28) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'ko') {
      // procedural fall over ~0.8 s
      const t = Math.min(1, this.stateT / 0.8);
      const fallDir = (this.side === -1 ? -1 : 1); // fall backward relative to facing
      this.root.rotation.z = fallDir * 1.45 * (1 - Math.pow(1 - t, 2));
      this.root.position.y = -0.72 * (1 - Math.pow(1 - t, 2));
    } else {
      // intent-driven states
      this.blocking = !!(intent && intent.block && this.state !== 'attack');
      const moving = intent && intent.move !== 0;
      if (this.blocking) {
        this.state = 'block';
      } else if (intent && intent.attack) {
        this.startAttack();
      } else if (moving) {
        const running = !!intent.run;
        this.state = running ? 'run' : 'walk';
      } else {
        this.state = 'idle';
      }
    }

    // animation targets (only for rigged fighters)
    if (this.mixer) {
      const want = {
        idle: 0.14,
        block: 0.10,
        walk: 1.0,
        run: 1.15,
        attack: 1,
        hit: 0.05,
        win: 0.5,
        ko: 0.0
      }[this.state] ?? 0.14;
      if (this.state === 'attack') {
        if (this.aIdle) this.aIdle.timeScale = 0.12;
      } else if (this.aAtk) {
        // let attack action finish clamped; idle handles the rest
      }
      if (this.aIdle) this.aIdle.timeScale += (want - this.aIdle.timeScale) * Math.min(1, dt * 10);
      if (this.aRun && this.aRun !== this.aIdle) {
        const w = this.state === 'run' ? 1 : 0;
        this.aRun.setEffectiveWeight(w);
      }
      this.mixer.update(dt);
    } else {
      this.updatePlaceholder(dt);
    }
  }

  updatePlaceholder(dt) {
    const parts = this.root.userData.parts;
    if (!parts) return;
    const t = performance.now() / 1000;
    if (this.state === 'attack') {
      const f = this.attackT / this.attackDur;
      const swing = Math.sin(Math.min(1, f * 1.4) * Math.PI);
      parts.armR.rotation.z = -0.5 - swing * 1.6;
      parts.armL.rotation.z = 0.5 + swing * 0.8;
    } else if (this.state === 'ko') {
      // fall handled via root rotation in update()
    } else if (this.state === 'run' || this.state === 'walk') {
      parts.armL.rotation.z = 0.5 + Math.sin(t * 9) * 0.5;
      parts.armR.rotation.z = -0.5 - Math.sin(t * 9 + Math.PI) * 0.5;
      this.root.position.y = Math.abs(Math.sin(t * 9)) * 0.03;
    } else {
      parts.armL.rotation.z += (0.5 - parts.armL.rotation.z) * dt * 6;
      parts.armR.rotation.z += (-0.5 - parts.armR.rotation.z) * dt * 6;
      this.root.position.y = Math.sin(t * 2.2) * 0.015;
    }
  }
}
