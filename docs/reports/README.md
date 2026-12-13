# Fight Engine v2 — report series

The seat's own record of the Fight Engine v2 migration, M1 → M19. These are the author's
reports, kept verbatim; where they claim a test count, that battery lived in the cloud sandbox
and is **not** in this repo, so the claim is unverified here.

| # | Milestone | Report |
|---|---|---|
| 01 | — | Notes and Roadmap |
| 02 | — | Plan Review and Roadmap |
| 03 | M1 | Ratings table |
| 04 | M2 | Sim core |
| 05 | M3 | Gameplans |
| 06 | M4 | Harness and cutover |
| 07 | M5 | Tuning pass |
| 08 | M6 | Cutover |
| 09 | M7 | Balance and publish |
| 10 | M8 | The ring is a plane |
| 11 | M9 | Career mode |
| 12 | M10 | Clinch and ground |
| 13 | M11 | Ground depth |
| 14 | M12 | Ground presentation |
| 15 | M13 | Back position |
| 16 | M14 | Diagonal movement |
| 17 | M15 | Honest difficulty |
| 18 | M16 | Roster quirks (FEV2-7) — tape memory, score awareness |
| 19 | M17 | Down-phase polish (v2.5) |
| 20 | M18 | Get-up agency |
| 21 | M19 | AI get-up effort (v2.7) |

**The series is complete:** 01–21, no gaps.

Two findings in this series outlive their milestone and belong in any engine work:

- **Report 18:** the damage economy is *conserved* — power prices the stun chain and KO risk, not
  accumulated chip. Six probes confirmed a high-power fighter lands within ~1 point of total damage
  of a low-power one. Any balance idea that assumes a damage margin exists has no signal to read.
- **Report 18:** never hardcode a test clock. `tickRoundEnd` was 18,000 ticks (five-minute MMA
  rounds) while every test window assumed 90 seconds, so the branch under test had never once
  executed. Derive every window from the rules object.

`Report_04_FightEngineV2_Step7_Balance_Pass.md` and `fev2_balance_v1_report.json` (seed
20261213, 7290 fights per roster) are the balance run behind the numbers.

## Where the code is now

`workspace/sim/` holds the engine modules, extracted from `vendor/sim/sim.js` (the bundle was
the only surviving copy). `src/sim2.js` imports `workspace/sim/index.js`, so the editable
source is what the game runs. `test/engine_surface.test.mjs` pins the modules against the
bundle and then tests behaviour against this series' own claims: seed reproducibility, quirks
as roster data inside the 0-1.5 clamp, a submission reachable through the ground game, and a
career that advances.

The bundle stays tracked in git as the reference, not as the runtime.
