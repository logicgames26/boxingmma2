# Fight Engine v2 — Report 02: plan review, notes & roadmap

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Subject:** `FIGHT_ENGINE.md` received and read; Report 01 reconciled against it; notes + roadmap for Fight engine v2.
**Status:** read-only analysis. No code changed. Work stays in my workspace; this report is the update, per the working agreement.

---

## 0. What arrived

- **`FIGHT_ENGINE.md`** — received twice over: uploaded to chat, and live on GitHub after your merge. Read in full. Report 01's Section 0 flag ("plan not found") is resolved: this is the charter, and it is a better one than the roadmap I drafted blind — see Section 1.
- **`ROADMAP.md`** — Phases 1–8 with owners (You / Builder / Agent), decisions list.
- **`DESIGN_LOG.md`** updates — hip fix, rotation-only retarget, new base body with Lean/Heavy/Ripped morphs (part work; a separate lane from the engine).
- My local code copy (`boxingmma-main` zip, 2026-12-10) is still current for code: your push was docs and tools only, no game code changes. I re-verified the audit anchors this session: 51 `Math.random()` calls in `BoxingController.ts`; knockdown threshold `health <= 0 || stunMeter >= 100` at L2212; `weightClass` referenced zero times; variable-dt browser loop at `ArenaViewport.tsx` L325.

## 1. Verdict on the plan

The four decisions are the right ones, and each answers a finding I verified in code:

| Report 01 finding | The plan's answer |
|---|---|
| Sim is frame-locked to the browser; 51 `Math.random()` calls; no replay possible | Steps 0–1: seeded RNG + fixed 60 Hz; `src/sim/` pure TS |
| Rating formulas scattered across ~20 places; no Strength | `ratings.ts`: one table of curves; Strength added with a derived save default |
| No way to measure balance (v2 harness showed Power Boxer winning 98–100%) | Batch runner + numeric balance gates on every PR |
| Career mode cannot simulate fights | `simulateFight()` contract, published at step 8 |
| Cannot reproduce or bisect a balance bug | Determinism test + golden fights |

I also rate the plan's discipline highly: the `simulateFight(...)` contract is stated up front, the gates have numbers, the migration ships in steps with the game always working, and "exact constants come from the first batch runs, not guesses" kills the biggest source of dead-end tuning. I adopt the plan wholesale. Everything below slots my existing ideas into it and adds engineering findings the plan doesn't cover yet.

## 2. Reconciliation — where Report 01 lands in the official architecture

| Report 01 item | Official destination | Plan step |
|---|---|---|
| Deterministic core + first-class event stream | `src/sim/{rng,state,fight}.ts` | 0–4 |
| Strangler slices + parity checks | Migration steps 0–4 (each ships) | 0–4 |
| Node balance harness | `tools/sim/batch.ts` | 5 |
| Balance gates | Gates on every PR | 5 |
| Mass model (`weightClass` unused today) | `state.ts` input + resolve formulas — **not** a rating | 2/4, tune 7 |
| Balance/knockdown rework (force × balance × chin, flash KD, 8-count) | `resolve.ts` | 2, tune 7 |
| Liver shot, body-damage economics, leg checks + mobility penalty | `resolve.ts` + damage zones | 2, tune 7 |
| Stance mechanics (southpaw texture) | `actions.ts` lead/rear weapon values | 2 |
| Cut escalation → vision penalty, doctor stoppage | `resolve.ts` stoppage checks | 2 |
| Back control, typed submissions, posture, scrambles | `state/resolve/actions` — scope decision **D2** | post-gates |
| AI tendency memory, score awareness, corner advice | `ai.ts` gameplans + FightState fields | 3 |
| Honest difficulty (reaction/memory, never stat multipliers) | `ai.ts` knobs | 3 |
| Feints, cancel windows | `actions.ts` + presenter | 2 / post-4 |
| Finish cam + auto-replays from the event stream | Presenter consumer | post-4 |
| Headless contender ladder for career | `simulateFight()` consumer | 8 |
| Fight Lab | `lab.html` + `src/lab/` | 6 |

Nothing from Report 01 is discarded — the plan gives every idea a home. Reorderings only: my "Phase 0" becomes plan steps 0–4; my harness becomes `tools/sim/batch.ts` at step 5; ground-game expansion is deferred behind the balance gates (D2).

## 3. Notes — new ideas and findings (brainstorm v2)

### 3.1 Engineering

