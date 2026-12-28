// Божественные силы, «Союз богов», святыни.
import * as D from './data.js';
import { mod, war, ally, count } from './rules.js';
import { bfs } from './state.js';
export { goalsTick } from './victory.js';

export function castPower(w, st, i, k, p) {
  const P = D.POWERS[k], pl = st.players[i]; let x = 1 + (mod(pl, 'wrath') && P.on === 'foe' ? mod(pl, 'wrath') : 0);
  // союзник недавно применил сюда другую силу — обе усиливаются
  st.casts = st.casts.filter(c => st.time - c.t <= D.COMBO.win); const mate = st.casts.find(c => c.p === p && c.pid !== i && st.players[c.pid].team === pl.team && c.k !== k && !c.used);
  if (mate) { mate.used = true; x *= D.COMBO.k; for (const f of st.fields) if (f.p === p && f.pid === mate.pid) { f.x *= D.COMBO.k; f.t += 15; } pl.res.faith += Math.floor(P.cost * .3); st.events.push({ e: 'combo', p, pid: i, pr: 1, txt: `Союз богов: ${D.POWERS[mate.k].n} + ${P.n}` }); }
  st.casts.push({ k, p, pid: i, t: st.time, used: !!mate });
  st.events.push({ e: 'power', k, p, pid: i, pr: 1, txt: `${pl.name}: ${P.n}` });
  const v = st.prov[p], near = [p, ...w.nb[p]], foeA = q => st.armies.filter(a => a.to < 0 && a.p === q && war(st, a.o, i)), foeP = q => st.prov[q].o >= 0 && war(st, i, st.prov[q].o);
  const cut = (a, f) => { for (const u of D.UK) a.u[u] *= 1 - Math.min(.8, f); };
  if (P.dur) st.fields.push({ k, p, pid: i, t: P.dur, x, nb: k === 'rain' ? w.nb[p].slice() : [] });
  if (k === 'meteor') { for (const a of foeA(p)) cut(a, .35 * x); v.gar *= 1 - Math.min(.9, .45 * x); if (foeP(p)) v.pop = Math.max(2, v.pop * (1 - Math.min(.6, .25 * x))); }
  else if (k === 'quake') { v.whp *= 1 - Math.min(1, .6 * x); }
  else if (k === 'heal') { for (const a of st.armies) if (a.p === p && a.o >= 0 && ally(st, a.o, i)) { a.mor = 1; a.sup = 1; for (const u of D.UK) a.u[u] *= 1 + .2 * x; } }
  else if (k === 'plague') for (const q of near) { for (const a of foeA(q)) cut(a, .15 * x); if (foeP(q)) st.prov[q].pop = Math.max(2, st.prov[q].pop * (1 - Math.min(.5, .15 * x))); }
  if (P.on === 'foe') for (const b of st.battles) if (b.p === p && b.mil > 0 && k === 'meteor') b.mil *= 1 - Math.min(.9, .35 * x);
  if (v.o >= 0 && v.o !== i && P.on === 'foe') st.op[v.o][i] = Math.max(-100, st.op[v.o][i] - 12);
}

/** Обзор команд — раз в секунду. */
import { TPP, key, hexDist } from './hex.js';
import { seaTile } from './sea.js';

// w.nb содержит только сухопутные переходы. На море отсчитываем обзор от
// текущей клетки судна, в том числе по обе стороны проливов.
function seaSight(w, mask, tile, bit, radius) {
  for (let q=-radius;q<=radius;q++) for (let r=-radius;r<=radius;r++) {
    if (hexDist(q,r)>radius) continue;
    const a=w.tileId.get(key(w.tq[tile]+q,w.tr[tile]+r));
    if (a!==undefined) mask[Math.floor(a/TPP)] |= bit;
  }
}
export function vision(w, st) {
  const n = w.nP, a = new Uint16Array(n), see = (p, r, bit) => { a[p] |= bit; if (r > 0) for (const o of w.nb[p]) { a[o] |= bit; if (r > 1) for (const z of w.nb[o]) a[z] |= bit; } };
  for (let p = 0; p < n; p++) { const o = st.prov[p].o; if (o >= 0) see(p, st.players[o].cap === p || st.prov[p].watch>st.time || st.prov[p].b.some(b => b.k === 'watchtower' && !b.off) ? 2 : 1, 1 << st.players[o].team); }
  for (const x of st.armies) if (x.o >= 0) {
    const bit=1 << st.players[x.o].team;
    if (x.sea) seaSight(w,a,seaTile(x),bit,5);
    else see(x.p, 1 + Math.min(1, mod(st.players[x.o], 'sight')), bit);
  }
  for (const f of st.fleet || []) if (!f.cargo) seaSight(w,a,f.tile,1<<st.players[f.o].team,8);
  for (const x of st.scouts || []) see(x.p, 1, 1 << st.players[x.o].team);
  for (const f of st.fields) if (f.k === 'reveal') { const d = bfs(w, [f.p]); for (let p = 0; p < n; p++) if (d[p] >= 0 && d[p] <= 4) a[p] |= 1 << st.players[f.pid].team; }
  // Передаём только прямую разведку, а не сведения через цепочку чужих союзов.
  const share = st.players.map(x => st.players.reduce((mask, y) => y.alive && ally(st, x.id, y.id) ? mask | (1 << y.team) : mask, 0));
  for (let p = 0; p < n; p++) {
    const v = st.prov[p]; let mask = a[p];
    for (const pl of st.players) if (a[p] & (1 << pl.team)) mask |= share[pl.id];
    v.vis = mask; v.seen |= mask;
  }
}
