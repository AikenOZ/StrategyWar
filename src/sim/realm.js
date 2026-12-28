// Устройство державы: у каждой земли своё дело. Дороги связывают их, по дорогам в города идут обозы.
import * as D from './data.js';
import { ally, can, costK, isCap, lack, mulCost, pay, stepTime, war, count } from './rules.js';

// lv, wall — пределы застройки; food/prod/sci/gold — множители; gar — гарнизон сверх обычного.
export const KINDS = {
  village: { n: 'Деревня', lv: 2, wall: 1, food: 1.1, prod: 1, cost: { gold: 0 }, d: 'До деревни и частокола. Еда +10%' },
  farm: { n: 'Житница', lv: 2, wall: 1, food: 1.35, prod: .7, cost: { gold: 40, wood: 40 }, d: 'Еда +35%, ремёсла −30%. Возит хлеб в города' },
  works: { n: 'Промысел', lv: 2, wall: 1, food: .7, prod: 1.35, cost: { gold: 60, wood: 40 }, d: 'Дерево, камень, металл +35%, еда −30%. Возит сырьё в города' },
  fort: { n: 'Застава', lv: 1, wall: 3, food: .6, prod: .6, gar: 8, cost: { gold: 80, wood: 80, stone: 60 }, d: 'Любые стены и +8 к гарнизону. Хозяйство −40%' },
  city: { n: 'Город', lv: 4, wall: 3, food: .85, prod: 1, gold: 1.25, sci: 1.25, cost: { gold: 200, wood: 200, stone: 150 }, d: 'Растёт до полиса, любые стены. Золото и наука +25%. Нужны поставки по дорогам' },
};
export const CAPITAL = { n: 'Столица', lv: 4, wall: 3, food: 1, prod: 1, gold: 1, sci: 1 };
export const CARTS = { every: 25, max: 24, per: { village: { food: 6 }, farm: { food: 16 }, works: { wood: 8, stone: 6, iron: 2 } } };
export const kindOf = (st, p) => isCap(st, p) ? 'capital' : st.prov[p].type || (st.prov[p].lv > 2 ? 'city' : st.prov[p].wall > 1 ? 'fort' : 'village');
export const kindInfo = (st, p) => isCap(st, p) ? CAPITAL : KINDS[kindOf(st, p)];
export const maxLv = (st, p) => kindInfo(st, p).lv;
export const maxWall = (st, p) => kindInfo(st, p).wall;
/** Городов: один сверх столицы и ещё по одному за каждые шесть земель. */
export const cityLimit = pl => 1 + Math.floor((pl.provs || 0) / 6);
export function cities(st, pid) { let n = 0; for (let p = 0; p < st.prov.length; p++) if (st.prov[p].o === pid && kindOf(st, p) === 'city') n++; return n; }
/** Множитель выпуска здания: дело земли и снабжение города. */
export function kindK(st, p, g, b) {
  const v = st.prov[p], K = kindInfo(st, p); let k = (b === 'market' || b === 'goldmine' || b === 'inn' ? K.gold : g === 'food' ? K.food : g === 'prod' ? K.prod : g === 'sci' ? K.sci : 1) || 1;
  if (K === KINDS.city) k *= .85 + .3 * (v.sup ?? 50) / 100; return k;
}

export function charterOrder(st, i, c) {
  const p = c.p, v = Number.isInteger(p) && st.prov[p], pl = st.players[i]; if (!v || v.o !== i) return { err: 'Это не твоя провинция' };
  if (typeof c.k !== 'string' || !Object.hasOwn(KINDS, c.k)) return { err: 'Нет такого устройства' };
  if (isCap(st, p)) return { err: 'Столица всем управляет сама' }; const was = kindOf(st, p), K = KINDS[c.k]; if (was === c.k) return { err: 'Земля уже так устроена' };
  if (!v.lv) return { err: 'Сначала нужно поселение' }; if (v.unrest) return { err: 'Провинция бунтует' }; if (st.battles.some(b => b.p === p)) return { err: 'Сейчас здесь бой' };
  if (v.typeCd > st.time) return { err: 'Земля ещё перестраивается: ' + Math.ceil(v.typeCd - st.time) + ' с' };
  if (v.lv > K.lv) return { err: 'Поселение слишком большое: ' + K.n.toLowerCase() + ' бывает не крупнее «' + D.SETTLE[K.lv].n + '»' };
  if (v.wall > K.wall) return { err: 'Сначала разбери каменные стены' };
  if (c.k === 'city' && cities(st, i) >= cityLimit(pl)) return { err: `Городов уже ${cities(st, i)} из ${cityLimit(pl)}. Ещё один за каждые 6 земель` };
  const x = mulCost(K.cost, costK(pl)); if (!can(pl, x)) return { err: lack(pl, x) };
  return { fn() { pay(pl, x); v.type = c.k; v.typeCd = st.time + 90; if (c.k === 'city') v.sup ??= 50; st.events.push({ e: 'charter', p, pid: i, pr: 2, txt: 'Новое дело земли: ' + K.n }); } };
}

