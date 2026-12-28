// Хозяйство ИИ: роли провинций, застройка, поселения, племена, науки, эпохи, налоги и рынок.
import * as D from '../sim/data.js';
import { T } from '../sim/worldgen.js';
import { nextStep } from '../sim/econ.js';
import { bestSite, bldCost, costK, mulCost, settleCost, techCost, plots, used, perfCost, war, fear, feastCost } from '../sim/rules.js';
import { bestCharter, KINDS, linkPlan, kindOf } from '../sim/realm.js';
import { crossingsAt, bridgeCost } from '../sim/river.js';
import { afford, known, sees } from './know.js';

/** Подходящая роль по местности (мир не меняется — считаем один раз). */
const ROLE = new WeakMap();
export function roleOf(w, st, p, pl) {
  if (pl.cap === p) return 'bal';
  let roles = ROLE.get(w);
  if (!roles) { roles = []; ROLE.set(w, roles); }
  let r = roles[p];
  if (!r) { const c = w.cnt[p], prod = c[T.FOREST] + 1.4 * (c[T.HILL] + c[T.MOUNT]), food = c[T.GRASS] + c[T.STEPPE] + .6 * c[T.SWAMP] + (w.hasRiver[p] ? 5 : 0) + (w.coast[p] ? 3 : 0);
    r = prod >= 15 && prod > food * .8 ? 'prod' : food >= 13 ? 'food' : p % 3 === 0 ? 'sci' : 'bal'; roles[p] = r; }
  return r;
}
// Порядок наук: хозяйство и знания раньше, войну — по мере нужды
const ORDER = ['writing', 'plow', 'axes', 'drill', 'masonry', 'spears', 'prayer', 'carts', 'scouts',
  'school', 'coin', 'picks', 'swords', 'shields', 'cellars', 'feasts', 'roads', 'pontoon',
  'smith', 'irrig', 'guilds', 'rams', 'arch', 'fort', 'stirrup', 'prophet', 'maps',
  'univ', 'banks', 'elite', 'mills', 'ballist', 'aqueduct', 'cult', 'bastion', 'logist',
  'runes', 'alchemy', 'ley', 'oracle', 'garden', 'golem', 'levit', 'wrath', 'ward'];
const WARFIRST = ['spears', 'drill', 'swords', 'shields', 'rams', 'stirrup', 'elite', 'ballist', 'runes', 'golem'];

/** Резерв на следующую эпоху: копим, когда наук хватает. */
export function eraReserve(pl) {
  const E = D.ERAS[pl.era + 1]; if (!E || pl.tech.length < E.need - 1) return null;
  const r = {}; for (const k of Object.keys(E.cost)) r[k] = Math.min(E.cost[k], pl.store * .9) * (pl.level ? 1 : .6); return r;
}

