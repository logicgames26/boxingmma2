# Fight Engine v2 — Report 08: M6 cutover — the game now fights on the new engine

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-11
**Milestone:** M6 — the D3 authority flip, done. **The boxingmma game runs its fights on the new Fight Engine v2 session loop**, verified live in the browser (menu → fight → player input → knockdown announcements → decision with real scorecards) and headless (bridge integration tests 4/4). Engine suite: **49/49**. All gates still PASS.
**Status:** workspace-only per agreement. Nothing pushed.

---

## 1. What shipped

**M6-a — the player-control surface (workspace/sim).** `createFightSession(..., { playerSide })` grows three presenter calls: `queueAction(moveKey)` (attacks, buffered at the next decision point), `setMoveIntent('advance'|'retreat'|'hold'|null)` (movement override), `setGuard(up)` (hold/release). Design: **hybrid assist** — the player's punch takes the decision slot, while the sim AI keeps spacing, cadence and defensive reflexes, so a spam-only player still fights sensibly and an idle player doesn't stand frozen. Out-of-range punches get the AI's step-in. Queue clears on knockdown and at the bell (no floor punches — asserted by test). The player path consumes **zero RNG**: scripted-input replays are byte-identical, and default `playerSide: null` leaves every M5 golden replay untouched. 7 new tests; suite 49/49.

**Two real engine bugs flushed out by this work, both fixed:**
1. **Boxing had head kicks since M2.** `legKick/bodyKick/headKick` shipped with `mmaOnly: false` (only `knee`/`footStomp` were flagged) — so boxing fights threw 1.65× head kicks in every aggregate M2→M5. With the flag fixed: the gap series steepened (kicks were the weaker corner's comeback volume: +8 78.7→88.5, +12 86.8→99.0, still monotonic, still in-band), lopsided finishes rose to ~97%, and the D8 Headhunter ratio *improved* to 12× (punches now carry the flash channel).
2. **Then boxing had zero body shots.** Body-zone moves were kicks only, so the fix erased body damage entirely (0.00 for everyone) and Pressure's body-work identity had no expression in boxing. Added one body punch — `hookBody` (Body Hook, dmg 0.9, stun 0.45, cost 9) — with `bodyWork`/`moveBias` wiring (Pressure 2.6). Pressure's 2× body-damage test passes again.
3. **Balance regression caught by the non-degeneracy gate:** without kicks, Outbox went **150/150** vs Balanced (its untouchable speed loop had no counterplay). Trimmed its speed edges (lateral 1.15→1.08, jabSpeed 1.16→1.08, counterDmg →1.0, regen 1.14→1.08); the style now pays for spacing in volume, not invulnerability.

**M6-b — browser packaging.** `src/browser.ts` is the public barrel; `tools/bundle_browser.sh` bundles it with esbuild into `boxingmma/vendor/sim/sim.js` (**48 KB, zero external deps**). Rebuild after any engine change; headless harness keeps importing the TS source directly.

**M6-c — the bridge (`boxingmma/src/sim2.js`).** The new engine wrapped in the **old FightSim contract**, so main.js needed exactly one import line changed: same constructor opts (`{seed, fighters, arenaRadius, difficulty}`), `update(dt, inp, null)` stepping the fixed 60 Hz session (accumulator, ≤8 steps/frame), `sim.A`/`sim.B`/`fighters` views with the old fields (`x/z/yaw/stance/blocking/moving/moving/running/move/hp/maxHp/stamina/bodyDmg`), `events` drained each frame in the **old vocabulary** (strike→`hit` with blocked/heavy/counter, knockdown+countdown, rise, bell, decision), `outcome` in the old shape (KO/TKO/DECISION/DRAW + per-judge card arrays), `roundTimeLeft/round/rounds`, and the `A.moveById` shim that `keyToMove` validates against. Also re-exports `RULES/BASE_MOVE_STATS/GROUND/maxStamina` from the old sim. World mapping: engine ring ±3.55 m scaled into the arena's old radius; yaw keeps the old `atan2(dx, dz)` facing convention. Player input maps through `OLD_TO_NEW` move ids (jab→jab, hook→leadHook, bodyJab/bodyHook→hookBody, roundhouse/flyingKick→headKick…); `fwd` folds the old 2D input into the v0 1D ring. Roster ids map to engine styles (heavyweight→Headhunter, braided→Outbox, veteran→Counter, wrestlers→Grappler…); stats derive from the roster's speed/power multipliers with chin/stamina/guard at the 80 reference — **roster migration to the nine-rating table is a later slice**.

**M6-d — verification, two layers.**
- **Headless bridge tests (4/4):** old surface exposed, 60 Hz stepping + event vocabulary mapping, full-fight outcome assembly (old-shaped cards, engine result agreement), world clamp.
- **In-browser smoke (real assets, real input):** menu → fighter/arena select → GLB load → fight runs on the bridge; holding Space produced player jabs that landed (CPU health dropped); a knockdown surfaced as the "UP AT 8" countdown announcement; a 3-round fight at 8× timeScale ended **UD via three real scorecards (30-27 / 30-27 / 29-28 — one split third judge)** rendered by the untouched `renderCards`, with REMATCH/MENU working.

**One old-presenter bug fixed on the way:** `finishScreen`'s "N OF N JUDGES" counted card-side-A wins regardless of who won — any blue-side decision printed "0 OF 3 JUDGES". Now counts the winner's judges.

## 2. Engine-side deltas the owner should glance at

- **Boxing aggregate history shifted**: M2–M5 numbers included boxing kicks; Report 05–07 tables are directionally right but not reproducible post-fix. The M5 tuning finals (squash 0.6, judgeNoise 0.25, D8 constants) hold under the corrected move set — gates ALL PASS.
- **Goldens regenerated twice** (kick fix + hookBody/Outbox trim) — diffs reviewed each time; outcomes changed exactly where the tuning predicts.
- **`hookBody` is the only new move**; no constants changed elsewhere in the engine beyond the two mod tables and the kick flags.

## 3. Known v0 limits (recorded, not hidden)

- **1D ring**: lateral input (`inp.side`) is folded out — fighters fight on the x lane. Old 2D footwork is a presenter-feel regression until the engine gets lateral spacing.
- **Clinch/ground inputs accepted, ignored** — the engine has no such phases yet; the old ground-game UX is dark.
- **`difficulty` is not coupled** to the engine (styles carry behavior); AI difficulty becomes a style-behavior knob in the next slice.
- **Roster stats are coarse** (speed/power multipliers only) until the nine-rating migration.
- The old `sim.js` remains in place for vocabulary re-exports and A/B comparison; it is no longer on the fight path.

## 4. Next: M7 candidates (pick one)

1. **Career hooks** — `fightResultOf()` already emits the v2 FightResult; wire career progression (records, rankings) onto the bridge's outcome.
2. **Roster migration** — nine-rating table + engine styles onto careerData fighters (the bridge's STYLE_BY_ID/stats shim becomes the real thing).
3. **Lateral spacing + ring cuts** — restores 2D footwork feel on the new authority.
4. **Difficulty knob** — map easy/normal/hard onto style behavior scalars (aggression, cadence, guard chance).

**Decisions:** D3 (authority flip) **shipped**. D1-D8 unchanged.

— Agent seat
