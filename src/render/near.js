// Ближний план: природа + города вокруг точки камеры. Перестраивается при сдвиге камеры или изменении провинций.
import * as THREE from 'three';
import { Pool } from './pool.js';
import { emitNature } from './nature.js';
import { emitCity } from './city.js';
import { animatePeople, placePeople } from './villagers.js';
import { TPP } from './util.js';
import { Roads, STYLE } from './roads.js';
import { kindOf } from '../sim/realm.js';
import { tileAt, key } from '../sim/hex.js';

const CAPS = { tree: 9000, pine: 7000, rock: 4000, bush: 3000, reed: 2500, cactus: 1000, horse: 600, marker: 1200, crop: 6000, sheep: 400,
  spikes: 6000, channel: 6000, gate: 450, keep: 160, pennant: 160, sails: 128, smoke: 256, cottage: 1200,
  house: 7000, house2: 1500, towerHouse: 300, scaffold: 400, tribe: 300, ruin: 200, lair: 200, shrine: 20, wall1: 6000, wall2: 6000, wall3: 6000, wallBroken: 3000, tower: 2500, tower1: 1500, road: 8000 };

export class Near {
  constructor(w, Y, models, edges, scene) {
    this.w = w; this.Y = Y; this.edges = edges; this.P = {}; this.group = new THREE.Group(); scene.add(this.group);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const smoke = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .43, depthWrite: false });
    for (const k in models) { if (k === 'ring' || k === 'soldier' || k === 'flag' || k === 'wonder') continue;
      const cap = CAPS[k] ?? (k.startsWith('b_') ? 1500 : 500);
      const pool = new Pool(models[k], k === 'smoke' ? smoke : mat, cap, { shadow: !['crop', 'road', 'smoke', 'channel'].includes(k) });
      if (k === 'road' || k === 'crop') pool.mesh.renderOrder = 1;
      this.P[k] = pool; this.group.add(pool.mesh); }
    this.mat = mat; this.people = []; this.glow = []; this.sails = []; this.chimneys = []; this.busy = new Uint8Array(TPP);
    this.at = { x: 1e9, z: 0, R: 0, lvl: '' }; this.dirty = true; this.order = []; this.state = null; this.fog = null;
    this.tileAt = (x, z) => { const [q, r] = tileAt(x, z), a = w.tileId.get(key(q, r)); return a === undefined ? -1 : a; };
    this.scale = 1; this.roads = new Roads(w, Y, edges, scene); this.roads.tileAt = this.tileAt; this.busyAll = new Uint8Array(w.nP * TPP); this.roads.busy = this.busyAll;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
    this.turnSail = (b, t) => {
      Q.setFromEuler(E.set(0, b.yaw, b.phase + t * b.speed, 'YXZ'));
      M.compose(V.set(b.x, b.y, b.z), Q, S.setScalar(b.size));
      this.P.sails.addM(M, b.dim);
    };
    const piece = (x0, y0, z0, x1, y1, z1, dim) => { const dx = x1 - x0, dz = z1 - z0, dy = y1 - y0, L = Math.hypot(dx, dz);
      Q.setFromEuler(E.set(0, -Math.atan2(dz, dx), Math.atan2(dy, L), 'YXZ')); M.compose(V.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Q, S.set(Math.hypot(L, dy) + 0.06, 1, 1)); this.P.road.addM(M, dim); };
    /** Отрезок дороги между центрами соседних клеток: ровно по верху каждой, скат на ступени. */
    this.roadSeg = (xa, ya, za, xb, yb, zb, dim) => { const mx = (xa + xb) / 2, mz = (za + zb) / 2, k = 0.16 / 0.866, ex = (xb - xa) * k, ez = (zb - za) * k;
      if (Math.abs(ya - yb) < 1e-3) { piece(xa, ya, za, xb, yb, zb, dim); return; }
      piece(xa, ya, za, mx - ex, ya, mz - ez, dim); piece(mx - ex, ya, mz - ez, mx + ex, yb, mz + ez, dim); piece(mx + ex, yb, mz + ez, xb, yb, zb, dim); };
  }
  /** Нужна ли перестройка (дёшево). */
  check(cx, cz, R, lvl) {
    const a = this.at; if (this.dirty || lvl !== a.lvl || Math.abs(R - a.R) > a.R * 0.25 || Math.hypot(cx - a.x, cz - a.z) > a.R * 0.3) return true;
    return false;
  }
  /** Перестройка. fog(p) -> 0/1/2. */
  rebuild(state, fog, cx, cz, R, lvl) {
    const w = this.w; Object.assign(this.at, { x: cx, z: cz, R, lvl }); this.dirty = false; this.state = state;
    for (const k in this.P) this.P[k].begin();
    this.people.length = this.glow.length = this.sails.length = this.chimneys.length = 0;
    if (lvl !== 'map') {
      const ord = this.order; ord.length = 0; const R2 = R * R;
      for (let p = 0; p < w.nP; p++) { const pr = w.prov[p], d = (pr.x - cx) ** 2 + (pr.z - cz) ** 2; if (d < R2 && fog(p)) ord.push(Math.floor(d) * w.nP + p); }
      ord.sort((a, b) => a - b);
      const street = lvl === 'street', dense = (street ? 1 : 0.5) * this.scale;
      const colors = (state?.players || []).map(pl => new THREE.Color(pl.color || '#b58c49'));
      const ctx = { w, Y: this.Y, P: this.P, edges: this.edges, glow: this.glow, state, tileAt: this.tileAt, roadSeg: this.roadSeg,
        colors, sails: this.sails, chimneys: this.chimneys, roads: this.roads };
      const RD = this.roads, done = []; RD.begin(state);
      // 1) поселения и тропы
      for (const o of ord) { const p = o % w.nP, f = fog(p), dim = f === 2 ? 1 : 0.62, v = state?.prov?.[p];
        this.busy.fill(0);
        if (v) emitCity(ctx, p, v, dim, street, this.busy);
        if (v?.o >= 0 && street && f === 2) placePeople(ctx,p,v,this.people,this.busy);
        this.busyAll.set(this.busy, p * TPP); done.push(p);
        if (this.P.house.full()) break;
      }
      // 2) дороги между землями: только если road у обеих сторон
      const inSet = new Set(done);
      for (const p of done) { const v = state?.prov?.[p]; if (!v?.road) continue;
        let k = 'village'; try { k = v.o >= 0 ? kindOf(state, p) : 'village'; } catch { /* нет данных */ }
        for (const q of w.nb[p]) { if (q < p && inSet.has(q)) continue; const u = state.prov[q]; if (!u?.road || !fog(q)) continue;
          let kq = 'village'; try { kq = u.o >= 0 ? kindOf(state, q) : 'village'; } catch { /* нет данных */ }
          const paved = (k === 'capital' || k === 'city') && (kq === 'capital' || kq === 'city');
          RD.between(p, q, paved ? STYLE.paved : STYLE.dirt); } }
      // 3) природа: на клетках дороги деревьев нет
      for (const p of done) { const f = fog(p), dim = f === 2 ? 1 : 0.62;
        for (let s = 0; s < TPP; s++) { const a = p * TPP + s; emitNature(w, this.Y, this.P, a, dim, dense, !!this.busyAll[a] || RD.has(a), state, street); }
        if (this.P.tree.full()) break; }
      RD.build(1);
    } else this.roads.mesh.visible = false;
    for (const k in this.P) this.P[k].end();
  }
  /** Анимация людей вблизи. */
  animate(time, show, selected) {
    const { sails, smoke } = this.P;
    if (this.sails.length) {
      sails.begin();
      for (const b of this.sails) this.turnSail(b, time);
      sails.end();
    }
    if (this.chimneys.length) {
      smoke.begin();
      for (const b of this.chimneys) for (let i = 0; i < 4; i++) {
        const k = (time * .45 + b.phase + i * .25) % 1;
        const r = .044 + Math.sin(k * Math.PI) * .068;
        smoke.add(b.x + k * k * .43, b.y + k * .81, b.z + Math.sin(k * 5) * .045, k, r, r, r, b.dim);
      }
      smoke.end();
    }
    if (show) animatePeople(this.P,this.people,time,selected);
  }
  tris() { let n = this.roads.mesh.visible ? this.roads.tris : 0; for (const k in this.P) n += this.P[k].triCount(); return n; }
}