export function eco(c) {
  const { w, st, pid, pl, L } = c;
  if (L.lvl && pl.provs > 1) { const x = bestCharter(w, st, pid); if (x) c.cmd(x, mulCost(KINDS[x.k].cost, costK(pl))); }
  // Дороги: связываем со столицей по одной земле за раз, начиная с городов.
  if (L.lvl && pl.provs > 2 && pl.res.wood > 160 && pl.res.stone > 120) {
    let far = null; for (const p of c.mine) if (p !== pl.cap && !st.prov[p].road) { const x = linkPlan(w, st, pid, p, pl.cap); if (x?.need.length && x.need.length <= 4 && (!far || x.need.length < far.x.need.length || x.need.length === far.x.need.length && kindOf(st, p) === 'city' && kindOf(st, far.p) !== 'city')) far = { p, x }; }
    if (far) c.cmd({ t: 'link', p: far.p }, far.x.cost);
  }
  // налоги: золото — главная валюта, но настроение не роняем
  const mood = avgMood(c), gr = pl.rate.gold || 0;
  const tax = pl.res.gold < 150 && gr < .5 && mood > 45 ? 2 : pl.res.gold > 900 && gr > 1 || mood < 35 ? 0 : 1;
  if (tax !== pl.tax) c.cmd({ t: 'tax', v: tax });
  if (pl.ration !== undefined) {
    const eat = ((pl.pop || 0) + (pl.sol || 0)) * D.ECON.food;
    const ration = pl.res.food < 50 && pl.rate.food < 0 || pl.ration === 0 && pl.res.food < 135 ? 0
      : pl.res.food > pl.store * .45 && pl.rate.food > eat * (pl.ration === 2 ? -.06 : .48) ? 2 : 1;
    if (ration !== pl.ration) c.cmd({ t: 'ration', v: ration });
  }
  // ИИ набирает войска сам, автонабор — запасной у слабого уровня
  const dr = L.lvl === 0 ? 1 : 0; if (pl.draft !== dr) c.cmd({ t: 'draft', v: dr });
  c.rs = eraReserve(pl);
  era(c); tech(c); market(c);
  // роли
  for (const p of c.mine) { const r = roleOf(w, st, p, pl); if (st.prov[p].role !== r) { c.cmd({ t: 'role', p, role: r }); break; } }
  if(pl.embargo==null && c.rich && c.res.food>250 && c.enemies.length && st.time>480)
    c.cmd({t:'embargo',to:c.enemies[0]});
  const pioneers = L.lvl >= 2 || c.profile.build === 'stable' || (c.advance && c.distance > 0 && st.time > 240);
  if (pioneers && st.time > 90) expand(c);
  build(c);
  court(c);
  if (!pioneers) expand(c);
  bridges(c);
}

// Наведение переправ по боевым маршрутам и между растущими городами
// из излишков, не затрагивая резерв на эпоху.
function bridges(c) {
  const { w, st, pl, L, pid, m, res } = c;
  if (!L.lvl || st.time < 240 || st.time < m.nextBridge) return;
  m.nextBridge = st.time + 15;
  let best;
  for (const p of c.mine) for (const edge of crossingsAt(w, p)) {
    const to = edge.a === p ? edge.b : edge.a;
    if (!sees(st, pid, to)) continue;
    const v = st.prov[to], old = st.bridges?.[edge.key];
    const order = act => c.cmd({ t: 'bridge', p, to, act }, bridgeCost(edge, act));
    if (old && (old.status !== 'ruined' || old.t > 0) || c.threat.has(p) || st.prov[p].unrest) continue;
    const route = m.tgt?.p === to || st.armies.some(a => a.o === pid && a.p === p && a.to === to);
    const cities = v.o === pid && (v.lv + st.prov[p].lv >= 5 || v.road && st.prov[p].road);
    if (!route && (!cities || edge.ford)) continue;
    const act = old ? 'repair' : 'build', cost = bridgeCost(edge, act);
    if (res.wood < cost.wood + 150 || res.stone < cost.stone + 100 || !afford(res, cost, c.rs)) continue;
    const rank = edge.strength + (route ? 6 : 0) + (old ? 1 : 0);
    if (!best || rank > best.rank) best = { rank, issue: () => order(act) };
  }
  if (best?.issue()) m.nextBridge = st.time + 180;
}
const avgMood = c => { let s = 0; for (const p of c.mine) s += c.st.prov[p].mood; return c.mine.length ? s / c.mine.length : 60; };

