// Экономика: раз в секунду. Рабочие, выпуск, еда, рост, настроение, стройка, обучение, узкие места.
import * as D from './data.js';
import { TPP } from './hex.js';
import { rand } from './rng.js';
import { mod, can, pay, siteK, bestSite, used, plots, popCap, isCap, bldCost, bldTime, costK, mulCost, armyPop, ally, war, fear, fearK } from './rules.js';
import { bfs, newArmy } from './state.js';
import { campaignGate, isHut, progressCampaign } from './campaign.js';
import { fishery, underIce } from './fishing.js';

import { weatherYield, climate, cold, seasonal, coverage } from './weather.js';
import { jobsOf, staff } from './workers.js';
import { kindK, maxLv } from './realm.js';
import { forestTick, forestYield, harvestWood } from './forest.js';
export { jobsOf };

const FAR = new Map(); // расстояния от столиц: зависит только от карты
function dist(world, p) { const k = world.seed + ':' + world.size + ':' + p; let d = FAR.get(k); if (!d) { if (FAR.size > 40) FAR.clear(); FAR.set(k, d = bfs(world, [p])); } return d; }
export const govK = (world, pl, p) => { const d = dist(world, pl.cap)[p]; return 1 - Math.min(D.ECON.farMax, Math.max(0, (d < 0 ? 12 : d) - D.ECON.farFree) * D.ECON.farStep); };
/** Сбор налогов в большой державе: каждая земля сверх 12 даёт сборщикам на 1% меньше. */
export const taxK = pl => 1 / (1 + Math.max(0, pl.provs - D.ECON.bigFrom) * D.ECON.taxBig);
const buffK = (st, pl, p, k) => { let m = 1; for (const f of st.fields) if (f.k === k && (f.p === p || f.nb.includes(p)) && ally(st, f.pid, pl.id)) m = Math.max(m, 1 + (k === 'rain' ? .5 : .25) * f.x); return m; };

/** Выпуск здания в секунду при полном штате и без нехватки сырья (для подсказок). */
export function outOf(world, st, p, k, s, lv, w = jobsOf(k, lv)) {
  const out = baseOutput(world, st, p, k, s, lv, w);
  if (k === 'lumber') out.wood *= forestYield(world, st, p, { s });
  return out;
}

function baseOutput(world, st, p, k, s, lv, w) {
  const v = st.prov[p], B = D.BLD[k], o = {}; if (!B.out) return o; const pl = v.o >= 0 ? st.players[v.o] : null;
  const spot=k==='fish' && fishery(world,p*TPP+s);
  const base = (spot && underIce(world,st,spot.tile) ? .75 : 1) * w * D.LVOUT[lv] * siteK(world, v, p, s, k) * (pl ? govK(world, pl, p) * (.6 + .4 * Math.min(1, v.mood / 60)) * buffK(st, pl, p, 'bless') : 1) * (v.unrest > 0 ? .4 : 1) * weatherYield(st, k, world, p) * fearK(v) * (v.alarm > 0 ? .3 : 1) * kindK(st, p, B.g, k);
  for (const r of D.RES) if (B.out[r]) o[r] = B.out[r] * base * (1 + (pl ? mod(pl, r) : 0)) * (r === 'food' && pl ? buffK(st, pl, p, 'rain') : 1);
  return o;
}

