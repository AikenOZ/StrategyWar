// Края провинций: рёбра клеток на границе. Из них — линии границ, кольца выделения, стены.
import * as THREE from 'three';
import { CORN, EDIR } from './terrain.js';
import { tx, tz, TPP, T } from './util.js';

export function provEdges(w) {
  const start = new Int32Array(w.nP + 1), A = [], I = [], N = [];
  for (let p = 0; p < w.nP; p++) {
    start[p] = A.length;
    for (let s = 0; s < TPP; s++) { const a = p * TPP + s;
      for (let i = 0; i < 6; i++) { const b = w.tnb[a * 6 + EDIR[i]], q = b < 0 ? -1 : Math.floor(b / TPP); if (q !== p) { A.push(a); I.push(i); N.push(q); } } }
  }
  start[w.nP] = A.length;
  return { start, a: Int32Array.from(A), i: Int8Array.from(I), n: Int32Array.from(N) };
}

/** Буфер лент вдоль рёбер, заходящих внутрь клетки на ширину wd. */
export class Ribbons {
  constructor(w, Y) { this.w = w; this.Y = Y; this.P = []; this.C = []; }
  reset() { this.P.length = 0; this.C.length = 0; }
  edge(a, i, wd, lift, col, alpha = 1) {
    const w = this.w, x = tx(w, a), z = tz(w, a), y = Math.max(this.Y[a], w.t[a] <= T.WATER ? -0.06 : -9) + lift;
    const c0 = CORN[i], c1 = CORN[(i + 1) % 6], k = 1 - wd;
    const ax = x + c0[0], az = z + c0[1], bx = x + c1[0], bz = z + c1[1], ix = x + c0[0] * k, iz = z + c0[1] * k, jx = x + c1[0] * k, jz = z + c1[1] * k;
    this.P.push(ax, y, az, bx, y, bz, jx, y, jz, ax, y, az, jx, y, jz, ix, y, iz);
    for (let n = 0; n < 6; n++) this.C.push(col.r, col.g, col.b, alpha);
  }
  /** Записать в меш (переиспользуя буферы, если хватает места). */
  into(mesh) {
    const g = mesh.geometry, n = this.P.length / 3;
    let pa = g.getAttribute('position');
    if (!pa || pa.count < n) {
      const cap = Math.max(64, Math.ceil(n * 1.3));
      pa = new THREE.BufferAttribute(new Float32Array(cap * 3), 3); pa.setUsage(THREE.DynamicDrawUsage);
      const ca = new THREE.BufferAttribute(new Float32Array(cap * 4), 4); ca.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pa); g.setAttribute('color', ca);
    }
    pa.array.set(this.P); g.getAttribute('color').array.set(this.C);
    pa.needsUpdate = true; g.getAttribute('color').needsUpdate = true; g.setDrawRange(0, n);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); mesh.visible = n > 0;
  }
}
export const ribbonMesh = (opts = {}) => {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...opts }));
  m.frustumCulled = false; m.renderOrder = 5; m.matrixAutoUpdate = false; return m;
};
