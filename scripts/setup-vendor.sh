#!/usr/bin/env bash
# Vendor the three.js runtime into ./vendor (needed once after a fresh clone).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

cd "$STAGE"
npm init -y >/dev/null
npm install three@0.170.0 --no-audit --no-fund

mkdir -p "$ROOT/vendor/three/addons/loaders" "$ROOT/vendor/three/addons/utils"
cp node_modules/three/build/three.module.js "$ROOT/vendor/three/"
cp node_modules/three/examples/jsm/loaders/GLTFLoader.js "$ROOT/vendor/three/addons/loaders/"
cp node_modules/three/examples/jsm/utils/SkeletonUtils.js "$ROOT/vendor/three/addons/"
cp node_modules/three/examples/jsm/utils/BufferGeometryUtils.js "$ROOT/vendor/three/addons/utils/"

echo "Vendored three.js r170 into $ROOT/vendor"
