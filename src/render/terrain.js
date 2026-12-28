// Рельеф: слитые куски клеток (верх-шестигранник + стенки до соседа), вода, реки.
import * as THREE from 'three';
import { T, tcol, tx, tz, hashf, TPP, SQ3 } from './util.js';
import { DIRS } from '../sim/hex.js';
import { patchMat } from './provtex.js';

const CORN = [...Array(6)].map((_, i) => { const a = Math.PI / 180 * (30 + 60 * i); return [Math.cos(a), Math.sin(a)]; });
// ребро i (углы i,i+1) смотрит на соседа EDIR[i]
const EDIR = CORN.map((_, i) => {
  const a = Math.PI / 180 * (60 + 60 * i), mx = Math.cos(a), mz = Math.sin(a); let best = 0, bv = -9;
  DIRS.forEach(([q, r], d) => { const x = SQ3 * (q + r / 2), z = 1.5 * r, v = (x * mx + z * mz) / Math.hypot(x, z); if (v > bv) { bv = v; best = d; } });
  return best;
});
export { CORN, EDIR };

class Buf {
  constructor() {
    this.p = []; this.c = []; this.id = [];
    this.detail = []; this.top = []; this.flat = [];
  }
  point(x, y, z, col, pid) {
    this.p.push(x, y, z);
    this.c.push(Math.round(col.r * 255), Math.round(col.g * 255), Math.round(col.b * 255));
    this.id.push(pid);
  }
  hex(x, y, z, col, pid, faces = this.top) {
    const n = this.id.length;
    for (const [dx, dz] of CORN) this.point(x + dx, y, z + dz, col, pid);
    for (let i = 1; i < 5; i++) faces.push(n, n + i + 1, n + i);
  }
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, col, pid) {
    const n = this.id.length;
    this.point(ax, ay, az, col, pid); this.point(bx, by, bz, col, pid);
    this.point(cx, cy, cz, col, pid); this.point(dx, dy, dz, col, pid);
    this.detail.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Uint8BufferAttribute(this.c, 3, true));
    g.setAttribute('aPid', new THREE.Uint16BufferAttribute(this.id, 1));
    // Уровни детализации используют один буфер. Общие грани между диапазонами.
    g.setIndex(this.detail.concat(this.top, this.flat));
    g.userData.closeCount = this.detail.length + this.top.length;
    g.userData.farStart = this.detail.length;
    g.setDrawRange(0, g.userData.closeCount);
    g.computeVertexNormals();
    const normal = g.attributes.normal.array, packed = new Int8Array(normal.length);
    for (let i = 0; i < packed.length; i++) packed[i] = Math.round(normal[i] * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(packed, 3, true));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** Строит куски рельефа и воды. Возвращает {group, chunks, tris}. */
