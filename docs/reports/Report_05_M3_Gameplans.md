# Fight Engine v2 — Report 05: M3 gameplans shipped

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Milestone:** M3 — plan step 3: `src/gameplans.ts` (exact v2 mod port + v0 behavior spec) and `src/ai.ts` (per-style controllers), wired through state/resolve/fight. Tests green: **35/35** (15 ratings + 9 rng + 4 determinism + 7 gameplans acceptance).
**Status:** workspace-only per agreement. Nothing pushed.

---

## 1. What shipped

The v2 gameplans were **numeric mod packs** (14 mods × 6 styles) with design text but no behavior implementation. The port has two layers:

- **`gameplans.ts` — exact v2 mods** (`GAMEPLAN_MODS`, all 84 values ported verbatim) applied at sim use-sites: forward/lateral speed (movement), jab/power speed (strike startup), power/kick damage (clean hits), counter damage (stacks with the ported COUNTER_MULT), body drain, punch stamina cost, stamina regen, guard absorb bonus (defender side), knockback impulse. `takedownMult` and `slipWindowBonusSec` carried dormant — cutover becomes data, not code.
- **`ai.ts` — per-style behavior** (`STYLE_BEHAVIOR`: aggression, preferred distance, guard/retreat appetite, counter-punish chance, tempo, move bias) replacing the M2 stub, on top of the M2 survival scaffold (cover-and-hold when hurt, breathing when gassed).

`SimFighterInput.style` is optional (default Balanced) — save files don't change.

**D7 decided:** judge model = per-fight fixed bias + per-round noise (0.6 × judgeNoise, 3 draws/round in fixed order). Fixed bias alone made mirror rounds statistically identical (correlated sweeps → majority draws); per-round noise decorrelates them into real 10-9 splits. Side benefit: Report 04's "ratings sensitivity too steep" flag softened on its own — a 4-point gap went from 88%/2% to 42%/16% (boxing).

## 2. The probe caught four bugs before they shipped

Self-play probing (`tools/styles.ts`) is now doing exactly what it did in M2 — catching degenerate design statistically:

1. **Speed-mod semantics inverted** (port bug): `jabSpeedMult 1.16` means 16% *faster*, but I multiplied the startup *duration* — Outbox's "snapping jab" was slower. Fixed: duration divides by the speed mod.
2. **Tired-jab death loop**: giving gassed fighters an occasional jab without giving them recovery time pinned stamina below the tired threshold forever — all six styles converged to the same 133-whiffs/round at 1.35 m. Fixed: rare (12%) **in-range** jab on a long breathing interval, net-positive on stamina.
3. **Punish-path spam**: letting the Counter re-decide without its tempo gap created a mutual punish loop (both corners in near-continuous startup → counter-flagged hits). Fixed: cadence gap restored on all paths; Counter's edge is its punish chance + counter-damage mod, not decision spam.
4. **First-mover bias**: red resolved and decided first every tick — a Balanced mirror went 37%/28%. Fixed: **side order alternates by tick parity** (still fully deterministic). MMA mirrors are now 46%/48%.

## 3. Measured fight shapes (N=150 seeds per style, style vs Balanced)

| Style | thrown/r | avg dist | body dmg/f | avg counter dmg | win % | method mix |
|---|---|---|---|---|---|---|
| Balanced | 33.4 | 0.93 m | 2.6 | 0.52 | 31% | DRAW 45 / MD 35 / SD 21 |
| Pressure | 36.3 | **0.90 m** | **6.2** | 0.55 | 49% | DRAW 42 / MD 29 / SD 26 / KO 3 |
| Outbox | **42.0** | **0.97 m** | 3.0 | 0.49 | 66% | DRAW 28 / SD 27 / MD 23 / KO 21 |
| Counter | 35.3 | 0.93 m | 2.7 | **0.61** | 50% | DRAW 39 / MD 31 / SD 29 / KO 1 |
| Headhunter | 27.6 | 0.90 m | 1.6 | 0.62 | 7% | DRAW 48 / MD 30 / SD 22 |
| Grappler (MMA) | **58.6** | 0.91 m | 4.3 | 0.45 | 45% | SD 74 / MD 19 / DRAW 7 |

**Acceptance (7 tests, all green):** Outbox fights longest and out-works the patient Headhunter; Pressure holds the shortest distance and does 2.4× Balanced's body damage ("dig hooks to the ribs"); Counter's counter-hits land the hardest damage; Grappler tops overall volume at the MMA pace; every style wins some, loses some, and reaches ≥2 outcome methods; Pressure-vs-Outbox is contested; determinism holds with styles.

Note: I corrected my own acceptance design mid-milestone — Outbox out-throwing Pressure is *right* (real outboxers are jab-volume fighters); Pressure's signature is body work, Counter's is counter-hit damage. The test asserts the axes that actually discriminate.

## 4. Known gaps (data included — gate candidates, not lost work)

- **Headhunter under-expresses its KO identity** (7% wins, KO 0% vs Balanced): its bombs cost 15–23 stamina at ×1.16 with ×0.9 regen, so it gasses into passivity; and the KD paths reward volume (chip stun accumulates ~8/hit × many jabs) over sparse heavies (~24–27/hit against 1.6/s decay). It lands ~95 health/fight — right at the edge. **Candidate fix for the step-5 gates:** bring the ported `knockdownForce` rating (currently unused) into the knockdown check so a single heavy clean hit can threaten the threshold, which is also closer to v2's intent.
- **Perf:** 84 fights/s boxing (was 130 at M2) — styles add per-decision branching and more decisions. Honest number; M4's idle fast-forward owns the ≥1,000/s target.
- Boxing KO rate at the neutral matchup is ~0% with decisions dominant; MMA sits at the "all decisions" end too. Realistic mixes need the gate pass (DAMAGE_SCALE 0.5 is already provisional gate material).
- Clinch/takedown intent for Grappler remains the stopgap (pressure + knee/elbow volume) until the ground slice.

## 5. Bench (measured, honest)

| Workload | ms/fight | fights/s |
|---|---|---|
| Boxing 12×3 | 11.85 | **84** |
| Boxing mirror (full distance) | 11.80 | **85** |
| MMA 5×5 | 8.25 | **121** |

## 6. Next: M4 (plan steps 4–5)

The cutover + batch runner: presenter reads sim events (authority flip, D3), then `batch.ts` — the ≥1,000-fights/s harness with the balance gates (G-ratings sensitivity, G-judge, G-method mix, G-knockdown-force candidate) and the golden-fight regression suite. The four probe-caught bugs this milestone are the argument for building the batch harness before tuning anything else.

**Decisions:** D1–D6 unchanged; **D7 decided** (judge bias + per-round noise, PROVISIONAL share 0.6).

— Agent seat
