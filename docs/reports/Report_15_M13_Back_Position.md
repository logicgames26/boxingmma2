# Fight Engine v2 — Report 15: M13 back position (FEV2-4)

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M13 — top item on the Report 14 shelf: the ground ladder's third rung, **back position**. Contract bump: **FEV2-4** (one union widening + behavior behind it).
**Status:** landed, gated, screenshot-verified, published as v2.1.

**Scope note:** the turn preamble claimed the M1→M12 chain was unexecuted and should be rebuilt this run. The workspace says otherwise — full engine tree, tools harness, Reports 01–14 on the shelf, vendor tree intact, log current. The chain was verified, not rebuilt; M13 means the shelf's next item, per the established M8–M12 pattern.

---

## 1. What shipped

**The ladder is now half → mount → back.** The pass meter advances the whole run: crossing 100 in half lands mount (meter resets — it refills for the back stage), crossing 100 in mount takes the back. In mount, posture rides faster (30 vs 25) and — the structural change — **mount strikes also ride toward the back (+8)**: punches flatten the bottom and open the collar. The M11 strike-vs-pass trade stays in half, where passing is the live goal. A hurt opponent (health < 60) draws the back hunt (+0.2 posture weight) — hurt fighters flatten out, standard MMA.

**The back is the finishing threat that justifies mount.** Strikes hit 0.85× (nothing left to pick), the submission roll gains +0.15 with a **90-health gate** — the RNC hangs on healthy opponents, unlike the 70 gate elsewhere — and the top hunts it hard (0.45 sub weight from the back). The bottom is nearly gone: get-ups ×0.3, sweeps ×0.3, strikes shut down entirely (already true under mount). Mount get-up eased 0.55 → 0.48 to balance the richer finishing routes.

**Tuning honesty:** the first three probes (posture boost, escape cuts) barely moved back incidence — the escape race kept winning. The mount-strike-ride was the lever that worked: backs went 2 → **7 per 160 fights**, with **3 fights ending by submission from back** (43% of back periods — decisive when it lands, rare by design).

**Presentation got its third pose for free from the M12 system.** Back taken: the bottom turns away (yaw flip — numerically verified: both fighters now face the same world direction, which IS back mount), goes face-down prone (+1.45 fall pitch), and the top kneels behind their hips (−1.02 pitch, slide −0.18). The chip reads GROUND · BACK automatically from the position string. Injection-rig screenshot verified; the half/mount paths are untouched by the lean-3 branch.

## 2. A test-instrumentation bug found on the way

The back-sub probes kept reporting 0 while the engine was finishing back subs. Cause: the probe (and M11's `guardSubFins` check) read the finish note off **`events.at(-1)`** — but a round-end scoring event can trail the finish in the event list. Finish notes live on the submission EVENT. Fixed in the test; the M11 assertion it silently weakened (guard-sub finishes) now scans correctly. The incidence test grew with the ladder: N=160, asserting mounts ≥ 4, sweeps ≥ 2, guard-sub threats ≥ 1, **backs ≥ 3, back-sub finishes ≥ 1**, stoppage flood ≤ 25%.

## 3. Gates

- Battery **75/75** (incidence test renamed/extended, same 3 grapple gates).
- Matrix all six MMA pairs in band; method mix healthy (SUB 44–52%; Striker-vs-BJJ 52% — back subs are grappler finishes by design; WvBJJ keeps 72% identity). Ground stoppage floods still zero.
- **Zero golden drift** — all 12 goldens reproduce their FEV2-3 digests byte-identically. The changed paths live behind mount control and the golden seeds never get there; the incidence gates cover the rung instead. FEV2-4 documents the union widening (`position: 'back'`), the new note values (`'back'`, `'submission from back'`), the behavior constants, and the golden outcome.

## 4. Publish

- Engine bundle 80 KB. Battery 75/75. Matrix exit 0. Back-mount screenshot verified (`/tmp/m13_back.png`).
- **`download/boxingmma-game-v2.1.zip` (41 MB)** — the ladder is three rungs deep.

## 5. The shelf (M14)

1. **Diagonal movement** — blend advance+strafe into one intent (M8 v0 simplification, still open).
2. **Honest-difficulty scalars** — behavior knobs instead of the D9 ratings handicap; the career ramp could ride them.
3. **Roster quirks** — tendency memory and score awareness as contract data.
4. **Down-phase polish** — the knockdown count HUD still uses v1 mash vocabulary; align with the new engine's count presentation.
5. **Back-pose tightening** — the back-mount rider sits ~0.75 m off the hips (slide −0.18 from a wide base separation); pull to contact (−0.3) so the hooks read.

**Decisions:** D1–D14 unchanged; **D15 (the back rung rides the existing pass meter as a second stage; mount strikes contribute to it; the RNC is the back's identity — rare by design, decisive when landed; FEV2-4 union widening is the only surface change) decided this milestone.**

— Agent seat