function era(c) {
  const { pl } = c, E = D.ERAS[pl.era + 1]; if (!E || pl.tech.length < E.need) return;
  if (afford(c.res, E.cost)) { if (c.cmd({ t: 'era' }, E.cost)) c.rs = null; return; }
  // докупить недостающее камнем/деревом/едой на рынке, если золото есть
  for (const r of Object.keys(E.cost)) { const miss = E.cost[r] - c.res[r]; if (miss > 0 && D.MARKET[r] && miss <= 400 && c.res.gold > (E.cost.gold || 0) + miss * D.MARKET[r] * 1.6 + 100) { c.cmd({ t: 'buy', r, n: miss > 50 ? 200 : 50 }, { gold: Math.ceil(c.st.market[r] * (miss > 50 ? 200 : 50)) }); return; } }
}
function tech(c) {
  const { st, pl, L, pid } = c, E = D.ERAS[pl.era + 1];
  // хватает наук на эпоху: копим знания, если ещё не накоплено
  const atWar = st.players.some(o => o.id !== pid && o.alive && war(st, pid, o.id));
  const order = c.profile.tech.concat(atWar && L.lvl > 0 ? WARFIRST : [], ORDER);
  let left = c.res.know - (E && pl.tech.length >= E.need ? E.cost.know || 0 : 0);
  for (let n = 0; n < 2; n++) {
    let pick = null; for (const id of order) { const t = D.TB[id]; if (t.era > pl.era || pl.tech.includes(id) || c.got.has(id) || t.req.some(x => !pl.tech.includes(x))) continue; pick = t; break; }
    if (!pick) { perf(c, left); return; }
    const cost = techCost(st, pl, pick); if (left < cost) return;
    if (!c.cmd({ t: 'tech', id: pick.id }, { know: cost })) return; c.got.add(pick.id); left -= cost;
  }
}
function perf(c, left) {
  const { pl, pid } = c; if (pl.era < D.PERFK.era) return; const ks = ['eco', 'war', 'sci', 'bld', 'fai'], k = ks[(c.st.tick / 50 | 0) % ks.length]; const x = perfCost(pl, k);
  if (left >= x.know && afford(c.res, x, c.rs)) c.cmd({ t: 'perf', k }, x);
}
function market(c) {
  const { st, pl, L } = c, r = c.res;
  for (const k of ['wood', 'stone', 'food', 'iron']) if (r[k] > pl.store * .82 && r[k] > 300) {
    const n = r[k] > pl.store * .92 ? 200 : 50;
    if (r[k] - n >= (c.rs?.[k] || 0)) { c.cmd({ t: 'sell', r: k, n }, { [k]: n }); break; }
  }
  if (r.food < 40 && (pl.rate.food || 0) < .2 && r.gold > 60) { const n = r.gold > 200 ? 200 : 50; if (r.gold > st.market.food * n + 10) { c.cmd({ t: 'buy', r: 'food', n }, { gold: Math.ceil(st.market.food * n) }); return; } }
  // Нет месторождений поблизости? Не ждём, пока в казне накопится целое состояние.
  for (const k of ['wood', 'stone', 'iron', 'weap']) {
    const min = { wood: 70, stone: 60, iron: 10, weap: 5 }[k];
    if (r[k] >= min || pl.rate[k] > .1 || st.time < (k === 'iron' || k === 'weap' ? 160 : 35)) continue;
    const n = min >= 50 ? 50 : 10, gold = Math.ceil(st.market[k] * n);
    if (r.gold > gold + 45 && c.cmd({ t: 'buy', r: k, n }, { gold })) return;
  }
  const free = r.gold - (c.rs?.gold || 0);
  if (free > [2500, 900, 600, 500][L.lvl] && (pl.rate.gold || 0) > 0 && st.market.know < D.MARKET.know * (c.rich ? 2.5 : 1.6)) { c.cmd({ t: 'buy', r: 'know', n: free > 3000 ? 200 : 50 }, { gold: Math.ceil(st.market.know * (free > 3000 ? 200 : 50)) }); return; }
  if (free > [1500, 600, 400, 350][L.lvl]) for (const k of ['stone', 'wood', 'iron']) if (r[k] < Math.min(pl.store * .3, 600 * pl.era) && st.market[k] < D.MARKET[k] * 2) { const n = free > 1500 ? 200 : 50; c.cmd({ t: 'buy', r: k, n }, { gold: Math.ceil(st.market[k] * n) }); return; }
  if (r.gold < 30 && (pl.rate.gold || 0) < 0) for (const k of ['wood', 'stone', 'food', 'iron', 'weap']) if (r[k] > 120) { c.cmd({ t: 'sell', r: k, n: 50 }); return; }
}

