# Fight Engine v2 — Report 16: M14 diagonal movement (FEV2-5)

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M14 — the Report 15 shelf's top item: **diagonal movement**, retiring the M8 v0 single-axis simplification. Contract bump: **FEV2-5** (union widening only).
**Status:** landed, gated, live-verified, published as v2.2.

**Scope note:** the turn preamble again claimed the chain is unexecuted ("build M1 → M14 now, for real"). The workspace holds Reports 01–15, the engine, the tools and the v2.1 zip — verified again, not rebuilt. M14 means the shelf's next item, per the standing pattern.

---

## 1. What shipped

**The player can now move at angles.** Movement intents gain diagonals — `advanceL/R`, `retreatL/R` — and the engine blends forward/back with the lateral axis in one step. The blend is **normalized to the straight move's magnitude**: angling off costs forward progress (cos of the angle) and nothing moves faster by diagonal-walking than by walking straight — no exploit, no new tax. Gameplan mods apply per component before normalization (Pressure's forward drive rides the forward leg; the lateral mult rides the lateral leg). In sim2, W+D feeds `advanceR`, W+A `advanceL`, S+D `retreatR`, and so on; single-axis keys map exactly as before.

**The AI deliberately stays single-axis** (declared in the contract). AI-vs-AI fights are therefore byte-identical: the matrix ran with the same six numbers as M13 and **all 12 goldens reproduce their digests**. Diagonals are a player-surface feature — a real one, since a human holding W+D now circles into range on an angle instead of telegraphing straight-line pressure.

**Where it shows in play:** at contact, a diagonal intent degenerates into exactly what the M8 report promised — circling. The live smoke pressed W+D against a retreating opponent and the fighter pivoted around them (displacement from (−1.00, 0) to (−0.35, 0.93) across the exchange): forward eaten by the separation clamp where bodies press, lateral surviving — angles return, by player hand this time.

## 2. What the gates caught

The first version of the unit test compared *accumulated* forward progress between a straight-advance session and a diagonal session over 90 ticks and failed backwards (diagonal gained more forward). Cause: after contact the two sessions' AI diverges — distance-gated strikes and stun pauses differ once positions diverge, so accumulation is contaminated. The fix is temporal isolation: assert on pre-contact ticks only (the first stepTick is the round boundary, so 8 ticks ≈ 7 combat ticks), where the sessions are identical by construction (player intents consume no RNG). There the blend reads textbook: forward ≈ 0.8× straight, lateral ≈ 0.6×, total speed equal or below straight — the (1, 0.75) blend normalized.

## 3. Gates

- Battery **76/76** (75 + the new M14 diagonal gate: lateral exists, forward strictly costs, no speed exploit).
- Matrix all six MMA pairs — byte-identical numbers to M13's run.
- Goldens: zero drift (12/12 digests reproduce).
- Live smoke: `advanceR` lands on the engine fighter during a W+D hold; both displacement components present relative to the bearing (fwd +0.232, lat −0.24) at contact; the orbit behavior matches the M8 promise.
- FEV2-5 documents the union widening, the blend rule, and the AI-stays-single-axis declaration.

## 4. Publish

- Engine bundle 80 KB. **`download/boxingmma-game-v2.2.zip` (41 MB)** — diagonal movement live.

## 5. The shelf (M15)

1. **Honest-difficulty scalars** — behavior knobs instead of the D9 ratings handicap; the career ramp could ride them.
2. **Roster quirks** — tendency memory and score awareness as contract data.
3. **AI diagonals** — now that the engine blends, Counter/Outbox AI could angle off on approach (touches the goldens — it is an AI-behavior change, so expect drift and a regen if taken).
4. **Down-phase polish** — the knockdown count HUD still uses v1 mash vocabulary.
5. **Back-pose tightening** — the back-mount rider sits ~0.75 m off the hips; pull to contact so the hooks read.

**Decisions:** D1–D15 unchanged; **D16 (diagonals are a player-surface feature on a normalized blend; the AI stays single-axis for this milestone — AI diagonal usage is a separate, golden-regenerating decision) decided this milestone.**

— Agent seat
