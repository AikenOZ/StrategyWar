import { districtSize } from '../sim/district.js';
// Геометрия стен провинции: участки по рёбрам границы, ворота, участок под ударом с нужной стороны.
// Общая для city.js (модели стен и проломов) и armies.js (где стоят осаждающие и куда входят войска).
import { CORN, EDIR } from './terrain.js';
import { walkable } from '../sim/passes.js';
import { direction } from '../sim/fronts.js';
import { T, tx, tz, TPP } from './util.js';

const flatOK = t => t === T.GRASS || t === T.STEPPE || t === T.BEACH || t === T.DESERT || t === T.SNOW || t === T.SWAMP || t === T.FOREST || t === T.HILL;
const cache = new WeakMap();

/** Участки стены провинции p: {e, a, x, z (середина стены), nx, nz (наружу), y, ang}, gate — индекс ворот. */
export function wallSegs(w,Y,E,p,moat=false,st=null) {
  const baseLine=wallGeometry(w,Y,E,p,moat,st ? districtSize(st,p) : TPP);
  if(!st) return baseLine;
  const segs=[];
  let gate=-1;
  for(const s of baseLine.segs) {
    if(baseLine.segs[baseLine.gate]===s) gate=segs.length;
    segs.push({...s,dry:s.dry && walkable(w,st,s.outside)});
  }
  if(gate<0 || !segs[gate].dry) gate=segs.findIndex(s=>s.dry);
  return {segs,gate};
}
function wallGeometry(w,Y,E,p,moat,size) {
  let per = cache.get(E); if (!per) cache.set(E, per = new Map());
  const key = (p * 38 + size) * 2 + (moat ? 1 : 0); let r = per.get(key); if (r) return r;
  const segs = [], base = p * TPP, inset = moat ? .377 : .46; let gate = -1, best = -Infinity;
  for (let a=base;a<base+size;a++) for(let i=0;i<6;i++) {
    if(w.t[a]<=T.WATER) continue;
    const e=a*6+i, next=w.tnb[a*6+EDIR[i]];
    if(next>=base && next<base+size && w.t[next]>T.WATER) continue;
    const c0 = CORN[i], c1 = CORN[(i + 1) % 6], x = tx(w, a), z = tz(w, a), dx = c0[0] + c1[0], dz = c0[1] + c1[1], L = Math.hypot(dx, dz);
    const s = { e, a, i, x: x + dx * inset, z: z + dz * inset, nx: dx / L, nz: dz / L, y: Y[a], ang: -Math.atan2(c1[1] - c0[1], c1[0] - c0[0]), cx: x, cz: z, c0, c1 };
    if (flatOK(w.t[a]) && !w.river[a]) { const sc = z + c0[1] + c1[1] - Math.abs(x - tx(w, base)); if (sc > best) { best = sc; gate = segs.length; } }
    const outside = next;
    s.outside = outside;
    s.dry = outside >= 0 && w.t[outside] > T.WATER;
    segs.push(s);
  }
  r = { segs, gate }; per.set(key, r); return r;
}

/** Участок, обращённый к точке (fx, fz) снаружи: максимум направления от центра провинции. */
export function segToward(w, segs, p, fx, fz) {
  const pr = w.prov[p]; let dx = fx - pr.x, dz = fz - pr.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  let best = -1, bv = -Infinity;
  for (let i = 0; i < segs.length; i++) { const s = segs[i], mx = s.x - pr.x, mz = s.z - pr.z, ml = Math.hypot(mx, mz) || 1;
    const v = (mx * dx + mz * dz) / ml + s.nx * dx * .3 + s.nz * dz * .3 + (s.dry ? 3 : 0); if (v > bv) { bv = v; best = i; } }
  return best;
}

/** Откуда пришли нападающие: провинции b.sides или соседи с осаждающими. Возвращает индексы участков под ударом. */
export function attackSegs(w, Y, E, st, b, moat) {
  const v = st.prov[b.p]; if (!v?.wall) return [];
  const { segs } = wallSegs(w, Y, E, b.p, moat,st), out = [];
  if(!segs.length) return [];
  if (b.weak != null) {
    const [dx,dz] = direction(b.weak), c = w.prov[b.p];
    return [segToward(w,segs,b.p,c.x+dx,c.z+dz)];
  }
  const from = new Set(b.sides || []);
  for (const a of st.armies || []) if (a.bt === b.id && a.from >= 0 && a.o !== v.o) from.add(a.from);
  if (!from.size) for (const q of w.nb[b.p] || []) { from.add(q); break; }
  for (const q of from) { const pr = w.prov[q]; if (!pr || q === b.p) continue; const i = segToward(w, segs, b.p, pr.x, pr.z); if (i >= 0 && !out.includes(i)) out.push(i); }
  return out;
}
