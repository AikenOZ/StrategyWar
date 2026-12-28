// Война ИИ: оборона, сбор войск, наступление, отступление, осада, набор, силы богов, «Полководец».
import * as D from '../sim/data.js';
import { war, ally, count, militia, isCap, powerCost, wallK, mercCost } from '../sim/rules.js';
import { side } from '../sim/war.js';
import { musterMax } from '../sim/home.js';
import { CONVOY, DEFENCE, hungerIn } from '../sim/siege.js';
import { bridgeCost, crossing, crossingAttack } from '../sim/river.js';
import { bfs, foes, defEst, armyMight, known, sees, dominant } from './know.js';

export const dest = a => a.path.length ? a.path[a.path.length - 1] : a.to >= 0 ? a.to : a.p;
const COUNTER = { mob: 'sword', hunter: 'horse', spear: 'sword', sword: 'bow', bow: 'horse', horse: 'spear', siege: 'horse', mage: 'horse' };
const SAFE = { mob: 'spear', hunter: 'spear', spear: 'spear', sword: 'bow', bow: 'horse', horse: 'spear', siege: 'sword', mage: 'sword' };

/** Отступить из проигранного боя в соседнюю свою землю. */
function retreats(c, my) {
  const { w, st, pid, L } = c;
  for (const a of my) { if (!a.bt) continue; const b = st.battles.find(x => x.id === a.bt); if (!b) continue;
    const att = side(st, b, pid) === 0, us = att ? b.na : b.nd, them = att ? b.nd : b.na, ps = att ? b.sa : b.sd, pt = att ? b.sd : b.sa;
    if (b.phase === 'siege' && att && a.mor >= .4 && us >= them) continue;
    if (!(b.t > 3 && (pt > ps * 1.8 && us < them * .8 || a.mor < .3 && pt > ps) && rand(c) < L.react)) continue;
    if (!att && isCap(st, b.p) && st.prov[b.p].o === pid) continue; // столицу держим до конца
    let to = -1; for (const o of w.nb[b.p]) { const v = st.prov[o]; if (v.o >= 0 && ally(st, pid, v.o) && (to < 0 || c.dHome[o] < c.dHome[to] || o === st.players[pid].cap)) to = o; }
    if (to >= 0) c.cmd({ t: 'move', a: a.id, p: to });
  }
}
const rand = c => { c.m.r = (Math.imul(c.m.r ^ (c.m.r >>> 15), 2246822519) + 0x6d2b79f5) >>> 0; return c.m.r / 4294967296; };

/** Угрозы: видимые враги у наших земель. */
export function threats(c) {
  const { w, st, pid, pl } = c, out = new Map();
  for (const f of foes(st, pid)) { const at = f.to >= 0 ? f.to : f.p; if (c.dHome[at] > 1) continue; const mt = armyMight(st, f);
    let p = st.prov[at].o === pid ? at : -1; if (p < 0) for (const o of w.nb[at]) if (st.prov[o].o === pid && (p < 0 || o === pl.cap || st.prov[o].pop > st.prov[p].pop && p !== pl.cap)) p = o;
    if (p >= 0) out.set(p, (out.get(p) || 0) + mt); }
  return out;
}

// Проверка на каждом военном совете. Ожидание хозяйственной очереди
// могло занимать до трёх минут, когда противник уже на мосту.
function defendBridges(c) {
  const { w, st, pid, L } = c;
  if (L.lvl < 2 || !st.bridges) return;
  for (const a of st.armies) {
    const p = a.to, to = a.p;
    if (p < 0 || st.prov[p].o !== pid || a.o < 0 || !war(st, pid, a.o) || !sees(st, pid, to)) continue;
    const edge = crossing(w, p, to);
    if (!edge || st.bridges[edge.key]?.status !== 'ready') continue;
    if (st.armies.some(b => b.o >= 0 && ally(st, pid, b.o) &&
      (b.p === p && b.to === to || b.p === to && b.to === p))) continue;
    if (c.cmd({ t: 'bridge', p, to, act: 'burn' }, bridgeCost(edge, 'burn'))) return;
  }
}

