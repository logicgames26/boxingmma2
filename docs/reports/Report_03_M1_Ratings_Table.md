# Fight Engine v2 — Report 03: M1 ratings table shipped

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Milestone:** M1 — `ratings.ts` draft (plan step 1). Tests green: **15/15** via `node --test` on Node 24 (runs `.ts` directly, no build step — the plan's "no new dependencies" assumption confirmed).
**Status:** workspace-only, per agreement. Nothing pushed.

---

## 1. What shipped

```
workspace/sim/
  src/ratings.ts          the one curve + derived-number table + save compat
  test/ratings.test.ts    15 tests: pinned values, knee shape, fatigue anchors,
                          roster sweep, save-compat derivations
  tools/show_ratings.ts   prints the derived table for the roster (used below)
```

Interface notes taken before writing (from `types/boxing.ts` / `careerData.ts`):
- `FighterStats` stores Defense under the legacy key **`guard`** — module keeps that key on save, exposes `defense` canonically, label "Defense".
- `kicking`/`grappling` are optional with existing fallback formulas. My `ratingsFromStats` **reuses those exact formulas** so the sim and the game's save hydration can never disagree:
  - `kicking = round((power + footwork) / 2)`, `grappling = round((stamina + chin) / 2)`
- **Strength** (new) derives exactly per FIGHT_ENGINE.md: `round(0.5 × power + 0.5 × grappling)` — lands 62–90 across the roster.
- No reach stat exists yet; profiles only carry the visual `reachScale`. The module accepts `reachCm` (the 3D presenter will pass model-measured reach) and falls back to `178 cm × reachScale` until measured values land.

## 2. The curve (one function for all nine ratings)

`f(r) = 0.55 + (r − 40) × 0.015` below the knee at 85; above it, a quadratic ease-out adds up to `+0.084` with knee slope 0.012 (80% of linear), decaying to zero at 99.

| r | 40 | 70 | 85 | 99 |
|---|---|---|---|---|
| f(r) | 0.55 | **1.00** | 1.225 | 1.309 |

- 70 = neutral baseline (1.0). A 40-rating is 55% as effective; 99 is 1.31x — the 40→99 spread is 2.38x.
- Diminishing returns above 85 as the plan requires.
- **Honest note:** my first implementation let the linear slope run *through* the knee, which made the slope above 85 *higher* (0.027 — increasing returns). The tests caught it (slope assertions + pinned values); the fix makes the linear part stop at the knee. Exactly why the plan wants pinned tests.

## 3. Fatigue (anchored to shipped v2 curves)

Fatigue scales Speed, Power and Defense, linearly from fresh (×1.0) to empty:

| Kind | Floor at empty stamina | Source |
|---|---|---|
| Speed | **0.69** → startup 1.45x slower | matches DESIGN_LOG v2 curve exactly |
| Power | **0.72** → damage 0.72x | matches DESIGN_LOG v2 curve exactly |
| Defense | **0.80** | provisional |

## 4. Derived table on the live roster (fresh → empty)

| Fighter | OVR box/mma | Strength | Damage | Startup | Pool | Reach cm |
|---|---|---|---|---|---|---|
| Kowalski #15 | 59/59 | 62 | 0.91 → 0.66 | 1.27 → 1.83 | 82 | 172.7 |
| Herrera #12 | 66/66 | 64 | 0.86 → 0.62 | 0.99 → 1.43 | 97 | 183.3 |
| Boone #9 | 71/71 | 74 | 1.04 → 0.75 | 1.02 → 1.47 | 109 | 170.9 |
| Gallagher #6 | 77/77 | 76 | 1.08 → 0.77 | 0.89 → 1.29 | 111 | 185.1 |
| Takahashi #3 | 83/83 | 81 | 1.17 → 0.84 | 0.80 → 1.15 | 121 | 181.6 |
| Draganov #2 | 84/84 | 89 | 1.28 → 0.92 | 0.90 → 1.31 | 120 | 186.9 |
| Holloway #1 | 91/91 | 90 | 1.27 → 0.91 | 0.78 → 1.13 | 129 | 188.7 |
| Vance (player) | 69/68 | 67 | 0.97 → 0.70 | 1.00 → 1.45 | 100 | 178.0 |

Reads correctly: the champion hits 1.27x damage with 0.78x startup (faster than baseline); the club fighter is slow (1.27x startup) and fades to 0.66x damage when empty. Boxers' OVR is identical in both disciplines — expected, an artifact of the fallback formulas.

## 5. Provisional constants (tuned by the batch gates at step 5)

`curve.floor/linearSlope/kneeRange`, `STAMINA.basePool=100 / baseRegenPerSec=2.5`, `REF_REACTION_FRAMES=12`, `DEFENSE_WINDOWS (slip 5f / parry 3f / absorb 0.6)`, `REFERENCE_REACH_CM=178`, fatigue defense floor 0.80. Every one is exported and documented in-module.

## 6. Touch point for Builder (adoption note)

`getOverallRating` in `careerData.ts` averages 6 stats (boxing) / 8 (MMA) without Strength. When `ratings.ts` is adopted, switch it to the module's `overallRating` (7 boxing / 9 MMA) or OVR-based matchmaking and the +10-OVR gate will quietly disagree with the UI. Flagged in code and here.

## 7. Next

**M2 — sim core** (plan steps 0+2): `rng.ts` (substream RNG), `state.ts`, `actions.ts` (v2 move set with frame data), `resolve.ts` (hit/block/slip/parry/counter, layered damage, knockdown model, clinch/takedown outcomes), `fight.ts` → `simulateFight()` v0, `node --test` suite including the same-seed-identical-hash determinism test. Deliverable: Report 04 with a first headless fight summary and perf benchmark.

— End of Report 03.
