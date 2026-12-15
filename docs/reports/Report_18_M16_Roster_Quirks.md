# Fight Engine v2 — Report 18: M16 roster quirks — tendency memory & score awareness (FEV2-7)

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M16 — the Report 17 shelf's top item: **roster quirks — adaptation as contract data**. Contract bump: **FEV2-7**.
**Status:** landed, gated, live-verified, published as v2.4 — with two findings that reshaped the feature (one about the engine's damage economy, one an embarrassing test-clock bug the probes caught).

**Scope note:** the turn preamble again claimed the chain needs a serial rebuild ("actually build M1 onward, starting with ratings.ts"). The workspace holds Reports 01–17 and the v2.3 zip — verified, not rebuilt, fifth turn running. M16 = the shelf's next item.

---

## 1. What shipped

**Fighters can now read their opponent and the cards, and how much is DATA, not code.** A per-fighter **tape** (pure bookkeeping, no RNG, no events — replays byte-identical) records what the OPPONENT has done: strikes that reached the fighter by family (jab / power hands / kicks), damage that came through, lock-up attempts. Two **quirks** scale how the AI uses it, clamped 0–1.5, default 0/0 = OFF (stream-identical to FEV2-6 at defaults):

- **memory** — after 10 observed strikes the pocket reshapes: a fighter whose power hands keep reaching you gets fought from further out (range ×(1+0.15·memory)); a jab-heavy fighter gets walked through (×(1−0.12·memory)). Verified monotone: blue's mean fight gap rises vs a hook-heavy read.
- **scoreAware** — past 60% of the round, the AI reads the **hurt ledger**: down more than the opponent = behind on the cards → presses through damage (hurt floor ×(1−0.25·scoreAware)) and **hunts the finish** (heavy-shot weights ×(1+0.5·scoreAware)); ahead late → jabs and moves to the card (heavy weights ×(1−0.3·scoreAware)).

**The roster carries its quirks as data** — stats untouched (FEV2-4 freeze intact, matrix re-verified): veteran 1.2/1.1 (reads patterns, manages fights), blue_lightning 0.5/1.2, braided 0.8/0, brazilian 0.9/0.8, striker 0.6/0.6, wrestler 0.4/0 (grinds, ignores cards), bjj 0.9/0.4, heavyweight none (brawler). The game wires them through sim2's `rosterOf` into the CPU corner — live-verified: braided `{0.8, 0}` and striker `{0.6, 0.6}` rode the corner in running sessions.

## 2. Finding 1: the damage economy is conserved — read the hurt ledger, hunt the finish

The first scoreAware design read the damage margin (dealt − taken). **Six probes killed it**: a 65-power red, a 1.5×-aggression red and a 96-power red ALL finished 90-second exchanges within ~1 point of total damage of their opponents — the chip economy is conserved (power prices the stun chain and KO risk, not accumulated chip). A margin-based score read has no signal to read. And when a real trail was forced (glass chin), a gate-only comeback washed out exactly like M15's aggression — hurt-cover eats gate bonuses whole. What ships is the honest pair: the **hurt ledger** (knockdowns taken — the one score that actually diverges) driving the one lever the M15 probes proved monotone (the heavy-shot mix), plus the hurt-floor release (a fighter pressing to come back fights through damage he would otherwise cover from).

## 3. Finding 2: the window bug — our tests were clock-blind

With the branch wired, sessions diverged *never*. The inert-branch probe printed the reason: **`tickRoundEnd` = 18,000 ticks — MMA rounds are five minutes**, and every test and probe window was hardcoded around a 90-second clock, i.e. progress ≈ 0.30. The scoreAware branch had never executed in ANY test run. The fix derives every window from the rules object (`0.6 × roundSeconds × 60`), and the contract now carries the rule: **never hardcode a test clock**. Once the window was real, the finish-hunt effect landed immediately (heavy share rises when down late, 4/4 quirk gates green).

## 4. Also found (environment)

The fresh sandbox had no `vendor/three` — the page's module died on import and the menu rendered empty. `scripts/setup-vendor.sh` (the fresh-clone step) restored it; note for any new checkout: run it once before serving.

## 5. Gates

- Battery **84/84** (80 + four quirk gates: defaults byte-identical, memory walk-back monotone, hurt-ledger finish-hunt, replay identity at fixed quirks).
- Matrix all six MMA pairs byte-identical (quirks don't flow into the engine's own AI-vs-AI paths — inputs are built with explicit fields; the game opts in via rosterOf).
- Goldens: zero drift (12/12).
- Live smoke: quirk-carrying CPU corners confirmed in running sessions; difficulty scalars from M15 still riding (verified together in one session).
- Bundle 84 KB.

## 6. Publish

**`download/boxingmma-game-v2.4.zip` (41 MB)** — fighters who read you and the cards.

## 7. The shelf (M17)

1. **Down-phase polish** — the knockdown count HUD still uses v1 mash vocabulary.
2. **Back-pose tightening** — the back-mount rider sits ~0.75 m off the hips; pull to contact so the hooks read.
3. **Dead-code removal** — `ai.js`/`game.js` (v1 leftovers, nothing imports them).
4. **AI diagonals** — the engine blends (M14); angled approaches for Counter/Outbox regenerate goldens — its own decision.
5. **Quirk UX** — surface the tape/quirks in the fight HUD (who's reading whom), pending design.

**Decisions:** D1–D17 unchanged; **D18 (quirks are input-carried adaptation data defaulting OFF; roster carries per-fighter values; scoreAware reads the hurt ledger with a heavy-mix finish-hunt because the chip economy is conserved — finding recorded in FEV2-7) decided this milestone.**

— Agent seat
