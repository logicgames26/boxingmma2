# Fight Engine v2 — Report 01: Notes & Roadmap

**From:** Fight engine engineer seat (cloud AI)
**To:** Project owner / team
**Date:** 2026-12-10
**Source reviewed:** `boxingmma-main` zip (2026-12-10) — full docs plus code recon of `BoxingController.ts` (4,020 lines), `boxing.ts`, `FighterRig.ts`, `ArenaViewport.tsx`, animation library
**Status:** read-only analysis. No code changed yet. Work kept in my own workspace; updates flow out as numbered reports, per the working agreement.

---

## 0. One flag before anything else

`FIGHT_ENGINE.md` was **not in the zip**. What I read as the plan instead:

| Doc | What it gave me |
|---|---|
| `DESIGN_LOG.md` | Full mechanics history: hit detection rework, clinch 6A, wrestling 6C, input buffering, animation library harvest |
| `PARTS_BIN.md` | Parts-bin fighter editor plan, skeleton findings (9 fighters, bone-length spread), Track A/B, asset budgets |
| `CHANGELOG.md` | Current state as of 2026-12-10 (Track A template retrofit shipped) |
| `AGENTS.md` | Repo conventions: docs kept current, lint/build checks, asset budgets, glove/hand rules |

If `FIGHT_ENGINE.md` lives somewhere else (the sister project? `D:\GameAssets`? another branch?), point me at it and I'll reconcile. Otherwise: **the roadmap in Section 4 below is drafted so it can be committed to the repo as `FIGHT_ENGINE.md`** — the project's charter document, same way `PARTS_BIN.md` works today.

---

## 1. What the engine already does (audit summary)

This is a genuinely deep fight engine. Credit where due — most of what I'd normally propose building from scratch is already here:

| Subsystem | State | Evidence |
|---|---|---|
| Strike frame data | 8 punches + 5 kick types with startup/active/recovery, stamina cost, damage/stun/reach multipliers | `BoxingController.ts` ~L198-207 |
| Hit detection | Swept segment collision (tip path vs target path), positional blocking from real glove positions, graze scaling, parry windows, chip-damage escalation on block streaks | DESIGN_LOG 12-09 |
| Defense | Buffered slips (+120ms grace), pull-back, counter windows, guard HP + guard break | DESIGN_LOG Phase 6 |
| Clinch | Contested entry, inside strikes (elbows add cut trauma, knees, stomps), struggle-meter escapes, boxing ref break | DESIGN_LOG 6A |
| Wrestling | Takedowns vs sprawl (grappling, tie-up, stamina, fence, caught-kick), guard→half→mount, sweeps, ground-and-pound with position multipliers, post-KD stomp window | DESIGN_LOG 6C |
| Submissions | Single generic meter; mount/half/guard entry bonuses; crank vs relief; tap at 100% | L2496-2575 |
| Damage | Health, stun meter, leg health with MMA leg-chop TKO, face-zone heat map, career carry-over | L2203-2214, types |
| Stamina | Fatigue curves: 1.45x slower at empty, 0.72x damage below 36 stamina | DESIGN_LOG Phase 6 |
| Feel | Hit-stop frames, camera shake, counters, crowd audio, sweat/blood particles, face-damage decals | L2183-2201 |
| AI | Style-based reactions (slip skill per style), desired-range model with per-model reach, guard-tendency learning, anti-orbit movement, gait tiers, difficulty multipliers | L3028-3376 |
| Judging | 3 judges, close-round variance, 10-point rounds | L2927+ |
| Animation | 47 shared clips, retargeted per skeleton, signature cues with cooldowns | move-library JSON |

## 2. Where it falls short of "realistic fighting and simulation engine"

Five structural findings, each verified in code:

1. **The simulation is not a simulation — it's frame-locked to the browser.** `ArenaViewport.tsx` L325: `dt = min(clock.getDelta(), 0.05)` inside `requestAnimationFrame`. 51 `Math.random()` calls in the controller. Consequences: no replays possible, no headless balance testing, career-world fights can't be simulated, difficulty can't be verified honest, and background-tab throttling already corrupted a validation run (CHANGELOG 12-10 note). This is the single biggest gap, and it's invisible to players — which is why it needs to go first.
2. **Knockdowns are a threshold, not an event.** `health <= 0 || stunMeter >= 100` (L2212). No balance model, no flash-vs-hurt distinction, no 8-count, no mass. Real knockdowns emerge from force meeting compromised balance — a fighter caught leaning mid-slip goes down from a jab; a granite-chinned heavyweight eats a hook clean and stays up.
3. **Weight classes exist in data but not in physics.** `weightClass` appears in profiles; it is referenced **zero** times in `BoxingController.ts`. A flyweight and a heavyweight currently push, clinch, and takedown identically.
4. **The ground game has one submission, not a ground game.** Positions are guard/halfGuard/mount/submission. No back control (so no rear-naked choke — the most common real finish), no submission types (armbar/triangle/kimura), no posture system, no scrambles, no bottom strikes.
5. **Body and leg damage don't feed back into behavior.** Body shots land, zones accumulate, but there's no stamina-drain consequence, no liver-shot delayed collapse, no mobility penalty from leg damage (leg health only TKOs at exactly 0), no checked kicks.

