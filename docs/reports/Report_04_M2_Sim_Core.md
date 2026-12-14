# Fight Engine v2 — Report 04: M2 sim core shipped

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Milestone:** M2 — sim core (plan steps 0–2): `rng.ts`, `state.ts`, `actions.ts`, `resolve.ts`, `fight.ts` → `simulateFight()` v0. Tests green: **28/28** (15 ratings + 9 rng + 4 determinism), Node 24, `node --test`.
**Status:** workspace-only per agreement (`workspace/sim/`). Nothing pushed.

---

## 1. What shipped

```
workspace/sim/
  src/rng.ts         seeded RNG: splitmix32 → xoshiro128**, integer-only, labeled
                     substreams keyed by (seed, path) — decision D5
  src/state.ts       FightState / SimFighter / SimEvent data model, recovery
                     + between-rounds helpers
  src/actions.ts     v0 move catalog: 8 punches + 5 kicks ported from the v2
                     table (BoxingController.ts L198-207), zone + range model
  src/resolve.ts     strike resolution: reach → parry → guard → clean hit →
                     knockdown; stamina/stun economy; event emission
  src/fight.ts       fixed-tick loop, v0 AI stub, judge scorecards,
                     simulateFight(red, blue, rules, seed) → result
  test/*.test.ts     28 tests incl. the byte-identical determinism proof
  tools/             smoke, diag, methods (distribution probe), bench,
                     show_ratings
```

**The contract (FIGHT_ENGINE.md):** `simulateFight(red, blue, rules, seed) → { winner, method, round, time, roundStats, events }` — KO / TKO / UD / SD / MD / DRAW, with a full event log (strike/block/parry/miss/knockdown/getUp, damage + health snapshots per event) that the Fight Lab and the future presenter can replay.

**Structural decisions encoded:**

| Decision | Why |
|---|---|
| 60 Hz integer ticks | ratings.ts exposes reaction/parry/slip windows as 60 Hz frames — ticks and frames are the same unit, zero conversion drift |
| Substream RNG keyed by (seed, path) | adding a random draw later never changes existing sequences → golden fights stop churning (tested) |
| Derived snapshot frozen at throw time | a strike's damage/speed can't drift with mid-flight stamina changes; matches ratings.ts's per-exchange pattern |
| Full event log with after-values | presenter is a pure viewer (authority flip, decision D3); Fight Lab replays |
| 1-D ring movement (v0) | strike/damage paths first (plan step 2); 2-D ring cutting is a later slice |

Parry and takedown plumbing exist but stay dormant in the v0 AI stub — the presenter/player path can drive them at cutover.

## 2. Self-play found three real bugs (and fixed them)

I ran the sim against itself before writing tests. This is the payoff of determinism + batch probing: degenerate behaviors show up as statistics, not as anecdotes. **Worth flagging: this is the systematic version of the v1 complaint that "fighters only used one motion" — a harness catches that class of bug automatically.**

1. **Engagement equilibrium outside punch range.** Fighters held at ~1.32 m while punches reached 1.08–1.33 m → 4,540 misses, **2 landed strikes** in a whole fight. Fixes: fighters may step in during their own strike's startup (a punch is a weight shift); AI sits inside the jab (×0.78, not ×0.92); resolution grants an 8 cm lunge credit.
2. **Stamina death spiral.** Whiffs paid full cost while regen was negligible → both corners gassed in round 1, then the hurt-AI retreated them to opposite walls, whiffing from 7 m for 7 straight rounds. Fixes: 45% whiff refund, breathing cadence between decisions, and — critically — **hurt fighters now cover and HOLD instead of retreating**. A covered fighter is a finishable target, so fights end; a retreating one can't be finished at all (the exact "no visible fight" failure mode of v1).
3. **Judges scored too many 10-10 rounds.** Two even cards auto-DRAW'd the fight (87% draws in mirrors). Real judges score 10-9 nearly every round; the even-round margin tightened to 0.15 damage units.

## 3. Economy tuning (one round, measured)

First calibration: at scale 1.0, **every boxing fight — even a 70-vs-70 mirror — ended by KO**; decisions were unreachable (MMA only survived because 5×5 min is shorter exposure). Tuned: `DAMAGE_SCALE = 0.6`, `STUN_BASE 20→14`, `STUN_DECAY 1.2→1.6/s` — all PROVISIONAL, all owned by the step-5 gates.

Method distribution across 200 seeds per matchup (boxing / MMA):

| Matchup | Boxing | MMA |
|---|---|---|
| 80-mirror | KO 3% / SD 28% / MD 23% / DRAW 48% | SD 76% / MD 20% / DRAW 5% |
| 70-mirror | SD 22% / MD 34% / DRAW 44% | SD 75% / MD 25% / DRAW 6% |
| Close (4-pt gap) | KO 77% / DRAW 11% / SD 7% / MD 6% | SD 75% / MD 19% / DRAW 7% / KO 1% |
| Lopsided (12-pt) | KO 83% / DRAW 11% / SD 4% / MD 2% | SD 73% / MD 19% / DRAW 8% |

Read: decisions are now reachable everywhere; seeds decide outcomes (underdog wins exist); stronger fighters win aggregates. Mirror-heavy draws are a v0 artifact of perfectly symmetric AI (rounds statistically identical) — real momentum correlation arrives with `ai.ts` (M3), and gate **G-judge** owns the final scoring model.

**Flagged for the gates:** ratings sensitivity is steep — a 4-point gap produced 88%/2% (boxing). The curve's slope × judge amplification needs a G-gate on "small rating gap → moderate win share".

## 4. Performance (measured, honest)

| Workload | ms/fight | fights/s |
|---|---|---|
| Boxing 12×3 (KO-prone matchup) | 7.71 | **130** |
| Boxing mirror (full distance) | 7.32 | **137** |
| MMA 5×5 | 5.34 | **187** |

The ≥1,000 fights/s career target is NOT met at v0, as predicted in Report 02 — it needs the M4 idle fast-forward (skip dead ticks between decisions) and possibly a 30 Hz batch mode. The loop is fixed-tick integer throughout, so the fast-forward is a scheduling change, not a determinism risk.

## 5. Known v0 limitations (tracked, not lost)

- AI is a stub (weights + range management); gameplans port in M3.
- 1-D movement; no ring cutting, no angles.
- Knockdowns use the v2 threshold (`health ≤ 0 || stun ≥ 100`, L2212) with a 2-attempt count — the balance/physics rework from Report 01 stays scheduled.
- Ground game absent (by design; migration slice after standing parity).
- Kick frame data PROVISIONAL (v2 kick constants pending re-measurement).
- Clinch, elbows-in-clinch, takedowns dormant.

## 6. Next: M3 (plan step 3)

`src/ai.ts` — port the existing gameplans (`src/career/gameplans.ts`: Pressure / Outbox / Grappler / Counter behavior) onto the sim fighter state, replace the stub, re-run the distribution probe as the acceptance test: gameplans must produce measurably different fight shapes (aggression, distance, method mix), and every style must be non-degenerate.

**Decisions still pending from Report 02:** D1–D6 unchanged. One new one: **D7 — judge model final shape** (per-judge bias vs per-round noise) before the G-judge gate is written.

— Agent seat
