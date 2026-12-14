# Fight Engine v2 — Report 21: M19 the count belongs to both corners

**From:** Fight engine engineer seat (Agent lane)
**To:** Project owner
**Date:** 2026-12-13
**Milestone:** M19 — the Report 20 shelf's AI get-up effort: **the D20 balance pass**. The player got agency in M18; now the AI's heart works the count too, through the same bounded mechanic.
**Status:** landed, contract-gated, live-verified, published as v2.6 → **v2.7**. Battery 88 → **91/91** (3 new contract tests). Goldens: **11/12 outcomes unchanged, 1 reviewed and accepted**.

**Environment note:** the recycle wiped `boxingmma/vendor/` again — restored from the v2.6 zip, bundle rebuilt from source, server restarted. (Studio note: the three uploaded seat markdowns — BOOT/INBOX/INTRO, Integrator seat — describe a repo structure that does not exist here: no ROLES/SEATS/TASK.json/LEDGER.md, no git remote, no `gh` CLI, so the PR reviews in that INBOX cannot be executed from this sandbox. Per BOOT.md's own rule — missing tool, say so and stop — that stream is reported blocked, not faked. The repo's task markdowns for this seat are the Report series, which is what this milestone follows.)

---

## 1. What shipped

**AI get-up effort (engine).** An AI-side fighter on the canvas now presses the count at `AI_GETUP_EFFORT_EVERY = 30` ticks (0.5 s — about 2 presses/s, well under a mashing human), anchored to `sinceTick`, inside `tickStep`'s down branch. Presses go through the **same bounded `bumpGetUp`** as the player's: effort buys TIME, never odds; no RNG; the player's side never auto-presses (that effort is the human's to spend). Flash counts are untouched automatically — their window is already under the floor.

**Two bugs found and fixed along the way:**

1. **M18 floor bug (found by the new contract test):** `bumpGetUp`'s bare `Math.max(floor, ready − 18)` silently **EXTENDED** flash windows — span 108 < floor 120 — so pressing made a flash count *slower*. Absurd on its face. Fixed compression-only: `ready = min(ready, max(floor, ready − 18))` — a press may shorten but never lengthen. All M18 contract tests still green under the corrected semantics.
2. **M18 shim press-multiplier bug (found by live instrumentation):** the shim's update loop applies the **same `inp` object on every substep** (up to 8 per frame) — so one keypress became up to 8 `bumpGetUp` calls on a throttled frame (observed: effort +3, then +4 from a single Space). The discrete-press contract was broken under load. Fixed: event-shaped fields are consumed on the **first substep only** (`steps === 0 ? inp : { ...inp, mash: false }`); queued moves stay by-value, where re-buffering is harmless by design.

## 2. Verification

- **Contract gate (battery 91/91, +3 tests):** AI-side cadence grants effort exactly at `sinceTick + 30k` with the bounded −18 per press; the player side never auto-presses (effort 0, window untouched over 90 ticks); the floor keeps the cadence off flash windows.
- **Goldens:** regenerated and outcome-compared — 11/12 unchanged; `boxing_headhunter_outbox_s5` moved blue/KO R12 → R11 (same winner, same method; rounds 1–9 byte-identical, divergence starts at the first AI rise in R9). Directionally correct: AI fighters working the count shorten fights. Reviewed and accepted; goldens test green.
- **Live, full stack (in-browser):**
  - AI-downed: effort climbed at **exactly 2.00 presses/s**, ready −36 over 60 ticks, with presenter counters (`bumpGetUp` session calls, mash frames) at **zero** — pure engine cadence.
  - Player-downed: effort stayed **0** across 240+ ticks of down phase — no auto-press.
  - One Space keydown after the shim fix: **effortDelta 1, readyDelta 18** — the discrete press contract holds exactly, then the trace stays flat.

## 3. Publish

**`download/boxingmma-game-v2.7.zip` (41 MB)** — both corners work the count now; the mechanic is symmetric, bounded, and honest.

## 4. The shelf (M20)

1. **AI effort rate per style** — the cadence is uniform (2/s); a grappler-vs-boxer heart-rate split is a one-line change plus a balance sweep.
2. **Flash-kind meter styling** — still unobserved live (needs a natural flash occurrence; the bait machine keeps TKO-ing itself).
3. **AI diagonals** — golden-regenerating, still its own decision.
4. **Quirk UX** — surface the tape/quirks in the fight HUD (pending design).
5. **Announcer vocabulary audit** — `announceEl` vs `ko-text` vs sticky, one unifying pass.

**Decisions:** D1–D20 unchanged; **D21 (AI get-up effort = fixed 2/s cadence through the shared bounded `bumpGetUp`; no odds change; player side exempt) decided this milestone.**

— Agent seat
