# Fight Engine v2 — Report 06: M4 cutover prep + batch harness

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Milestone:** M4 — plan steps 4–5: the presenter adapter for the authority flip (D3), the worker-pool batch harness, the balance gates, and the golden-fight regression suite. Tests green: **42/42** (35 prior + 6 adapter contracts + 1 goldens).
**Status:** workspace-only per agreement. Nothing pushed. Engine: 4,097 lines across src/test/tools.

---

## 1. Cutover prep shipped (plan step 4)

The v2 presenter (BoxingController.ts, 4,020 lines) stays untouched this milestone — what shipped is the **read surface it will consume**, so the integration slice has no sim work left in it:

- **`createFightSession`** — the fight loop is now a stepable session (one tick per `stepTick()`, round boundaries as clock-free steps). `simulateFight` delegates to the same loop; a contract test proves session-driven fights are **byte-identical** to direct runs. One loop, two drivers: batch runs it to completion, the presenter will drive it at 60 Hz.
- **`adapt.ts`** — the presenter's only surface:
  - `viewOf()` — per-tick snapshot shaped like v2's `LiveFightHUDState`/`FighterHUDState` (types/boxing.ts L175-222). Semantics verified against the v2 source, not guessed: `clockSeconds` counts **down** (BoxingController L294/L1093), and **red = player** (player spawns at x = −1.05, L297 — same side as the sim's red at −1).
  - `effectsAt()` — one-shot effects (strike/block/parry/miss/knockdown/getUp/finish) using v2's exact `StrikeType`/`TargetZone` strings — the sim's move keys were ported verbatim in M1, so the mapping is identity for moves and zones.
  - `fightResultOf()` — SimResult → v2 `FightResult` shape (player/opponent sides, method names, 3 judge scorecards, round history with early-end flags), totals reconciled against sim summaries by test.
  - `ReplayPlayer` — replay-from-events contract: callers hold (ratings, styles, rules, seed) and step; they never touch sim internals. Replay determinism through the adapter is pinned by test.
- v0 simplifications are explicit in the adapter (no clinch/ground/intro phase, guard meter static) — the integration slice deepens them where the HUD needs it.

## 2. Batch harness shipped (plan step 5)

- **`tools/batch.ts` + `batch_worker.ts`** — worker-pool runner; every fight is seed-keyed and independent, so results are identical regardless of worker scheduling (D5). Prints method mix, win shares, volume/damage per fight, throughput.
- **Throughput (measured honestly):** 92–131 fights/s on this sandbox (2 cores, pool scales with cores). The ≥1,000/s target is **not met on this box** — the remaining lever is the idle fast-forward (jumping the clock across quiet stretches with closed-form recovery), which is an M5 candidate with a byte-identity proof requirement. Worker scaling is real (1→2 workers took 67→96 fights/s); production hardware with more cores scales further.
- **`tools/gates.ts`** — the balance gates, runnable any time; **`tools/make_goldens.ts`** — golden regeneration; the git diff of `test/goldens/` is the review artifact for every tuning change.

## 3. Gate results — one honest FAIL, with diagnosis

**G-ratings: FAIL (cliff).** All-stat gap series (boxing, N=600/gap): +0 → **24.7%**, +2 → 36.2%, +4 → 49.8%, +8 → **96.2%**, +12/+16 → 100% — a 46-point adjacent jump, all by KO. The control series is the diagnosis: a **power-only** gap is smooth and shallow (+4 → 32.0%, +8 → 35.8%, +12 → 42.0%, finishes ≤ 1.7%). So the cliff is **stat compounding**: +8 across all six stats multiplies through damage dealt × damage resisted × speed × stamina, and it lands through the KO channel. Two concrete consequences for the tuning pass (M5) and career design:

1. Career matchmaking should cap **combined** stat gaps (e.g. total ≤ 8), not just per-stat gaps — or the ratings curves need squashing to survive compounding. The data says which knob moves what.
2. The KO channel is the only finish path at large gaps (finishes 100% at +8) — power-only gaps barely finish anyone (≤ 1.7%). Heavy-hand identity needs the D8 fix below, not more Power.

**G-method: PASS.** Boxing mirror draws 48.3% (band ≤ 55%), MMA mirror draws 9.0% (band ≤ 15%), lopsided (+16) finishes 100% ≥ mirror finishes. Watch item inside the pass: 48.3% of neutral boxing fights produce no winner — high for realism; the judge constants (`ROUND_EDGE_DAMAGE`, `judgeNoise`, D7 share) are gate-owned finals.

**G-judge: PASS** with a watch item — MMA mirror split decisions 68.3% (band 75%): the D7 per-round noise may be dominating MMA's shorter damage tallies; the tuning pass checks it with this data.

**D8 (documented, not applied):** the ported `knockdownForce` rating is currently **identical to damageMult** (`powerEff`, ratings.ts L335) — wiring it into the knockdown check as-is would just double-count Power. The candidate decision: give `knockdownForce` its own curve (e.g. `powerEff^1.25`) so heavy single hits threaten the stun threshold disproportionately, then wire the knockdown check. Baseline recorded: Headhunter-vs-Balanced KO share **0.3%**, win 6.2% — the sparse-bomber gap from Report 05 stands, now with a measured baseline and a concrete fix path.

## 4. Golden fights

Eight representative fights pinned (`test/goldens/*.json`): boxing/MMA mirrors, style-vs-style (Pressure/Counter, Headhunter/Outbox), Outbox-vs-Balanced, lopsided, Grappler MMA — outcomes span DRAW/SD/KO in both disciplines and both corners. Each golden stores outcome + per-round stats + judge cards + an FNV-1a digest of the **entire event stream** — any behavioral drift fails the suite, and intentional tuning changes regenerate goldens whose git diff is the review artifact.

## 5. Bench

| Workload | fights/s | notes |
|---|---|---|
| Boxing 12×3 (2 workers) | 92–107 | pool scales with cores |
| MMA 5×5 (2 workers) | 127–131 | shorter fights |
| ≥1,000/s target | not met here | 2-core sandbox; idle fast-forward = M5 candidate |

## 6. Next: M5 — the tuning pass, finally with the harness

The plan's ordering pays off now: every tuning knob has a gate, a measured baseline, and a regression net.

1. **G-ratings cliff** — squash compounding (curves or matchmaking caps), using the power-only control as the shape target.
2. **Boxing mirror draws ~48%** — judge constants + damage-floor interplay (D7 share, `ROUND_EDGE_DAMAGE`, `judgeNoise`).
3. **D8** — `knockdownForce` own-curve + knockdown check wiring; verify Headhunter KO share and global bands move together.
4. **MMA SD concentration** — check D7 noise share against MMA round damage scales.
5. Regenerate goldens, review the diff, commit the tuning as one coherent change. Then the presenter integration slice (drive sessions at 60 Hz from BoxingController).

**Decisions:** D1–D7 unchanged; D8 pending with a measured baseline and fix path.

— Agent seat