1. **Substream RNG.** One master seed; derive independent streams per consumer (`hash(seed, "ai-red")`, `"damage"`, `"judge"`, ...). Without this, adding one new random draw reorders every later draw and silently rewrites history — golden fights would churn on every feature. Also a CI hygiene gate: `Math.random` must never appear under `src/sim/` (grep gate).
2. **No transcendentals in the sim.** `Math.sin`/`cos`/`atan2` are implementation-defined across engines; the plan's test #3 (browser vs Node parity) breaks silently if the sim uses them. Keep sim math to +−×÷ and comparisons; angles as lookup tables if ever needed.
3. **State serialization** (`FightState ↔ JSON`): enables mid-fight save/resume, the Fight Lab scrubber, and dumping the state at the tick before a weird KO when debugging balance.
4. **Shadow mode before cutover.** Before step 4 makes the controller a presenter, run the old controller and the new sim side by side on N seeds and compare distributions (win rate, KO rate, fight length) within tolerance. Step 4 is the risky step; the shadow diff is its safety net.
5. **Headless speed math — the ≥1,000 fights/s target needs event scheduling, not just tight loops.** At 60 Hz, a 12-round fight is up to ~130k ticks; naive per-tick AI for both corners at 1,000 fights/s is ~100M+ decisions/s, beyond comfortable JS. The deterministic fix: **idle fast-forward** (when no strike is in flight, advance the clock to the next scheduled event — a fight where nothing happens costs almost nothing) plus an **AI decision throttle** (every 3–5 ticks unless interrupted). Propose the benchmark lands with `simulateFight()` v0 (M2) and the target is revised from measurement.
6. **Input semantics first.** Define `InputFrame {tick, action, target, direction}` and let the presenter's existing 3-deep buffer feed only accepted frames into the sim. Player corner and AI corner produce the same struct → replay parity holds. Answers the plan's open question: player assist = none, confirmed.

### 3.2 Simulation design

7. **Authority flip is the real behavioural change (risk R1).** Today, world-space collision drives the sim; after step 4 the sim decides hit/miss/damage and the presenter stages visuals to match — including whiffs. Needs an event→cue contract (StrikeLanded/Whiff/Blocked/Parried carry zone and damage; the presenter computes visual contact from transforms at event time). Feasible: the cue system is already event-driven (signature triggers, retargeted poses). QA pass: impact latency ≤ 1 frame, blocks read visually, no glove-through-guard.
8. **Layered damage must feed behaviour.** Body damage → stamina regen and power; leg damage → footwork and takedown defence continuously (not just a TKO at 0); cuts → vision penalty, doctor stoppage. The ratings table has the inputs (Chin, Stamina); the plan leaves these couplings to resolve.ts — I propose they're named explicitly in actions/resolve data, then tuned by the gates.
9. **Knockdown model: force × balance × chin** with flash knockdowns (balance broken, chin holds) vs hurt knockdowns, replacing the L2212 threshold; boxing gets the 8-count. Tuned at step 7.
10. **Ground graph, made explicit.** The plan says "clinch and takedown outcomes" but doesn't enumerate; proposing the concrete graph now keeps the state/resolve surfaces stable: standing → clinch → takedown attempt → guard/half/mount (+ back later), top/bottom; edges = advance/escape/sweep/reverse contested by Grappling/Strength/Stamina; posture as one variable (down = GnP up, sub defence down); curated submissions per position — guard: armbar/triangle/guillotine; mount: armbar/americana; back: RNC (the most common real finish, currently impossible); half: kimura/d'arce. Land the graph with current positions first; back control + typed subs are data additions once gates pass (D2).
11. **Judging from events.** Three judges already exist in code (L2927). Headless scoring should be defined purely from the event log — clean strikes weighted by damage, knockdowns → 10-8, control time in MMA, aggression tiebreak — plus a small seeded per-judge bias so split decisions occur. Method enum: KO/TKO/Doctor/Submission/UD/SD/MD/Draw.
12. **Reach provenance.** Sim input = `reachCm` from the fighter profile; the 3D presenter keeps measuring the model (arm + glove) and asserts it matches the profile within tolerance (an extension of rig_check). Otherwise "measured reach" has no meaning for headless career fighters who have no model.

### 3.3 AI

13. Tendency memory, score awareness, corner advice, honest difficulty, personality sliders (all from Report 01 §3) now bind to one constraint the plan makes explicit: **adaptive state lives in FightState** (deterministic, serializable), never in closures. Gameplans become data; adaptation = gameplan reactions to tendency fields.

### 3.4 Testing and balance

14. **Extra gates beyond the plan's five** (each is one line in batch.ts):
    - opening-10s KO < 1% (no insta-finishes);
    - median fight length within a band per ruleset;
    - draw rate < 2%;
    - reach exploit cap: +15 cm reach → 55–65% win, no more (measured reach must not become the one stat that rules);
    - per-move usage non-degeneracy: within each gameplan, no move > 40% or < 1% of landed strikes (catches dominant-strategy degeneracy like the Power Boxer problem at the move level);
    - dead-stat check per rating: 40 vs 99 in that rating alone must move win rate or fight length measurably (catches dead stats better than the +10 gate);
    - mirror sanity: identical fighters → 50% ± noise.
15. **Golden fights set (6):** boxing UD; boxing KO; boxing flash-KD; MMA submission; MMA TKO/GnP; wrestler-vs-striker style clash. Recorded once gates pass; any change that alters them must say why.
16. **Fight Lab additions over the mock:** event-log timeline scrubber; stamina/damage-over-time charts; seed-in-URL sharing; state inspector at any tick (uses note 3).

