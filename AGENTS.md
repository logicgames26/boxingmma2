# BoxingMMA Fight Night (boxingmma v2): agent guide

Plain JavaScript + Three.js (vendored in `vendor/three`), no build step.

- Run: `node server.js` → http://localhost:3000. Use another port while v1 is running: `set PORT=3001 && node server.js` (cmd) or `PORT=3001 node server.js` (bash).
- First-time setup on a new machine: `npm run setup` (vendors three.js, downloads the Meshy archive from Google Drive).
- Engine: `src/sim.js` is pure, seeded and deterministic (no three.js). `src/main.js` is the presentation layer.
- **Balance test:** `node scripts/sim_harness.mjs [batches] [matchesPerBatch]` runs AI-vs-AI fights. Run it after any change to sim, AI or move stats.

- **Unit tests:** `npm test` (or `node --test test/`). Runs the sim2 bridge tests and
  `engine_surface.test.mjs`, which pins the recovered engine in `workspace/sim/` against the
  shipped bundle `vendor/sim/sim.js` — surface, roster data, per-fighter ratings, and simulated
  fights on fixed seeds. If you edit the engine and this fails, the bundle is stale or the
  module split broke; do not delete the test to make it pass.
- **The engine source lives in `workspace/sim/`**, extracted from `vendor/sim/sim.js` (the
  TypeScript originals were lost in the cloud sandbox). Edit the modules, not the bundle. The
  bundle is tracked in git on purpose — it is the reference the test compares against, and
  `scripts/setup-vendor.sh` does not restore it.
- **Two rules from the engine reports, both learned the hard way:**
  - Never hardcode a test clock. `tickRoundEnd` is 18,000 ticks (five-minute MMA rounds); a
    90-second assumption meant a whole code path never executed in any test (Report 18).
  - The damage economy is conserved — power prices the stun chain and KO risk, not accumulated
    chip. A balance idea that assumes a damage margin has no signal to read (Report 18).
- Assets: `ASSETS.md` and `assets/manifest.json` (Drive ids). Game files are in `public/assets/{fighters,arenas}` (gitignored; re-download with the setup script).
- `server.js` was fixed on 2026-12-10 for folders with spaces and for Windows paths (it used to return 404 for everything). The original is `server.js.orig`.

## Git rules (all AI agents: follow these)

- **Never commit to `main`. Every change lands as a pull request from a branch.**
  Branch names: `wo/<work-order>-<slug>` for studio work, `fix/`, `feat/`, `docs/` otherwise.
- **A PR is reviewed by someone who is not its author.** The builder never signs off its own work.
- **Merges are human.** Until the reviewer seat has logged ten clean verdicts, do not merge your
  own PR, and do not merge anyone else's. Open it, say what you tested, stop.
- Branch protection cannot refuse a direct push here — see `docs/GITHUB.md` for why, tested. A
  workflow flags direct pushes after the fact; it does not prevent them. The rule holds because
  nobody treats it as optional.
- Delete the branch when the PR merges (the repo does it automatically).

## 3D asset rules (all AI agents: follow these)

**Where files live**
- Originals (Meshy downloads, high-res, every generation stage): Google Drive `art game`, plus the local vault `D:\GameAssets\boxingmma\`
  (`meshy_originals`, `v1_game_assets`, `v2_game_assets`, `v1_game_assets_optimized`). Never edit or delete originals. Copy, then work on the copy.
- The game repo holds only **game-ready, optimized** assets. Raw Meshy stages stay out of git.

**Size budgets (web game, three.js)**
- Fighter GLB: ≤ 3 MB, ≤ 15k triangles, textures ≤ 2048 px (WebP). Ring or arena: ≤ 5 MB, ≤ 15k triangles. Gloves and props: ≤ 0.5 MB, ≤ 2k triangles.
- Meshy files are heavy because of 4096 px PNG textures, not triangles (veteran_boxer: 10k tris, 48 MB of textures).
  Fix them with `D:\GameAssets\tools\optimize_glb.cmd IN_DIR OUT_DIR [2048]`. It keeps the mesh, skeleton and animations (47 MB → 2.8 MB).
- Reduce triangles only when a model is over budget: TRELLIS Studio `prepare_game_copy`, Meshy remesh, or Blender Decimate on a copy.

**Gloves and hands (modular, never baked)**
- Fighters are generated and rigged with **bare hands** (A-pose, fingers apart). Never use a model with gloves fused into the mesh as a base.
- Boxing gloves are a separate GLB, parented to the hand bone (three.js: `handBone.add(glove)`; Godot: `BoneAttachment3D`).
  While gloves are on, hide or shrink the hand: split the hands into their own mesh or material and toggle visibility. Do not "make the gloves bigger".
- MMA gloves are a thin skinned mesh on the same skeleton, or a hand texture swap. Bare knuckle shows the base hands.

**Rigging**
- Rig humanoids with Mixamo (or AccuRIG) from an A-pose with clear gaps: arms about 45° from the body, legs apart.
  That stops elbow or hand bones from grabbing the shorts or hips.
- After rigging, test raise-arms, crouch and kick poses. If the clothing deforms with the wrong bone, fix the weights in Blender. Don't hide it.
- One shared skeleton naming (Mixamo) for every fighter, so the shared animation library works on all of them.

**Workflow tools on this PC** (see `C:\Users\SuperDad\source\repos\WORKFLOWS.md`): TRELLIS Studio (MCP `trellis-studio`), SF3D local image → 3D,
Blender 5.2.5, Godot 4.7.2 (MCP `godot`).

**Before finishing a change:** run the game and look at a fight (both disciplines if gloves or rigs changed), and update CHANGELOG / DESIGN_LOG.
