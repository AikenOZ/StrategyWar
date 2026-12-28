// Оценки для подсказок: шансы боя, время пути, снабжение. Только чтение состояния.
import { crossingAttack } from '../sim/river.js';
import * as D from '../sim/data.js';
import { might, defence, findPath, stepTime, war, ally, mod } from '../sim/rules.js';
import { bfs } from '../sim/state.js';

export function odds(st, a, p, world, from) {
  const pl = a.o >= 0 ? st.players[a.o] : null; let mine = 0;
  for (const x of st.armies) if (x.o >= 0 && a.o >= 0 && ally(st, x.o, a.o) && (x === a || (x.p === p && x.to < 0))) mine += might(st.players[x.o], x);
  if (world && from>=0) {
    const k = crossingAttack(world,st,from,p,pl && mod(pl,'river'));
    mine -= (1-Math.sqrt(k))*might(pl,a);
  }
  const def = defence(st, p, a.o);
  if (def < .5) return { k: 1, r: 99, txt: 'Сопротивления нет', cls: 'pos' };
  const r = mine / def, k = r * r / (r * r + 1);
  const txt = r >= 2 ? 'Лёгкая победа' : r >= 1.25 ? 'Перевес на нашей стороне' : r >= .85 ? 'Равный бой' : r >= .5 ? 'Опасно: враг сильнее' : 'Почти безнадёжно';
  return { k, r, txt, cls: r >= 1.25 ? 'pos' : r >= .85 ? '' : 'neg', def, mine };
}
export function pathOf(w, st, a, p, queue) {
  const from = { ...a }; if (queue && a.path.length) { from.p = a.path[a.path.length - 1]; from.to = -1; }
  const path = findPath(w, st, from, p); if (!path) return null;
  let t = 0, prev = from.to >= 0 ? from.to : from.p; if (from.to >= 0) t += (1 - a.k) * (a.T || D.WAR.step);
  for (const q of path) { t += stepTime(w, st, a, prev, q); prev = q; }
  return { path, t };
}
const SUP = new WeakMap();
/** Сколько шагов за пределами снабжения окажется армия в провинции p. */
export function supplyAt(w, st, pid, p) {
  const pl = st.players[pid], key = st.tick - st.tick % 25 + ':' + pl.team;
  let d = SUP.get(st)?.key === key ? SUP.get(st).d : null;
  if (!d) { const src = []; for (let q = 0; q < w.nP; q++) { const o = st.prov[q].o; if (o >= 0 && st.players[o].team === pl.team) src.push(q); } d = bfs(w, src); SUP.set(st, {key,d}); }
  return d[p] < 0 ? 9 : d[p] - D.WAR.range - mod(pl, 'supply');
}
export const hostileTo = (st, pid, p) => { const v = st.prov[p]; return v.o >= 0 ? war(st, pid, v.o) : v.gar >= 1; };