export function buildTerrain(w, Y, uni) {
  const rows = Math.max(2, Math.min(7, Math.round(Math.sqrt(w.nP / 64)))), cols = rows * 2;
  const cx = 2 * w.HW / cols, cz = 2 * w.HH / rows;
  const landMat = patchMat(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), uni);
  const waterMat = patchMat(new THREE.MeshLambertMaterial({ color: 0x3f93ad, transparent: true, opacity: 0.82, flatShading: false, depthWrite: false }), uni, { water: true });
  const group = new THREE.Group(), cells = Array.from({ length: cols * rows }, () => []);
  const chunks = [], water = [], peaks=new Map();
  let tris = 0;
  const col = new THREE.Color(), side = new THREE.Color(), WY = -0.06;
  for (let p = 0; p < w.nP; p++) {
    const pr = w.prov[p];
    const i = Math.min(cols - 1, Math.floor((pr.x + w.HW) / cx));
    const j = Math.min(rows - 1, Math.floor((pr.z + w.HH) / cz));
    cells[j * cols + i].push(p);
  }
  // Рабочие массивы существуют только для одного куска даже на огромной карте.
  for (const provinces of cells) {
    if (!provinces.length) continue;
    const B = new Buf(), WB = new Buf(), local=[];
    for (const p of provinces) for (let s = 0; s < TPP; s++) {
      const a = p * TPP + s, t = w.t[a], x = tx(w, a), z = tz(w, a), y = Y[a], j = hashf(a, 7) - 0.5;
      col.copy(tcol[t]);
      if (t === T.GRASS || t === T.FOREST) col.offsetHSL(j * 0.03, 0, j * 0.06 - (y - 0.5) * 0.02); else col.offsetHSL(0, 0, j * 0.05);
      if (w.river[a]) col.lerp(tcol[T.GRASS], 0.3).offsetHSL(0.02, 0.05, 0.03);
      // На общем плане вместо вершин гор используем плоские гексы.
      B.hex(x, y, z, col, p, t === T.MOUNT ? B.flat : B.top);
      if (t === T.MOUNT) {
        local.push({p,s,y,start:B.id.length});
        const top = y + 0.6 + hashf(a, 3) * 0.7, px = x + j * 0.3, pz = z + (hashf(a, 4) - 0.5) * 0.3, m = 0.55, my = y + (top - y) * m;
        const rock = side.copy(tcol[T.MOUNT]).offsetHSL(0, 0, j * 0.06), snow = top > 2.3, cap = snow ? tcol[T.SNOW] : col;
        const rx = i => x + (px - x) * m + CORN[i][0] * (1 - m), rz = i => z + (pz - z) * m + CORN[i][1] * (1 - m);
        for (let i = 0; i < 6; i++) { const i1 = (i + 1) % 6, c0 = CORN[i], c1 = CORN[i1], shade = i % 2 ? 0.9 : 1;
          const lc = col.clone().lerp(rock, 0.5).multiplyScalar(shade), uc = cap.clone().multiplyScalar(shade);
          B.quad(x + c0[0], y, z + c0[1], rx(i), my, rz(i), rx(i1), my, rz(i1), x + c1[0], y, z + c1[1], lc, p);
          const n = B.id.length;
          B.point(px, top, pz, uc, p); B.point(rx(i1), my, rz(i1), uc, p); B.point(rx(i), my, rz(i), uc, p);
          B.detail.push(n, n + 1, n + 2); }
      }
      // стенки к более низким соседям / краю мира
      side.copy(col).multiplyScalar(0.72);
      for (let i = 0; i < 6; i++) {
        const b = w.tnb[a * 6 + EDIR[i]], by = b >= 0 ? Y[b] : -1.2; if (by >= y - 1e-3) continue;
        const c0 = CORN[i], c1 = CORN[(i + 1) % 6], x0 = x + c0[0], z0 = z + c0[1], x1 = x + c1[0], z1 = z + c1[1];
        B.quad(x0, y, z0, x1, y, z1, x1, by, z1, x0, by, z0, side, p);
      }
      if (t <= T.WATER) WB.hex(x, WY, z, tcol[t], p);
    }
    const m = new THREE.Mesh(B.geo(), landMat); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); tris += m.geometry.drawRange.count / 3; chunks.push(m);
    for(const peak of local) {
      const {p,start}=peak,pos=m.geometry.attributes.position;
      if(!peaks.has(p)) peaks.set(p,[]);
      peaks.get(p).push({...peak,pos,original:pos.array.slice(start*3,(start+42)*3)});
    }
    if (WB.p.length) { const wm = new THREE.Mesh(WB.geo(), waterMat); wm.matrixAutoUpdate = false; wm.renderOrder = 2; group.add(wm); water.push(wm); tris += wm.geometry.drawRange.count / 3; }
  }
  // открытое море за краем карты
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(w.HW * 8, w.HH * 8).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x24586c }));
  sea.position.y = -0.6; group.add(sea);
  group.add(buildRivers(w, Y, uni));
  let overview = false;
  function setDistance(d) {
    const k = Math.min(1, Math.max(0, (d - 140) / 80));
    uni.uFlat.value = k;
    waterMat.opacity = .82 * (1 - k);
    if (overview === (k === 1)) return;
    overview = k === 1;
    for (const m of water) m.visible = !overview;
    for (const { geometry: g } of chunks) {
      if (overview) g.setDrawRange(g.userData.farStart, g.index.count - g.userData.farStart);
      else g.setDrawRange(0, g.userData.closeCount);
    }
  }
  // Шесть граней вершины, каждая состоит из четырёх и трёх вершин.
  function excavate(p,size,v) {
    for(const {s,pos,start,y,original} of peaks.get(p)||[]) {
      // Наружная шахта вырубает свою площадку, но не открывает проход армии.
      const on=s<size || (size>0 && v.b.some(b=>b.s===s));
      for(let j=0;j<42;j++) pos.setY(start+j,on?y:original[j*3+1]);
      pos.needsUpdate=true;
    }
  }
  return { group, chunks, tris, landMat, waterMat, setDistance, excavate };
}