export function econ(world, st) {
  forestTick(st);
  const NP = st.players.length, prev = st.players.map(pl => ({ ...pl.res }));
  const F = st.players.map(() => ({})), gain = (o, r, v, src) => { st.players[o].res[r] += v; const f = F[o][r] || (F[o][r] = {}); f[src] = (f[src] || 0) + v; };
  const agg = st.players.map(() => ({ heat: 0, provs: 0, pop: 0, lv: 0, house: 0, grainStore: 0, diet: 0,  bld: 0, wall: 0, temple: 0, jobs: 0, mood: 0, idleW: 0, forgeIron: 0, forgeWood: 0, noWork: 0, full: 0, eat: 0, train: 0, market: 0 }));
  for (const a of st.armies) if (a.o >= 0) { const g = agg[a.o]; g.eat += armyPop(a.u); let u = 0; for (const k of D.UK) u += a.u[k] * D.UNIT[k].upk; gain(a.o, 'gold', -u, 'Жалованье войск'); }
  for (let p = 0; p < world.nP; p++) { const v = st.prov[p]; if (v.o < 0) continue; const g = agg[v.o]; g.heat += cold(climate(world, st, p)) * v.pop * .012; g.provs++; g.pop += v.pop; g.lv += v.lv; g.wall += v.wall ? D.WALL[v.wall].upk : 0; for (const b of v.b) { g.bld += b.lv; if (b.off) continue; if (b.k === 'storehouse') g.house += b.lv; if (b.k === 'granary') g.grainStore += b.lv; if (b.k === 'temple') g.temple += b.lv; if (b.k === 'market') g.market++; } }
  // Распределяем дрова поровну по потребности, независимо от порядка городов.
  if (seasonal(st)) for (const pl of st.players) {
    if (!pl.alive) continue;
    const g = agg[pl.id], need = Math.ceil(g.pop + g.eat);
    pl.heat = g.heat ? Math.min(pl.saveWood ? .5 : 1, Math.max(0, pl.res.wood) / g.heat) : 1;
    if (g.heat) gain(pl.id, 'wood', -g.heat * pl.heat, 'Отопление');
    const n = Math.min(5, need - (pl.coats || 0));
    if (n > 0 && !pl.stopSewing && st.time % 20 === 0 && pl.res.gold >= 50+n && pl.res.food >= 60+n &&
        (g.heat || st.armies.some(a => a.o === pl.id && cold(climate(world,st,a.p))) ||
         st.prov.some((v,p) => v.o === pl.id && climate(world,st,p).season === 2))) {
      gain(pl.id, 'gold', -n, 'Тёплая одежда');
      gain(pl.id, 'food', -n, 'Тёплая одежда');
      pl.coats = (pl.coats || 0) + n;
    }
  }
  const hungry = st.players.map((pl, o) => pl.res.food <= 0);
  for (let p = 0; p < world.nP; p++) {
    const v = st.prov[p]; if (v.o < 0) continue; const pl = st.players[v.o], g = agg[v.o], o = v.o, cap = popCap(st, p);
    // настроение
    let fight = false; for (const b of st.battles) if (b.p === p) fight = true;
    const fr = fear(v); let tm = 0; for (const b of v.b) if (b.k === 'temple' && !b.off) tm += b.lv;
    const ration = D.PORTIONS[pl.ration ?? 1], leisure = v.b.reduce((n, b) => n + (b.k === 'inn' && !b.off ? b.service || 0 : 0), 0);
    const chill = cold(climate(world, st, p)) * (24 * (1 - (pl.heat ?? 1)) + 12 * (1 - coverage(pl)));
    const target = Math.max(0, Math.min(100, 58 - chill + (hungry[o] ? 0 : ration.mood + Math.min(12, leisure) + Math.max(0, (pl.diet || 1) - 1) * 3) + D.ECON.taxMood[pl.tax] + mod(pl, 'mood') + Math.min(18, tm * 7) + (isCap(st, p) ? 10 : 0) - (hungry[o] ? 35 : 0) - (fight ? 15 : 0) - Math.max(0, pl.provs - D.ECON.bigFrom) * .35 - Math.min(15, pl.weary || 0) - fr * D.FEAR.mood + (v.feast > 0 ? D.FEAST.mood : 0)));
    v.mood += (target - v.mood) * .03; g.mood += v.mood * v.pop;
    if (v.unrest > 0) v.unrest--;
    if (v.mood < 18 && !v.unrest && rand(st) < .01 * (fr > 0 ? 1 - fr * D.FEAR.riot : 1)) { v.unrest = 40; st.events.push({ e: 'unrest', p, pid: o, pr: 1, txt: 'Бунт: жители недовольны' }); }
    // рост: логистический, чтобы большие города не разгонялись
    if (hungry[o]) v.pop = Math.max(2, v.pop * (1 - D.ECON.starve)); else if (v.pop < cap) {
      const gr = Math.min(D.ECON.growMax, D.ECON.growBase + D.ECON.growPop * v.pop) * (1 - v.pop / cap * .7) * ration.growth * D.ECON.taxGrow[pl.tax] * (1 + mod(pl, 'grow')) * buffK(st, pl, p, 'rain') * (v.mood > 30 ? 1 : .3) * (v.feast > 0 ? 1 + D.FEAST.grow : 1);
      v.pop = Math.min(cap, v.pop + (st.opts.campaign === true ? gr * .5 : gr));
    } else if (v.pop > cap + 1) v.pop -= .05;
    if (v.feast > 0 && --v.feast <= 0) delete v.feast;
    // рабочие
    const { free, total } = staff(v);
    g.jobs += total; if (free >= 4 && v.lv) g.noWork += free;
    for (const b of v.b) {
      const B = D.BLD[b.k], J = jobsOf(b.k, b.lv);
      b.st = '';
      if (b.k === 'inn') b.service = 0;
      if (b.off) { b.st = 'Остановлено'; continue; } if (!J) continue;
      if (!b.w) { b.st = 'Нет рабочих: мало жителей'; g.idleW += J; continue; } if (b.w < J) b.st = `Не хватает рабочих: ${b.w} из ${J}`;
      const out = baseOutput(world, st, p, b.k, b.s, b.lv, b.w); let k = 1;
      if (b.k === 'lumber') out.wood *= harvestWood(world, st, p, b);
      if (B.in) { for (const r of D.RES) if (B.in[r]) { const need = B.in[r] * b.w * D.LVOUT[b.lv]; if (pl.res[r] < need) { const q = Math.max(0, pl.res[r] / need); if (q < k) { k = q; b.st = `Нет сырья: ${D.RN[r].toLowerCase()}`; } if (b.k === 'forge') { if (r === 'iron') g.forgeIron++; else g.forgeWood++; } } }
        for (const r of D.RES) if (B.in[r]) gain(o, r, -B.in[r] * b.w * D.LVOUT[b.lv] * k, B.n); }
      if (b.k === 'inn') b.service = Math.min(12, b.w * 4 * k);
      if (out.food && k > .5) g.diet |= { farm: 1, fish: 2, hunt: 4, bakery: 8 }[b.k] || 0;
      if (b.k === 'market' && g.market > D.ECON.markets) k *= D.ECON.markets / g.market; // рынки делят одних и тех же покупателей
      for (const r of D.RES) if (out[r]) gain(o, r, out[r] * k, B.n);
    }
    gain(o, 'gold', v.pop * D.ECON.tax[pl.tax] * (1 + mod(pl, 'gold')) * (v.unrest ? .3 : 1) * govK(world, pl, p) * taxK(pl), 'Налоги');
    if (v.kind === 'shrine') gain(o, 'faith', D.SHRINE.faith, 'Святыни');
    if (v.wall && v.whp < D.WALL[v.wall].hp && !fight) v.whp = Math.min(D.WALL[v.wall].hp, v.whp + 2 * v.wall);
    const gt = isHut(st, p) ? 1 : isCap(st, p) ? 8 : 1 + v.lv; if (v.gar < gt && !fight) v.gar = Math.min(gt, v.gar + .05);
    queue(world, st, p, v, pl, fight); if (v.auto && st.tick % 25 === 0 && !v.q.length && pl.kind === 'human') autoBuild(world, st, p);
  }
  for (let o = 0; o < NP; o++) {
    const pl = st.players[o], g = agg[o]; if (!pl.alive) continue; pl.provs = g.provs;
    pl.diet = [1,2,4,8].filter(n => g.diet & n).length;
    pl.mood = Math.round(g.mood / Math.max(1, g.pop));
    if (st.opts.campaign === true) {
      if (g.provs === 1) {
        gain(o, 'wood', .18, 'Сбор хвороста');
        gain(o, 'stone', .08, 'Сбор камней');
      }
      progressCampaign(st, pl);
    }
    gain(o, 'food', -g.pop * D.ECON.food * D.PORTIONS[pl.ration ?? 1].k, 'Рацион жителей');
    gain(o, 'food', -g.eat * D.ECON.food, 'Снабжение войск'); gain(o, 'gold', -g.bld * D.UPKEEP - g.wall, 'Содержание построек'); gain(o, 'know', .3 * (1 + mod(pl, 'know')), 'Мудрецы столицы'); gain(o, 'faith', .12 * (1 + mod(pl, 'faith')), 'Алтарь столицы');
    const embargo=st.players.some(x=>x.alive && x.embargo===o && war(st,x.id,o) && x.res.gold>=100 && x.res.food>=100);
    if(pl.embargo!=null && st.players[pl.embargo]?.alive && war(st,o,pl.embargo) && pl.res.gold>=100 && pl.res.food>=100)
      gain(o,'gold',-2,'Эмбарго');
    // союзная торговля: каждый союз и договор приносит золото
    for (let b = 0; b < NP; b++) if (b !== o && st.players[b].alive) { const r = st.rel[o < b ? o + '-' + b : b + '-' + o]; if (r.trade) gain(o, 'gold', embargo?.25:.5, 'Торговые договоры'); }
    if (pl.res.gold < 0) { pl.debt = (pl.debt || 0) + 1; if (pl.debt > 5) { for (const a of st.armies) if (a.o === o) for (const k of D.UK) a.u[k] *= 1 - D.WAR.desert * 2; if (st.tick % 100 === 0) st.events.push({ e: 'debt', pid: o, pr: 1, txt: 'Казна пуста: войска разбегаются' }); } if (pl.res.gold < -50) pl.res.gold = -50; } else pl.debt = 0;
    if (pl.res.food < 0) pl.res.food = 0;
    pl.store = Math.floor((D.ECON.store + g.lv * D.ECON.storeLv + g.house * D.ECON.storeHouse + g.grainStore * 300) * (1 + mod(pl, 'store')));
    for (const r of D.RES) if (r !== 'gold' && r !== 'know' && r !== 'faith' && pl.res[r] > pl.store) { const x = pl.res[r] - pl.store; pl.res[r] = pl.store; if (D.MARKET[r] && D.ECON.overflow) gain(o, 'gold', x * D.MARKET[r] * D.ECON.overflow, 'Излишки со склада'); }
    for (const r of D.RES) { const d = pl.res[r] - prev[o][r]; pl.rate[r] = (pl.rate[r] || 0) * .8 + d * .2; } pl.flow = F[o]; pl.pop = g.pop; pl.sol = g.eat;
    needs(st, pl, g);
  }
}