/** Что срочно нужно королевству — особое здание вместо обычного плана. */
function urgent(c) {
  const { st, pl } = c, r = c.res, have = {}; let pop = 0;
  for (const p of c.mine) { const v = st.prov[p]; pop += v.pop; for (const b of v.b) have[b.k] = (have[b.k] || 0) + 1; for (const j of v.q) if (j.k === 'build') have[j.b] = (have[j.b] || 0) + 1; }
  const want = [], fr = pl.rate.food || 0, eat = (pop + (pl.sol || 0)) * D.ECON.food;
  if (pl.stage === 0 && !have.farm && !have.fish && !have.hunt) want.push('farm', 'fish', 'hunt');
  if ((have.lumber || 0) < 1 + (c.mine.length > 3) + (c.mine.length >> 3)) want.push('lumber');
  if (fr < .4 + pop * .01 && r.food < Math.min(pl.store * .6, 300 + eat * 45)) {
    if (have.mill && r.flour > 10 && (!have.bakery || r.flour > 160)) want.push('bakery');
    want.push('farm', 'fish', 'hunt');
  }
  if (!have[c.profile.build] && st.time > 48 && (c.profile.build !== 'mill' || have.farm)) want.push(c.profile.build);
  if (!have.quarry && st.time > 45) want.push('quarry');
  if ((have.barracks || 0) < 1 + (c.mine.length >> 3) && st.time > 60) want.push('barracks');
  if ((have.academy || 0) < Math.min(3, 1 + (c.mine.length >> 2)) && st.time > 90) want.push('academy');
  if (have.farm && r.grain > 25 && (have.mill || 0) < Math.min(1 + (c.mine.length >> 3), Math.ceil(have.farm / 3))) want.push('mill');
  if (have.mill && r.flour > 5 && (have.bakery || 0) < have.mill) want.push('bakery');
  if (have.bakery && r.grain > 100 && (have.inn || 0) < 1 + (c.mine.length >> 4)) want.push('inn');
  if (!have.mine && st.time > 150) want.push('mine');
  if (have.mine && (have.forge || 0) < Math.ceil(have.mine / 2) && st.time > 180) want.push('forge');
  if (!have.temple && st.time > 240) want.push('temple');
  if (pl.era >= 2 && !have.stable && st.time > 400) want.push('stable');
  if (pl.era >= 2 && !have.workshop && (c.needSiege || c.enemies.length || c.profile.build === 'quarry')) want.push('workshop');
  if (pl.era >= 2 && (have.market || 0) < 1 + (c.mine.length >> 3)) want.push('market');
  if (pl.era >= 4 && !have.manatower) want.push('manatower');
  for (const k of ['wood', 'stone', 'iron', 'food']) if (r[k] > pl.store * .75 && (have.storehouse || 0) < 1 + (c.mine.length >> 2)) { want.push('storehouse'); break; }
  return [...new Set(want)];
}

// Сначала прикрываем столицу, затем фронт. Рвы без стены не строим.
function fortify(c, order, done) {
  const { st, w, pl, profile } = c;
  if (st.time < (profile.build === 'quarry' ? 100 : 180)) return false;
  for (const p of order) {
    const v = st.prov[p], home = p === pl.cap;
    if (v.q.length || v.unrest || done.has(p)) continue;
    if (!home && p !== c.front && !(c.border.has(p) && (profile.build === 'quarry' || c.threat.has(p)))) continue;
    const wall = D.WALL[v.wall + 1];
    if (wall && wall.era <= pl.era && (home || !v.wall || profile.build === 'quarry')) {
      const cost = mulCost(wall.cost, costK(pl));
      if (afford(c.res, cost, c.rs) && c.cmd({ t: 'wall', p }, cost)) { done.add(p); return true; }
    }
    if(v.wall) for(const k of ['stakes','moat']) {
      const cost=bldCost(pl,k,1);
      if(!v.forts?.[k] && afford(c.res,cost,c.rs) && c.cmd({t:'fort',p,k},cost)) { done.add(p); return true; }
    }
    if (used(v) >= plots(st, p)) continue;
    // по характеру: колья у воинов и зодчих, псарня у охотничьих дворов, баллисты у крепостных
    const extra = { quarry: ['ballista'], barracks: [], stable: ['kennel'], mill: ['kennel'], academy: ['ballista'] }[profile.build] || [];
    for (const k of v.wall ? ['watchtower', 'granary', ...extra] : extra.filter(k => k !== 'ballista')) {
      if (!D.BLD[k] || (D.BLD[k].era || 1) > pl.era || v.b.some(b => b.k === k) || v.q.some(j => j.b === k)) continue;
      const site = bestSite(w, v, p, k, st), cost = bldCost(pl, k, 1);
      if (site && afford(c.res, cost, c.rs) && c.cmd({ t: 'build', k, p, s: site.s }, cost)) { done.add(p); return true; }
    }
  }
  return false;
}

