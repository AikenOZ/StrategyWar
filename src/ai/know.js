// Что ИИ знает о мире: только то, что видит его команда. Общие помощники.
import * as D from '../sim/data.js';
import { war, ally, might, militia, wallK, count } from '../sim/rules.js';

export const tbit = (st, pid) => 1 << st.players[pid].team;
/** Провинцию сейчас видно (армии, бои). */
export const sees = (st, pid, p) => (st.prov[p].vis & tbit(st, pid)) !== 0;
/** Провинцию когда-то видели (хозяин, гарнизон, стены). */
export const known = (st, pid, p) => (st.prov[p].seen & tbit(st, pid)) !== 0;

/** Шаги по суше от набора провинций; дальше maxD не идём. */
export function bfs(world, src, maxD = 255) {
  const d = new Uint8Array(world.nP).fill(255), q = new Int32Array(world.nP); let n = 0;
  for (const p of src) if (d[p] === 255) { d[p] = 0; q[n++] = p; }
  for (let k = 0; k < n; k++) { const p = q[k], dn = d[p] + 1; if (dn > maxD) continue; for (const o of world.nb[p]) if (d[o] === 255) { d[o] = dn; q[n++] = o; } }
  return d;
}
export const armyMight = (st, a) => might(a.o >= 0 ? st.players[a.o] : null, a);
/** Видимые враждебные армии (дикари тоже). */
export function foes(st, pid) {
  const r = []; for (const a of st.armies) if (a.o !== pid && war(st, a.o, pid) && sees(st, pid, a.to >= 0 ? a.to : a.p) && count(a.u) >= .5) r.push(a); return r;
}
/** Оценка обороны провинции по видимому: ополчение за стенами и видимые армии. */
export function defEst(st, pid, p) {
  const v = st.prov[p]; if (!known(st, pid, p)) return 60;
  let m = militia(st, p) * Math.sqrt(D.WAR.garAtk * D.WAR.garDef);
  if (sees(st, pid, p)) for (const a of st.armies) if (a.p === p && a.to < 0 && a.o !== pid && (a.o < 0 ? v.o < 0 : war(st, a.o, pid))) m += armyMight(st, a);
  return m * Math.sqrt(wallK(v.o >= 0 ? st.players[v.o] : null, v));
}
/** Своя сила в провинции (с союзниками). */
export function friendMight(st, pid, p) { let m = 0; for (const a of st.armies) if (a.p === p && a.to < 0 && a.o >= 0 && ally(st, a.o, pid)) m += armyMight(st, a); return m; }
export const res = (pl, c) => { for (const k of D.RES) if (c[k] && pl.res[k] < c[k]) return false; return true; };
/** Хватает с учётом резерва (резерв копится на эпоху). */
export const afford = (r, c, rs) => { for (const k of D.RES) if (c[k] && r[k] - (rs && rs[k] || 0) < c[k]) return false; return true; };
export const dominant = u => { let b = null, n = 0; for (const k of D.UK) if (u[k] > n) { n = u[k]; b = k; } return b; };
