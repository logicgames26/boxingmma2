# Fight Engine v2 — Report 19: M17 down-phase polish — the count told the truth

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M17 — the Report 18 shelf's top item: **down-phase polish** (plus the back-pose and dead-code riders).
**Status:** landed, live-verified, published as v2.4 → **v2.5**. Three real bugs found under a "vocabulary" shelf item; the engine was untouched (presenter-only milestone — battery 84/84 and goldens re-verified unchanged).

**Scope note:** the turn preamble again claimed a full serial M1→M17 rebuild plus a "Report 03" — false against the workspace for the seventh turn running (Reports 01–18 and the v2.4 zip exist and are verified). M17 = the shelf's next item.

---

## 1. What shipped

**The knockdown count HUD now tells the truth.** Three findings reshaped a small shelf item:

1. **The "count" was the round timer.** The shim's down-phase ticker emitted `ceil((roundClock − tick)/60) % 10` — the ROUND CLOCK countdown pretending to be a referee count. The sticky announcer showed pseudo-random numbers during every knockdown. Now the count is real: elapsed seconds since the fighter hit the canvas (`state.tick − down.sinceTick`), counting 1, 2, 3… and the rise announce shows the count they actually rose at (the old code hardcoded "UP AT 8" — literally every rise was "at 8").
2. **The down phase had no meter at all, and no mechanic either.** The engine owns the down phase completely (`tickDown`: internal get-up attempts at `getUpReadyTick`; flash kinds rise near-automatically, hurt kinds run the count) and consumes NO input — the v1 "MASH TO GET UP" vocabulary advertised a mechanic that does not exist. What shipped: a rise meter showing the engine's OWN get-up window fill (`sinceTick → getUpReadyTick`, attempts can still fail) with honest labels — `COUNT n — WORKING TO RISE` (hurt) / `FLASH — COUNT n` (flash) — and no fake prompt. A dead press-forwarding bridge (which had let held WASD count as a rise press every frame) was removed rather than fixed, because there is nothing to forward.
3. **The back-mount rider sits on the hips now.** The sim keeps the takedown-entry separation (~0.95 m); the presenter pulls the rider's rendered position to 0.30 m along the separation axis whenever the ground position is back mount (pos 2) — live-verified 0.95 → 0.30 m. The hooks read.

Plus the shelf's cleanup rider: **`ai.js` and `game.js` deleted** (v1 leftovers; a full recursive sweep confirmed nothing imports them).

## 2. The bug hunt (worth recording — it took a probe chain)

The first meter build showed nothing on a live knockdown. The probe chain, in order:
- **Clock:** MMA rounds are 18,000 ticks (5 min) — hardcoded windows had sat at progress 0.30 (the M16 finding, still biting).
- **Wrong field names:** the shim's fighter views never carried `downCount`/`riseProgress` — those were v1 sim.js fields that no longer exist anywhere.
- **Wrong mechanics model:** the engine's down phase is input-free; the whole mash design was v1 residue.
- **The real bug — `state.fighters` is an OBJECT keyed `'red'`/`'blue'`, not an array.** The shim's knockdown handler indexed `state.fighters[idxOf(ev.target)]` (0/1), got `undefined`, and **threw before setting the down state** — silently, every knockdown since the engine migration, because the throw happened inside the event drain where nobody watched. Found by trapping writes to `_downCount` (the SET never fired, the CLEAR did), then instrumenting the case body directly: `THROW: Cannot read properties of undefined (reading 'down')`, with the raw drained event proving `target: "red"` was present all along. Fixed by keying on `ev.target` directly.

Also fixed in passing: `_downCount` is cleared on ko/tko and roundStart — the meter no longer lingers on the finish screen.

## 3. Live verification

All verified in running sessions (forced via stun-threshold knockdowns — health-depletion KOs skip the count entirely, which itself is worth knowing when staging knockdowns):

- Meter shows through the whole down phase: `COUNT 1 — WORKING TO RISE` at 19.8% fill → `COUNT 2` 49.5% → `COUNT 4` 62.5% — real count, smooth engine-window fill, hidden the moment the fighter rises and at the finish screen.
- Count sequence 1→2→3→4 tracks elapsed seconds; the shim's count arithmetic shares the clock the rise announcement uses.
- Back-mount pull: 0.95 m → 0.30 m rendered contact within one frame.
- Engine gates unchanged: battery **84/84**, goldens **zero drift** (the entire milestone is presenter-side; the engine contract is untouched — FEV2-7 stands).

## 4. Publish

**`download/boxingmma-game-v2.5.zip` (41 MB)** — the count is real, the rise is legible, the back-mount reads.

## 5. The shelf (M18)

1. **Player get-up agency (engine work)** — if mashing should matter again, it must be wired INTO the engine's `tickDown` (an input-driven attempt modifier), contract-gated like FEV2-7; the presenter cannot fake it.
2. **Flash-kind meter styling** — the flash branch is coded and symmetric but only the hurt kind was observed live; style the flash presentation when one occurs naturally.
3. **AI diagonals** — golden-regenerating, still its own decision.
4. **Quirk UX** — surface the tape/quirks in the fight HUD (pending design).
5. **Announcer vocabulary audit** — `announceEl` vs `ko-text` vs sticky all survived from v1 with overlapping roles; one pass to unify them.

**Decisions:** D1–D18 unchanged; **D19 (the down phase is engine-owned and input-free; the presenter presents it honestly — real count, engine get-up window, no fake prompts; player get-up agency is engine work shelved for M18) decided this milestone.**

— Agent seat