## 3. Ideas bank (brainstorm, grouped)

Each idea tagged (S) small / (M) medium / (L) large. Realism payoff noted honestly.

**Simulation core**
- **Deterministic sim core** (L): extract the fight into a pure module — fixed 60 Hz tick, injected seeded RNG, inputs in, event stream out (strike, block, KD, round, finish as JSON). Unlocks: replay system, Node balance harness (the v1.4 sister project already proves this pattern works), CPU-vs-CPU career sim, honest difficulty verification. Everything else on this list gets cheaper once this exists.
- **Event stream as first-class output** (M): every meaningful state change emits an event. Free downstream features: fight "story" logs for reports, finish replays, scouting telemetry.

**Physics & damage realism**
- **Mass model** (S): derive mass from weight class; scale pushback, clinch control, takedown contests, knock impulses by mass ratio. Cheapest big realism win in the list.
- **Balance & knockdown rework** (M): stance-integrity state degraded by slips, misses, pushback, fatigue. Knockdown = force × balance × chin. Flash knockdown (balance broken, chin holds) = instant wobble + 8-count in boxing instead of a full KD. Weighted catch on clean power shots.
- **Liver shot** (S): heavy body shots to the center/lower body zone → delayed collapse 1.2–2s later. Pure code, huge signature-moment payoff.
- **Body damage economics** (S): body-zone damage drains stamina regen and raises perceived fatigue; body KDs late in fights.
- **Leg kicks & checks** (M): leg-raise check window; checked kick damages the *kicker's* leg and stumbles him. Leg health scales movement speed continuously (gait penalty), not just a TKO at zero.
- **Stance mechanics** (M): open/closed stance changes lead/rear weapon values and counter angles; southpaw matchups get their real texture.
- **Cut escalation** (M): existing cut decals feed a vision penalty (swollen eye already has data), doctor stoppage at severity thresholds; cutman perk interacts with it (career already has the perk slot).

