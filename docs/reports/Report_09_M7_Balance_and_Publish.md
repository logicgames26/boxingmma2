# Fight Engine v2 — Report 09: M7 balance & publish — the chain is complete

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Milestone:** M7 — balance pass until gates pass, golden fights recorded, `simulateFight()` published for career, docs updated (Report 02 milestone table, plan steps 7–8). **The M1 → M7 chain is now complete:** engine 58/58 tests · gates ALL PASS · roster matrix PASS · 12 golden fights · career contract FEV2-1 frozen · the game runs live on the new engine (v1.5 build published).
**Status:** workspace-only per agreement; the v1.5 game zip is in `download/`.

---

## 1. M7-a — the knockdown model (plan step 7's named tuning item)

The flash-KD chance existed since M5, but every knockdown recovered identically. The model is now **force × balance × chin with two kinds**:

- **flash** — balance broke while the fighter was genuinely fresh (health > 55, stun low): short count (0.45×), small rise bonus (+0.1), **failure escalates the retry to hurt odds**. It is the highlight-reel knockdown, not a death sentence.
- **hurt** — real damage behind the shot (threshold crossings, or a flash shot that also hurt): full count, standard chin-curve odds, double-fail = KO.

Tuning was measured, not eyeballed — three iterations with a 400-fight probe (`tools/kd_probe.ts`):

| iteration | Headhunter finishes | verdict |
|---|---|---|
| naive split (+0.4 rise, wide flash bar) | 0.3% (ratio 2.5×) | KO channel collapsed — marginal KDs stopped double-failing into KOs |
| tighter bar + softer boost | 1.5× ratio | D8 FAIL — flash was stealing the danger channel |
| **final: rare flash + fail-escalation** | **1.8–3.5%, ratio 10.5×** | identity restored, ALL PASS |

Probe equilibrium: flash ≈ 48% of knockdowns, all KOs via failed get-ups, mirror finishes ≤ 0.3%. Also verified `threeKdRule` (3 knockdowns in a round → TKO) — the flag existed since M2 but was never enforced; the game plays with it on, and a test pins both behaviors. Six new deterministic tests cover the split.

## 2. M7-b — layered damage couplings verified (plan step 7 item 8)

Both named couplings were already built and marked PROVISIONAL; M7 verified them with data and pinned them with tests: body damage cuts stamina regen by up to 30% (`tickRecovery`), leg damage removes ≥10% of ring closure at 80 damage (`moveFighter`). Pressure's body-work identity now has a full payoff chain: `hookBody` (M6) → body damage → slower gas-tank recovery.

## 3. M7-c — the roster balance pass (the plan's "balance report on the current roster")

**`src/roster.ts` is the frozen roster table** — stats, style and reachScale per game fighter id, exported through the browser barrel so the batch tools and the game consume the identical identity. The new **roster matrix gate** (`tools/roster_matrix.ts`) plays every within-discipline pair both ways (500 fights each) and fails on any sweep outside [20%, 80%].

The pass found real problems, and the fixes were measured at every step:

1. **Literal multiplier→stat derivation swept the heavyweight everywhere** (2–4% wins). Overall ratings were NOT the cause (all 81–85) — the **Headhunter style was**: 3% vs Counter, 25% vs Balanced with the same stats.
2. Style retunes (aggression/range/cadence) didn't move it. Tracing a full fight showed why: **the Headhunter jab-spars (88 of 116 strikes) because range denial keeps him at jab distance, then dies on the stun knockdown chain while out-landing his opponent** (53.6 vs 48.4 damage). Meanwhile the fast counter styles swept him via the startup-interrupt rule — any ≥12-stun hit cancels a startup strike, so slow bombs never complete.
3. Engine fix: **heavy committed shots (dmgMult ≥ 1.3) push through light interruptions** — sitting down on your punch is the slow-power archetype's livelihood; only heavy hits (≥ 18 stun ticks) stop a bomb mid-startup.
4. The archetype still needs full forward commitment to function in the current engine, so **the heavyweight freezes as a Pressure swarmer** (power 96, chin 90, speed 78, stamina 72 — low gas is the counterweight), Counter's answer-everything profile was dialed (punish 0.85 → 0.5, guard 0.35 → 0.28), and the speed axis was compressed (94/68 → 88/78).

**Final matrix: PASS** — boxing shares 35.4% / 44.4% / 47.6% / 64.8% / 76.6% / 52.6%, MMA 56–75%, methods diverse (KO 0–32% by pairing), and every existing gate held through the whole pass (G-ratings series +8 → 87.2%, mirror draws 3.5%, D8 10.5×).

