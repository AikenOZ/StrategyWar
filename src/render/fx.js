// Эффекты сил и событий: кольца, столбы света, дождь, метеор, мор, стена огня, землетрясение, метки, захват.
import * as THREE from 'three';
import { CORN } from './terrain.js';
import { tx, tz, T } from './util.js';

const ringG = new THREE.RingGeometry(0.9, 1, 6, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 6);
const colG = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);
const sphG = new THREE.IcosahedronGeometry(1, 1), coneG = new THREE.ConeGeometry(0.25, 1, 5).translate(0, 0.5, 0), dropG = new THREE.BoxGeometry(0.03, 0.5, 0.03), dotG = new THREE.OctahedronGeometry(0.08);
const M4 = new THREE.Matrix4(), V = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion();
const mat = (c, o = 1, add = true) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });

export class FX {
  constructor(w, Y, scene, groundY, edges) { this.w = w; this.Y = Y; this.scene = scene; this.gy = groundY; this.edges = edges; this.list = []; this.shake = 0; this.persist = new Map(); }
  center(p) { const pr = this.w.prov[p]; return pr ? [pr.x, this.Y[p * 37], pr.z] : null; }
  spawn(obj, dur, upd) { this.scene.add(obj); this.list.push({ obj, t: 0, dur, upd }); return obj; }
  ring(p, c, dur = 1.5, r0 = 1, r1 = 6, y0 = 0.2) { const C = this.center(p); if (!C) return; const m = new THREE.Mesh(ringG, mat(c, 0.9));
    m.position.set(C[0], C[1] + y0, C[2]); this.spawn(m, dur, (k, o) => { const r = r0 + (r1 - r0) * k; o.scale.set(r, 1, r); o.material.opacity = 0.9 * (1 - k); }); }
  column(p, c, dur = 2.5, h = 14, r = 2.2) { const C = this.center(p); if (!C) return; const m = new THREE.Mesh(colG, mat(c, 0.5)); m.position.set(...C);
    this.spawn(m, dur, (k, o) => { const e = Math.sin(Math.min(1, k * 1.2) * Math.PI); o.scale.set(r * (0.6 + 0.4 * e), h * Math.min(1, k * 4), r * (0.6 + 0.4 * e)); o.material.opacity = 0.45 * e; }); }
  inst(g, c, n, dur, fn, add = true) { const m = new THREE.InstancedMesh(g, mat(c, 0.85, add), n); m.frustumCulled = false; this.spawn(m, dur, (k, o, t) => { for (let i = 0; i < n; i++) { fn(i, k, t, M4); o.setMatrixAt(i, M4); } o.instanceMatrix.needsUpdate = true; o.material.opacity = 0.85 * Math.min(1, (1 - k) * 4); }); return m; }
  /** Событие из state.events или вызова UI. */
  effect(ev) {
    if (!ev) return; const p = ev.p, k = ev.e === 'power' ? (ev.k || ev.power || ev.id) : ev.e, C = this.center(p);
    if (!C && k !== 'quake') return;
    const rnd = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
    switch (k) {
      case 'bless': this.column(p, 0xffd36a, 3, 16); this.ring(p, 0xffe9a8, 2, 1, 5); break;
      case 'heal': this.column(p, 0x7dffb0, 3, 10, 1.8); this.inst(dotG, 0x9affc8, 60, 3, (i, k2, t, m) => { const a = rnd(i, 1) * 6.28, r = rnd(i, 2) * 3; m.compose(V.set(C[0] + Math.cos(a) * r, C[1] + ((k2 * 3 + rnd(i, 3)) % 1) * 5, C[2] + Math.sin(a) * r), Q.identity(), S.setScalar(1)); }); break;
      case 'rain': { const cl = new THREE.Mesh(sphG, mat(0x9aa8b4, 0.6, false)); cl.position.set(C[0], C[1] + 7, C[2]); this.spawn(cl, 4, (k2, o) => { o.scale.set(4.5, 1.2, 4.5); o.material.opacity = 0.6 * Math.sin(k2 * Math.PI); });
        this.inst(dropG, 0x9fd8ff, 140, 4, (i, k2, t, m) => { const a = rnd(i, 1) * 6.28, r = Math.sqrt(rnd(i, 2)) * 4; m.compose(V.set(C[0] + Math.cos(a) * r, C[1] + 6.5 - ((t * 9 + rnd(i, 3) * 7) % 7), C[2] + Math.sin(a) * r), Q.identity(), S.setScalar(1)); }); this.ring(p, 0x6fc3ff, 3, 1, 5); break; }
      case 'meteor': { const m = new THREE.Mesh(sphG, mat(0xff8a3a, 1)); this.spawn(m, 1.1, (k2, o) => { o.position.set(C[0] - 25 * (1 - k2), C[1] + 30 * (1 - k2), C[2] - 10 * (1 - k2)); o.scale.setScalar(0.9); o.visible = k2 < 0.98; });
        setTimeout(() => { this.ring(p, 0xffa040, 1.4, 0.5, 8); const f = new THREE.Mesh(sphG, mat(0xffd080, 0.9)); f.position.set(...C); this.spawn(f, 0.9, (k2, o) => { o.scale.setScalar(1 + k2 * 4); o.material.opacity = 0.9 * (1 - k2); }); this.shake = Math.max(this.shake, 0.6); }, 1050); break; }
      case 'plague': this.inst(sphG, 0x8fbf3a, 24, 5, (i, k2, t, m) => { const a = rnd(i, 1) * 6.28 + t * 0.3, r = 1 + rnd(i, 2) * 3; m.compose(V.set(C[0] + Math.cos(a) * r, C[1] + 0.5 + rnd(i, 3) * 1.5 + Math.sin(t + i) * 0.2, C[2] + Math.sin(a) * r), Q.identity(), S.setScalar(0.5 + rnd(i, 4) * 0.7 + k2 * 0.3)); }, false); break;
      case 'firewall': this.fire(p, 5); break;
      case 'quake': this.shake = Math.max(this.shake, 1); if (C) { this.ring(p, 0xb8925a, 1.6, 1, 7); this.ring(p, 0x8a6a40, 2.2, 0.5, 5); } break;
      case 'reveal': this.ring(p, 0x8fd4ff, 2.5, 1, 26, 0.6); this.ring(p, 0xbfe8ff, 1.8, 1, 14, 0.6); break;
      case 'ping': for (let i = 0; i < 3; i++) setTimeout(() => this.ring(p, 0xffe066, 1.2, 0.5, 4, 0.4), i * 400); this.column(p, 0xffe066, 2.5, 9, 0.25); break;
      case 'taken': case 'capture': this.ring(p, ev.color ?? 0xffffff, 1.6, 1, 6); this.column(p, ev.color ?? 0xffffff, 1.6, 6, 1.2); break;
      case 'battle': case 'breach': this.ring(p, 0xff6040, 1, 0.5, 3); break;
      case 'built': this.ring(p, 0xffe9a8, 0.9, 0.5, 2); break;
    }
  }
  fire(p, dur) { const E = this.edges, w = this.w, pts = [];
    for (let e = E.start[p]; e < E.start[p + 1]; e++) { const a = E.a[e]; if (w.t[a] <= T.WATER) continue; const c0 = CORN[E.i[e]]; pts.push(tx(w, a) + c0[0], this.Y[a], tz(w, a) + c0[1]); }
    const n = pts.length / 3; if (!n) return; return this.inst(coneG, 0xff7a2a, n, dur, (i, k2, t, m) => { const f = 0.8 + 0.5 * Math.sin(t * 13 + i * 2.1); m.compose(V.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]), Q.identity(), S.set(1, f * 1.6 * Math.min(1, k2 * 8), 1)); }); }
  /** Постоянные поля сил из state.fields: {k,p,...}. */
  fields(list) {
    const seen = new Set();
    for (const f of list || []) { const id = f.k + ':' + f.p; seen.add(id); if (this.persist.has(id)) continue;
      const C = this.center(f.p); if (!C) continue; const col = { bless: 0xffd36a, rain: 0x6fc3ff, reveal: 0x8fd4ff, firewall: 0xff7a2a }[f.k] ?? 0xffffff;
      let o; if (f.k === 'firewall') { o = this.fire(f.p, 1e9); }
      else { o = new THREE.Mesh(ringG, mat(col, 0.5)); o.position.set(C[0], C[1] + 0.25, C[2]); this.spawn(o, 1e9, (k2, ob, t) => { const s = 4.2 + 0.25 * Math.sin(t * 2); ob.scale.set(s, 1, s); ob.material.opacity = 0.35 + 0.2 * Math.sin(t * 2); }); }
      this.persist.set(id, o); }
    for (const [id, o] of this.persist) if (!seen.has(id)) { const it = this.list.find(x => x.obj === o); if (it) it.t = it.dur; this.persist.delete(id); }
  }
  tick(dt, cam) {
    for (let i = this.list.length - 1; i >= 0; i--) { const it = this.list[i]; it.t += dt; const k = Math.min(1, it.t / it.dur);
      if (k >= 1) { this.scene.remove(it.obj); it.obj.material.dispose(); if (it.obj.isInstancedMesh) it.obj.dispose(); this.list.splice(i, 1); continue; }
      it.upd(k, it.obj, it.t); }
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt); const s = this.shake * 0.25 * (cam.position.y * 0.02 + 0.3); cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
  }
}