function build(c) {
  const { w, st, pl, L } = c; let n = L.builds; const want = urgent(c), rs = c.rs;
  // столица и земли с пустыми участками — первыми; очередь держим короткой
  const order = c.mine.slice().sort((a, b) => (b === pl.cap) - (a === pl.cap) || st.prov[a].q.length - st.prov[b].q.length || a - b);
  const done = new Set();
  if (c.res.food > 100 && fortify(c, order, done)) n--;
  for (const k of want) { if (n <= 0) break; if (!D.BLD[k] || (D.BLD[k].era || 1) > pl.era) continue;
    let best = null; for (const p of order) { const v = st.prov[p]; if (v.q.length >= L.qmax || v.unrest || used(v) >= plots(st, p) || done.has(p) || (k === 'inn' || k === 'storehouse') && v.b.some(b => b.k === k)) continue; const s = bestSite(w, v, p, k, st); if (s && (!best || s.m > best.m + .05 * (p === pl.cap))) best = { p, s: s.s, m: s.m }; }
    if (!best) continue; const cost = bldCost(pl, k, 1);
    if (afford(c.res, cost, k === 'farm' || k === 'fish' || k === 'hunt' || k === 'lumber' ? null : rs) && c.cmd({ t: 'build', p: best.p, s: best.s, k }, cost)) { done.add(best.p); n--; }
  }
  for (const p of order) {
    if (n <= 0) return; const v = st.prov[p]; if (done.has(p) || v.q.length >= L.qmax || v.unrest) continue;
    const x = nextStep(w, st, p); if (!x) {
      const firstWall = mulCost(D.WALL[1].cost, costK(pl));
      if (!v.wall && c.border.has(p) && c.threat.size && afford(c.res, firstWall, rs)) { if (c.cmd({ t: 'wall', p }, firstWall)) n--; }
      else if (!v.road && L.lvl >= 2 && afford(c.res, D.ROAD.cost, rs) && c.cmd({ t: 'road', p }, D.ROAD.cost)) n--;
      continue;
    }
    if (x.k === 'build' && v.q.some(j => j.b === x.b)) continue;
    let cmd, cost;
    if (x.k === 'build') { cmd = { t: 'build', p, s: x.s, k: x.b }; cost = bldCost(pl, x.b, 1); }
    else if (x.k === 'up') { const b = v.b.find(y => y.s === x.s); cmd = { t: 'upg', p, s: x.s }; cost = bldCost(pl, b.k, b.lv + 1); }
    else { cmd = { t: 'lvup', p }; cost = mulCost(D.SETTLE[v.lv + 1].cost, costK(pl)); }
    if (afford(c.res, cost, x.k === 'lv' ? null : rs) && c.cmd(cmd, cost)) { done.add(p); n--; }
  }
}