export function trainingRate(world,st,p,at) {
  const v = st.prov[p], pl = st.players[v.o];
  let sp = 0;
  for (const b of v.b) if (b.k === at && !b.off)
    sp += b.lv * (at === 'stable' ? siteK(world,v,p,b.s,at) : 1);
  return sp * (1 + mod(pl, 'train')) * (v.role === 'army' ? 1.3 : 1) * (st.opts.campaign === true ? .75 : 1);
}

function queue(world, st, p, v, pl, fight) {
  const j = v.q[0];
  if (j && !fight) { j.t--; if (j.t <= 0) { v.q.shift(); finish(world, st, p, v, pl, j); } }
  // обучение
  const t = v.tr && v.tr[0]; if (!t) return;
  const U = D.UNIT[t.u], sp = trainingRate(world,st,p,U.at);
  if (!sp) return;
  t.t += sp;
  while (t.n > 0 && t.t >= D.BLD[U.at].train) { t.t -= D.BLD[U.at].train; t.n--; join(st, v.o, p, t.u, 1); }
  if (t.n <= 0) v.tr.shift();
}
export function join(st, o, p, u, n) {
  let a = null; for (const x of st.armies) if (x.o === o && x.p === p && x.to < 0 && !x.path.length) { a = x; break; }
  if (!a) st.armies.push(a = newArmy(st, o, p, {}));
  if(st.players[o]?.frontier && !a.stance && !a.bt) a.stance='border';
  a.u[u] += n;
}
function finish(world, st, p, v, pl, j) {
  if(j.k==='fort') (v.forts??={})[j.b]=j.lv;
  else if (j.k === 'build') v.b.push({ k: j.b, s: j.s, lv: 1, w: 0, off: false, st: '' });
  else if (j.k === 'up') { const b = v.b.find(x => x.s === j.s); if (b) b.lv = j.lv; }
  else if (j.k === 'wall') { v.wall = j.lv; v.whp = D.WALL[j.lv].hp; } else if (j.k === 'road') v.road = 1; else if (j.k === 'lv') { v.lv = j.lv; }
  const n = j.k === 'fort' ? D.BLD[j.b].n : j.k === 'build' ? D.BLD[j.b].n : j.k === 'up' ? D.BLD[j.b].n + ' ' + j.lv + ' ур.' : j.k === 'wall' ? D.WALL[j.lv].n : j.k === 'road' ? 'Дорога' : D.SETTLE[j.lv].n;
  st.events.push({ e: 'built', p, pid: v.o, pr: 2, k: j.k, s: j.s, txt: 'Готово: ' + n });
}