/** Кратчайшая дорога между своими землями: список провинций. */
export function roadPath(world, st, pid, from, goal, built) {
  const prev = new Map([[from, -1]]), q = [from];
  for (let i = 0; i < q.length; i++) { const p = q[i]; if (goal(p) && p !== from) { const r = [p]; while (prev.get(r[0]) >= 0) r.unshift(prev.get(r[0])); return r; }
    for (const o of world.nb[p]) { const v = st.prov[o]; if (prev.has(o) || v.o < 0 || !ally(st, pid, v.o) || built && !v.road) continue; prev.set(o, p); q.push(o); } }
  return null;
}
/** Команда link: дорога сразу через все свои земли до цели (по умолчанию до столицы). */
export function linkPlan(world, st, i, p, to) {
  const path = roadPath(world, st, i, p, x => x === to), need = path ? path.filter(x => st.prov[x].o === i && !st.prov[x].road && !st.prov[x].q.some(j => j.k === 'road')) : [];
  return path && { path, need, cost: mulCost(D.ROAD.cost, need.length) };
}
export function linkOrder(world, st, i, c) {
  const pl = st.players[i], to = c.to === undefined ? pl.cap : c.to; if (!Number.isInteger(c.p) || st.prov[c.p]?.o !== i) return { err: 'Это не твоя провинция' };
  if (!Number.isInteger(to) || st.prov[to]?.o !== i || to === c.p) return { err: 'Выбери другую свою землю' };
  const x = linkPlan(world, st, i, c.p, to); if (!x) return { err: 'Земли разделены: нет пути по своим владениям' }; if (!x.need.length) return { err: 'Дорога уже есть или строится' };
  if (!can(pl, x.cost)) return { err: lack(pl, x.cost) };
  return { fn() { pay(pl, x.cost); for (const q of x.need) st.prov[q].q.push({ k: 'road', t: D.ROAD.t, T: D.ROAD.t, c: { ...D.ROAD.cost } }); } };
}

