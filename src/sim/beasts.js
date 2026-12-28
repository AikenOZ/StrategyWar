// Дикие звери: стада и стаи ходят по карте, кормятся, плодятся. Хищники опасны любому: игрокам, ИИ, племенам, разведчикам.
import * as D from './data.js';
import { count, findPath } from './rules.js';
import { bfs } from './state.js';
import { rand } from './rng.js';
import { T } from './worldgen.js';
import { climate } from './weather.js';
import { clearPlan } from './orders.js';

// n — обычный размер стада, max — предел; might — сила зверя в бою; food, gold — добыча с головы; rest — секунд на одном месте.
export const BEASTS = {
  deer: { n: 'Олени', g: 'оленей', size: 7, max: 14, might: .15, food: 9, gold: 1, rest: 45, home: [T.FOREST, T.GRASS, T.STEPPE], share: 5, d: 'Мирная добыча. Убегают от войска' },
  boar: { n: 'Кабаны', g: 'кабанов', size: 4, max: 9, might: 1.6, food: 12, gold: 1, rest: 60, home: [T.FOREST, T.SWAMP], share: 3, d: 'Вытаптывают поля, при охоте дают сдачи' },
  wolf: { n: 'Волки', g: 'волков', size: 5, max: 11, might: 2.4, food: 2, gold: 6, rest: 28, home: [T.FOREST, T.HILL, T.SNOW], share: 3, pred: true, d: 'Режут стада и скот, нападают на малые отряды. Зимой голодны' },
  bear: { n: 'Медведь', g: 'медведей', size: 1, max: 2, might: 10, food: 45, gold: 25, rest: 80, home: [T.FOREST, T.MOUNT, T.HILL], share: 1, pred: true, d: 'Один стоит десятка ополченцев. Зимой спит' },
};
export const BK = Object.keys(BEASTS);
const winter = (world, st, p) => climate(world, st, p)?.snow;
const ok = (w, k, p) => w.land[p] && BEASTS[k].home.includes(w.dom[p]);
const alive = b => b.n >= .5;

function spawn(world, st) {
  st.beasts = []; const caps = new Set(st.players.map(p => p.cap)), bag = BK.flatMap(k => Array(BEASTS[k].share).fill(k));
  for (let p = 0; p < world.nP; p++) { if (!world.land[p] || caps.has(p) || rand(st) > .11) continue; const k = bag[Math.floor(rand(st) * bag.length)]; if (ok(world, k, p)) add(st, k, p, Math.max(1, Math.round(BEASTS[k].size * (.7 + rand(st) * .6)))); }
}
const add = (st, k, p, n) => st.beasts.push({ id: st.nextId++, k, p, to: -1, q: 0, T: 1, n, w: Math.floor(rand(st) * BEASTS[k].rest) });
const strength = a => { let s = 0; for (const k of D.UK) s += a.u[k] * (k === 'hunter' ? 9 : D.UNIT[k].atk * .8); return s; };