### 3.5 Career hooks (ready for step 8)

17. `FightResult` carries injuries (hand, cut, leg) with weeks-out estimates — career consumes them for rest/training decisions.
18. `ratings.ts` is a pure function of (base, modifiers) — career training, age and decline plug in as modifiers without touching the sim.

## 4. Risks on the plan

| # | Risk | Mitigation |
|---|---|---|
| R1 | Authority flip (sim decides, visuals follow) — the largest behavioural rewrite of the whole migration | Event→cue contract doc + QA checklist; lands after step 4, verified in both disciplines |
| R2 | Step 0 (51 RNG call-site swaps in place) can silently change behaviour | Before touching RNG: record scripted input replays, hash event logs, pre/post compare |
| R3 | The ≥1,000 fights/s target likely misses without idle fast-forward + AI throttling | Benchmark at sim v0; revise the target from measurement |
| R4 | Ground-expansion scope at steps 2–4 vs post-gates | Extract with current positions; back control + typed subs after gates (D2) |
| R5 | My workspace copy diverges from repo head once game code resumes | Keep the ZIP-sync habit on each code push; docs-only pushes don't need it |

## 5. Roadmap — Fight engine v2 (my lane, mapped to the plan's steps)

The plan flags steps 0–1 as "can start now" (both FIGHT_ENGINE.md and ROADMAP.md Phase 5 agree). Everything I build is pure TypeScript against `types/boxing.ts` — it needs nothing from the parts work and runs headless in Node from day one. Each milestone ships a numbered report; code stays in my workspace until you route it into the repo.

| M | Maps to | Deliverable (from my workspace) | Accept |
|---|---|---|---|
| **M0 — this report** | — | Notes + log + this roadmap | You've read it |
| **M1 — ratings table** | step 1 | `ratings.ts` draft: full 40–99 curve table, Strength included, derived save default (`round(0.5×power + 0.5×grappling)`), unit tests pinning values at 40/70/85/99 | Tests green; every curve documented |
| **M2 — sim core** | steps 2 (+0 helpers) | `rng.ts` (substreams), `state.ts`, `actions.ts` (current v2 move set ported from controller L198–207 + frame data), `resolve.ts` (hit/block/slip/parry/counter, layered damage, knockdown model, clinch/takedown outcomes), `fight.ts` → `simulateFight()` v0 + event-log schema + `node --test` suite | Same seed twice → identical event hash; headless fight runs in Node; perf benchmark recorded |
| **M3 — AI** | step 3 | `ai.ts`: gameplans ported from `career/gameplans.ts`, perception delay, honest-difficulty knobs, score-awareness/tendency fields in state | AI beats static AI at equal ratings in batch |
| **M4 — batch + gates** | step 5 | `tools/sim/batch.ts`: plan's five gates + my extras, perf benchmark, **first balance report on the current roster** — the Power Boxer 98% class of problems measured on record | Gates executable; report with numbers |
| **M5 — Fight Lab** | step 6 | `lab.html` + `src/lab/` (workspace build; runs the sim directly, no controller dependency): batch panel, style matrix, sensitivity, scrubber | Any seed watchable in browser |
| **M6 — cutover support** | step 4 | Input-recording regression harness, shadow-diff runner, **event→cue presenter contract** doc | Shadow diff within tolerance before the controller swap |
| **M7 — balance & publish** | steps 7–8 | Balance-pass iterations until gates pass; golden fights recorded; `simulateFight()` published for career; docs updated | All gates green; career contract frozen |

Sizing: M1–M2 are the backbone (largest); M3–M4 medium; M5–M7 medium. Dependencies: strictly sequential M1→M4; M5 can start once M2 stabilizes; M6 needs repo routing (your call: a branch I push to, or you relay patches).

**First concrete action on your go: M1 — the `ratings.ts` draft.** It needs nothing but `types/boxing.ts`, which I already have.

## 6. Decisions I need

1. **D1 — Ratings surface:** keep exactly the plan's 9 ratings (no fight-IQ/heart additions); mass enters from `weightClass` as state, not a rating. *(Recommend: yes.)*
2. **D2 — Ground scope:** extract with current positions (guard/half/mount + generic submission); back control + typed submissions + posture as data additions once gates pass. *(Recommend: yes — keeps the step-2 surface stable.)*
3. **D3 — Authority flip:** confirm the sim is the sole authority for contact outcomes and visuals follow (implied by "the 3D game is a viewer and input source"). *(Recommend: confirm.)*
4. **D4 — Player assist:** none; the presenter's input buffer feeds accepted frames only. *(The plan's open detail — recommend: confirm.)*
5. **D5 — RNG topology:** substream-per-consumer vs one shared stream. *(Recommend: substreams — golden logs stop churning.)*
6. **D6 — Code routing for M6:** workspace-only until then (current agreement); at M6 I need a route into the repo (branch push access or patch relay).

---

— End of Report 02. On your go: M1.
