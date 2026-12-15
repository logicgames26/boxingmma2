var IMUL = Math.imul;
function hash32(path) {
  let h = 2166136261;
  for (let i = 0; i < path.length; i++) {
    h = h ^ path.charCodeAt(i);
    h = IMUL(h, 16777619);
  }
  return h >>> 0;
}
function splitmix32(a) {
  let state = a | 0;
  return function() {
    state = state + 2654435769 | 0;
    let t = state ^ state >>> 16;
    t = IMUL(t, 569420461) | 0;
    t = t ^ t >>> 15;
    t = IMUL(t, 1935289751) | 0;
    t = t ^ t >>> 15;
    return t >>> 0;
  };
}
function rotl(x, k) {
  return (x << k | x >>> 32 - k) >>> 0;
}
var Xoshiro = class _Xoshiro {
  path;
  /** Original root seed, carried unchanged so fork keys stay path-only. */
  rootSeed;
  s0;
  s1;
  s2;
  s3;
  constructor(seed, path, rootSeed) {
    this.path = path;
    this.rootSeed = rootSeed;
    const next = splitmix32(seed | 0);
    this.s0 = next() >>> 0;
    this.s1 = next() >>> 0;
    this.s2 = next() >>> 0;
    this.s3 = next() >>> 0;
    if ((this.s0 | this.s1 | this.s2 | this.s3) === 0) this.s3 = 1;
  }
  nextU32() {
    const r = IMUL(rotl(IMUL(this.s1, 5), 7), 9) >>> 0;
    const t = this.s1 << 9 >>> 0;
    this.s2 = (this.s2 ^ this.s0) >>> 0;
    this.s3 = (this.s3 ^ this.s1) >>> 0;
    this.s1 = (this.s1 ^ this.s2) >>> 0;
    this.s0 = (this.s0 ^ this.s3) >>> 0;
    this.s2 = (this.s2 ^ t) >>> 0;
    this.s3 = rotl(this.s3, 11);
    return r;
  }
  float() {
    return this.nextU32() / 4294967296;
  }
  int(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    return Math.floor(this.float() * maxExclusive);
  }
  chance(p) {
    if (p >= 1) return true;
    if (p <= 0) return false;
    return this.float() < p;
  }
  pick(items) {
    return items[this.int(items.length)];
  }
  weighted(items, weight) {
    let total = 0;
    for (let i = 0; i < items.length; i++) {
      const w = weight(items[i]);
      if (w > 0) total += w;
    }
    if (total <= 0) return items[this.int(items.length)];
    let roll = this.float() * total;
    for (let i = 0; i < items.length; i++) {
      const w = weight(items[i]);
      if (w <= 0) continue;
      roll -= w;
      if (roll < 0) return items[i];
    }
    return items[items.length - 1];
  }
  fork(label) {
    const childPath = this.path + "/" + label;
    const childSeed = IMUL(this.rootSeed ^ hash32(childPath), 2654435761) >>> 0;
    return new _Xoshiro(childSeed, childPath, this.rootSeed);
  }
};
function makeRng(seed) {
  const s = seed | 0;
  return new Xoshiro(IMUL(s ^ hash32("root"), 2654435761) >>> 0, "", s);
}

// public surface (recovered from the bundle)
export {
  IMUL,
  hash32,
  splitmix32,
  rotl,
  Xoshiro,
  makeRng,
};