/** Команда hunt: отряд преследует стадо, пока не добудет. */
export function huntOrder(world, st, i, c) {
  const a = st.armies.find(x => x.id === c.a && x.o === i), b = (st.beasts || []).find(x => x.id === c.id && alive(x));
  if (!a) return { err: 'Нет такой армии' }; if (a.bt) return { err: 'Отряд в бою' };
  if (!b || !(st.prov[b.p].vis & (1 << st.players[i].team))) return { err: 'Зверя не видно' };
  if (b.p !== a.p && !findPath(world, st, a, b.p)) return { err: 'Пути нет' };
  return { fn() { clearPlan(a); a.hunt = b.id; a.path = b.p === a.p ? [] : findPath(world, st, a, b.p) || []; a.mode = 'move'; } };
}
function fight(world, st, a, b) {
  const B = BEASTS[b.k], s = strength(a), foe = B.might * b.n, pl = st.players[a.o], win = s * (.8 + rand(st) * .4) >= foe;
  const loss = Math.min(.9, foe / Math.max(1, s) * (B.might > 1 ? .1 : .01)); for (const k of D.UK) a.u[k] *= 1 - loss;
  const got = win ? Math.min(b.n, Math.max(1, Math.ceil(s / 6))) : Math.floor(b.n * .2); b.n -= got;
  if (got) { pl.res.food += got * B.food; pl.res.gold += got * B.gold; a.xp = Math.min(300, a.xp + got); }
  st.events.push({ e: 'hunted', k: b.k, p: b.p, pid: a.o, pr: win ? 2 : 1, txt: got ? `Охота: ${got} ${B.g}, еды +${got * B.food}, золота +${got * B.gold}` : `${B.n} отбились от отряда` });
  if (!win) { delete a.hunt; a.mor *= .7; } else if (!alive(b)) delete a.hunt; else flee(world, st, b, a.p);
}
function flee(world, st, b, from) { const l = world.nb[b.p].filter(p => p !== from && world.land[p]); if (l.length && b.to < 0) go(world, st, b, l[Math.floor(rand(st) * l.length)], .5); }
function go(world, st, b, to, k = 1) { b.to = to; b.q = 0; b.T = D.WAR.step * k * (b.k === 'bear' ? 1.4 : 1); }

