# Fight Engine v2 — Report 12: M10 the clinch/ground slice (FEV2-2)

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M10 — the clinch + ground game, plan step 10, the last missing discipline of FIGHT_ENGINE.md and the top item on the Report 11 shelf. Contract bump: **FEV2-2**.
**Status:** engine slice landed and gated; game surfaces it; v1.8 published.

---

## 1. What shipped

**The engine (`src/grapple.ts`, ~340 lines + integration).** Two new fight phases, `clinch` and `ground`, joined to the standing/down/over state machine. Everything is MMA-gated on `rules.discipline` — boxing never reaches a single new code path.

- **Clinch.** Grappler styles (Wrestler, BJJ Specialist) hunt the lock-up at close range through a guarded AI branch; a fresh defender sprawls entries off. In the lock-up: knees through the normal strike pipeline, trips on a stamina/health/takedown-mod roll, breaks pried open by the weaker wrestler, ref restart after 6 s of stalling. Trip success → ground.
- **Ground.** Top control over a one-step position ladder (half → mount via a pass meter that fills during quiet control). Ground punches run the SAME resolution pipeline at a ground damage share — no guard, no parry, no counters, no knockdowns on the floor; the fight ends there by TKO stoppage (health/stun thresholds) or submission. Bottom escapes to the feet and reversals; ref stand-up after 8 s of inactivity. Submissions roll on position + damage + grappling identity; success is the new **`SUB`** finish method.
- **Player control reuses the existing D3 surface** — no new APIs: a queued strike becomes the phase's strike (knee in the clinch, punches on the floor), advance = trip/reversal, retreat = break/get-up. Consuming costs no RNG, so scripted-input replays stay byte-identical.
- **RNG discipline (D5) holds.** No new substreams; the Grappler entry branch draws only when its guard passes (`clinchAppetite > 0`), so non-Grappler decision streams — and every boxing replay — are untouched.

**The game.** The bridge now MAPS the phases instead of ignoring them (the M6 scope note is retired): SUB finishes surface through the old `SUBMISSION` presentation type (which existed for the v1 sim and was dark since the cutover), ground fighters present through the old down/idle stances, TKO finish notes ("ground and pound stoppage" vs "three-knockdown rule") print on the result screen, and a phase chip in the controls hint teaches the phase controls the moment they change: "CLINCH: J knee · W trip · S break" / "GROUND: J punch · S get up · W reverse".

## 2. The balance gate caught the sweep — and the tuning fixed it

The M7-c roster matrix re-run failed exactly as it should: with a live ground game, **grapplers swept the strikers** (Striker vs Wrestler 8.2%, Striker vs BJJ 8.4% — band floor 0.2). The mechanism was a stun-lock: ground strikes built stun at 0.8× while the bottom could not act during hit-stun → first-round stoppages (the Wrestler golden became a 125-second TKO).

Tuning pass (all constants marked PROVISIONAL, owned by the gate): entry base 0.42→0.32 with a fresh-defender sprawl factor, trip 0.30→0.26, breaks 0.38→0.45, ground damage 0.55→0.45, ground stun share 0.8→0.5, stoppage floor 8→5, get-up base 0.22→0.30, mount penalty 0.4→0.55, reversals 0.08→0.11, Grappler appetite 0.55→0.40.

Result — **all six MMA pairs in band, zero sweeps** (250 × both corners per pair): Striker vs Wrestler 8.2→**32.8%**, Striker vs BJJ 8.4→**33.6%**, Brazilian vs Wrestler 25.2→**50.4%**, Brazilian vs BJJ 23.0→**47.8%**, Wrestler vs BJJ 50.8%, Brazilian vs Striker 61.6% unchanged. The methods tell the story: grappler wins ride submissions (SUB 31–69% of methods), strikers win their share on the cards (SD/UD), stoppage TKOs collapsed from ~60% to 7–9%. Boxing rows reproduced their M7 numbers exactly.

## 3. Tests and the FEV2-2 migration guarantee

**72/72.** The golden regression proves the additive promise: **every boxing golden and the Grappler-free MMA mirror reproduce their FEV2-1 digests byte-identically**; exactly the three Grappler-containing MMA goldens regenerated (`mma_grappler_balanced_s9` → red SUB R3 @604s; `roster_striker_vs_wrestler_s23` → blue TKO R1; `roster_brazilian_vs_bjj_s24` → blue UD R5), each verified against the pre-tuning snapshot first so drift scope could be asserted, not assumed. The method whitelist gained SUB. Live smoke: an MMA exhibition ran a full clinch cycle on screen; the shipped bundle, exercised in-page, produced 68 takedowns / 63 stand-ups / 5 submissions over 12 Wrestler-vs-Striker fights — zero stun-lock stoppages, matching the tuned matrix shape.

CAREER_CONTRACT.md carries the full FEV2-2 changelog: the SUB method, the seven new event types, the new phase semantics (bell restarts standing), the player-control mapping, and the regenerated-golden list. Career mode is unaffected (the ladder is boxing; `deriveInjuries` treats SUB as a finish for its cut claims, unchanged).

## 4. Publish

- Engine bundle 76 KB (grapple layer included).
- **`download/boxingmma-game-v1.8.zip` (41 MB)** — clinch/ground live under MMA rules, phase chip hints, SUB/stoppage result screens.

## 5. The shelf (M11)

1. **Ground depth** — mount landed 0 times in the smoke (the pass meter loses to striking appetite); posture/pass/submit as competing top actions is the v1 fix, plus guard game for the bottom.
2. **Ground presentation** — real ground animations/poses instead of the down-pose stand-in; the clinch wants a lock-up pose.
3. **Diagonal movement** — blend advance+strafe into one intent (M8 v0 simplification, still open).
4. **Honest-difficulty scalars** — behavior knobs instead of the D9 ratings handicap; the career ramp could ride them.
5. **Roster quirks** — tendency memory and score awareness as contract data.

**Decisions:** D1–D11 unchanged; **D12 (clinch/ground phases are MMA-gated engine phases behind the same RNG streams and player-control surface; SUB is the only new terminal method; boxing replays must stay byte-identical — verified by golden) decided this milestone.**

— Agent seat
