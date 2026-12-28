import { outsideDistrict } from './district.js';
// Общие правила: бонусы, цены, место для зданий, сила войск. Их читают симуляция, ИИ и интерфейс.
import { isHut, buildFactor, researchFactor } from './campaign.js';
import * as D from './data.js';
import { tide } from './weather.js';
import { passTiles } from './passes.js';
import { T, R } from './worldgen.js';
import { crossingTime } from './river.js';
import { fishery } from './fishing.js';
import { heroK } from './heroes.js';
import { TPP } from './hex.js';

const MC = new WeakMap();
/** Сумма всех бонусов игрока: mod(pl,'food') = 0.4 значит +40%. */
export function mod(pl, k) {
  let v = pl.tech.length * 4096; for (const b of ['war', 'eco', 'bld', 'fai', 'sci']) v += pl.perf[b] || 0;
  let c = MC.get(pl);
  if (!c || c.v !== v || c.d !== pl.domain) {
    const m = {}, add = o => { for (const x of Object.keys(o)) m[x] = (m[x] || 0) + o[x]; };
    for (const id of pl.tech) add(D.TB[id].m); add(D.DOMAINS[pl.domain].m);
    for (const b of ['war', 'eco', 'bld', 'fai', 'sci']) for (const x of D.PERF[b].m) m[x] = (m[x] || 0) + (pl.perf[b] || 0) * D.PERFK.eff;
    MC.set(pl, c = { v, d: pl.domain, m });
  }
  return (c.m[k] || 0) + (pl.aura?.[k] || 0);
}
export const can = (pl, c) => { for (const k of D.RES) if (c[k] && pl.res[k] < c[k]) return false; return true; };
export const pay = (pl, c) => { for (const k of D.RES) if (c[k]) pl.res[k] -= c[k]; };
export const mulCost = (c, k) => { const o = {}; for (const r of D.RES) if (c[r]) o[r] = Math.ceil(c[r] * k); return o; };
export const lack = (pl, c) => { const a = []; for (const k of D.RES) if (c[k] && pl.res[k] < c[k]) a.push(`${c[k]} ${D.RG[k]}, есть ${Math.floor(pl.res[k])}`); return a.length ? 'Нужно ' + a.join('; ') : ''; };
/** Наценка: земли сверх 12 (+2% за каждую) и скидка Архитектуры. */
export const costK = pl => (1 + Math.max(0, pl.provs - D.ECON.bigFrom) * D.ECON.bigStep) * (1 - Math.min(.5, mod(pl, 'cost')));
export const bldCost = (pl, k, lv) => mulCost(D.BLD[k].cost, D.LVCOST[lv] * costK(pl));
export const bldTime = (pl, k, lv) => Math.ceil(buildFactor(pl) * D.BLD[k].t * D.LVTIME[lv] / (1 + mod(pl, 'build')));
export const settleCost = pl => mulCost(D.SETTLE_NEW.cost, 1 + pl.provs * D.SETTLE_NEW.per);
/** Цена технологии; уже известное другим живым народам дешевле на 30%. */
export const techCost = (st, pl, t) => { let k = 1 + Math.max(0, pl.provs - D.ECON.bigFrom) * D.ECON.bigStep * .5; for (const o of st.players) if (o.id !== pl.id && o.alive && o.tech.includes(t.id)) { k *= .7; break; } return Math.ceil(D.ERAS[t.era].tc * k * researchFactor(pl)); };
export const perfCost = (pl, b) => { let g = 1; for (let i = pl.perf[b] || 0; i > 0; i--) g *= D.PERFK.grow; return { know: Math.ceil(D.PERFK.know * g), [D.PERF[b].r]: Math.ceil(D.PERFK.mat * g) }; };
export const powerCost = (pl, k) => Math.ceil(D.POWERS[k].cost * (1 - Math.min(.5, mod(pl, 'power'))));
export const powerCd = (pl, k) => D.POWERS[k].cd * (D.DOMAINS[pl.domain].pw.includes(k) ? .5 : 1);

