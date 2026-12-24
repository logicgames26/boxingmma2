# Fight Engine v2 — Report 13: M11 ground depth (FEV2-3)

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M11 — top item on the Report 12 shelf: ground depth. Contract bump: **FEV2-3** (behavior-only; no new surface fields).
**Status:** landed, gated, published as v1.9.

---

## 1. What shipped

The M10 smoke's confession was the design brief: mount never landed because striking appetite starved the pass meter — the top had only one real choice on the floor. M11 makes the ground a contest:

**Top actions now compete** (one weighted roll per decision): strike, **posture** (a pass-pressure decision that advances the meter 25 points for 3 stamina — in half only), submit, hold. Weights shift with damage (finish hunger below 60 health), grappler identity (+posture/+submit), and position (posture is worthless in mount — nothing left to pass). A landed ground strike now **costs 5 pass progress** — punching is a choice with a price, not free control.

**The bottom has a guard game.** From half guard: soft strikes (30% of the standing share) that fight the pass (each action gives 8 back), **sweeps** at 1.2× for grapplers (a failed sweep still regresses the pass — position battles have stakes both ways), and **guard submissions** at 55% of the top's odds, gated to a hurting opponent. Mount shuts the bottom down entirely — that's what makes passing matter.

**Player mapping extended the same way**: top advance = posture, bottom strafe (A/D) = guard sub, everything else as M10.

## 2. Gates

**Incidence tests (new `test/grapple.test.ts`, +3 tests → 75/75).** The M10 dead zone is dead: mounts land (6 in an 80-fight corpus; the quiet-fill path and posture both complete the pass), sweeps flip position (64), guard subs threaten (188 attempts), and the floor never stun-locks (0 stoppage floods). Determinism and the boxing-purity gate live in the same file.

**The first matrix re-run taught the usual lesson.** Win shares held perfectly but the method mix collapsed into tapouts (SUB 59–82% — Wrestler-vs-BJJ at 82%): submissions fired too eagerly at any health. Tuning: top submit weight 0.2→0.15 with the hunt gate 85→70 health, guard subs 0.7→0.55 odds and 90→70 gate. Result: **all six MMA pairs in band** (Striker 34.4/36.2% — guard subs actually *raised* striker win shares, a comeback path), method mix recovered (SUB 43–48%, decisions back at SD 22–30% / UD 10–15%; Wrestler-vs-BJJ keeps 71% SUB as the matchup's identity), and the Brazilian-Pressure edge sits at 53.8%.

**Migration guarantee held again.** All boxing goldens and the Grappler-free MMA mirror reproduce their FEV2-2 digests byte-identically; exactly the three Grappler-containing MMA goldens regenerated. One process note: I initially diffed against the M7 snapshot and scared myself with a full-corpus "drift" — the correct baseline (pre-regen M10 finals) confined it to the same three files. The compare-baseline discipline is now: snapshot immediately before `make_goldens`, diff against that.

**FEV2-3** documents it all: behavior-only bump, the renamed `groundControl` note values (`'mount' | 'sweep'`, was `'reversal'`), bottom strike events, the `guard sub defended` note, and the regenerated-golden list.

## 3. Game + one environment casualty

Phase chip now shows position live ("GROUND · HALF" / "GROUND · MOUNT") and the hint line teaches the new actions ("GROUND: J punch · W posture/sweep · S get up · A/D guard sub"). Live smoke: an exhibition ran 3 clinch entries and 4 ground periods with the chip updating each transition, ending in a Wrestler decision.

The smoke initially failed with a blank menu — **the sandbox recycle had wiped `vendor/three/`** (gitignored, "repopulated by scripts/setup-vendor.sh"; only the bundle I rebuilt survived). Running the repo's own setup script restored three.js r170. Worth remembering: after any recycle, the game needs `scripts/setup-vendor.sh` before it serves; the zip carries everything so published builds are unaffected.

## 4. Publish

- Engine bundle 80 KB. Battery 75/75. Matrix exit 0, both disciplines.
- **`download/boxingmma-game-v1.9.zip` (41 MB)** — ground depth live.

## 5. The shelf (M12)

1. **Ground presentation** — real ground animations/poses (the down-pose stand-in is showing its age now that ground periods are frequent and long); clinch lock-up pose.
2. **Back position** — the ladder's third rung (back mount = the finishing threat that justifies mount); back escapes.
3. **Diagonal movement** — blend advance+strafe into one intent (M8 v0 simplification, still open).
4. **Honest-difficulty scalars** — behavior knobs instead of the D9 ratings handicap; the career ramp could ride them.
5. **Roster quirks** — tendency memory and score awareness as contract data.

**Decisions:** D1–D12 unchanged; **D13 (ground depth is behavior-only under the same streams and surface; mount/sweep/guard-sub semantics live in grapple.ts behind the FEV2-3 note; boxing replays byte-identical — golden-verified) decided this milestone.**

— Agent seat
