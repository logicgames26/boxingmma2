# Fight Engine v2 — Report 11: M9 career mode on FEV2-1

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M9 — career mode consuming the FEV2-1 surface (CAREER_CONTRACT.md), the top item on the Report 10 shelf.
**Status:** engine module + tests landed; game career flow shipped; v1.7 published.

---

## 1. What shipped

**`src/career.ts` — the career layer as a pure engine consumer.** The dependency arrow is one-directional per the contract: career imports the engine, the engine never imports career. The module is deliberately *not* exported from the engine core barrel (`index.ts`); the browser barrel re-exports it so the game gets the policy where it lives. Design (v0 policy — RNG-free):

- **Ladder.** Four boxing opponents in roster-matrix difficulty order (Braided Lean-Out → Heavyweight Powerhouse → Blue Lightning → Veteran Boxer, who holds the title). Losses schedule an immediate rematch against the same opponent; the ladder never advances on a loss. After the title: defenses cycle the ladder backwards with a **camp ramp** (+1 to all six stats per defense, capped +6) — the champ in his prime against your aging curve.
- **Ratings purity (contract §3).** Training, age, freshness and injuries are additive modifiers composed ONLY through `applyModifiers`; the engine never sees anything but the resulting `Ratings`. The player's base stat block is cloned at creation and never mutated (test-pinned).
- **Age curve.** Fast-twitch fades first (speed/footwork −1/yr after 30, cap −8), chin later (−1/yr after 33, cap −6), power last (−1/yr after 36, cap −5). Retirement at 40, with a final-record banner.
- **Freshness.** Fights cost 28 points; weeks regenerate 7; below the soft limit (50) stamina takes a capped −4 — fighting tired costs gas, not skill.
- **Injuries (contract §2).** The sim's `injuries[]` claims are the input; career policy maps them to decaying stat penalties (cut → chin, hand → power, leg → footwork; severity scales with remaining weeks, capped).
- **Training camps.** +3 points per fight, allocated per stat, cumulative cap ±6 per stat — a career of power-punching ends +6 power, not +30.
- **Determinism.** Fight seeds derive from `(careerSeed, fight count)`; a whole career replays identically given the same choices. No career RNG anywhere in v0.
- **Title fight length.** 3-round fights on the climb, 5-round title fights (both in the engine `careerRules` and the game bridge's `rounds` override).

**Game flow (`boxingmma`):** CAREER MODE on the menu (CONTINUE CAREER when a save exists) → dashboard — record card, condition card (freshness bar + injuries), next-fight card (opponent, style, title status, weeks away) — training-camp row with per-stat modifier readouts, REST 1 WEEK / ADVANCE TO FIGHT NIGHT, fight-history log. The fight itself reuses the entire v1.6 presentation; the plan pins the opponent, deterministic seed, rounds and rating mods (`statsOverride` + `fighterMods` on the bridge, composed through `applyModifiers`). The result screen gains a career aftermath line (record, title bit, points earned, injuries claimed) and swaps REMATCH for CAREER DASHBOARD. Save is localStorage (`boxingmma_career_v1`).

**The prospect wears the Lightning rig** under the career name — the game's "YOU" model — and the winner banner prints the career name in career fights.

## 2. Bugs the integration flushed out

1. **`render()` null-opponent crash** — the dashboard showed "—" below the title because the opponent card dereferenced `opp` before fight week (opp is null while in camp). Guarded; the card now reads "Training camp / Recovering between fights".
2. **`playerSel` null in the career path** — career skips the roster select, and `startFight` dereferenced the never-set selection (the stack pointed one line below the actual offender). The career prospect now gets an explicit `playerDef`.
3. **Winner banner showed the rig's name** ("BLUE LIGHTNING WINS") instead of the career name — `nameOf` now checks the career plan.
4. **`vendor/three` had vanished** (sandbox recycling ate what the setup script had vendored) — re-ran `setup-vendor.sh`; unaffected by any M9 code.

All four are fixed and covered by the live smoke.

## 3. Tests and battery

**72/72** (9 new career tests). The pins that matter: whole-career replay is identical from the same seed; the base stat block survives every operation unmutated (both the career's copy and the caller's object); training budget + cumulative caps hold across 8 fights; the age curve caps at their documented maxes and the retirement clock fires at 40; injury policy maps and decays correctly; wins climb, the title shot crowns, defenses cycle with the capped ramp; a loss keeps the ladder pinned; title fights are longer; per-fight seeds differ. One test expectation of mine was wrong on first run (hand-injury severity scales with remaining weeks — −4 at 2 weeks, not −2); the engine was right, the test was fixed.

**Live smoke (browser):** CAREER MODE → dashboard renders → ADVANCE TO FIGHT NIGHT → "The Prospect (YOU) vs Braided Lean-Out (CPU)" R1/3 → run out at 8× → decision, aftermath "CAREER: 1–0–0 (0 KO) · +3 training points" → CAREER DASHBOARD → record/history/training verified → POWER trained twice (+2, budget respected) → menu CONTINUE CAREER restores the save. Screenshot in the report directory.

## 4. Publish

- Engine bundle 64 KB (career layer included via the browser barrel; engine core barrel stays career-free).
- **`download/boxingmma-game-v1.7.zip` (41 MB)** — career mode playable end to end, save/continue included.

## 5. The shelf (M10)

1. **Clinch/ground slice** — the engine's explicit ground graph (plan item 10); the game's clinch/ground UX is still dark since the cutover.
2. **Career depth** — rankings with multiple divisions, opponents aging alongside you, post-fight press-conference flavor, money/purses.
3. **Honest-difficulty scalars** — behavior-level knobs instead of the D9 ratings handicap (career could expose the ramp through them).
4. **Diagonal movement** — blend advance+strafe into one intent (the M8 v0 simplification).
5. **Roster quirks** — tendency memory and score awareness as data on the frozen contract.

**Decisions:** D1–D10 unchanged; **D11 (career = RNG-free pure policy layer; additive modifiers only via `applyModifiers`; ladder + camp ramp as specified) decided this milestone.**

— Agent seat