/** «Страх или любовь» провинции: от -5 (сады) до +5 (колодки), по уровням зданий. */
export function fear(v) { let n = 0; for (const b of v.b) if (!b.off) { if (b.k === 'stocks') n += b.lv; else if (b.k === 'garden') n -= b.lv; } return Math.max(-D.FEAR.max, Math.min(D.FEAR.max, n)); }
/** Множитель выработки рабочих от страха: 0.8 при садах до 1.2 при колодках. */
export const fearK = v => 1 + fear(v) * D.FEAR.out;
/** Цена наёмников: растёт на 25% за каждый прошлый найм этого отряда и на четверть за эпоху сверх первой. */
export function mercCost(st, pid, k) {
  const M = Object.hasOwn(D.MERCS, k) && D.MERCS[k], pl = st.players[pid]; if (!M || !pl) return null;
  let g = 1; for (let i = (pl.mercs && pl.mercs[k]) | 0; i > 0; i--) g *= D.MERC.grow;
  const e = 1 + Math.max(0, pl.era - 1) * D.MERC.era, o = {}; for (const r of D.RES) if (M.cost[r]) o[r] = Math.ceil(M.cost[r] * g * e); return o;
}
/** Цена пира в провинции: золото и еда растут с населением. */
export function feastCost(st, p) { const v = st.prov[p], n = Math.floor(v ? v.pop : 0); return { gold: Math.ceil(D.FEAST.gold + n * D.FEAST.goldPop), food: Math.ceil(D.FEAST.food + n * D.FEAST.foodPop) }; }

export const isCap = (st, p) => { const o = st.prov[p].o; return o >= 0 && st.players[o].cap === p; };
export const popCap = (st, p) => { const v = st.prov[p]; if (!v.lv) return 0; if (isHut(st,p)) return 10; const pl = v.o >= 0 ? st.players[v.o] : null; return Math.floor((D.SETTLE[v.lv].cap + (isCap(st, p) ? D.CAP_BONUS.cap : 0)) * (1 + (pl ? mod(pl, 'cap') : 0))); };
export const plots = (st, p) => isHut(st,p) ? 3 : D.SETTLE[st.prov[p].lv].plots + (isCap(st, p) ? D.CAP_BONUS.plots : 0);