/* ---- автозастройка по роли ---- */
export const PLAN = {
  food: ['farm', 'farm', 'mill', 'bakery', 'fish', 'hunt', 'granary', 'storehouse', 'market', 'farm', 'temple'], prod: ['lumber', 'quarry', 'goldmine', 'mine', 'farm', 'forge', 'lumber', 'mine', 'storehouse', 'market', 'forge', 'quarry'],
  sci: ['farm', 'academy', 'temple', 'manatower', 'academy', 'lumber', 'temple', 'academy', 'market', 'manatower'], army: ['farm', 'barracks', 'forge', 'lumber', 'stable', 'farm', 'workshop', 'mine', 'barracks', 'manatower'],
  bal: ['farm', 'lumber', 'quarry', 'goldmine', 'academy', 'mine', 'temple', 'forge', 'farm', 'market', 'storehouse', 'lumber', 'barracks', 'manatower'] };
/** Что бы построить дальше: {k:'build',b,s}|{k:'up',s}|{k:'lv'}|null — без проверки денег. */
export function nextStep(world, st, p) {
  const v = st.prov[p], pl = st.players[v.o], have = {}; for (const b of v.b) have[b.k] = (have[b.k] || 0) + 1;
  if (used(v) < plots(st, p)) { const seen = {}; for (const k of PLAN[v.role] || PLAN.bal) { seen[k] = (seen[k] || 0) + 1; if ((have[k] || 0) >= seen[k] || (D.BLD[k].era || 1) > pl.era) continue; const s = bestSite(world, v, p, k, st); if (s) return { k: 'build', b: k, s: s.s }; }
    const f = bestSite(world, v, p, 'farm') || bestSite(world, v, p, 'hunt'); if (f && !have.hunt) return { k: 'build', b: bestSite(world, v, p, 'farm') ? 'farm' : 'hunt', s: f.s }; }
  const S = D.SETTLE[v.lv + 1]; if (S && v.lv < maxLv(st, p) && S.era <= pl.era && v.pop >= popCap(st, p) * .75 && !campaignGate(st, pl, { t: 'lvup' })) return { k: 'lv' };
  let b = null; for (const x of v.b) if (x.lv < 3 && x.lv < pl.era && !x.off && D.BLD[x.k].out && (!b || x.lv < b.lv)) b = x; return b && v.pop > jobsTotal(v) ? { k: 'up', s: b.s } : null;
}
const jobsTotal = v => { let n = 0; for (const b of v.b) n += jobsOf(b.k, b.lv); return n; };
export function autoBuild(world, st, p) {
  const v = st.prov[p], pl = st.players[v.o], n = nextStep(world, st, p); if (!n) return false; let c, job;
  if (n.k === 'build') { c = bldCost(pl, n.b, 1); job = { k: 'build', b: n.b, s: n.s, t: bldTime(pl, n.b, 1) }; }
  else if (n.k === 'up') { const b = v.b.find(x => x.s === n.s); c = bldCost(pl, b.k, b.lv + 1); job = { k: 'up', b: b.k, s: b.s, lv: b.lv + 1, t: bldTime(pl, b.k, b.lv + 1) }; }
  else { const S = D.SETTLE[v.lv + 1]; c = mulCost(S.cost, costK(pl)); job = { k: 'lv', lv: v.lv + 1, t: Math.ceil(S.t / (1 + mod(pl, 'build'))) }; }
  for (const r of D.RES) if (c[r] && pl.res[r] < c[r] + 30) return false; // небольшой запас оставляем игроку
  pay(pl, c); job.T = job.t; job.c = c; v.q.push(job); return true;
}

