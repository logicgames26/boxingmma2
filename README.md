# BoxingMMA — Fight Night

A 3D fighting game built with Three.js on top of the Meshy AI art roster
(boxers, MMA strikers/wrestlers, BJJ specialists, boxing rings and a caged
octagon). The art was generated with Meshy AI and synced from Google Drive.

**v1.4 "Deep Fight Engine"** — all fight logic lives in `src/sim.js`, a pure,
seeded, deterministic engine (no three.js) that is tested in Node at scale
(`scripts/sim_harness.mjs` runs hundreds of AI-vs-AI fights to check
balance). `src/main.js` is the presentation layer that drives the engine.

## Simulation mechanics

- **Layered damage model** — three meters: *hurt* (recent head trauma; feeds
  knockdown probability and stumbling), *body damage* (caps the gas tank, so
  body work pays off in later rounds) and *leg damage* (low kicks slow a
  fighter and weaken sprawls). The cutman treats them in the corner.
- **Stamina** — every strike, throw, block, run and mash costs stamina; low
  stamina means slower clips, weaker shots and no sprinting. A gassed fighter
  cannot throw at all.
- **Blocking & counters** — hold **B** for the high guard (heavy shots
  pierce; the guard breaks when blocking drains the last stamina; boxers
  carry a tighter guard). Striking an opponent mid-startup is a **COUNTER**
  (+35%, cancels their attack).
- **Combos** — press the next strike while a swing is past its hit frame and
  it queues as a follow-up with a reduced cooldown; flurries build hurt
  faster. The AI throws real sequences (jab–cross–hook, low kick → cross, …).
- **Leg kicks** (MMA) — chop the lead leg: mobility damage, weaker sprawls.
- **Throws vs sprawls** — a throw is a contest (stamina, hurt, guard, style),
  not a cutscene: fail it and the defender sprawls into a **clinch**.
- **Clinch warfare** — knees, short punches, elbows and trips from the
  lock-up; push off with movement presses; the referee separates passive
  clinches. An exhausted top grappler gets bucked off; ground inactivity
  earns a referee restart.
- **Knockdowns & the count** — clean hits on a hurt fighter drop them:
  referee count, mash to rise (per-knockdown "heart" variance), brief
  immunity on standing. Down at the count or 3 knockdowns in one round and
  it's over (KO / T.K.O.).
- **Rounds & judging** — 3 × 60 s with corner breaks (HP + stamina + damage
  treatment, bell audio), scoring on damage, knockdowns, ground control and
  volume, and 3 independent judges with slight bias (10-9 / 10-8 rounds).
- **Ground game** — throw → mount → side control → back mount; ground &
  pound, passes, and **named submissions** (armbar, arm-triangle, rear-naked
  choke). Submissions are a tired fighter's nightmare: a fresh defender
  scrambles out, a drained one taps.
- **AI** — Easy/Normal/Hard tiers with reaction blocking (boxers read kicks
  especially well), counter-pokes, combo sequences, ring cutting, hurt
  pursuit, punish windows on whiffs, gas-tank management and adaptive
  aggression when behind on the cards.

## Presentation

Hit particles, camera shake, slow-motion on finishes, synthesized bell and
impact audio (no assets), stamina bars, round clock, count announcements and
the scorecard screen.

## Play

```bash
bash scripts/setup-vendor.sh  # once after cloning: installs the ignored Three.js runtime
node server.js          # serves on http://0.0.0.0:3000
```

Open the app, pick a fighter, arena and difficulty, hit FIGHT.

- **WASD / Arrow keys** — move (W closes distance, S retreats, A/D strafe)
- **SHIFT** — run (costs stamina)
- **B (hold)** — block
- **J / SPACE** — jab · **K** — cross · **U** — hook · **I** — uppercut
- **L** — body jab · **H** — body hook
- MMA fighters only: **O** — roundhouse kick · **P** — flying kick ·
  **E** — elbow · **N** — knee · **V** — low kick · **G** — throw/takedown
- In the clinch: **J** — short punch · **N** — knee · **E** — elbow ·
  **G** — trip · **WASD** — push off
