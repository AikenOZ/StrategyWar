// Пул инстансов: заполняется заново при перестройке ближнего плана, без выделения памяти.
import * as THREE from 'three';

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), CL = new THREE.Color();

export class Pool {
  constructor(geo, mat, cap, { shadow = true, colors = true } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colors) { this.mesh.setColorAt(0, CL.set(1, 1, 1)); this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    this.mesh.castShadow = shadow; this.mesh.receiveShadow = false; this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.cap = cap; this.n = 0; this.tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  }
  begin() { this.n = 0; }
  full() { return this.n >= this.cap; }
  add(x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, r = 1, g = r, b = r) {
    if (this.n >= this.cap) return -1;
    Q.setFromAxisAngle(UP, ry); M4.compose(V.set(x, y, z), Q, S.set(sx, sy, sz));
    this.mesh.setMatrixAt(this.n, M4); if (this.mesh.instanceColor) this.mesh.setColorAt(this.n, CL.setRGB(r, g, b));
    return this.n++;
  }
  addM(m, r = 1, g = r, b = r) { if (this.n >= this.cap) return -1; this.mesh.setMatrixAt(this.n, m); if (this.mesh.instanceColor) this.mesh.setColorAt(this.n, CL.setRGB(r, g, b)); return this.n++; }
  end() {
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = this.n > 0;
  }
  triCount() { return this.mesh.visible ? this.n * this.tris : 0; }
}