/** Множитель места для здания; 0 — строить нельзя. */
export function siteK(world, v, p, s, k, st) {
  if(st && outsideDistrict(st,p,s,k)) return 0;
  if (s < 1 || s >= TPP) return 0;
  const a = p * TPP + s, t = world.t[a], r = world.res[a]; if (t <= 1 || world.river[a]) return 0;
  let forest = 0, water = 0, river = 0, game = 0, mana = 0, horse = 0, mount = 0; const nb = [];
  for (let d = 0; d < 6; d++) { const b = world.tnb[a * 6 + d]; if (b < 0) continue; const y = world.t[b], q = world.res[b];
    if (y === T.FOREST) forest++; if (y <= 1) water++; if (y === T.MOUNT) mount++; if (world.river[b]) river++;
    if (q === R.GAME) game++; if (q === R.MANA) mana++; if (q === R.HORSE) horse++;
    if (b >= p * TPP && b < p * TPP + TPP) nb.push(b - p * TPP); }
  const near = x => { let n = 0; for (const c of v.b) if (c.k === x && nb.includes(c.s)) n++; return n; };
  const flat = t !== T.MOUNT, hilly = t === T.HILL || t === T.MOUNT;
  switch (k) {
    case 'mill': return flat ? (river || t === T.HILL ? 1.25 : 1) : 0;
    case 'bakery': return flat ? (near('mill') ? 1.2 : 1) : 0;
    case 'moat': case 'stakes': return 0;
    case 'farm': return t === T.GRASS || t === T.STEPPE || t === T.SWAMP ? (t === T.GRASS ? 1 : .85) * (1 + (river ? .25 : 0) + near('farm') * .08) : 0;
    case 'yard': return flat && world.reachable[a] && water ? 1 : 0;
    case 'fish': return flat ? (fishery(world,a)?.k ?? 0) : 0;
    case 'hunt': return t === T.FOREST ? 1 + (r === R.GAME ? .5 : 0) + game * .5 : 0;
    case 'lumber': return t === T.FOREST ? 1 + forest * .1 : 0;
    case 'quarry': return hilly || r === R.STONE ? 1 + (r === R.STONE ? .5 : 0) : 0;
    case 'mine': return hilly || r === R.IRON ? 1 + (r === R.IRON ? .6 : 0) : 0;
    case 'goldmine': return r === R.GOLD ? 1 : 0;
    case 'forge': return flat ? 1 + (near('mine') ? .2 : 0) : 0;
    case 'market': return flat ? 1 + (nb.includes(0) ? .3 : 0) + (river ? .2 : 0) : 0;
    case 'academy': return flat ? 1 + (near('temple') || mount ? .15 : 0) : 0;
    case 'temple': return t === T.HILL ? 1.2 : 1;
    case 'stable': return t === T.GRASS || t === T.STEPPE ? 1 + (horse || r === R.HORSE ? 1 : 0) : 0;
    case 'manatower': return 1 + (r === R.MANA || mana ? 2 : 0);
    case 'storehouse': return 1;
    case 'garden': return flat ? 1 : 0;
    case 'stocks': return 1;
    default: return flat ? 1 : 0;
  }
}
/** Лучшая свободная клетка под здание: {s,k} или null. */
export function bestSite(world, v, p, k, st) {
  let b = null; for (let s = 1; s < TPP; s++) { if (busy(v, s)) continue; const m = siteK(world, v, p, s, k, st); if (m > 0 && (!b || m > b.m + 1e-9)) b = { s, m }; } return b;
}
export const busy = (v, s) => { for (const c of v.b) if (c.s === s) return true; for (const c of v.q) if (c.k === 'build' && c.s === s) return true; return false; };
export const used = v => { let n = v.b.length; for (const c of v.q) if (c.k === 'build') n++; return n; };

/* ---- дипломатия ---- */
export const rk = (a, b) => a < b ? a + '-' + b : b + '-' + a;
export const relOf = (st, a, b) => st.rel[rk(a, b)];
export const war = (st, a, b) => a !== b && (a < 0 || b < 0 || relOf(st, a, b).st === 'war');
export const ally = (st, a, b) => a === b || (a >= 0 && b >= 0 && relOf(st, a, b).st === 'ally');