- On the ground (top): **J** — ground & pound · **K** — pass · **S** — submission
- On the ground (bottom) / knocked down: **mash SPACE** to escape / rise
- **C** — toggle camera (broadcast / over-the-shoulder)

## Moveset

Boxers carry 7 punch variants (jab, cross, straight, hook, uppercut, body jab,
body hook); MMA fighters add roundhouse/flying kicks, elbow, knee, the low
leg kick, the over-shoulder throw and ground & pound. The moves are sliced
(three.js `AnimationUtils.subclip`) from the 7 attack clips in the asset
pack — 7 of the 8 rigs share an identical 22-bone skeleton, so every
shared-rig clip plays on every shared-rig fighter. Blue Lightning has a
unique 48-bone rig and fights with 5 punch variants cut from its own combo
clip.

## Simulation testing

```bash
node scripts/sim_harness.mjs [batchCount] [matchesPerLine]
```

Runs AI-vs-AI fights through the real engine and prints outcome
distributions (KO/TKO/SUB/DEC/DRAW, knockdowns, takedowns, win splits per
archetype pair and difficulty) so balance regressions surface immediately.

## Roster (8 rigged GLBs, ~13 MB optimized)

| Fighter | Style | Signature move |
| --- | --- | --- |
| Blue Lightning | Boxer | Punch Combo 1 |
| Veteran Boxer | Boxer | Left Hook from Guard |
| Heavyweight Powerhouse | Boxer | Punch Combo |
| Braided Lean-Out | Boxer | Counterstrike |
| Brazilian MMA Fighter | MMA | Rising Flying Kick |
| MMA Striker | MMA | Step-in High Kick |
| MMA Wrestler | MMA | Over-Shoulder Throw |
| Tattooed BJJ Specialist | MMA | Elbow Strike |

## Arenas (3 GLBs, ~53 MB optimized)

- Championship Boxing Ring
- Gritty Vintage Boxing Ring
- MMA Caged Octagon

## Project layout

```
server.js              static dev server (port 3000, .glb MIME aware)
index.html             menu / loading / HUD / result UI
src/sim.js             pure fight-simulation engine (no three.js, Node-testable)
src/main.js            renderer / presentation layer (three.js)
src/style.css          UI styles
vendor/three/          vendored three.module.js + GLTFLoader + SkeletonUtils
public/assets/         fighters/*.glb, arenas/*.glb  (optimized binaries)
assets/manifest.json   asset inventory + optimization notes
scripts/download-assets.sh   re-downloads original GLBs from Google Drive
```

## Asset sync & optimization

Originals live in the Google Drive folder **boxingmma**
(`1jQrWJejUcwDdmFpOUM4SC9UKj2HDOUxn`, ~868 MB with the 2026-12-09 refresh).
`public/assets` ships the optimized set (~65 MB total): every GLB was run
through `gltf-transform` (weld → simplify 15–30% → 2048 px → WebP textures).

To re-download the untouched originals instead:

```bash
pip install gdown
bash scripts/download-assets.sh
```

## Tech notes

- three.js r170 (vendored, no CDN), GLTFLoader + SkeletonUtils for safe
  skinned-mesh clones.
- Fighters auto-normalized to 1.8 m; arenas are scaled per-arena to real-world
  sizes measured from the GLBs (~6 m roped area for rings, ~8.5 m cage for
  the octagon), with part of each base sunk below a dark venue floor so the
  canvas/deck reads ~1 m above the hall floor. Fighter floor height is raycast
  from the arena surface so they stand on the canvas/cage floor.
- Attack clips are pooled: every shared-rig fighter can play every shared-rig
  clip; distinct strikes are cut from the combos with AnimationUtils.subclip.
- Ground game is a state machine (mount/side/back-mount + struggle meter);
  end states: escape, tap-out (submission), K.O. from ground strikes, or
  decision by position at the final bell.
- Substepped fixed loop keeps game time in sync with wall clock even on
  machines that render at low FPS.
- KO finish: loser takes a procedural knockdown fall + knockback shove.