import { fare, carriers, vessels } from '../sim/sea.js';
export function mil(c) {
  const { w, st, pid, pl, L, m } = c, my = st.armies.filter(a => a.o === pid && count(a.u) >= .5)
    .sort((a, b) => count(b.u) - count(a.u) || a.id - b.id);
  defendBridges(c);
  siegeOrders(c, my);
  retreats(c, my);
  if (w.islands && c.enemies.length && !my.some(a=>a.sea)) {
    const a=my.find(a=>!a.bt && a.to<0 && !a.path.length && count(a.u)>=16 && w.ports[a.p].length && st.prov[a.p].o===pid);
    if(a) {
      const targets=c.enemies.map(id=>st.players[id].cap).filter(p=>w.comp[p]!==w.comp[a.p] && w.ports[p].length);
      const dist=p=>Math.hypot(w.prov[p].x-w.prov[a.p].x,w.prov[p].z-w.prov[a.p].z);
      targets.sort((p,q)=>dist(p)-dist(q));
      const own=carriers(w,st,a).length>=vessels(a);
      if(targets.length && c.cmd({t:'sail',a:a.id,p:targets[0],own},own?{}:fare(a))) return;
    }
  }
  const busy = new Set(); for (const a of my) if (a.bt || a.to >= 0 && a.mode === 'move' && !a.path.length && st.battles.some(b => b.p === a.to)) busy.add(a.id);
  // Сводим разрозненные отряды после боя. Ждём всю группу новобранцев.
  const rally = new Map();
  for (const a of my) {
    if (busy.has(a.id) || a.to >= 0 || a.path.length) continue;
    const first = rally.get(a.p);
    if (first && c.cmd({ t: 'merge', a: first.id, b: a.id })) busy.add(a.id);
    else rally.set(a.p, a);
    if (count(a.u) < 6 && st.prov[a.p].tr?.length) busy.add(a.id);
  }
  c.needSiege = false;
  pickTarget(c);
  // Не срываем сбор войск при каждом набеге на дальний хутор. Столицу
  // по-прежнему защищаем любой ценой.
  const T = m.tgt;
  const committed = a => T && (dest(a) === T.p || dest(a) === T.stage);
  // 1. оборона: самые опасные угрозы первыми
  const th = [...c.threat.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  for (const [p, mt] of th) {
    let have = militia(st, p) * 4.5 * Math.sqrt(wallK(pl, st.prov[p]));
    for (const a of my) if (dest(a) === p && have < mt * 1.2) { have += armyMight(st, a); busy.add(a.id); }
    if (have >= mt * 1.2) continue; const d = bfs(w, [p], 4);
    for (const a of my.filter(a => !busy.has(a.id) && !a.bt && d[a.p] <= 3 && (p === pl.cap || !committed(a) && (d[a.p] < 2 || armyMight(st, a) < mt * 4))).sort((x, y) => d[x.p] - d[y.p] || x.id - y.id)) {
      if (have >= mt * 1.2) break; if (c.cmd({ t: 'move', a: a.id, p })) { busy.add(a.id); have += armyMight(st, a); } }
  }
  homeGuard(c, my);
  // 2. цель наступления
  if (m.hold > st.time) for (const a of my) if (dest(a) === m.holdP) busy.add(a.id);
  const field = my.filter(a => !busy.has(a.id) && !a.bt && !levy(a));
  if (T) attack(c, field, T); else home(c, field);
  gather(c, my, busy);
  recruit(c, my); hire(c, my); powers(c, my);
}

/** Гарнизон умеет обороняться и без полевой армии. */
function siegeOrders(c, my) {
  const { st, pid, L } = c;
  if (!L.lvl) return;
  for (const b of st.battles) {
    if (b.phase !== 'siege') continue;
    const p = b.p, v = st.prov[p], order = (k, cost) => c.cmd({ t: 'siege', p, k }, cost);
    if (ally(st, pid, v.o) && hungerIn(b) < 40 && !b.convoy && c.res.food > 200)
      c.cmd({ t:'convoy', p }, CONVOY.cost);
    if (v.o === pid) {
      if (v.whp < D.WALL[v.wall].hp * .68 && order('repair', DEFENCE.repair.cost)) continue;
      if (b.na >= 7) order('oil', DEFENCE.oil.cost);
      // вылазка против дальних машин, пока гарнизон силён
      if (DEFENCE.sortie && (b.eng?.treb || b.eng?.catapult || b.eng?.tower) && b.mil >= 8) order('sortie', DEFENCE.sortie.cost);
    } else if (b.aid === pid) {
      let engines = 0; for (const k in b.eng || {}) engines += b.eng[k];
      const storm = engines >= 2 && (b.na > b.nd * 1.45 || v.whp < D.WALL[v.wall].hp * .3);
      const tactic = storm ? 'storm' : engines ? 'normal' : 'blockade';
      if (tactic !== b.tactic) order(tactic);
      // требушет: падалью против сильного гарнизона, по городу против слабого, иначе по стене
      if (b.eng?.treb) { const aim = b.nd > b.na * .6 && c.res.food > 300 ? 'plague' : b.nd > b.na * .25 && v.lv >= 3 ? 'town' : 'wall';
        if ((b.aim || 'wall') !== aim) c.cmd({ t: 'aim', p, v: aim }); }
    }
  }
}

function pickTarget(c) {
  const { w, st, pid, pl, L, m } = c;
  if (m.tgt) {
    const v = st.prov[m.tgt.p], atFront = c.enemies.some(id => c.nearFoe.has(id));
    const ok = v.o < 0 ? !atFront && (v.kind || v.gar >= 1) : war(st, pid, v.o);
    if (ok && st.time < m.tgt.until) return;
    m.tgt = null;
  }
  let tot = 0; for (const a of st.armies) if (a.o === pid) tot += armyMight(st, a);
  const leader = c.leader;
  let best = null, bs = 0; const early = st.time < [200, 150, 120, 85][L.lvl];
  // Перевес над врагом: сильный добивает слабого и идёт на его столицу.
  const edge = o => Math.min(3, (pl.power || 1) / Math.max(1, st.players[o].power || 1));
  for (let p = 0; p < w.nP; p++) { const dh = c.dHome[p], v = st.prov[p], cap = v.o >= 0 && isCap(st, p), hunt = cap && L.lvl > 0 && war(st, pid, v.o) && edge(v.o) > 1.4;
    if (dh < 1 || dh > (hunt ? L.reach + 3 : L.reach) || !known(st, pid, p)) continue; if (early && v.kind !== 'ruin') continue;
    let val = 0; if (v.o >= 0) { if (!war(st, pid, v.o)) continue; const e = edge(v.o); val = (5 + v.lv + (cap ? 4 + c.profile.aggression * 6 : 0) + (v.o === leader ? 2 : 0)) * (e > 1.2 ? e : 1) + (hunt ? 12 * (e - 1) : 0); }
    else if (v.kind === 'tribe') val = 4; else if (v.kind === 'lair') val = st.time > 240 ? 2.5 : 0; else if (v.kind === 'ruin' && v.gar < 1) val = st.time < 600 ? 3 : 0; else if (v.kind === 'shrine' && v.gar >= 1) val = st.time > 300 ? 5 : 0;
    if (!val) continue; if (v.kind === 'shrine') val += 3 + (c.profile.build === 'academy' ? 8 : 0);
    const def = v.kind === 'ruin' && v.o < 0 ? 0 : defEst(st, pid, p); if (def * L.K > tot * 1.15 && def > 0) continue;
    // Война важнее руин. В мирное время открываем путь поселениям,
    // когда к центру не пропускают племя или логово.
    const forward = c.advance && c.inland[p] < c.distance && v.kind !== 'ruin';
    const priority = v.o >= 0 ? 20 : forward ? 8 + c.distance - c.inland[p] : 0;
    const s = priority + val * 30 / (def + 20) / (1 + (v.wall ? 1 : .5) * dh); // дальние осады гибнут от голода
    if (s > bs) { bs = s; best = { p, def, until: st.time + (v.o >= 0 ? 180 : 90) }; } }
  m.tgt = best;
}

function attack(c, field, T) {
  const { w, st, pid, pl, L } = c, v = st.prov[T.p];
  // На огромной карте даже ближайший резерв может быть в 15–20 переходах.
  // Считаем один раз на цель, чтобы отличать его от армии на другом краю.
  const dT = T.distance ??= bfs(w, [T.p]);
  const def = v.o < 0 && v.kind === 'ruin' ? 0 : defEst(st, pid, T.p);
  if (!def) { let a = null; for (const x of field) if (!a || dT[x.p] < dT[a.p]) a = x; if (a && dest(a) !== T.p) c.cmd({ t: 'move', a: a.id, p: T.p, mode: 'attack' }); return; }
  // точка сбора: своя провинция ближе всего к цели
  // Опытный полководец предпочитает подойти к крепости по суше
  // или по готовому мосту. В паводок брод может потерять преимущество.
  let stage = -1, approach = 1;
  for (const p of c.mine) {
    const k = L.lvl >= 2 && dT[p] === 1 ? crossingAttack(w, st, p, T.p, pl.tech.includes('pontoon')) : 1;
    if (stage < 0 || dT[p] < dT[stage] || dT[p] === dT[stage] && (k > approach || k === approach && p === pl.cap)) {
      stage = p;
      approach = k;
    }
  }
  if (stage < 0) return;
  T.stage = stage;
  const walls = known(st,pid,T.p) && v.wall > 0 && v.whp > 0; c.needSiege = walls && pl.era >= 2;
  // Не разворачиваем передовой отряд во время марша. Следующие волны
  // подкрепляют уже начатый бой, а не ждут нового полного сбора.
  field = field.filter(a => dest(a) !== T.p);
  const fighting = st.battles.some(b => b.p === T.p && b.aid === pid);
  if (fighting) {
    for (const a of field) if (dT[a.p] <= 3) c.cmd({ t: 'move', a: a.id, p: T.p, mode: 'attack' });
    return;
  }
  let here = 0, all = 0, siege = 0; for (const a of field) { const mt = armyMight(st, a); all += mt; if (a.p === stage && a.to < 0) { here += mt; siege += a.u.siege; } }
  const need = def * L.K * (walls ? (siege >= 4 ? 1 : v.wall >= 2 ? 2.2 : 1.4) : 1) / Math.sqrt(approach);
  if (L.lvl === 0) { // слабый ИИ бьёт по частям
    for (const a of field) if (armyMight(st, a) > def * .8 && dT[a.p] <= 2 && c.cmd({ t: 'move', a: a.id, p: T.p, mode: 'attack' })) return;
  }
  if (here >= need) { for (const a of field) if (a.p === stage && a.to < 0) c.cmd({ t: 'move', a: a.id, p: T.p, mode: 'attack' }); return; }
  if (all < need * .9 && c.m.tgt && !st.armies.some(a => a.o === pid && dest(a) === T.p)) c.m.tgt.until = Math.min(c.m.tgt.until, st.time + 30);
  // Одного походного корпуса достаточно. Остальные части продолжают
  // прикрывать города, а не маршируют через весь континент за каждым племенем.
  let marching = here, closest = Infinity;
  for (const a of st.armies) if (a.o === pid && (dest(a) === T.p || dest(a) === stage && a.to >= 0)) {
    marching += armyMight(st, a);
    closest = Math.min(closest, dT[a.p]);
  }
  // Сначала проверяем, нет ли рядом уже готовой к походу армии.
  const ready = field.filter(a => armyMight(st, a) >= need);
  const column = ready.length ? ready : field;
  column.sort((a, b) => dT[a.p] - dT[b.p]);
  for (const a of column) {
    if (marching >= need * 1.5 && (!ready.length || dT[a.p] + 3 >= closest)) break;
    if (dest(a) === stage || a.p === stage && a.to < 0) continue;
    // Сильная группа не делает крюк к точке сбора.
    const direct = ready.length > 0 && (L.lvl < 2 || dT[a.p] !== 1 ||
      crossingAttack(w, st, a.p, T.p, pl.tech.includes('pontoon')) >= approach);
    if (c.cmd({ t: 'move', a: a.id, p: direct ? T.p : stage })) {
      marching += armyMight(st, a);
      closest = Math.min(closest, dT[a.p]);
    }
  }
}
/** Ранняя оборона: набат и ополчение при угрозе, роспуск, когда враг ушёл. */
function homeGuard(c, my) {
  const { st, pid, pl } = c;
  for (const [p, mt] of c.threat) {
    const v = st.prov[p]; if (v.o !== pid || v.unrest) continue;
    let have = militia(st, p) * 4.5 * Math.sqrt(wallK(pl, v)); for (const a of my) if (a.p === p && a.to < 0) have += armyMight(st, a);
    if (have >= mt * 1.1) continue;
    if (!(v.alarm > 0) && !(v.alarmCd > st.time) && (st.time < 1500 || p === pl.cap)) c.cmd({ t: 'alarm', p });
    const n = Math.min(musterMax(st, p), Math.ceil((mt * 1.2 - have) / 2.7), Math.floor(c.res.wood));
    if (n >= 3 && c.cmd({ t: 'muster', p, n }, { wood: n })) return;
  }
  for (const a of my) if ((a.u.mob || 0) + (a.u.hunter || 0) >= .5 && !a.bt && a.to < 0 && !a.path.length && st.prov[a.p].o === pid && !c.threat.has(a.p) && !c.w.nb[a.p].some(q => c.threat.has(q))) { c.cmd({ t: 'dismiss', a: a.id }); return; }
}

const levy = a => (a.u.mob || 0) + (a.u.hunter || 0) > count(a.u) * .5;
const crews = my => { let n = 0; for (const a of my) n += a.u.siege; return n; };

/** Мелкие отряды без дела идут к ближайшей крупной колонне и сливаются с ней. */
function gather(c, my, busy) {
  const { w, st, pid } = c;
  const idle = my.filter(a => !busy.has(a.id) && !a.bt && !levy(a) && a.to < 0 && !a.path.length && st.prov[a.p].o === pid);
  let big = 0; for (const a of my) big = Math.max(big, count(a.u));
  const small = Math.max(10, big * .15);
  const hubs = my.filter(a => !a.bt && count(a.u) >= small && st.prov[dest(a)].o === pid).map(a => dest(a));
  if (!hubs.length) return;
  const d = bfs(w, hubs, 4);
  for (const a of idle) {
    if (count(a.u) >= small || d[a.p] === 0 || d[a.p] > 4 || c.threat.has(a.p) || st.prov[a.p].tr?.length && count(a.u) < 6) continue;
    const da = bfs(w, [a.p], 4); let to = -1; for (const h of hubs) if (to < 0 || da[h] < da[to] || da[h] === da[to] && h < to) to = h;
    if (to >= 0) c.cmd({ t: 'move', a: a.id, p: to });
  }
}

/** Наёмники: двор тратит лишнее золото на готовый отряд, когда идёт война. */
function hire(c, my) {
  const { st, pid, pl, L, profile, m } = c; if (!L.lvl || (pl.cd.merc || 0) > st.time || pl.stage === 0) return;
  const war_ = c.enemies.length > 0 || c.threat.size > 0; if (!war_ && !c.rich) return;
  if (!c.rich && rand(c) > (profile.merc ?? .5)) return;
  let k = profile.mercKind || 'militia';
  if (c.needSiege && crews(my) < 4) k = 'sappers';
  else if (c.threat.size && !c.enemies.length) k = 'archers';
  if (!D.MERCS[k] || D.MERCS[k].era > pl.era) k = 'militia';
  const x = mercCost(st, pid, k); if (!x) return;
  const keep = (c.rs?.gold || 0) + (c.rich ? 0 : 300 + 200 * (1 - (profile.merc ?? .5)));
  if (c.res.gold - keep < x.gold) return;
  // место: казарма ближе к цели или угрозе, иначе столица
  const goal = m.tgt ? (m.tgt.stage ?? m.tgt.p) : c.front >= 0 ? c.front : pl.cap, d = bfs(c.w, [goal], 12);
  let p = pl.cap; for (const q of c.mine) { const v = st.prov[q]; if (v.unrest || st.battles.some(b => b.p === q) || !v.b.some(b => b.k === 'barracks' && !b.off)) continue; if (d[q] < d[p]) p = q; }
  c.cmd({ t: 'merc', p, k }, x);
}

/** Без цели: войска стягиваются к опасной границе или к столице. */
function home(c, field) {
  const { st, pl } = c; let p = pl.cap; if (c.front >= 0) p = c.front;
  for (const a of field) if (st.prov[a.p].o !== c.pid && dest(a) === a.p) c.cmd({ t: 'move', a: a.id, p });
}

function recruit(c, my) {
  const { st, pid, pl, L } = c; let n = 0; for (const a of my) n += count(a.u); let tr = 0; for (const p of c.mine) for (const t of st.prov[p].tr || []) tr += t.n;
  const atWar = c.enemies.length > 0, want = (pl.pop || 0) * L.army * c.profile.strength * (atWar ? 1.35 : 1) * (c.rich ? 1.3 : 1) + (c.threat.size ? 8 : 0) + 4;
  if (n + tr >= want || (pl.rate.gold || 0) < -.6 && c.res.gold < 400) return;
  // против кого: состав видимых врагов
  const seen = { spear: 0, sword: 0, bow: 0, horse: 0, siege: 0, mage: 0, mob: 0, hunter: 0 }; for (const f of foes(st, pid)) if (c.dHome[f.p] <= 3) for (const k of D.UK) seen[k] += f.u[k];
  if (c.m.tgt) for (const a of st.armies) if (a.p === c.m.tgt.p && a.o !== pid && sees(st, pid, a.p)) for (const k of D.UK) seen[k] += a.u[k];
  const dm = dominant(seen); let made = 0;
  for (const p of c.mine) { if (made >= L.raises) return; const v = st.prov[p]; if ((v.tr && v.tr.length >= 2) || v.unrest || v.pop < 9) continue;
    let u = null; const at = new Set(v.b.map(b => b.k)), okU = k => D.UNIT[k].era <= pl.era && at.has(D.UNIT[k].at);
    if ((c.needSiege || atWar && c.profile.build === 'quarry') && okU('siege') && crews(my) < (c.profile.build === 'quarry' ? 8 : 5)) u = 'siege';
    else if (okU('horse') && c.profile.build === 'stable' && c.res.food > 150 && rand(c) < .75) u = 'horse';
    else if (pl.era >= 4 && okU('mage') && c.res.mana >= 30 && rand(c) < .4) u = 'mage';
    else { const pickk = L.lvl > 0 && dm ? COUNTER[dm] : ['spear', 'sword', 'bow', 'spear', 'horse'][(st.tick / 7 + p) % 5 | 0]; u = okU(pickk) ? pickk : okU(SAFE[pickk]) ? SAFE[pickk] : okU('spear') ? 'spear' : null; }
    if (!u) continue; const U = D.UNIT[u], k = Math.max(1, Math.min(L.lvl ? 12 : 5, Math.floor((v.pop - 6) / U.pop), Math.ceil(want - n - tr)));
    let m2 = k; for (const r of D.RES) if (U.cost[r]) m2 = Math.min(m2, Math.floor((c.res[r] - (r === 'gold' ? 40 : 0)) / U.cost[r])); if (m2 < 1) continue;
    const cost = {}; for (const r of D.RES) if (U.cost[r]) cost[r] = U.cost[r] * m2;
    if (c.cmd({ t: 'raise', p, u, n: m2 }, cost)) { made++; tr += m2; if (n + tr >= want) return; }
  }
}

function powers(c, my) {
  const { w, st, pid, pl, L } = c; if (L.lvl === 0 && rand(c) < .5) return; const keep = 40;
  const cast = (k, p) => { const P = D.POWERS[k]; if (P.era > pl.era || (pl.cd[k] || 0) > st.time) return false; const x = powerCost(pl, k); return c.res.faith - keep >= x && c.cmd({ t: 'power', k, p }, { faith: x }); };
  for (const b of st.battles) { if (!my.some(a => a.bt === b.id)) continue; const att = side(st, b, pid) === 0, close = (att ? b.sa : b.sd) < (att ? b.sd : b.sa) * 1.5;
    if (!close) continue; if (st.battles.length && cast('meteor', b.p)) return; if (cast('bless', b.p)) return; if (b.phase === 'siege' && cast('quake', b.p)) return; }
  for (const a of my) if (!a.bt && (a.mor < .5 || a.sup < .4) && count(a.u) > 15 && cast('heal', a.p)) return;
  for (const [p, mt] of c.threat) if (mt > 60 && cast('firewall', p)) return;
  if (c.m.tgt && st.prov[c.m.tgt.p].o >= 0 && pl.era >= 4 && cast('plague', c.m.tgt.p)) return;
  if ((pl.rate.food || 0) < .3 && cast('rain', pl.cap)) return;
  if (L.lvl && c.advance && c.distance > 0 && !((pl.cd.reveal || 0) > st.time)) {
    // Разведка в направлении следующего перевала. Выбираем центр заклинания
    // по географии до проверки, что там за поселения.
    let ahead = -1;
    for (let p = 0; p < w.nP; p++) {
      if (c.dHome[p] > L.reach || c.inland[p] >= c.distance || known(st, pid, p)) continue;
      if (ahead < 0 || c.inland[p] < c.inland[ahead]) ahead = p;
    }
    if (ahead >= 0 && cast('reveal', ahead)) return;
  }
  if (L.lvl >= 2 && !c.m.tgt && c.near.length) {
    const frontier = c.near.filter(p => w.nb[p].some(q => !known(st, pid, q)));
    if (frontier.length) cast('reveal', frontier[Math.floor(rand(c) * frontier.length)]);
  }
}

/** «Полководец»: армии людей с auto сами защищают границы и подходят к боям. */
export function general(c) {
  const { w, st, pid, pl } = c; const my = st.armies.filter(a => a.o === pid && a.auto && !a.bt && count(a.u) >= .5); if (!my.length) return;
  const fs = foes(st, pid).filter(f => c.dHome[f.to >= 0 ? f.to : f.p] <= 1);
  for (const a of my) {
    const mt = armyMight(st, a), d = bfs(w, [a.p], 3);
    let go = -1, gm = 0;
    for (const f of fs) { const at = f.to >= 0 ? f.to : f.p; if (d[at] > 2) continue; const fm = armyMight(st, f); if (mt >= fm * 1.1 && fm > gm && f.to < 0) { gm = fm; go = at; } }
    if (go < 0) for (const b of st.battles) { const o = st.prov[b.p].o; if (d[b.p] <= 2 && (o >= 0 && ally(st, pid, o) || st.armies.some(x => x.bt === b.id && x.o >= 0 && ally(st, pid, x.o)))) { go = b.p; break; } }
    if (go < 0) { const th = [...c.threat.keys()].sort((x, y) => d[x] - d[y] || x - y); if (th.length && d[th[0]] <= 3) go = th[0]; }
    const ow = st.prov[a.p].o; if (go < 0 && !(ow >= 0 && ally(st, pid, ow))) go = c.front >= 0 ? c.front : pl.cap;
    if (go >= 0 && go !== dest(a)) { const o = st.prov[go].o; if (o < 0 || ally(st, pid, o) || war(st, pid, o)) c.cmd({ t: 'move', a: a.id, p: go, sys: true }); }
  }
}