**Ground game**
- **Back control position** (M): the missing position; enables RNC. Position tree becomes guard → half → mount → back, with bottom sweeps from each.
- **Typed submissions** (M): per-position submission set (guard: armbar/triangle; mount: armbar/americana; back: RNC; half: kimura/d'arce), each with catch → progress → finish contest layers. Player input: posture defense + hand-fighting keys (reuse the struggle-meter UI patterns); AI: grappling-scaled.
- **Posture system** (S): top posture down = more GnP damage, less submission defense; posture up = inverse. One variable, fixes the "GnP vs sub" decision that real top control is about.
- **Scrambles** (L): failed takedown/sweep → scramble state where both fighters contest position. Hardest to tune, most spectacular when right.

**AI intelligence**
- **Tendency memory** (M): generalize the existing `aiPlayerHighGuardTime` tracker into a per-opponent tendency table (favorite strikes, body-target rate, slip frequency, takedown attempts). AI adapts mid-fight; scouting reports in career become generated data instead of flavor text.
- **Score awareness** (M): AI knows the cards — presses when behind late, manages when ahead. Makes decisions feel human.
- **Corner advice** (S): between-round banner for the player ("Down two rounds — you need this one"), AI corner shifts AI gameplan. Presentation-level, big perceived-intelligence payoff.
- **Honest difficulty** (S): difficulty = reaction time + memory depth + decision quality; never stat multipliers. Verifiable once the harness exists.
- **Personality sliders** (M): aggression, risk tolerance, clinch/ground affinity layered on the four styles → distinct roster behavior.

**Feel & presentation**
- **Feints** (S): partial strike animation (Block4 clip exists, deliberately unwired) + AI reaction chance. Draws defensive reactions, creates real counter opportunities.
- **Cancel windows & combo routes** (M): jab→jab speed boost, hook-hook-uppercut natural chains, per-strike cancel windows. Buffers already exist; this is tuning + state wiring.
- **Finish cam** (M): slow-mo knockdown/KO + auto-replay of the finish sequence from the event stream. Nearly free once Phase 0 events exist.
- **Reaction variety** (S): 3–4 hurt reactions by zone/force instead of one stun pose.

**Career world**
- **Headless contender sim** (M): every career week, the ladder's off-screen fights run through the sim core; news, rankings, records, streaks become *real* results. The career world starts feeling alive — this is the feature that makes people say "it simulates boxing."
- **Camp effects as sim inputs** (S): existing fatigue/perks/damage carry-over feed the sim; sparring carries small injury risk.

## 4. Roadmap

Five phases. Each ships behind the current behavior (repo rule: nothing breaks while it's built), passes `lint` + `build`, gets CHANGELOG/DESIGN_LOG entries, and is browser-verified in **both** disciplines. Phases 1–3 are the "realistic fighting and simulation engine" commitment; 4–5 are the payoff layers.

**Phase 0 — Deterministic sim core (foundation, ~2 weeks equivalent)**
1. `src/engine/sim/` pure module: fixed-timestep tick, seeded RNG, input queue, event stream. BoxingController becomes the renderer/driver of that module (strangler pattern — extract in slices, parity-check after each).
2. Slice order: strikes/damage → defense/clinch → ground → AI. Golden-replay parity after every slice.
3. Node CLI harness `tools/sim-harness`: N seeded CPU-vs-CPU fights between profiles → JSON stats (finish rates, KD rates, damage curves, round wins).
- **Accept:** same seed twice → byte-identical fight; 1,000 headless bouts run clean; current browser gameplay visually unchanged.
- **Risk:** the 4,020-line controller. Mitigated by slices + parity, not a rewrite.

**Phase 1 — Impact & physics realism (~1–2 weeks)**
Mass model, balance/knockdown rework (flash vs hurt, 8-count), liver shot, body-damage economics, leg checks + mobility penalty, stance mechanics.
- **Accept:** harness shows weight class materially changing outcomes; body/leg finishes occur at sane rates; knockdowns have readable cause (caught off-balance vs hurt).

**Phase 2 — Ground game depth (~2 weeks)**
Back control position, typed submissions with contest layers, posture system, bottom strikes, scrambles (stretch), cage-wall wrestling built on the existing fence-position bonus.
- **Accept:** realistic finish distribution in harness (RNC most common), every path player-controllable and HUD-readable, no animation-blocked states (fallback procedural poses where library clips are missing — flagged as asset needs below).

**Phase 3 — AI intelligence (~1–2 weeks)**
Tendency memory, score awareness, corner advice, personality sliders, honest difficulty.
- **Accept:** adaptive AI beats static AI on identical stats; difficulty provably stat-honest; scouting reports match observed sim behavior.

**Phase 4 — Feel & presentation (~1 week)**
Feints, cancel windows, reaction variety, finish cam + replays, doctor/cut stoppage integration.
- **Accept:** focused-tab playtest in both disciplines; knockdown causes readable; replays play from event stream.

**Phase 5 — Career world simulation (~1 week + tuning)**
Headless contender sim each week, camp→sim inputs, generated scouting reports.
- **Accept:** a career month simulates 20+ off-screen fights headless in seconds; news feed reflects actual sim results; champion lineage emerges.

**Dependency note:** Phases 2–5 all lean on Phase 0's event stream and seeded RNG. Phase 1 is the only one that could technically run before Phase 0, but it would then need re-tuning after extraction — my recommendation is strict order, with Phase 0 slice 1 starting immediately on your go.

## 5. Asset needs to raise with the team (no action yet)

- Ground-game pose coverage for new states: back control (back-mount body position), submission crank poses per type, scramble recovery. The 47-clip library likely has none of these; procedural fallback poses can ship first, but harvest/new-capture should go on the Cloudroom agent's list when Phase 2 starts.
- Nothing needed for Phases 0–1. That's deliberate — code-only phases respect the asset budgets and don't block on anyone.

## 6. Working agreement (as I understand it)

- All work stays in **my workspace** (`workspace/` here): repo copy, engineer log (`workspace/notes/ENGINEER_LOG.md`, already started), simulations, reports.
- Team communication = **numbered reports** (this is Report 01). Code delivery later = patches/branch PRs into `logicgames26/boxingmma` following `AGENTS.md` rules (docs current, lint/build clean, both disciplines verified, size budgets).
- Decision requests to you get collected in a standing section of each report.

## 7. Decisions I need (blocking vs non-blocking)

1. **Blocking:** confirm Phase 0 starts first (it's invisible to players but everything depends on it) — or tell me if you want a visible win first and I'll reorder with a known re-tuning cost.
2. **Blocking:** where should the roadmap live? My proposal: I draft `FIGHT_ENGINE.md` as the repo charter doc on first delivery, matching PARTS_BIN.md style.
3. Non-blocking: CPU-vs-CPU sim timestep policy (run faster than 60 Hz for career sim?).
4. Non-blocking: any scope you want added/cut from the ideas bank before Phase 2 planning.

— End of Report 01. Next report on your go-ahead, or after Phase 0 slice 1 if you want me to proceed immediately.
