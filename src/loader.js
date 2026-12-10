import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export class AssetLoader {
  constructor() {
    this.gltf = new GLTFLoader();
  }
  loadGLB(url, onProg) {
    return new Promise((resolve, reject) => {
      this.gltf.load(url, resolve,
        (evt) => { if (onProg && evt.total) onProg(evt.loaded / evt.total); },
        reject);
    });
  }
  fetchJSON(url) {
    return fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  exists(url) {
    return fetch(url, { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
  }
}

/** Scale an arena group so its largest XZ footprint equals targetFloor meters,
 *  centered on origin. Returns { scale, box } (box computed after scaling). */
export function fitArena(group, targetFloor) {
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const s = targetFloor / Math.max(size.x, size.z, 0.001);
  group.scale.setScalar(s);
  group.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(group);
  const c = box2.getCenter(new THREE.Vector3());
  group.position.x -= c.x;
  group.position.z -= c.z;
  group.updateMatrixWorld(true);
  return { scale: s, box: new THREE.Box3().setFromObject(group) };
}

/** Raycast down at a few interior points; median hit height = fighting surface. */
export function deckHeight(group, halfSpan) {
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const pts = [[0, 0], [halfSpan * 0.35, 0], [-halfSpan * 0.35, 0], [0, halfSpan * 0.35], [0, -halfSpan * 0.35]];
  const ys = [];
  for (const [x, z] of pts) {
    ray.set(new THREE.Vector3(x, 60, z), down);
    ray.far = 200;
    const hits = ray.intersectObject(group, true);
    if (hits.length) ys.push(hits[0].point.y);
  }
  if (!ys.length) return 0;
  ys.sort((a, b) => a - b);
  return ys[Math.floor(ys.length / 2)];
}

/** Scale a character to ~targetH meters tall, feet at local y=0, centered on XZ.
 *  Skinned meshes: THREE's Box3.setFromObject ignores skeleton joint transforms,
 *  so we measure the posed size from BONE world positions instead. */
export function normalizeFighter(root, targetH = 1.8) {
  root.updateMatrixWorld(true);
  const bones = [];
  root.traverse((o) => { if (o.isBone) bones.push(o); });

  let bb;
  if (bones.length >= 4) {
    bb = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const b of bones) bb.expandByPoint(b.getWorldPosition(v));
    if (bb.max.y - bb.min.y < 0.05) bb = null;
  } else {
    bb = null;
  }

  let min, height;
  if (bb) {
    // bones stop short of head top and soles — add proportional margin
    height = (bb.max.y - bb.min.y) * 1.07;
    min = bb.min;
  } else {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    height = size.y;
    min = box.min;
  }
  const s = targetH / Math.max(height, 0.001);
  root.scale.setScalar(s);
  root.updateMatrixWorld(true);

  // re-measure at final scale and place feet on local y=0, centered on XZ
  let bb2;
  if (bones.length >= 4) {
    bb2 = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const b of bones) bb2.expandByPoint(b.getWorldPosition(v));
  } else {
    bb2 = new THREE.Box3().setFromObject(root);
  }
  const c = bb2.getCenter(new THREE.Vector3());
  root.position.x -= c.x;
  root.position.z -= c.z;
  root.position.y -= bb2.min.y - 0.035 * targetH; // soles sit just below the lowest joint
  root.updateMatrixWorld(true);
  return s;
}

/** Remove baked root motion so game logic controls positioning. */
export function stabilizeRoot(clip) {
  const rootRe = /(hips|root|pelvis|armature|mixamorig)/i;
  for (const track of clip.tracks) {
    if (track.name.endsWith('.position') && rootRe.test(track.name)) {
      const stride = track.values.length / track.times.length;
      if (stride < 3) continue;
      const first = track.values.slice(0, 3);
      for (let i = 1; i < track.times.length; i++) {
        track.values[i * stride + 0] = first[0];
        track.values[i * stride + 1] = first[1];
        track.values[i * stride + 2] = first[2];
      }
    }
  }
  return clip;
}
