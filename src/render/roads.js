import { districtSize } from '../sim/district.js';
// Дорожная сеть ближнего плана: один граф клеток на всё видимое. Внутри поселения — дерево троп от центра
// к зданиям и главная улица к воротам; между землями с road — путь от центра до центра через ворота.
// Рисуется лентой по сплайну через центры клеток, вплотную к рельефу, с площадками на развилках.
import * as THREE from 'three';
import { T, TPP, tx, tz, hashf } from './util.js';
import { EDIR } from './terrain.js';
import { wallSegs } from './walls.js';
import { walkable } from '../sim/passes.js';

export const STYLE = { path: 1, dirt: 2, paved: 3 };
const WIDTH = [0, .075, .11, .14]; // полуширина
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; // Color переводит sRGB в линейное пространство
const COL = [0, lin(0x8f7a58), lin(0x8a7350), lin(0x9a9488)];
const passable = (w, a) => w.t[a] > T.WATER;

export class Roads {
  constructor(w, Y, edges, scene) {
    this.w = w; this.Y = Y; this.E = edges;
    this.adj = new Map(); this.style = new Map(); this.ends = new Set(); this.hubs = new Set(); this.gateOut = new Map(); this.cache = new Map();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.mesh.matrixAutoUpdate = false; scene.add(this.mesh); this.tris = 0;
  }
  begin(state) { this.state = state; this.adj.clear(); this.style.clear(); this.ends.clear(); this.hubs.clear(); this.gateOut.clear(); }
  /** Клетки с дорогой (для природы). */
  has(a) { return this.adj.has(a); }
  link(a, b, st) {
    if (a === b) return; let s = this.adj.get(a); if (!s) this.adj.set(a, s = new Set()); s.add(b);
    let t = this.adj.get(b); if (!t) this.adj.set(b, t = new Set()); t.add(a);
    const k = a < b ? a * 1e7 + b : b * 1e7 + a; this.style.set(k, Math.max(this.style.get(k) || 0, st));
  }
  /** Разрешён ли шаг между соседними клетками: через стену только в проёме ворот. */
  walls(p) {
    const v = this.state?.prov?.[p]; if (!(v?.wall > 0)) return null;
    const moat = !!v.forts?.moat || !!v.b?.some(b => b.k === 'moat' && !b.off), { segs, gate } = wallSegs(this.w, this.Y, this.E, p, moat,this.state), g = segs[gate];
    return g ? { a: g.a, b: this.w.tnb[g.a * 6 + EDIR[g.i]], seg: g } : { a: -1, b: -1 };
  }
  step(a,b,walls) {
    const pa=Math.floor(a/TPP), pb=Math.floor(b/TPP);
    for(const p of pa===pb ? [pa] : [pa,pb]) {
      const gate=walls.get(p);
      if(!gate) continue;
      const base=p*TPP, end=base+districtSize(this.state,p);
      if((a>=base && a<end)===(b>=base && b<end)) continue;
      if(!((gate.a===a && gate.b===b)||(gate.a===b && gate.b===a))) return false;
    }
    return true;
  }
  /** Дейкстра по клеткам заданных провинций. cost(a) — цена входа. */
  route(from, to, provs, cost) {
    const w = this.w, W = new Map(); for (const p of provs) W.set(p, this.walls(p));
    const dist = new Map([[from, 0]]), prev = new Map(), open = [from], allowed = new Set(provs);
    while (open.length) { let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bi])) bi = i;
      const a = open.splice(bi, 1)[0]; if (a === to) break; const d0 = dist.get(a);
      for (let i = 0; i < 6; i++) { const b = w.tnb[a * 6 + i]; if (b < 0 || !allowed.has(Math.floor(b / TPP)) || !passable(w, b)) continue;
        if ((b!==to && !walkable(w,this.state,b)) || !this.step(a, b, W)) continue;
        const c = cost(b, a); if (!(c < 1e8)) continue; const d = d0 + c;
        if (d < (dist.get(b) ?? Infinity)) { if (!dist.has(b)) open.push(b); dist.set(b, d); prev.set(b, a); } } }
    if (!prev.has(to) && from !== to) return null;
    const out = [to]; while (out[0] !== from) out.unshift(prev.get(out[0])); return out;
  }
  terrain(b, a) { const w = this.w, t = w.t[b], dy = Math.abs(this.Y[b] - this.Y[a]);
    return 1 + (t === T.MOUNT ? 9 : t === T.FOREST ? .6 : t === T.SWAMP ? 1.5 : 0) + (w.river[b] ? 2.5 : 0) + dy * 3 + hashf(b, 17) * .15; }
  /** Тропы поселения: от зданий к центру (общие отрезки сливаются) и главная улица к воротам. busy — занятость клеток. */
  inner(p, targets, busy, st) {
    const base = p * TPP, c0 = base; this.hubs.add(c0); let next = new Map();
    const cost = (b, a) => { if (Math.floor(b / TPP) !== p) return 1e9; const s = b - base;
      return (this.adj.has(b) ? .35 : 1) * (busy[s] === 1 || busy[s] === 3 ? (targets.includes(s) ? 1 : 6) : 1) * this.terrain(b, a); };
    for (const s of targets) { const r = this.route(base + s, c0, [p], cost); if (!r) continue; this.ends.add(base + s); next.set(s, r[1] ?? c0);
      for (let i = 0; i + 1 < r.length; i++) this.link(r[i], r[i + 1], st); }
    const W = this.walls(p);
    if (W && W.a >= 0) { const r = this.route(c0, W.a, [p], cost);
      if (r) { for (let i = 0; i + 1 < r.length; i++) this.link(r[i], r[i + 1], Math.max(st, STYLE.dirt));
        this.gateOut.set(W.a, W.seg); if (!this.adj.has(W.b) || this.adj.get(W.b).size === 0) this.ends.add(-W.a - 1); } }
    return next;
  }
  /** Дорога между землями: от центра p до центра q, через общие соседние земли при необходимости. */
  between(p, q, st) {
    const v = this.state.prov, key = p < q ? p + ':' + q : q + ':' + p, sig = districtSize(this.state,p)+':'+districtSize(this.state,q)+':'+(v[p].wall | 0) + ':' + (v[q].wall | 0) + ':' + (v[p].b?.length | 0) + ':' + (v[q].b?.length | 0);
    let c = this.cache.get(key);
    if (!c || c.sig !== sig) { const w = this.w, common = w.nb[p].filter(x => w.nb[q].includes(x) && w.land[x]);
      const r = this.route(p * TPP, q * TPP, [p, q, ...common], (b, a) => this.terrain(b, a) * (this.adj.has(b) ? .7 : 1) * (this.busy && (this.busy[b] === 1 || this.busy[b] === 3) ? 6 : 1));
      c = { sig, r }; this.cache.set(key, c); }
    if (c.r) for (let i = 0; i + 1 < c.r.length; i++) this.link(c.r[i], c.r[i + 1], st);
    return !!c.r;
  }
  /** Висячие концы: узлы степени 1, не являющиеся зданием, центром или выходом у ворот. */
  dangling() { const out = []; for (const [a, s] of this.adj) if (s.size === 1 && !this.ends.has(a) && !this.hubs.has(a) && !this.gateOut.has(a)) out.push(a); return out; }

  /** Сборка ленты. */
  build(dim) {
    const w = this.w, Y = this.Y, P = [], C = [], I = [], seen = new Set();
    const ekey = (a, b) => a < b ? a * 1e7 + b : b * 1e7 + a;
    const node = a => { const s = this.adj.get(a); return !s || s.size !== 2 || this.hubs.has(a) || this.ends.has(a); };
    const yAt = a => w.river[a] ? Math.max(Y[a] + .1, ...[0, 1, 2, 3, 4, 5].map(i => { const b = w.tnb[a * 6 + i]; return b >= 0 && !w.river[b] && passable(w, b) ? Y[b] : -9; })) : Y[a];
    const chains = [];
    for (const [a, s] of this.adj) { if (!node(a)) continue;
      for (const b of s) { if (seen.has(ekey(a, b))) continue; const ch = [a, b]; seen.add(ekey(a, b)); let st = this.style.get(ekey(a, b));
        while (!node(ch[ch.length - 1])) { const cur = ch[ch.length - 1], prv = ch[ch.length - 2]; let nx = -1; for (const x of this.adj.get(cur)) if (x !== prv) nx = x;
          if (nx < 0 || seen.has(ekey(cur, nx))) break; seen.add(ekey(cur, nx)); st = Math.max(st, this.style.get(ekey(cur, nx))); ch.push(nx); }
        chains.push([ch, st]); } }
    // замкнутые кольца без узлов
    for (const [a, s] of this.adj) for (const b of s) if (!seen.has(ekey(a, b))) { seen.add(ekey(a, b)); chains.push([[a, b], this.style.get(ekey(a, b))]); }
    const pads = new Map();
    for (const [ch, st] of chains) {
      const pts = ch.map(a => [tx(w, a), yAt(a), tz(w, a)]);
      // концы у зданий — к порогу, выход у ворот — за створки
      const fixEnd = (i, j) => { const a = ch[i];
        if (this.ends.has(a) && ch.length > 1 && !this.hubs.has(a)) { const q = pts[j]; pts[i] = [pts[i][0] + (q[0] - pts[i][0]) * .45, pts[i][1], pts[i][2] + (q[2] - pts[i][2]) * .45]; }
        const g = this.gateOut.get(a); if (g && this.adj.get(a).size === 1) pts.splice(i === 0 ? 0 : pts.length, 0, [g.x + g.nx * .55, g.y, g.z + g.nz * .55]); };
      fixEnd(ch.length - 1, ch.length - 2); fixEnd(0, 1);
      this.ribbon(pts, WIDTH[st], COL[st], dim, P, C, I, ch[0]);
      for (const a of [ch[0], ch[ch.length - 1]]) if ((this.adj.get(a)?.size || 0) >= 3 || this.hubs.has(a)) pads.set(a, Math.max(pads.get(a) || 0, st));
    }
    for (const [a, st] of pads) this.pad(tx(w, a), yAt(a), tz(w, a), WIDTH[st] * 1.25, COL[st], dim, P, C, I, a);
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    g.computeVertexNormals(); this.mesh.visible = I.length > 0; this.tris = I.length / 3;
  }
  /** Катмулл-Ром по точкам, высота — по клеткам с плавным скатом на ступенях. */
  ribbon(pts, wd, col, dim, P, C, I, seed) {
    if (pts.length < 2) return; const S = [], seg = 7;
    const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    for (let i = 0; i < pts.length - 1; i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      for (let k = 0; k < seg; k++) { const t = k / seg, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        S.push([f(p0[0], p1[0], p2[0], p3[0]), 0, f(p0[2], p1[2], p2[2], p3[2]), t < .5 ? p1[1] : p2[1]]); } }
    const last = pts[pts.length - 1]; S.push([last[0], 0, last[2], last[1]]);
    // высота: ступень клетки под точкой, сглаженная окном — подъём ложится на нижнюю клетку
    const raw = S.map(s => this.groundAt(s[0], s[2], s[3]));
    for (let i = 0; i < S.length; i++) { let m = 0, n = 0; for (let j = -4; j <= 4; j++) { const q = raw[Math.max(0, Math.min(S.length - 1, i + j))]; m += q; n++; } S[i][1] = Math.max(raw[i], m / n) + .025; }
    const n0 = P.length / 3; let dist = 0;
    for (let i = 0; i < S.length; i++) {
      const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)]; let dx = b[0] - a[0], dz = b[2] - a[2]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      if (i) dist += Math.hypot(S[i][0] - S[i - 1][0], S[i][2] - S[i - 1][2]);
      const wl = wd * (1 + .14 * Math.sin(dist * 9 + seed) + .08 * Math.sin(dist * 23)), wr = wd * (1 + .14 * Math.sin(dist * 11 + seed * 1.7) + .08 * Math.cos(dist * 19));
      const s = S[i], j = .94 + .1 * hashf(seed + i, 3);
      P.push(s[0] - dz * wl, s[1], s[2] + dx * wl, s[0], s[1] + .004, s[2], s[0] + dz * wr, s[1], s[2] - dx * wr);
      const e = .9 * dim * j, m = dim * j * 1.06; C.push(col[0] * e, col[1] * e, col[2] * e, col[0] * m, col[1] * m, col[2] * m, col[0] * e, col[1] * e, col[2] * e);
      if (i) { const o = n0 + (i - 1) * 3; I.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5); }
    }
  }
  pad(x, y, z, r, col, dim, P, C, I, seed) {
    const n0 = P.length / 3; P.push(x, y + .03, z); C.push(col[0] * dim, col[1] * dim, col[2] * dim);
    for (let k = 0; k < 12; k++) { const an = k / 12 * 6.283, rr = r * (1 + .12 * Math.sin(k * 2.3 + seed)); P.push(x + Math.cos(an) * rr, y + .026, z + Math.sin(an) * rr); C.push(col[0] * dim * .92, col[1] * dim * .92, col[2] * dim * .92); }
    for (let k = 0; k < 12; k++) I.push(n0, n0 + 1 + (k + 1) % 12, n0 + 1 + k);
  }
  groundAt(x, z, fallback) { const a = this.tileAt?.(x, z); if (a == null || a < 0) return fallback; const w = this.w;
    if (w.river[a] || w.t[a] <= T.WATER) return fallback; return this.Y[a]; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