const isHub = (st, p) => { const k = kindOf(st, p); return k === 'capital' || k === 'city'; };
/** Раз в секунду: отправка обозов и запасы городов. */
export function realmTick(world, st) {
  st.carts ??= [];
  for (let p = 0; p < world.nP; p++) { const v = st.prov[p]; if (v.o < 0 || !v.lv) continue; const k = kindOf(st, p);
    if (k === 'city') { v.sup = Math.max(0, (v.sup ?? 50) - .12); if (st.tick % 25 === 0 && v.sup < 20) v.mood = Math.max(0, v.mood - .5); else if (st.tick % 25 === 0 && v.sup > 60) v.mood = Math.min(100, v.mood + .3); }
    if (KINDS[k]?.gar && st.tick % 25 === 0 && v.gar < 1 + v.lv + KINDS[k].gar && !st.battles.some(b => b.p === p)) v.gar += .5;
    const load = CARTS.per[k]; if (!load || !v.road || v.unrest || (st.tick / D.TPS + p * 7) % CARTS.every || st.battles.some(b => b.p === p)) continue;
    if (st.carts.filter(x => x.o === v.o).length >= CARTS.max) continue; const path = hub(world, st, v.o, p); if (!path) continue;
    const l = {}; for (const r of Object.keys(load)) l[r] = load[r] * v.lv; st.carts.push({ id: st.nextId++, o: v.o, p, to: -1, q: 0, T: 1, path: path.slice(1), load: l });
  }
}
/** Обоз идёт туда, где запасов меньше, но не дальше десяти переходов. */
function hub(world, st, pid, p) {
  let best = roadPath(world, st, pid, p, x => st.prov[x].o === pid && isHub(st, x), true); if (!best) return null;
  const poor = roadPath(world, st, pid, p, x => st.prov[x].o === pid && kindOf(st, x) === 'city' && (st.prov[x].sup ?? 50) < 40, true); return poor && poor.length <= 10 ? poor : best;
}
const robber = (st, x) => st.armies.find(a => a.p === x.p && a.to < 0 && war(st, a.o, x.o) && count(a.u) >= .5);
/** Движение обозов — каждый тик. */
export function cartMove(world, st) {
  if (!st.carts?.length) return; const gone = new Set(), pull = { o: -1, u: Object.fromEntries(D.UK.map(k => [k, +(k === 'spear')])) };
  for (const x of st.carts) {
    const pl = st.players[x.o]; if (!pl.alive) { gone.add(x.id); continue; }
    if (x.to < 0) {
      const rob = robber(st, x), pack = rob ? null : (st.beasts || []).find(b => b.k === 'wolf' && b.n >= 3 && b.p === x.p && b.to < 0);
      if (rob || pack) { gone.add(x.id); if (rob?.o >= 0) for (const r of Object.keys(x.load)) st.players[rob.o].res[r] += x.load[r]; st.events.push({ e: 'robbed', p: x.p, pid: x.o, to: rob ? rob.o : -1, pr: 1, txt: rob ? 'Обоз разграблен' : 'Волки растерзали обоз' }); continue; }
      if (!x.path.length) { gone.add(x.id); const v = st.prov[x.p]; if (v.o === x.o) { for (const r of Object.keys(x.load)) pl.res[r] += x.load[r]; if (kindOf(st, x.p) === 'city') v.sup = Math.min(100, (v.sup ?? 50) + 12); } continue; }
      const n = x.path[0], v = st.prov[n]; if (v.o < 0 || !ally(st, x.o, v.o) || !v.road) { gone.add(x.id); st.events.push({ e: 'cutoff', p: n, pid: x.o, pr: 2, txt: 'Дорога перерезана, обоз потерян' }); continue; }
      x.path.shift(); x.to = n; x.q = 0; x.T = stepTime(world, st, pull, x.p, n);
    }
    x.q += 1 / (D.TPS * x.T); if (x.q >= 1) { x.p = x.to; x.to = -1; x.q = 0; }
  }
  if (gone.size) st.carts = st.carts.filter(x => !gone.has(x.id));
}
/** Совет по устройству: одна команда или null. Им пользуются ИИ и кнопка «Как лучше?». */
export function bestCharter(world, st, pid) {
  const pl = st.players[pid]; let city = -1, cs = 0, other = null;
  for (let p = 0; p < world.nP; p++) { const v = st.prov[p]; if (v.o !== pid || isCap(st, p) || !v.lv || v.typeCd > st.time) continue; const k = kindOf(st, p);
    if (k !== 'city' && v.wall <= 3) { let near = 0; for (const o of world.nb[p]) if (st.prov[o].o === pid) near += kindOf(st, o) === 'city' || isCap(st, o) ? -3 : 1; const s = v.pop + near * 4; if (near >= 2 && s > cs) { cs = s; city = p; } }
    if (!v.type && k === 'village' && !other) { let f = 0, w = 0; for (const b of v.b) { const g = D.BLD[b.k].g; if (g === 'food') f++; else if (g === 'prod') w++; } const edge = world.nb[p].some(o => st.prov[o].o >= 0 && war(st, pid, st.prov[o].o)); if (edge && v.lv === 1) other = { t: 'charter', p, k: 'fort' }; else if (f + w >= 2) other = { t: 'charter', p, k: f >= w ? 'farm' : 'works' }; } }
  return city >= 0 && cities(st, pid) < cityLimit(pl) ? { t: 'charter', p: city, k: 'city' } : other;
}