/** Реки: ленты от центра клетки к центру стока (world.parent) до моря. */
function buildRivers(w, Y, uni) {
  const P = [], I = [], flow = [];
  for (let a = 0; a < w.nT; a++) {
    if (!w.river[a]) continue; const b = w.parent[a]; if (b < 0 || b >= w.nT) continue;
    const x0 = tx(w, a), z0 = tz(w, a), x1 = tx(w, b), z1 = tz(w, b);
    const wd = 0.16 + w.river[a] * 0.11, dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
    if (Math.abs(L - SQ3) > .001) continue; // сток допускается только между соседними гексами
    const nx = -dz / L * wd, nz = dx / L * wd;
    const y0 = Y[a] + 0.035, y1 = (w.t[b] <= T.WATER ? -0.03 : Y[b]) + 0.035, pid = Math.floor(a / TPP);
    // две половины: до края своей клетки на своей высоте, потом на высоте стока
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const quad = (ax, az, ay, bx, bz, by, u, v, p) => {
      const n = P.length / 4, strength = w.river[a];
      P.push(ax - nx, ay, az - nz, p, ax + nx, ay, az + nz, p, bx + nx, by, bz + nz, p, bx - nx, by, bz - nz, p);
      flow.push(u,-1,strength, u,1,strength, v,1,strength, v,-1,strength);
      I.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    quad(x0, z0, y0, mx, mz, y0, 0, .5, pid);
    if (y1 !== y0) quad(mx, mz, y0, mx + .008 * dx, mz + .008 * dz, y1, .5, .52, pid);
    quad(mx, mz, y1, x1, z1, y1, .5, 1, Math.floor(b / TPP));
    // кружок в центре, чтобы изгибы были плавными
    const n = P.length / 4; P.push(x0, y0 - .004, z0, pid); flow.push(0,0,0);
    for (let k = 0; k < 6; k++) {
      const an = k * Math.PI / 3;
      P.push(x0 + Math.cos(an) * wd, y0 - .004, z0 + Math.sin(an) * wd, pid);
      flow.push(0,0,0);
      I.push(n, n + 1 + (k + 1) % 6, n + 1 + k);
    }
  }
  const g = new THREE.BufferGeometry(), pos = new Float32Array(P.length / 4 * 3), id = new Float32Array(P.length / 4);
  for (let i = 0; i < id.length; i++) { pos[i * 3] = P[i * 4]; pos[i * 3 + 1] = P[i * 4 + 1]; pos[i * 3 + 2] = P[i * 4 + 2]; id[i] = P[i * 4 + 3]; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPid', new THREE.BufferAttribute(id, 1)); g.setIndex(I);
  g.computeVertexNormals();
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3));
  const material = patchMat(new THREE.MeshLambertMaterial({ color: 0x4aa3c0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }), uni, { water: true });
  const applyFog = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'provRiver';
  material.onBeforeCompile = shader => {
    applyFog(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aFlow; varying vec3 vFlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;');
    // Локальная координата x всегда растёт вниз по течению. Пена движется на GPU.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFlow;')
      .replace('#include <color_fragment>', `#include <color_fragment>
if (vCover < .95 && vFlow.z > 0.0 && uMap < 1.0 && vProv.a > 0.25) {
  float phase = vFlow.x - uTime * (.26 + .13 * vFlow.z);
  float lane = vFlow.y * (3.0 + vFlow.z);
  float tracks = nz(vec2(phase * 5.0, lane * 2.0));
  float wave = smoothstep(.47, .83, tracks) * smoothstep(.2, .75, nz(vec2(phase * 2.0, lane)));
  float bank = smoothstep(.72, 1.0, abs(vFlow.y));
  float fade = smoothstep(.0, .1, vFlow.x) * (1.0 - smoothstep(.89, 1.0, vFlow.x));
  float foam = (wave * (.36 + .10 * vFlow.z) + bank * tracks * .43) * fade;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.79, .98, 1.0), foam * (1.0 - uMap));
}`);
  };
  const m = new THREE.Mesh(g, material);
  m.matrixAutoUpdate = false; m.userData.tris = I.length / 3; m.renderOrder = 1; return m;
}