/* ---- сила ---- */
export const count = u => { let n = 0; for (const k of D.UK) n += u[k]; return n; };
export const armyPop = u => { let n = 0; for (const k of D.UK) n += u[k] * D.UNIT[k].pop; return n; };
const share = (u, list) => { const n = count(u); if (n < .01) return 0; let s = 0; for (const k of list) s += u[k]; return s / n; };
/** Урон отряда за секунду против состава foe. */
export function atkOf(pl, a, foe) {
  let s = 0; for (const k of D.UK) if (a.u[k] > 0) s += a.u[k] * D.UNIT[k].atk * (1 + (pl ? mod(pl, k) : 0)) * (foe ? 1 + (D.WAR.beat - 1) * share(foe, D.UNIT[k].beats) : 1);
  return s * (1 + (pl ? mod(pl, 'atk') : 0)) * (.4 + .6 * a.mor) * (1 + Math.min(.3, a.xp * .001));
}
export function defAvg(pl, u) { const n = count(u); if (n < .01) return 5; let s = 0; for (const k of D.UK) s += u[k] * D.UNIT[k].def; return s / n * (1 + (pl ? mod(pl, 'def') : 0)); }
/** Простая оценка мощи армии. */
export const might = (pl, a) => { const n = count(a.u); return n < .5 ? 0 : Math.sqrt(atkOf(pl, a, null) * defAvg(pl, a.u) * n); };
export function wallK(pl, v) { const W = D.WALL[v.wall]; if (!v.wall) return 1; return 1 + (W.res - 1 + (W.mul - W.res) * Math.min(1, v.whp / W.hp)) * (1 + (pl ? mod(pl, 'wall') : 0)); }
/** Ополчение и гарнизон провинции в бойцах. */
export const militia = (st, p) => { const v = st.prov[p]; if (v.o < 0) return v.gar; const pl = st.players[v.o]; return v.gar + v.b.reduce((n, b) => n + (b.k === 'kennel' && !b.off ? b.lv * 3 : 0), 0) + (v.alarm > 0 ? 1.5 : 1) * v.pop * D.WAR.mil * (1 + mod(pl, 'militia')) * (isCap(st, p) ? 1.5 : 1); };
export const garMight = (st, p) => { const n = militia(st, p); return n * Math.sqrt(D.WAR.garAtk * D.WAR.garDef); };
/** Мощь всей обороны провинции против игрока pid. */
export function defence(st, p, pid) {
  const v = st.prov[p]; let m = garMight(st, p);
  for (const a of st.armies) if (a.p === p && a.to < 0 && (a.o < 0 ? v.o < 0 : war(st, a.o, pid))) m += might(st.players[a.o], a);
  return m * Math.sqrt(wallK(v.o >= 0 ? st.players[v.o] : null, v));
}
export const roadK = (st, a, b) => st.prov[a].road && st.prov[b].road ? D.ROAD.k : 1;
/** Секунд на переход между соседними провинциями. */
import { climate, delay } from './weather.js';
export function stepTime(world, st, a, from, to) {
  let sp = 9; for (const k of D.UK) if (a.u[k] > .5) sp = Math.min(sp, D.UNIT[k].spd); if (sp === 9) sp = 1;
  const pl = a.o >= 0 ? st.players[a.o] : null, t = world.dom[to], rk_ = roadK(st, from, to);
  const ter = t === T.MOUNT ? 1.7 : t === T.SWAMP ? 1.5 : t === T.FOREST || t === T.HILL || t === T.SNOW ? 1.25 : 1;
  const shortcut=tide(st).low && passTiles(world,st,from,to,true).some(a=>world.t[a]===T.WATER);
  return (shortcut ? .75 : 1) * delay(climate(world, st, to), pl, rk_ > 1) * D.WAR.step * crossingTime(world, st, from, to, pl && mod(pl, 'river')) * (rk_ > 1 ? 1 : ter) / (sp * rk_ * (rk_ > 1 && pl ? 1 + mod(pl, 'road') : 1) * (1 + (pl ? mod(pl, 'speed') : 0) + heroK(st, a, 'speed')));
}
/** Кратчайший путь армии; чужие мирные земли закрыты. */
export function findPath(world, st, a, to, known = true) {
  const from = a.to >= 0 ? a.to : a.p; if (from === to) return []; if (!world.land[to]) return null;
  const pass = p => { const o = st.prov[p].o; return o < 0 || a.o < 0 || ally(st, a.o, o) || war(st, a.o, o); };
  if (!pass(to)) return null;
  const dist = new Map([[from, 0]]), prev = new Map(), open = [[0, from]];
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0] || (open[i][0] === open[bi][0] && open[i][1] < open[bi][1])) bi = i;
    const [d, p] = open[bi]; open[bi] = open[open.length - 1]; open.pop(); if (d > dist.get(p)) continue; if (p === to) break;
    for (const o of world.nb[p]) { if (!pass(o) || !passTiles(world,st,p,o).length) continue; const w = st.prov[o], hostile = o !== to && w.o !== a.o && (w.o >= 0 ? war(st, a.o, w.o) : w.gar >= 1);
      const nd = d + stepTime(world, st, a, p, o) + (hostile ? 60 : 0); if (dist.has(o) && dist.get(o) <= nd) continue; dist.set(o, nd); prev.set(o, p); open.push([nd, o]); }
  }
  if (!prev.has(to)) return null; const path = [to]; while (prev.get(path[0]) !== from) path.unshift(prev.get(path[0])); return path;
}