/** Движение — каждый тик. */
export function beastMove(world, st) {
  if (!st.beasts) return;
  for (const b of st.beasts) if (b.to >= 0) { b.q += 1 / (D.TPS * b.T); if (b.q >= 1) { b.p = b.to; b.to = -1; b.q = 0; b.w = Math.round(BEASTS[b.k].rest * (.6 + rand(st) * .8)); if (BEASTS[b.k].pred) prey(world, st, b); } }
}
/** Хищник пришёл в провинцию. */
function prey(world, st, b) {
  const B = BEASTS[b.k], v = st.prov[b.p], cold = winter(world, st, b.p) ? 1.5 : 1;
  const lost = (st.scouts || []).filter(x => x.p === b.p && x.to < 0 && rand(st) < .3);
  if (lost.length) { st.scouts = st.scouts.filter(x => !lost.includes(x)); for (const x of lost) st.events.push({ e: 'scoutlost', p: b.p, pid: x.o, pr: 1, txt: 'Разведчика растерзали: ' + B.n.toLowerCase() }); }
  const herd = st.beasts.find(x => x !== b && !BEASTS[x.k].pred && x.p === b.p && x.to < 0 && alive(x));
  if (herd) { herd.n -= Math.min(herd.n, 1 + b.n * .3); b.n = Math.min(B.max, b.n + .4); if (alive(herd)) flee(world, st, herd, -1); return; }
  const small = st.armies.find(a => a.p === b.p && a.to < 0 && !a.bt && !a.hunt && strength(a) < B.might * b.n * .8);
  if (small) { const f = Math.min(.5, .25 * cold); for (const k of D.UK) small.u[k] *= 1 - f; small.mor *= .6; b.n *= .85; if (small.o >= 0) st.events.push({ e: 'beast', k: b.k, p: b.p, pid: small.o, pr: 1, txt: B.n + ' напали на отряд' }); if (count(small.u) < .6) st.armies.splice(st.armies.indexOf(small), 1); return; }
  if (v.o < 0) { if (v.kind === 'tribe' && v.gar > 2) { v.gar -= .5 * cold; b.n -= .4; } return; }
  const pl = st.players[v.o]; if (v.wall && v.whp > 0 || (pl.stage === 0 && st.time < 300)) return;
  const guard = v.gar * 4 + v.b.reduce((n, x) => n + (x.off ? 0 : x.k === 'kennel' ? 15 * x.lv : x.k === 'hunt' ? 6 * x.lv : 0), 0) + st.armies.reduce((n, a) => n + (a.o === v.o && a.p === b.p && a.to < 0 ? strength(a) : 0), 0);
  if (guard >= B.might * b.n) { b.n -= Math.min(b.n, 1); pl.res.food += B.food; st.events.push({ e: 'beast', k: b.k, safe: true, p: b.p, pid: v.o, pr: 2, txt: B.n + ': жители отбились' }); flee(world, st, b, -1); return; }
  const eat = Math.min(pl.res.food, Math.round(b.n * 4 * cold)); pl.res.food -= eat; v.pop = Math.max(2, v.pop - .5 * cold); v.mood = Math.max(0, v.mood - 5); b.n = Math.min(B.max, b.n + .3);
  st.events.push({ e: 'beast', k: b.k, p: b.p, pid: v.o, pr: 1, txt: `${B.n} у деревни: пропало еды ${eat}` });
}
/** Раз в секунду: охота отрядов и заимок, кочёвка, приплод. */
export function beastTick(world, st) {
  if (!st.beasts) spawn(world, st);
  const at = new Map();
  for (const b of st.beasts) at.set(b.id, b);
  for (const a of st.armies) if (a.hunt) { const b = at.get(a.hunt); if (!b || !alive(b) || a.bt || a.o < 0) { delete a.hunt; continue; }
    if (a.to < 0 && a.p === b.p && b.to < 0) { a.path = []; fight(world, st, a, b); } else if (a.to < 0 && !a.path.length) { const p = b.to >= 0 ? b.to : b.p, path = p === a.p ? [] : findPath(world, st, a, p); if (path) { a.path = path; a.mode = 'move'; } else delete a.hunt; } }
  for (const b of st.beasts) { if (!alive(b) || b.to >= 0) continue; const B = BEASTS[b.k], v = st.prov[b.p];
    if (st.tick % 100 === 0 && v.o >= 0 && !B.pred) { // лесная заимка берёт зверя сама
      const h = v.b.find(x => x.k === 'hunt' && !x.off && x.w); if (h) { const n = Math.min(b.n, .5 * h.lv); b.n -= n; st.players[v.o].res.food += n * B.food * 1.5; } if (b.k === 'boar' && v.b.some(x => x.k === 'farm')) st.players[v.o].res.food = Math.max(0, st.players[v.o].res.food - b.n); }
    const cold = winter(world, st, b.p);
    if (st.tick % 300 === 0) b.n = Math.min(B.max, b.n * (B.pred ? cold ? .97 : 1.01 : cold ? 1 : 1.08));
    if (b.k === 'bear' && cold || --b.w > 0) continue;
    let to = -1, bs = -1; for (const p of world.nb[b.p]) { if (!world.land[p]) continue; const x = st.prov[p]; let s = rand(st) + (ok(world, b.k, p) ? 1 : 0);
      if (!B.pred && cold) s += .55 * (climate(world,st,p).temp - climate(world,st,b.p).temp);
      if (B.pred) { if (st.beasts.some(y => !BEASTS[y.k].pred && y.p === p && alive(y))) s += .8; if (x.o >= 0) s += cold ? .5 : -.6; if (x.wall) s -= .6; } else if (x.o >= 0) s -= .7; if (st.armies.some(a => a.p === p && a.to < 0)) s -= .5; if (s > bs) { bs = s; to = p; } }
    if (to >= 0) go(world, st, b, to); }
  st.beasts = st.beasts.filter(alive);
  // Новые стада приходят из глуши, если зверя почти не осталось.
  if (st.tick % 600 === 0 && st.beasts.length < world.nP * .045) { const p = Math.floor(rand(st) * world.nP), k = BK[Math.floor(rand(st) * 3)]; if (st.prov[p].o < 0 && ok(world, k, p)) add(st, k, p, BEASTS[k].size); }
}
/** Угроза зверей рядом с землёй: для подсказок. */
export const beastsNear = (world, st, p, r = 1) => { const d = bfs(world, [p]); return (st.beasts || []).filter(b => d[b.p] >= 0 && d[b.p] <= r); };
