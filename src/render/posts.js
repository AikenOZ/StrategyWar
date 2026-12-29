// Где стоят войска в мирное время: башни, стены, ворота и заставы по границе. Только вид, правил здесь нет.
import { CORN } from './terrain.js';
import { hashf, tx, tz, TPP } from './util.js';
import { wallSegs } from './walls.js';
import { districtSize } from '../sim/district.js';
import { ally, war } from '../sim/rules.js';
import { WALL } from '../sim/data.js';

export const TOWER_TOP = [0, .74, 1.04, 1.04];
export const towerScale = wl => wl === 3 ? [1.25, 1.3] : [.9, .9];
/** Пролом в стене вне боя: какие участки уже осыпались. */
export const crumbled = (s, hp) => hp < .95 && hashf(s.e, 11) > hp + .3;
/** Башня в углу участка или null. У частокола башни деревянные и стоят реже. */
export function towerAt(s, wl, moat, isGate) {
  if (isGate || wl < 1 || s.e % (wl === 1 ? 5 : 4)) return null;
  const k = wl === 1 ? (moat ? .62 : .78) : moat ? .754 : .92;
  return { x: s.cx + s.c0[0] * k, z: s.cz + s.c0[1] * k };
}

/** Сначала самые опасные места, дальше равномерно по кругу. */
function spread(list, max) {
  const out = [], left = list.slice();
  while (left.length && out.length < max) {
    let bi = 0, bv = -Infinity;
    for (let i = 0; i < left.length; i++) {
      let d = 5; for (const o of out) d = Math.min(d, Math.hypot(o.x - left[i].x, o.z - left[i].z));
      const v = left[i].w * (out.length ? .8 : 5) + d; if (v > bv) { bv = v; bi = i; }
    }
    out.push(left.splice(bi, 1)[0]);
  }
  return out;
}

/** Посты провинции p: top — на башнях и стенах {x,y,z,nx,nz}, ground — заставы на земле {x,z,nx,nz}. */
export function makePosts(w, Y, E, st, p, dry, wallH) {
  const v = st.prov[p], C = w.prov[p], top = [], edge = [];
  const danger = q => { const o = st.prov[q]?.o ?? -1; return o === v.o || o >= 0 && ally(st, v.o, o) ? 0 : o < 0 ? 1 : war(st, v.o, o) ? 3 : 2; };
  const foes = (w.nb[p] || []).map(q => { const dx = w.prov[q].x - C.x, dz = w.prov[q].z - C.z, L = Math.hypot(dx, dz) || 1; return { k: danger(q), x: dx / L, z: dz / L }; }).filter(f => f.k);
  const threat = (nx, nz) => foes.reduce((m, f) => Math.max(m, f.k * (nx * f.x + nz * f.z)), 0);
  const wl = Math.min(3, v.wall | 0), hp = wl && v.whp > 0 ? 1 : 0, moat = !!v.forts?.moat || !!v.b?.some(b => b.k === 'moat' && !b.off);
  const full = districtSize(st, p) >= TPP; let gatePosts = [];
  if (hp) {
    const { segs, gate } = wallSegs(w, Y, E, p, moat, st), share = Math.min(1, v.whp / WALL[wl].hp), towers = [], walks = [];
    segs.forEach((s, i) => {
      if (crumbled(s, share)) return;
      const t = towerAt(s, wl, moat, i === gate), k = threat(s.nx, s.nz);
      if (t) towers.push({ x: t.x, z: t.z, y: s.y + TOWER_TOP[wl] * towerScale(wl)[1], nx: s.nx, nz: s.nz, w: k });
      if (wl > 1 && i !== gate) walks.push({ x: s.x - s.nx * .02, z: s.z - s.nz * .02, y: s.y + wallH[wl] - .02, nx: s.nx, nz: s.nz, w: k });
    });
    // Башня, стена, башня, стена: лучники стоят на виду по всему кругу.
    const a = spread(towers, 12), b = spread(walks, 14); for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) top.push(a[i]); if (b[i]) top.push(b[i]); }
    const g = segs[gate]; if (g && !moat) gatePosts = [{ x: g.x + g.nx * .42, z: g.z + g.nz * .42, nx: g.nx, nz: g.nz, w: 0 }].filter(q => dry(q.x, q.z));
  }
  for (let i = E.start[p]; i < E.start[p + 1]; i++) {
    const a = E.a[i], q = E.n[i]; if (q < 0 || w.t[a] <= 1 || w.river[a]) continue;
    const c0 = CORN[E.i[i]], c1 = CORN[(E.i[i] + 1) % 6], dx = c0[0] + c1[0], dz = c0[1] + c1[1], L = Math.hypot(dx, dz);
    // У столицы стена идёт по самой границе: застава выходит за неё, а при рве остаётся внутри.
    const k = hp && full ? (moat ? .27 : .65) : .36, x = tx(w, a) + dx * k, z = tz(w, a) + dz * k;
    if (dry(x, z)) edge.push({ x, z, nx: dx / L, nz: dz / L, w: danger(q) });
  }
  const hot = edge.filter(e => e.w > 0), line = spread(hot.length ? hot : edge, 9);
  return { top, ground: line.length ? [line[0], ...gatePosts, ...line.slice(1)] : gatePosts };
}
