/* Simple opponent AI: approach, keep range, attack with cooldown, reactive blocking. */
const DIFF = {
  easy:   { blockChance: 0.12, atkCd: [1.6, 2.4], runChance: 0.15, feint: 0.30 },
  normal: { blockChance: 0.32, atkCd: [1.0, 1.7], runChance: 0.45, feint: 0.25 },
  hard:   { blockChance: 0.55, atkCd: [0.65, 1.2], runChance: 0.70, feint: 0.18 }
};

export class AIController {
  constructor(difficulty) {
    this.cfg = DIFF[difficulty] || DIFF.normal;
    this.cool = 1.2;
    this.blockT = 0;
    this.thinkT = 0;
    this.mode = 'engage'; // engage | retreat
    this.modeT = 0;
  }

  update(dt, self, opp, dist, oppAttacking) {
    if (self.state === 'ko' || self.state === 'win' || self.state === 'hit') {
      return { move: 0, run: false, attack: false, block: false };
    }
    const intent = { move: 0, run: false, attack: false, block: false };
    const dirToOpp = Math.sign(opp.x - self.x) || 1;
    const reach = self.def.stats.reach * self.profile.reachMul;

    // reactive block
    if (oppAttacking && dist < reach + 0.8) {
      if (this.blockT <= 0 && Math.random() < this.cfg.blockChance * dt * 22) this.blockT = 0.35 + Math.random() * 0.35;
    }
    if (this.blockT > 0) { this.blockT -= dt; intent.block = true; return intent; }

    // mode switching keeps the fight lively
    this.modeT -= dt;
    if (this.modeT <= 0) {
      this.mode = Math.random() < this.cfg.feint && dist < reach + 1.2 ? 'retreat' : 'engage';
      this.modeT = 0.5 + Math.random() * 0.9;
    }

    this.cool -= dt;
    if (dist <= reach + 0.15) {
      if (this.cool <= 0 && this.mode === 'engage') {
        intent.attack = true;
        const [a, b] = this.cfg.atkCd;
        this.cool = a + Math.random() * (b - a);
      } else if (this.mode === 'retreat') {
        intent.move = -dirToOpp;
      } else {
        intent.move = Math.sin(performance.now() / 260) > 0 ? dirToOpp : -dirToOpp; // footwork bounce
      }
    } else {
      intent.move = dirToOpp;
      intent.run = dist > 2.6 && Math.random() < this.cfg.runChance;
    }
    return intent;
  }
}
