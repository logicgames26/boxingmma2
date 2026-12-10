# Asset inventory — Google Drive “art game” → boxingmma

Source: Google Drive folder [`art game`](https://drive.google.com/drive/folders/1Q0A3MVMdsBs6EezavViikgeXZT7iaryz)
(shared drive), generated with **Meshy AI** on 2026-12-08. Every entry below is mirrored in
`assets/manifest.json` (machine-readable, with Drive file ids) and can be downloaded with
`python3 scripts/fetch_assets.py`.

All 33 files were byte-verified against this table when the manifest was built.

## Fighters — rigged with merged animations (game-ready)

Local path: `assets/models/fighters/`

| Fighter | Local file | Drive file id | Size |
| --- | --- | --- | --- |
| MMA Striker | `mma_striker_rigged.glb` | `1GVoaO7wwvrOGyV_YziLYpliEP2c_CVEj` | 39.2 MB |
| MMA Wrestler | `mma_wrestler_rigged.glb` | `1bQGttI_NuQpajiOtdQO0Dd7KRxC---EJ` | 36.0 MB |
| Tattooed BJJ Specialist | `bjj_specialist_rigged.glb` | `1RXjdGtz7mcjXS9-Hk6neVO-f5w77jVSM` | 43.0 MB |
| Tattooed Veteran Boxer | `veteran_boxer_rigged.glb` | `1tgxvc2uTQfnTzE6w6l3m1wyIV3jvG2w8` | 47.1 MB |
| Realistic Boxer | `boxer_character_rigged.glb` | `1Ez3FHmTzw1SLnf05v0gc1A708IOY5vZg` | 39.1 MB |
| Lean Out Boxer | `lean_out_boxer_rigged.glb` | `1eGiLAO4_jLWW1etTTmliE0tkQLJEhIfe` | 40.9 MB |
| Heavyweight Powerhouse | `heavyweight_boxer_rigged.glb` | `1GJXRA-m_lzBBprlJPpHjit_BhzTvuL17` | 36.8 MB |

Rig stats (verified): 1 skin · 26-node skeleton · 1 material · 3 textures · height ≈ 1.8-2.0 m.
Clips: `Running`, `Walking` + one special per fighter.

## Arenas (game-ready)

Local path: `assets/models/arenas/`

| Arena | Local file | Drive file id | Size |
| --- | --- | --- | --- |
| Championship Ring | `championship_ring.glb` | `1XlTxl9qqbzl1SyyIWljJ5RIcaXfxmW9E` | 38.2 MB |
| Gritty Vintage Ring | `gritty_vintage_ring.glb` | `1E-ZmpbhT9E35ze0XpUR1f-bQ-1EWKeBR` | 36.7 MB |
| MMA Caged Octagon | `mma_caged_octagon.glb` | `1gO93vywJcOCBzCpP59Acd5qc0QAyAvh7` | 207.9 MB |

The octagon GLB exceeds GitHub’s 100 MB per-file limit — it is **not committable to git**
without Git LFS and is served from Drive/library instead.

## Library — alternate variants per fighter (not loaded by the game)

Local path: `assets/models/library/`

| Fighter | generate | hires (image-to-3D texture) | remesh (optimized tri) |
| --- | --- | --- | --- |
| MMA Striker | [`mma_striker_generate.glb`](https://drive.google.com/file/d/1mF_gLNn6sRQDR2GbBfICCEZCTcNvHqwn/view) · 17.1 MB | [`mma_striker_hires.glb`](https://drive.google.com/file/d/1482Logm_U3Kz4wT3dCU78TrHS-5qj7w-/view) · 50.6 MB | [`mma_striker_remesh.glb`](https://drive.google.com/file/d/1hGSMlhe0PK56FyZWBdGQFfyiO-A23gnd/view) · 38.9 MB |
| MMA Wrestler | [`mma_wrestler_generate.glb`](https://drive.google.com/file/d/16J3GXZ1A4d9Fph5LhqH68kUkIcdcYxBB/view) · 18.7 MB | [`mma_wrestler_hires.glb`](https://drive.google.com/file/d/1GWXgvStx1fXaAeJUHKdVM5H_7y8aLAAY/view) · 51.7 MB | [`mma_wrestler_remesh.glb`](https://drive.google.com/file/d/1ktfHHlvBMjwJ_VGOP1949jomSntZEuUY/view) · 35.6 MB |
| BJJ Specialist | [`bjj_specialist_generate.glb`](https://drive.google.com/file/d/1k4Tiv4lyywLdSbamBuAtqYkjszYyc4gh/view) · 21.6 MB | [`bjj_specialist_hires.glb`](https://drive.google.com/file/d/1l_lQBNHdRO9QUo0aJYdkFBgBbkuiSGye/view) · 58.3 MB | [`bjj_specialist_remesh.glb`](https://drive.google.com/file/d/1Pem1uSSlvTslJI5z7luRDwiHjxi0l3rW/view) · 42.3 MB |
| Veteran Boxer | [`veteran_boxer_generate.glb`](https://drive.google.com/file/d/10e-WsS39KlBInGcxt1XixsXCs4ZRQ-q6/view) · 30.6 MB | [`veteran_boxer_hires.glb`](https://drive.google.com/file/d/1fG-ZwvOi4FH-tNAW5Rl6vQBFn9V7C28b/view) · 74.3 MB | [`veteran_boxer_remesh.glb`](https://drive.google.com/file/d/1JnhMZV20rmspsugDwIt_wIn0hshmOnkZ/view) · 46.8 MB |
| Realistic Boxer | [`boxer_character_generate.glb`](https://drive.google.com/file/d/11Nk5Ah0RhQh_0GrvrgrLi-t2OORWl_xg/view) · 26.6 MB | [`boxer_character_hires.glb`](https://drive.google.com/file/d/1LHGWELlLMzbwkKTyx3TryvcVffM3Dm7O/view) · 61.0 MB | [`boxer_character_remesh.glb`](https://drive.google.com/file/d/1rY5VRUDPGs-OdzCbzP58gfo-un6INxPJ/view) · 38.8 MB |
| Lean Out Boxer | [`lean_out_boxer_generate.glb`](https://drive.google.com/file/d/1VfLMI18BUFBZZaTyqjjXdBnCeRtBba53/view) · 23.6 MB | [`lean_out_boxer_hires.glb`](https://drive.google.com/file/d/1UPMlBStNe1e49-8ttZPy50m7nuid7YJn/view) · 59.7 MB | [`lean_out_boxer_remesh.glb`](https://drive.google.com/file/d/1TMWNPan1BflA4QEnCmsC5cRwWgeik8n8/view) · 40.4 MB |
| Heavyweight Powerhouse | [`heavyweight_boxer_generate.glb`](https://drive.google.com/file/d/1kXxrf6aXQu73ZPrh9dSYVPIvw77202_T/view) · 27.7 MB | [`heavyweight_boxer_hires.glb`](https://drive.google.com/file/d/1Tk__WLXVlQhhd3H68WvenhhsIgla-Wq_/view) · 60.4 MB | [`heavyweight_boxer_remesh.glb`](https://drive.google.com/file/d/1rGVr-dP-5ZK4r1lqKn63BY9Jigfcg8kI/view) · 36.5 MB |

| Ring variants | file · size · Drive id |
| --- | --- |
| Championship Ring (textured) | [`championship_ring_hires.glb`](https://drive.google.com/file/d/1Bm7AFHg-faEr0qHnZpf2oTFRpFJgUXW2/view) · 72.3 MB |
| Gritty Vintage Ring (textured) | [`gritty_vintage_ring_hires.glb`](https://drive.google.com/file/d/1WBnJL-r-Dxq0JbVga25eTNYpUzwFKHTR/view) · 86.1 MB |

## Totals

- 33 GLB files · **1,585 MB**
- 7 rigged fighters × (rigged / generate / hires / remesh) = 28
- 3 arenas × (1-2 variants) = 5