/** Сады, колодки и пиры: характер двора решает, держать народ страхом или любовью. */
function court(c) {
  const { w, st, pl, profile, L } = c; if (st.time < 300 || pl.stage === 0) return;
  let low = -1;
  for (const p of c.mine) {
    const v = st.prov[p]; if (v.pop < 15 || v.unrest) continue;
    if (low < 0 || v.mood < st.prov[low].mood) low = p;
    if (v.q.length >= L.qmax || used(v) >= plots(st, p) - 1) continue;
    const f = fear(v), lean = profile.fear || 0;
    const k = v.mood < 40 && f > -4 ? 'garden' : lean > 0 && v.mood > 62 && f < 3 ? 'stocks' : lean < 0 && v.mood < 72 && f > -3 ? 'garden' : !lean && v.mood > 82 && f < 2 ? 'stocks' : null;
    if (!k) continue;
    const site = bestSite(w, v, p, k, st), cost = bldCost(pl, k, 1);
    if (site && afford(c.res, cost, c.rs) && c.cmd({ t: 'build', p, s: site.s, k }, cost)) break;
  }
  // пир там, где народ недоволен; богатый двор пирует и для роста
  if (low < 0) return; const v = st.prov[low]; if (v.feast > 0) return;
  const x = feastCost(st, low), mood = 34 + 22 * (profile.feast || 0) + (c.rich ? 15 : 0) + (c.res.food > pl.store * .6 ? 25 : 0);
  if (v.mood < mood && c.res.gold - (c.rs?.gold || 0) > x.gold * 3 + 120 && c.res.food > x.food + 200) c.cmd({ t: 'feast', p: low }, x);
}

/** Новые хутора, обращение племён. */
function expand(c) {
  const { w, st, pl, pid, L } = c; let claims = 0; for (const p of c.near) if (st.prov[p].claim && st.prov[p].claim.o === pid) claims++;
  if (claims < L.claims) {
    let best = -1, bs = -1e9; for (const p of c.near) { const v = st.prov[p]; if (v.o >= 0 || v.claim || v.gar >= 1 || v.kind === 'tribe' || v.kind === 'lair' || !w.land[p] || !known(st, pid, p)) continue;
      if (sees(st, pid, p) && st.armies.some(a => a.p === p && a.o !== pid && war(st, a.o, pid))) continue;
      const k = w.cnt[p], quality = k[T.GRASS] + k[T.STEPPE] + k[T.FOREST] + 1.5 * k[T.HILL] + (w.hasRiver[p] ? 6 : 0) + (v.kind === 'ruin' ? 10 : 0) - 2 * (k[0] + k[1]) - k[T.MOUNT] - k[T.SNOW] - k[T.DESERT];
      // Допускаем бедный перевал на пути в центр, не бросая развитие тыла.
      const progress = c.advance && c.distance > 0 && c.inland[p] < c.distance;
      // Если прямой путь перекрыт, продвинуться вдоль горного хребта
      // к свободному проходу. Не подглядываем под туман войны.
      const bypass = L.lvl > 0 && c.advance && c.inland[p] === c.distance &&
        w.nb[p].some(q => c.inland[q] < c.distance && (!known(st, pid, q) ||
          st.prov[q].o < 0 && !st.prov[q].claim && st.prov[q].gar < 1));
      const s = quality + (progress ? 120 : bypass ? 60 : 0);
      if ((progress || bypass || quality > 4) && s > bs) { bs = s; best = p; } }
    const cost = settleCost(pl);
    if (best >= 0 && bs > 4 && afford(c.res, cost, c.rs) && c.res.food > 80 && c.res.wood > cost.wood + 30) c.cmd({ t: 'settle', p: best }, cost);
  }
  // обратить племя верой — дешевле войны
  const tribes = c.near.filter(p => st.prov[p].kind === 'tribe' && st.prov[p].o < 0 && known(st, pid, p));
  if (c.advance) tribes.sort((a, b) => c.inland[a] - c.inland[b]);
  for (const p of tribes) { const v = st.prov[p]; const x = { faith: Math.ceil(30 + v.gar * 5 + pl.provs * 2) };
    if (c.res.faith - (L.lvl ? 30 : 60) >= x.faith && c.cmd({ t: 'convert', p }, x)) return; }
}