/* ---- «что мешает»: причина + готовое решение ---- */
function needs(st, pl, g) {
  const a = [], r = pl.res, q = pl.rate;
  if (r.food < 40 && q.food < .3) a.push({ k: 'food', txt: r.food <= 0 ? 'Голод: жители умирают' : 'Еда кончается', why: 'Жителей и войск больше, чем кормят фермы. Поставь ферму, рыбаков или купи еду.', fix: 'farm', hot: true });
  if (r.gold < 20 && q.gold < 0) a.push({ k: 'gold', txt: 'Казна пустеет', why: 'Жалованье и содержание больше дохода. Продай излишки, подними налоги или построй рынок.', fix: 'econ', hot: true });
  if (g.forgeIron) a.push({ k: 'iron', txt: 'Кузницам нет железа', why: 'Оружие куётся из дерева и железа. Нужна шахта на холмах или жиле.', fix: 'mine' });
  else if (g.forgeWood) a.push({ k: 'wood', txt: 'Кузницам нет дерева', why: 'Оружие куётся из дерева и железа. Нужна лесопилка.', fix: 'lumber' });
  if (g.idleW >= 3) a.push({ k: 'pop', txt: `Нет рабочих: ${g.idleW} мест`, why: 'Зданий больше, чем жителей. Подожди роста, снизь налоги или улучшай поселения вместо новых построек.', fix: 'list' });
  else if (g.noWork > 12) a.push({ k: 'jobs', txt: `Без дела: ${g.noWork} жителей`, why: 'Рабочих мест меньше, чем людей. Построй или улучши здания.', fix: 'list' });
  for (const k of ['wood', 'stone', 'iron', 'food']) if (r[k] >= pl.store - 1) { a.push({ k, txt: `Склад полон: ${D.RN[k].toLowerCase()}`, why: 'Излишки пропадают. Построй склад, потрать на улучшения или продай на рынке.', fix: 'store' }); break; }
  pl.need = a.slice(0, 4);
}
