#!/usr/bin/env bash
# Re-download the Meshy art archive from Google Drive and populate public/assets.
# Source: "Meshy_models_20261209_024819.zip" on Google Drive (updated 2026-12-09).
# The zip mirrors the Drive "boxingmma" folder: one folder per Meshy task, with
# the rigged/animated GLBs inside "*_animate_*" folders and arena GLBs inside
# their own task folders. Names are resolved with find so small layout changes
# (e.g. GLBs flattened to the archive root) do not break the script.
set -euo pipefail

ZIP_URL_ID="1_KuNx59cAcCaAoVJNO5aZQRg3MZ3lYbL"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="${ROOT}/.assets-tmp"

mkdir -p "${TMP}" "${ROOT}/public/assets/fighters" "${ROOT}/public/assets/arenas"

if [ ! -f "${TMP}/models.zip" ]; then
  echo "Downloading archive (large, ~1.4 GB)..."
  python3 -m pip install -q gdown
  gdown "${ZIP_URL_ID}" -O "${TMP}/models.zip"
fi

echo "Extracting..."
mkdir -p "${TMP}/models"
unzip -q -o "${TMP}/models.zip" -d "${TMP}/models"

# resolve <folder-name-substring> <file-name-substring> -> prints one path
resolve() {
  find "${TMP}/models" -type d -iname "*$1*" 2>/dev/null | while read -r d; do
    find "${d}" -type f -iname "*$2*" 2>/dev/null
  done | head -n 1
  # fallback: search the whole archive if the folder match failed
}

resolve_or_root() {  # try inside matching folders first, then archive-wide
  local dirpat="$1" filepat="$2"
  local p
  p="$(find "${TMP}/models" -type d -iname "*${dirpat}*" 2>/dev/null -exec find {} -type f -iname "*${filepat}*" \; 2>/dev/null | head -n 1 || true)"
  if [ -z "${p}" ]; then
    p="$(find "${TMP}/models" -type f -iname "*${filepat}*" 2>/dev/null | head -n 1 || true)"
  fi
  echo "${p}"
}

copy_fighter() {  # <dir-substring> <out-name>
  local dirpat="$1" out="$2" src
  src="$(resolve_or_root "${dirpat}" "Merged_Animations.glb")"
  if [ -z "${src}" ]; then echo "WARN: could not locate ${out} in archive" >&2; return 0; fi
  cp "${src}" "${ROOT}/public/assets/fighters/${out}"
  echo "  fighters/${out}  <-  ${src#${TMP}/models/}"
}

copy_arena() {  # <file-substring> <out-name>
  local filepat="$1" out="$2" src
  src="$(resolve_or_root "__nomatch__" "${filepat}")"
  if [ -z "${src}" ]; then echo "WARN: could not locate ${out} in archive" >&2; return 0; fi
  cp "${src}" "${ROOT}/public/assets/arenas/${out}"
  echo "  arenas/${out}  <-  ${src#${TMP}/models/}"
}

echo "Copying rigged fighters..."
copy_fighter "Blue_Lightning_Boxer_20261209_animate"        blue_lightning_boxer.glb
copy_fighter "Rigged_Heavyweight_Boxer_20261208_animate"    heavyweight_boxer.glb
copy_fighter "rigged_braided_out_boxer_20261209_animate"    braided_out_boxer.glb
copy_fighter "rigged_brazilian_mma_fighter_20261209_anim"   brazilian_mma_fighter.glb
copy_fighter "rigged_mma_striker_20261208_animate"          mma_striker.glb
copy_fighter "rigged_mma_wrestler_20261208_animate"         mma_wrestler.glb
copy_fighter "rigged_tattooed_bjj_specialist_20261208_anim" bjj_specialist.glb
copy_fighter "rigged_veteran_boxer_a_pose_20261209_animate" veteran_boxer.glb

echo "Copying arenas..."
copy_arena "Championship_Boxing_Ring_20261208_image-to-3d-texture.glb" championship_ring.glb
copy_arena "Gritty_Vintage_Boxing_Ring_20261208_image-to-3d-texture.glb" gritty_vintage_ring.glb
copy_arena "MMA_Caged_Octagon_20261208_image-to-3d-texture.glb" mma_octagon.glb

echo "Done. $(du -sh "${ROOT}/public/assets" | cut -f1) of ORIGINAL (unoptimized) assets in place."
echo "Note: the shipped public/assets are the optimized versions; originals above are larger."
