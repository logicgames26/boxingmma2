# Fight Engine v2 — Report 07: M5 tuning pass — gates green, one real bug found

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Milestone:** M5 — the tuning pass, executed gate-by-gate exactly as staged in M4. **Every gate now passes**, the full suite is **42/42**, and the pass found and fixed **one genuine scoring bug** plus **two measurement/parity defects** that had been hiding inside the aggregates since M3.
**Status:** workspace-only per agreement. Nothing pushed.

---

## 1. The headline: a real bug, found by the gates

The gates earned their keep immediately. After removing 10-10 rounds, **every decision came out SD (95%+) and UD was mathematically impossible**. Root cause, in `fight.ts assemble()`: the classifier counted **judge-ROUND wins** (15 judge-rounds in MMA, 36 in boxing) and then tested `wins === 3` as if they were judge counts. `wins` is never 3, so the ternary collapsed to SD for every non-draw decision. Fixed to real commission scoring: each judge's **cumulative card** across rounds decides their vote; 3-0 → UD, 2-1 → SD, 2-0-1 → MD. Result (MMA +4 gap): SD 96.5% → **70%**, UD 0% → **28.5%** — a realistic card mix.

Two more defects surfaced while chasing aggregate anomalies:

- **Mirror bias**: the M3 tick-alternation reset to the same parity at every round start, so blue took the first decision of every round — mirrors ran blue +5.5 pts. The alternation now shifts with round parity (`+state.round`); mirror skew is **0.3 pts**.
- **Measurement bug in my own batch CLI**: `blueStats` received the bumped red stats, so every "gap" run was a symmetric mirror at bumped stats. The flat sensitivity curve and the "all-SD" panic that briefly pushed me toward judgeNoise 0.10 were both artifacts of this. judgeNoise stays **0.25**, now validated on correct measurements.

## 2. Sensitivity: the cliff is now an S-curve

**CURVE_SQUASH = 0.6** (exported, gate-owned final): every derived multiplier is re-anchored at the 80 reference (`curve(80) = 1.15` — the M2-calibrated economy is untouched at reference, mirrors byte-equivalent) and its swing shrunk by 0.6. All-stat gap series (boxing, N=600/gap):

| gap | +0 | +2 | +4 | +8 | +12 | +16 |
|---|---|---|---|---|---|---|
| red win % | 45.0 | 56.2 | 64.3 | 78.7 | 86.8 | 93.5 |
| finish % | 0.2 | — | — | 5 | 30 | 59.5 |

Monotonic, max adjacent jump 15 pts (gate: 40), and the **KO channel is graded** — 0.2% → 5% → 30% → 59.5% across +8/+12/+16 instead of the old all-or-nothing flip. The power-only control stays smooth (~51/55/57 at +4/+8/+12). Career matchmaking guidance stands: cap **combined** stat gaps around 8-10; the curve now has a middle to land in.

## 3. Decision quality: draws crashed, judges pick winners

With 10-10s gone (judges now always pick a round winner — only exact ties stay even):

- Boxing mirror draws: **49.5% → 4.5%**. MMA mirror: **0.3%**.
- Method mix at mirror: SD 68 / UD 23 / MD 3 / DRAW 5 (boxing) — real cards.
- `judgeNoise` 0.25 + per-round share 0.25: close fights split (realistic SDs), gaps decide cards. The D7 per-round noise no longer needs to manufacture decorrelation — forced 10-9s do that job.

## 4. D8 decided and landed: the flash knockdown

The decision the plan deferred twice is now made, wired, and gated:

- **`knockdownForce` is Power's own curve**: `curve(power)^1.25` with **linear** fatigue — heavy hits threaten the canvas disproportionately, but tired legs slow a puncher without killing late-fight KO drama (that lives in the defender's hurt meter). The M1 port had it identical to `damageMult`, which is why Headhunter never scored a KO in three milestones.
- **Flash-KD in resolve**: a single clean, non-jab **head** shot can floor a fighter outright. Chance = base × (knockdownForce − 1) × style `kdForceMult` × (stun/REF) × hurt factor, clamped to [0, 0.5] — the clamp matters, because fatigue can push knockdownForce below 1 and a negative "chance" silently never fires (this exact bug bit during calibration).
- **`kdForceMult` style mod is the identity lever**: Headhunter 2.2 (Pressure 1.1, Counter 1.05, Outbox 0.85, others 1.0). A single global constant *cannot* express the sparse-bomber — its per-hit power edge is only ~1.6×, so the identity needed its own knob.
- **Calibration is measured, not assumed**: `FLASH_KD_STUN_REF` was re-anchored from an assumed hook-level 33 down to **12** — the measured average stun of actual clean non-jab head strikes (the mix is cross-dominated).
- **D8 gate result**: Headhunter at 92 power finishes **1.5%** vs mirror 0.3% (**4.5×**), win share 31.3% (was 16% at neutral power). **Honest limitation:** the absolute KO level is still below the 8-10% "KO artist" aspiration — the identity contrast is real and gated, but converting sparse shots into more KOs needs heavier per-shot stun on power moves (a candidate for the next tuning slice, not a gate failure). At neutral stats Headhunter stays a boom-or-bust point-loser — that trade is by design.

## 5. Gate board

| Gate | Status | Evidence |
|---|---|---|
| G-ratings (monotonic, no cliff, fair mirror) | **PASS** | S-curve above; mirror skew 0.3 pts |
| G-method (draw/finish bands) | **PASS** | draws 4.5%/0.3%; lopsided finishes 57.5% ≥ mirror |
| G-judge (SD concentration, non-mirror) | **PASS** | MMA gap+4 SD 71.5% ≤ 75% band |
| D8 (Headhunter identity) | **PASS** | 4.5× finish ratio, within 20% band |

Tests: **42/42** — three M1-era ratings pins were re-derived from the now-exported `CURVE_SQUASH` constant (they pinned the pre-squash anchor; the composition rules they document are unchanged). Goldens regenerated after the tuning pass; the git diff of `test/goldens/` is the review artifact — outcomes shifted exactly as the tuning intends: 2 mirror/pressure draws → decisions, one Outbox flip, the +16 blowout's KO arriving in R12 instead of R11.

Bench: unchanged, 89-134 fights/s on 2 workers.

## 6. Next: M6 — the cutover itself

The engine side of D3 is fully prepared and now tuned: `createFightSession` + `adapt.ts` are the presenter's complete surface. M6 is the integration slice — BoxingController drives sessions at 60 Hz (views + effects in, player inputs into the sim), career hooks attach to `simulateFight`, and the first live fight renders off the new authority. Tuning follow-ups carried for the next slice: power-shot stun weight (Headhunter absolute KO level), and judge credit for near-KD stun spikes (HH's decision competitiveness).

**Decisions:** D8 **decided** (own curve + flash-KD + style mod, calibrated to measured stun mix). D1-D7 unchanged.

— Agent seat
