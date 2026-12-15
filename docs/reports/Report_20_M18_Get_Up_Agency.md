# Fight Engine v2 — Report 20: M18 player get-up agency — the mash is real

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M18 — the Report 19 shelf's top item: **player get-up agency (engine work)**, wired INTO the engine under a contract gate, exactly as D19 demanded.
**Status:** landed, contract-gated, live-verified, published as v2.5 → **v2.6**. Engine touched for the first time since M16's tape — battery grew 84 → **88/88**, goldens **zero drift** (the change is fully effort-gated).

**Environment note:** the sandbox recycle between turns wiped `boxingmma/vendor/` (three.js + the engine bundle). Restored from the v2.5 zip, rebuilt the bundle from source after the engine change, restarted the dev server. Everything else was intact.

---

## 1. What shipped

**Pressing SPACE while on the canvas now does something — in the engine, not the presenter.**

- **Engine:** `DownState.effort` (presses counted) + `session.bumpGetUp()` (the session API's fourth player verb, beside queueAction/setMoveIntent/setGuard) + the bounded shrink in `resolve.ts`: each press pulls `getUpReadyTick` earlier by **18 ticks (0.3 s)**, floored at **120 ticks (2 s)** from `sinceTick` — about 10 presses of max effect on a 240-tick window; the referee's count keeps its drama. The attempt itself stays the engine's roll: **effort buys TIME, not odds** — chin and fatigue still decide whether the fighter beats the count. No RNG consumed; scripted-input replays stay byte-identical.
- **Presenter:** the shim forwards the player's discrete presses to `session.bumpGetUp()` during the down phase (presses latch once per keydown — held keys count once). The M17 meter's label is now a real prompt: `COUNT n — WORKING TO RISE · SPACE HELPS`. The v1 mash mechanic is finally honest: the vocabulary advertises exactly what the engine does.
- **AI symmetry:** the AI gets no effort input — its heart is already modelled in the attempt odds (D20 records the choice; a future balance pass could give the AI a default effort rate).

## 2. Verification

- **Contract gate (battery 88/88, +4 tests in kd_couplings):** each press −18 ticks; the floor holds under 40 presses and stays under 10 more; no-op outside the down phase; the session object exposes the phase-gated verb.
- **Goldens: zero drift** — regenerated and byte-compared against the pre-M18 set. Effort = 0 in every golden scenario, and the change is gated on effort > 0: the FEV2-7 pattern held exactly as designed.
- **Live, full stack:** synthetic SPACE keydown → main.js latch → shim → `session.bumpGetUp()` → `effort` incremented (observed 0 → 4) → window responds. One sampling window caught a failed get-up attempt mid-read: the ready tick moved +78, which decomposes exactly as **+150 (GETUP_RETRY_TICKS reset) − 72 (4 presses × 18)** — the constants are visible in the wild. The meter showed `COUNT 1 — WORKING TO RISE · SPACE HELPS` with the engine-window fill, and hid on the rise.
- Smoke archaeology: the stun-bait knockdown machine TKO'd its own fight twice (three-KD rule) before a press could land — the one-knockdown self-destructing bait is the right tool for down-phase observation.

## 3. Publish

**`download/boxingmma-game-v2.6.zip` (41 MB)** — the count is real, the meter is real, and now the player's hands are real too.

## 4. The shelf (M19)

1. **Flash-kind meter styling** — still unobserved live; style the flash presentation when one occurs naturally.
2. **AI get-up effort (balance pass)** — if the player gets agency, the AI's heart could buy time too; needs a balance sweep before shipping.
3. **AI diagonals** — golden-regenerating, still its own decision.
4. **Quirk UX** — surface the tape/quirks in the fight HUD (pending design).
5. **Announcer vocabulary audit** — `announceEl` vs `ko-text` vs sticky, one unifying pass.

**Decisions:** D1–D19 unchanged; **D20 (get-up agency = time, not odds — presses pull the bounded window via `session.bumpGetUp()`; attempt odds stay the chin/fatigue model; AI gets no effort input) decided this milestone.**

— Agent seat