**Structural finding for M8 (recorded, not hidden):** in a one-dimensional ring, forward drive (×1.14) outruns retreat (×0.85), a cornered fighter cannot disengage, and there are no angles to escape a swarm — so the engine prices commitment and power far above speed alone, glass-cannon speedsters cannot escape trades with 96 power, and patient out-boxers need the Counter archetype reworked. The **ring-cut / lateral-spacing slice is the real fix** and tops the M8 agenda.

**D9 difficulty (closes the M6 regression):** the menu knob now reaches the engine as a deterministic CPU-corner ratings handicap — easy −8, normal 0, hard +6 all stats (verified 74.0 / 82.0 / 88.0 overall). No RNG, applied before session creation, so replays stay byte-identical per (seed, difficulty). Deeper honest-difficulty knobs (behavior scalars) remain an M8 option.

## 4. M7-d — career contract frozen: FEV2-1

`CAREER_CONTRACT.md` freezes the career-facing surface (one-directional dependency; changes now need a version bump):

- **`SimResult`** — winner/method/endRound/roundSummaries/events + **`injuries`**: `{ kind: 'cut'|'hand'|'leg', side, weeksOut }` derived deterministically from the damage profile (cut from knockdowns/final health, hand from damage dealt, leg from leg damage). NO RNG — the sim makes a claim; career layers its own policy on top.
- **Ratings are pure (base, modifiers)** — `applyModifiers(base, mods)` is the single additive hook for training/age/camp effects, clamped 1..99, identity by default.
- **`fightResultOf`** maps everything into the career-facing `AdaptedFightResult` (now including per-corner injuries).
- Determinism guarantees written down: seeded byte-identical replays, no-RNG player paths, stable substreams.
- 3 contract tests pin the shapes.

## 5. M7-e — golden fights recorded

**12 golden fights** (`test/goldens/`): the 8 synthetic probes (mirrors, style matchups, lopsided) + **4 roster pairs** (veteran-vs-heavyweight, braided-vs-blue-lightning, striker-vs-wrestler, brazilian-vs-bjj) playing under the game's rules including the three-knockdown rule. The goldens test replays each byte-identically (outcome + event digest); the git diff of a golden regen remains the review artifact for any future tuning change.

## 6. M7-f — publish

- Engine bundle rebuilt into the game: `boxingmma/vendor/sim/sim.js` (**56 KB**), now including the roster table, injuries and modifiers.
- **Live browser smoke on HARD** with real assets and input: roster identities confirmed inside the session (Blue Lightning = Pressure/74 power, CPU chin 88), difficulty knob plumbed, a full fight ran to a **split decision** through the old presenter contract untouched, finish screen correct, fight rendering verified visually ("Uppercut — HIT!" cue pipeline working with the new engine's move vocabulary).
- **`download/boxingmma-game-v1.5.zip` (41 MB)** — the playable build with the new fight authority, roster balance, difficulty knob and KD model.

## 7. Final chain state (M1 → M7)

| milestone | deliverable | state |
|---|---|---|
| M1 ratings | `ratings.ts` + curve pins | done (M1) |
| M2 core | deterministic `simulateFight()` v0 | done (M2) |
| M3 AI | gameplan-driven `ai.ts` | done (M3) |
| M4 batch | gates + first balance report | done (M4/M5) |
| M5 gates/Lab | gates ALL PASS, Fight Lab | done (M5) |
| M6 cutover | game live on the new engine | done (M6) |
| **M7 balance & publish** | **this report** | **done** |

**Final numbers:** 58/58 engine tests · 8 gates ALL PASS · roster matrix PASS · 12 goldens · FEV2-1 frozen · v1.5 published. Cumulative engine bugs found by gates/tests along the chain: 9 (kick mmaOnly leak, missing body punches, Outbox sweep, dead 3-KD rule, judge-count bug, judge-cumulation bug (M5), first-mover parity (M3), flash-KD channel collapse (M7), roster archetype sweeps (M7)).

## 8. M8 agenda (the shelf, in priority order)

1. **Ring-cut / lateral spacing** — restores 2D footwork; the structural fix for the speed/power pricing and the glass-cannon trap (M7-c finding).
2. **Career mode consuming FEV2-1** — records, rankings, injuries → rest/training, `applyModifiers` for camp/age.
3. **Clinch/ground slice** — the game's clinch/ground UX is dark since the cutover; the engine's explicit ground graph (plan item 10) is the design.
4. **Honest-difficulty knobs** — behavior scalars instead of ratings handicap (plan §AI-13).
5. **Roster refinement** — per-fighter quirks (tendency memory, score awareness) as data on the frozen contract.

**Decisions:** D1–D8 unchanged; **D9 (difficulty = deterministic CPU ratings handicap, game-side) decided this milestone.**

— Agent seat
