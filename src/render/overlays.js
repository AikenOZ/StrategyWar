// Границы владений, выделение, путь армии, призрак постройки, святыни-маяки, чудеса.
import * as THREE from 'three';
import { Ribbons, ribbonMesh } from './edges.js';
import { Pool } from './pool.js';
import { TPP, tx, tz, T } from './util.js';

const C = new THREE.Color(), GOLD = new THREE.Color(0xD9A93A), BONE = new THREE.Color(0xECE3CF), RED = new THREE.Color(0xC8432B), DARK = new THREE.Color(0x1d1a16);

export class Overlays {
  constructor(w, Y, models, edges, scene, gy) {
    this.w = w; this.Y = Y; this.E = edges; this.gy = gy; this.rib = new Ribbons(w, Y);
    this.faint = ribbonMesh(); this.owner = ribbonMesh(); this.sel = ribbonMesh({ opacity: 1, side:THREE.DoubleSide }); this.sel.renderOrder = 6;
    scene.add(this.faint, this.owner, this.sel);
    // тонкие границы всех провинций суши (строятся один раз)
    const add = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.dots = new Pool(models.marker, new THREE.MeshBasicMaterial({ color: 0xffffff }), 600, { shadow: false }); scene.add(this.dots.mesh);
    this.ring = new THREE.InstancedMesh(new THREE.RingGeometry(.87,1,64).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color: 0x55ff85, transparent: true, depthTest:false, depthWrite: false, side: THREE.DoubleSide }),300);
    this.ring.renderOrder = 20;
    this.ring.visible = false; this.ring.frustumCulled = false; this.ringMatrix = new THREE.Matrix4(); scene.add(this.ring);
    this.beams = new Pool(new THREE.CylinderGeometry(0.12, 0.5, 1, 10, 1, true).translate(0, 0.5, 0), add, 32, { shadow: false }); this.beams.mesh.renderOrder = 8; scene.add(this.beams.mesh);
    this.wonder = new Pool(models.wonder, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 16); scene.add(this.wonder.mesh);
    this.ghosts = {}; this.models = models; this.scene = scene; this.key = ''; this.okey = ''; this.lvlW = 0;
  }
  /** Границы владельцев: перестраиваются при смене владельцев или уровня. */
  owners(state, fog, colOf, wide) {
    const R = this.rib, w = this.w, E = this.E; R.reset();
    for (let p = 0; p < w.nP; p++) { if (!fog(p)) continue; for (let e = E.start[p]; e < E.start[p + 1]; e++) { const a = E.a[e], n = E.n[e];
      if ((n > p && fog(n)) || w.t[a] <= T.WATER) continue; R.edge(a, E.i[e], wide ? 0.1 : 0.07, 0.025, DARK, wide ? 0.4 : 0.32); } }
    R.into(this.faint); R.reset(); if (!state) return R.into(this.owner);
    const wd = wide ? 0.42 : 0.2;
    for (let p = 0; p < w.nP; p++) { const o = state.prov[p]?.o; if (!(o >= 0) || !fog(p)) continue; const c = colOf(o); C.copy(c).lerp(BONE, 0.15);
      for (let e = E.start[p]; e < E.start[p + 1]; e++) { const n = E.n[e]; if (n >= 0 && state.prov[n]?.o === o) continue; R.edge(E.a[e], E.i[e], wd, 0.03, C, wide ? 0.95 : 0.85); } }
    R.into(this.owner);
  }
  /** Выделение, наведение, цели, путь. */
  view(state, view, fog, lvl) {
    const ws = lvl === 'street' ? 0.45 : lvl === 'map' ? 1.5 : 1;
    const R = this.rib, w = this.w, E = this.E; R.reset();
    const outline = (p, col, wd, al) => { if (!(p >= 0) || p >= w.nP) return; for (let e = E.start[p]; e < E.start[p + 1]; e++) R.edge(E.a[e], E.i[e], wd, 0.05, col, al); };
    for (const p of view?.targets || []) outline(typeof p === 'object' ? p.p : p, RED, 0.18 * ws, 0.8);
    if (view?.hover && view.hover.p !== view?.sel?.p) outline(view.hover.p ?? view.hover, BONE, 0.12 * ws, 0.7);
    if (view?.sel?.p >= 0) { outline(view.sel.p, GOLD, Math.min(0.45, 0.28 * ws), 1);
      if (view.sel.s >= 0) { const a = view.sel.p * TPP + view.sel.s; for (let i = 0; i < 6; i++) R.edge(a, i, 0.16, 0.06, GOLD, 1); } }
    if (view?.hover?.s >= 0 && view.hover.p >= 0) { const a = view.hover.p * TPP + view.hover.s; for (let i = 0; i < 6; i++) R.edge(a, i, 0.09, 0.06, BONE, 0.8); }
    for (const {a,m} of view.buildSites?.tiles || []) {
      C.setHex(m > 1 ? 0x43ff78 : m < 1 ? 0xffc33f : 0x41dfff);
      for (let i=0;i<6;i++) {
        R.edge(a,i,.98,.052,C,.32);
        R.edge(a,i,.105,.061,C,.97);
      }
    }
    R.into(this.sel);
    // путь армии
    this.dots.begin(); const path = view?.path || [];
    if (path.length) { let px, pz; const a = view.sel?.army != null ? (state?.armies || []).find(x => x.id === view.sel.army) : null;
      if (a && w.prov[a.p]) { px = w.prov[a.p].x; pz = w.prov[a.p].z; } else { px = w.prov[path[0]]?.x; pz = w.prov[path[0]]?.z; }
      for (let i = 0; i < path.length; i++) { const q = w.prov[path[i]]; if (!q || px == null) continue; const L = Math.hypot(q.x - px, q.z - pz), n = Math.max(1, Math.round(L / 0.7));
        for (let j = 1; j <= n; j++) { const k = j / n, x = px + (q.x - px) * k, z = pz + (q.z - pz) * k, last = i === path.length - 1 && j === n;
          this.dots.add(x, this.gy(x, z) + 0.12, z, 0, last ? 3 : 1, last ? 2 : 0.6, last ? 3 : 1, 1, last ? 0.85 : 0.92, last ? 0.4 : 0.7); }
        px = q.x; pz = q.z; } }
    this.dots.end();
    // призрак постройки
    for (const k in this.ghosts) this.ghosts[k].visible = false;
    const g = view?.buildGhost; if (g && g.p >= 0 && g.s >= 0 && this.models['b_' + g.k]) {
      let m = this.ghosts[g.k]; if (!m) { m = this.ghosts[g.k] = new THREE.Mesh(this.models['b_' + g.k], new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false })); this.scene.add(m); }
      const a = g.p * TPP + g.s; m.position.set(tx(w, a), this.Y[a] + 0.02, tz(w, a)); m.scale.setScalar(1.2); m.material.color.set(g.ok ? 0x7dff9a : 0xff6a5a); m.visible = true; }
  }
  /** Маяки святынь и чудеса — видны с любого зума. */
  landmarks(state, fog, time, camD) {
    this.beams.begin(); this.wonder.begin(); if (!state) { this.beams.end(); this.wonder.end(); return; }
    const w = this.w, list = state.shrine?.list?.length ? state.shrine.list : [];
    const hs = Math.max(1, camD / 40);
    for (const p of list) { if (!fog(p) || !w.prov[p]) continue; const s = (state.prov[p]?.lv > 0) ? 4 : 0, a = p * TPP + s, pul = 0.75 + 0.25 * Math.sin(time * 2 + p);
      const tm = state.shrine.team, c = tm >= 0 ? [0.9, 0.8, 0.4] : [0.45, 0.85, 1];
      this.beams.add(tx(w, a), this.Y[a] + 2.8, tz(w, a), 0, 0.5 + hs * 0.35, 5 + hs * 1.6, 0.5 + hs * 0.35, c[0] * pul * 0.6, c[1] * pul * 0.6, c[2] * pul * 0.6); }
    for (const wd of state.wonders || (state.wonder ? [state.wonder] : [])) { const p = wd?.p; if (!(p >= 0) || !fog(p)) continue; const s = wd.s ?? 3, a = p * TPP + s, st = Math.max(0.2, (wd.stage ?? 5) / 5);
      this.wonder.add(tx(w, a), this.Y[a], tz(w, a), 0.3, 0.6 + st * 0.4, 0.3 + st * 0.9, 0.6 + st * 0.4, 1);
      if ((wd.stage ?? 0) >= 5) this.beams.add(tx(w, a), this.Y[a] + 2.5, tz(w, a), 0, 0.5 + hs * 0.4, 6 + hs * 2, 0.5 + hs * 0.4, 0.7, 0.55, 0.2); }
    this.beams.end(); this.wonder.end();
  }
  selRing(positions, view, time, d, worker) {
    const sel = view.sel || {}, selected = sel.army ?? sel.target, group = view.group;
    const ring = this.ring, size = Math.max(1.1, d*.013) * (1+.065*Math.sin(time*4));
    ring.count = 0;
    const mark = (x,y,z,s) => {
      if (ring.count < ring.instanceMatrix.count)
        ring.setMatrixAt(ring.count++,this.ringMatrix.makeScale(s,1,s).setPosition(x,Math.max(0,y)+.07,z));
    };
    if(sel.fleet?.length) {
      for(const id of sel.fleet) {
        const pos=positions.get('f'+id);
        if(pos) mark(pos.x,0,pos.z,size);
      }
    } else if (worker) mark(worker.x,worker.y,worker.z,.32);
    else if (sel.p >= 0 && selected == null && !group?.length && !view.buildSites) {
      const base = sel.p*TPP, w = this.w;
      if (sel.scout != null) {
        const pos = positions.get('s'+sel.scout);
        if (pos) mark(pos.x,pos.y,pos.z,size*.55);
        const tile=sel.goal;
        if(tile!=null) mark(tx(w,tile),this.Y[tile],tz(w,tile),.8);
      } else for (let a=base;a<base+TPP;a++) {
        if (sel.resource ? w.res[a] !== sel.resource : a !== base+Math.max(0,sel.s??0)) continue;
        mark(tx(w,a),this.Y[a],tz(w,a),size*(a===base ? 1 : .73));
      }
    }
    for (const [id,pos] of positions) {
      if (id !== selected && !group?.includes(id)) continue;
      const s = id === selected ? size : size*.9;
      if (pos.marks?.length) { for (const m of pos.marks) mark(m.x,m.y,m.z,m.s); continue; }
      mark(pos.x,pos.y,pos.z,Math.max(s,pos.r || 0));
      if (ring.count === ring.instanceMatrix.count) break;
    }
    ring.visible = ring.count>0;
    if (ring.visible) ring.instanceMatrix.needsUpdate = true;
  }
}
