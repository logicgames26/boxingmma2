# Fight Engine v2 — Report 14: M12 ground presentation (view layer, no contract bump)

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-12
**Milestone:** M12 — top item on the Report 13 shelf: ground presentation. The engine is untouched (no FEV bump); battery 75/75 on the same digests.
**Status:** landed, screenshot-verified (half, mount, clinch), published as v2.0.

---

## 1. What shipped

**Real ground poses.** The M10/M11 floor showed the bottom fighter in the knockdown pose and the top standing over them — a stand-in everyone could see through. Now: the bottom lies supine (the fall pitch −1.48 rad, kept even while the struggle wiggle runs — stronger while they're acting), and the top **kneels over them** — pitched −0.96 rad in half guard with the root dropped 0.22 m so the body reads as *over*, not *tipped* — and −1.14 in mount, slid up the body along the facing line (0.34 m beside the hips → 0.62 m at the chest). The slide is computed in the view layer from the engine's frozen ground positions; the engine still owns the truth.

**The clinch lock-up.** Both fighters now lean into the tie-up (−0.18 rad bow) with a slow mutual sway, instead of standing at conversational distance.

**A real bug found by the smoke: the M11 player ground mapping was unreachable.** sim2 forwards intents and queued strikes, but main.js's `playerInput` short-circuited on ground stances (a v1 `groundAction`/mash vocabulary this bridge never consumed) — so the player could never sweep, get up, or hunt the guard sub; J on the floor only worked for the top by accident of the 'idle' stance. The fix deletes the dead vocabulary: ground stances flow through the generic path (WASD intents + queued strikes), which is exactly what the engine's M10/M11 mapping consumes (top: J punch, W posture; bottom: J guard strike, W sweep, S get-up, A/D guard sub). The clinch keeps its own key set.

**A second bug found by the same smoke: my first `groundBottom` branch swallowed the fall.** Inserting the wiggle branch into the if/else chain blocked the final-else fall pitch, so the bottom stayed half-upright under mount. The branch now drives the fall pitch AND the wiggle. Both bugs were found by screenshotting, which is exactly why the shelf demanded visual verification for this milestone.

## 2. Debug rig worth keeping

Verifying brief floor phases in a live fight kept losing races — the ground lasts ~3 s and every screenshot pipeline I chained was slower than the escape. Two traps documented for the next person: `window.__game.timeScale` is read as `|| 1`, so **0 freezes nothing** (use 0.0001), and the finished fight's `session.done` short-circuits the whole stance chain, so injecting a phase into a done fight shows nothing. The working rig: start a fight, freeze at 0.0001, inject `state.phase/'ground'` + a ground object, call `_refreshViews`, then pump `P.update/C.update` with a few 0.25 s steps to settle the lerps, and screenshot immediately. With it I verified numerically (top pitch −0.96/−1.14, root drop, bottom fall −1.48, separation 0.31 m half → 0.03 m mount) and visually: half guard reads as a wrestler kneeling over a supine opponent, mount as fully committed top control, clinch as a real tie-up. Screenshots: `/tmp/m12_half.png`, `/tmp/m12_mount.png`, `/tmp/m12_freeze.png`.

## 3. Gates

Engine untouched: battery **75/75** on unchanged digests; matrix unchanged since Report 13. The bundle is 80 KB; the phase chip and hint line already render the M12 stances correctly ("GROUND · HALF: J punch · W posture/sweep · S get up · A/D guard sub" was live in the smoke screenshots).

## 4. Publish

- **`download/boxingmma-game-v2.0.zip` (41 MB)** — ground presentation live.
- No contract change; the presentation mapping (sim2 stances `groundTop`/`groundBottom`/`clinch`) is view-layer only.

## 5. The shelf (M13)

1. **Back position** — the ladder's third rung (back mount = the finishing threat that justifies mount); back escapes; presentation gets a third ground pose for free from this milestone's system.
2. **Diagonal movement** — blend advance+strafe into one intent (M8 v0 simplification, still open).
3. **Honest-difficulty scalars** — behavior knobs instead of the D9 ratings handicap; the career ramp could ride them.
4. **Roster quirks** — tendency memory and score awareness as contract data.
5. **Down-phase polish** — the knockdown count still uses the v1 mash vocabulary in the HUD text; align it with the new engine's count presentation.

**Decisions:** D1–D13 unchanged; **D14 (ground/clinch presentation lives entirely in the view layer behind the engine's phase data; the player's ground input uses the generic intents path — no new contract surface) decided this milestone.**

— Agent seat
