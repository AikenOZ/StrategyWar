import { embargo, joint } from './victory.js';
import { salvage, freight, excavate } from './voyages.js';
import { outsideDistrict } from './district.js';
// Команды игроков. Каждая: проверка (ошибка по-русски) и действие.
import { campaignGate, settleTime } from './campaign.js';
import * as D from './data.js';
import { TPP } from './hex.js';
import { mod, can, pay, lack, mulCost, costK, bldCost, bldTime, settleCost, techCost, perfCost, powerCost, powerCd, siteK, busy, used, plots, popCap, war, ally, relOf, findPath, count, isCap, mercCost, feastCost } from './rules.js';
import { bridgeOrder, equipPontoons } from './river.js';
import { staff, workerOrder } from './workers.js';
import { woodcutOrder } from './forest.js';
import { convoyOrder, siegeOrder } from './siege.js';
import { postOrder } from './fronts.js';
import { passTiles } from './passes.js';
import { miningPlan } from './mining.js';
import { ship, naval } from './fleet.js';
import { sail, colonize, islandGate } from './sea.js';
import { train, retreat, mergeInto } from './war.js';
import { newArmy } from './state.js';
import { assaultOrder, stanceOrder, directOrder, chaseOrder } from './orders.js';
import { scoutOrder } from './scout.js';
import { charterOrder, linkOrder, maxLv, maxWall, kindInfo } from './realm.js';
import { huntOrder } from './beasts.js';
import { musterOrder, dismissOrder, alarmOrder } from './home.js';
import { engineOrder, aimOrder, autoOrder } from './engines.js';
import { castPower } from './gods.js';
import { dipAct, answer, betray } from './diplo.js';

const int = v => Number.isInteger(v), ok = fn => ({ fn }), no = err => ({ err });
const mine = (w, st, i, p) => int(p) && p >= 0 && p < w.nP && st.prov[p].o === i;
const need = (pl, c, fn) => can(pl, c) ? ok(() => { pay(pl, c); fn(); }) : no(lack(pl, c));
const army = (st, i, id) => st.armies.find(a => a.id === id && a.o === i);
const own = (h) => (w, st, i, c, pl) => { if (!mine(w, st, i, c.p)) return no('Это не твоя провинция'); const v = st.prov[c.p]; return h(w, st, i, c, pl, v); };
const slot = (v, j, c) => { j.T = j.t; j.c = c; v.q.push(j); };
const QMAX = 4;

import { camp } from './frontier.js';
import { heroOrder } from './heroes.js';
import { heirOrder } from './dynasty.js';
import { spyOrder } from './spies.js';
import { vassalOrder } from './vassals.js';
import { offerOrder } from './favor.js';
import { fateOrder } from './fate.js';
const C = {
  hero: heroOrder,
  spy: spyOrder,
  heir: (w, st, i, c, pl) => heirOrder(st, i, c, pl),
  vassal: (w, st, i, c, pl) => vassalOrder(st, i, c, pl),
  offer: (w, st, i, c, pl) => offerOrder(st, i, c, pl),
  fate: (w, st, i, c, pl) => fateOrder(st, i, c, pl),
  camp,
  betray,
  woodcut: woodcutOrder,
  worker: own((w, st, i, c, pl, v) => workerOrder(v, c)),
  bridge: bridgeOrder,
  assault: assaultOrder,
  stance: (w, st, i, c) => stanceOrder(st, i, c),
  scout: scoutOrder,
  charter: (w, st, i, c) => charterOrder(st, i, c),
  link: linkOrder,
  hunt: huntOrder,
  muster: (w, st, i, c) => musterOrder(st, i, c),
  dismiss: (w, st, i, c) => dismissOrder(st, i, c),
  alarm: (w, st, i, c) => alarmOrder(st, i, c),
  engine: (w, st, i, c) => engineOrder(st, i, c),
  aim: (w, st, i, c) => aimOrder(st, i, c),
  master: (w, st, i, c) => autoOrder(st, i, c),
  warmth: (w, st, i, c, pl) => ['saveWood','stopSewing'].includes(c.key) && typeof c.v === 'boolean'
    ? ok(() => { pl[c.key] = c.v; }) : no('Неверный режим снабжения'),
  ration: (w, st, i, c, pl) => [0,1,2].includes(c.v) ? ok(() => { pl.ration = c.v; }) : no('Неверный паёк'),
  post: (w, st, i, c) => postOrder(st, i, c),
  salvage, freight, excavate,
  sail, ship, naval, colonize,
  fort: own((w,st,i,c,pl,v)=>{
    const k=c.k;
    if(!['moat','stakes'].includes(k) || !v.wall) return no('Сначала построй стену');
    if(v.q.some(j=>j.b===k)) return no('Работы уже идут');
    const lv=(v.forts?.[k]||0)+1;
    if(lv>3 || v.q.length>=QMAX) return no(lv>3?'Высший уровень':'Очередь заполнена');
    const cost=bldCost(pl,k,lv);
    return need(pl,cost,()=>slot(v,{k:'fort',b:k,lv,t:bldTime(pl,k,lv)},cost));
  }),
  chase: chaseOrder,
  frontier: (w,st,i,c,pl) => typeof c.on!=='boolean' ? no('Выбери режим') : ok(()=>{
    pl.frontier=c.on;
    for(const a of st.armies) if(a.o===i && !a.bt && a.to<0 && !a.path.length && !a.chase && !a.plan &&
      (c.on ? !a.stance || a.stance==='hold' : a.stance==='border')) a.stance=c.on?'border':'hold';
  }),
  siege: (w, st, i, c) => siegeOrder(st, i, c),
  convoy: (w, st, i, c) => convoyOrder(w, st, i, c.p),
  merc: own((w, st, i, c, pl, v) => { const M = typeof c.k === 'string' && Object.hasOwn(D.MERCS, c.k) && D.MERCS[c.k]; if (!M) return no('Нет таких наёмников'); if (M.era > pl.era) return no('Нужна эпоха: ' + D.ERAS[M.era].n);
    if (pl.cd.merc > st.time) return no(`Наёмники придут через ${Math.ceil(pl.cd.merc - st.time)} с`); if (!isCap(st, c.p) && !v.b.some(b => b.k === 'barracks' && !b.off)) return no('Нужна казарма или столица'); if (v.unrest) return no('Провинция бунтует'); if (st.battles.some(b => b.p === c.p)) return no('Здесь идёт бой');
    const x = mercCost(st, i, c.k); return need(pl, x, () => { pl.cd.merc = st.time + M.cd; pl.mercs = pl.mercs || {}; pl.mercs[c.k] = (pl.mercs[c.k] | 0) + 1; const a = newArmy(st, i, c.p, { ...M.u }); a.keep = false; st.armies.push(a); st.events.push({ e: 'merc', p: c.p, pid: i, k: c.k, pr: 1, txt: 'Наняты: ' + M.n }); }); }),
  feast: own((w, st, i, c, pl, v) => { if (!v.lv) return no('Здесь нет поселения'); if (v.feast > 0) return no(`Пир уже идёт: ещё ${Math.ceil(v.feast)} с`); const x = feastCost(st, c.p);
    return need(pl, x, () => { v.feast = D.FEAST.t; st.events.push({ e: 'feast', p: c.p, pid: i, pr: 2, txt: 'Пир: настроение и рост выше' }); }); }),
  build: own((w, st, i, c, pl, v) => { const B = Object.hasOwn(D.BLD, c.k) && D.BLD[c.k]; if (!B || !int(c.s)) return no('Нет такого здания'); if ((B.era || 1) > pl.era) return no('Нужна эпоха: ' + D.ERAS[B.era].n);
    if(['moat','stakes'].includes(c.k)) return no('Укрепления строятся вдоль стены');
    if (c.k==='ballista' && !v.wall) return no('Сначала построй частокол');
    if (['moat','watchtower','granary','inn','ballista','stakes','kennel'].includes(c.k) && (v.b.some(b => b.k === c.k) || v.q.some(j => j.b === c.k))) return no('Здесь уже есть такая постройка');
    if (!v.lv) return no('Сначала нужно поселение'); if (used(v) >= plots(st, c.p)) return no('Нет свободных участков: улучши поселение'); if (busy(v, c.s)) return no('Клетка занята'); if (outsideDistrict(st,c.p,c.s,c.k)) return no('За чертой поселения. Здесь можно разместить поля и промыслы'); if (!siteK(w, v, c.p, c.s, c.k)) return no('Сюда нельзя. ' + B.site);
    if (v.q.length >= QMAX) return no('Очередь стройки полна'); const x = bldCost(pl, c.k, 1); return need(pl, x, () => slot(v, { k: 'build', b: c.k, s: c.s, t: bldTime(pl, c.k, 1) }, x)); }),
  upg: own((w, st, i, c, pl, v) => { const b = v.b.find(x => x.s === c.s); if (!b) return no('Нет здания'); if (b.lv >= 3) return no('Высший уровень'); if (b.lv + 1 > pl.era) return no('Нужна эпоха: ' + D.ERAS[b.lv + 1].n); if (v.q.some(j => j.s === c.s)) return no('Уже улучшается'); if (v.q.length >= QMAX) return no('Очередь стройки полна');
    const x = bldCost(pl, b.k, b.lv + 1); return need(pl, x, () => slot(v, { k: 'up', b: b.k, s: b.s, lv: b.lv + 1, t: bldTime(pl, b.k, b.lv + 1) }, x)); }),
  demol: own((w, st, i, c, pl, v) => { const k = v.b.findIndex(x => x.s === c.s); return k < 0 ? no('Нет здания') : ok(() => { const b = v.b.splice(k, 1)[0]; staff(v); v.q = v.q.filter(j => j.s !== b.s); const x = D.BLD[b.k].cost; for (const r of D.RES) if (x[r]) pl.res[r] += Math.floor(x[r] * .4); }); }),
  // Перестройка: старое здание сносится (возврат 40%), новое встаёт на его место одним приказом.
  rebuild: own((w, st, i, c, pl, v) => { const k = v.b.findIndex(x => x.s === c.s); if (k < 0) return no('Нет здания'); if (v.b[k].k === c.k) return no('Это здание уже здесь стоит');
    const old = v.b[k], back = D.BLD[old.k].cost, had = { ...pl.res }; v.b.splice(k, 1); for (const r of D.RES) if (back[r]) pl.res[r] += Math.floor(back[r] * .4);
    const r = C.build(w, st, i, { p: c.p, s: c.s, k: c.k }, pl); v.b.splice(k, 0, old); Object.assign(pl.res, had);
    return r.err ? r : ok(() => { C.demol(w, st, i, { p: c.p, s: c.s }, pl).fn(); C.build(w, st, i, { p: c.p, s: c.s, k: c.k }, pl).fn?.(); }); }),
  /** Перенос с сохранением уровня: четверть цены и время новой стройки. */
  relocate: own((w, st, i, c, pl, v) => { const b = v.b.find(x => x.s === c.s); if (!b) return no('Нет здания'); if (!int(c.to) || c.to === c.s) return no('Выбери другой участок'); if (busy(v, c.to)) return no('Клетка занята'); if (outsideDistrict(st,c.p,c.to,b.k)) return no('За чертой поселения. Здесь можно разместить поля и промыслы'); if (!siteK(w, v, c.p, c.to, b.k)) return no('Сюда нельзя. ' + D.BLD[b.k].site);
    if (v.q.some(j => j.s === c.s)) return no('Сначала закончи улучшение'); if (st.battles.some(x => x.p === c.p)) return no('Во время боя не переносят'); if (b.move > 0) return no('Уже переносится');
    return need(pl, mulCost(D.BLD[b.k].cost, .25), () => { b.s = c.to; b.move = bldTime(pl, b.k, 1); b.off = true; b.target = b.cutting = undefined; delete b.target; delete b.cutting; staff(v); }); }),
  razewall: own((w, st, i, c, pl, v) => { if (!v.wall) return no('Стен нет'); if (st.battles.some(x => x.p === c.p)) return no('Во время боя стены не разбирают'); if (v.q.some(j => j.k === 'wall'||j.k==='fort')) return no('Сначала отмени стройку стен'); return ok(() => { const x = D.WALL[v.wall].cost; for (const r of D.RES) if (x[r]) pl.res[r] += Math.floor(x[r] * .4); v.wall--; if(!v.wall) delete v.forts; v.whp = D.WALL[v.wall].hp; }); }),
  razeroad: own((w, st, i, c, pl, v) => v.road ? ok(() => { v.road = 0; }) : no('Дороги нет')),
  off: own((w, st, i, c, pl, v) => { const b = v.b.find(x => x.s === c.s); return b ? ok(() => { b.off = !!c.v; staff(v); }) : no('Нет здания'); }),
  lvup: own((w, st, i, c, pl, v) => { const S = D.SETTLE[v.lv + 1]; if (!S) return no('Высший уровень'); if (v.lv >= maxLv(st, c.p)) return no(kindInfo(st, c.p).n + ' больше не растёт. Сделай эту землю городом'); if (S.era > pl.era) return no('Нужна эпоха: ' + D.ERAS[S.era].n); if (v.q.some(j => j.k === 'lv')) return no('Уже улучшается'); if (v.pop < popCap(st, c.p) * .6) return no('Мало жителей: нужно ' + Math.ceil(popCap(st, c.p) * .6)); if (v.q.length >= QMAX) return no('Очередь стройки полна');
    const x = mulCost(S.cost, costK(pl)); return need(pl, x, () => slot(v, { k: 'lv', lv: v.lv + 1, t: Math.ceil(S.t / (1 + mod(pl, 'build'))) }, x)); }),
  wall: own((w, st, i, c, pl, v) => { const S = D.WALL[v.wall + 1]; if (!S) return no('Лучшие стены уже стоят'); if (v.wall >= maxWall(st, c.p)) return no('Каменные стены ставят в столице, городе или на заставе'); if (S.era > pl.era) return no('Нужна эпоха: ' + D.ERAS[S.era].n); if (v.q.some(j => j.k === 'wall')) return no('Уже строятся'); if (v.q.length >= QMAX) return no('Очередь стройки полна');
    const x = mulCost(S.cost, costK(pl)); return need(pl, x, () => slot(v, { k: 'wall', lv: v.wall + 1, t: Math.ceil(S.t / (1 + mod(pl, 'build'))) }, x)); }),
  road: own((w, st, i, c, pl, v) => { if (v.road || v.q.some(j => j.k === 'road')) return no('Дорога уже есть'); if (v.q.length >= QMAX) return no('Очередь стройки полна'); return need(pl, D.ROAD.cost, () => slot(v, { k: 'road', t: D.ROAD.t }, D.ROAD.cost)); }),
  cancel: own((w, st, i, c, pl, v) => { const j = int(c.i) ? v.q[c.i] : null; return j ? ok(() => { v.q.splice(c.i, 1); for (const r of D.RES) if (j.c && j.c[r]) pl.res[r] += Math.floor(j.c[r] * .8); }) : no('Нет в очереди'); }),
  role: own((w, st, i, c, pl, v) => Object.hasOwn(D.ROLES, c.role) ? ok(() => { v.role = c.role; staff(v); }) : no('Нет такой роли')),
  auto: own((w, st, i, c, pl, v) => ok(() => { v.auto = !!c.v; })),
  autoall: (w, st, i, c) => ok(() => { for (const v of st.prov) if (v.o === i) v.auto = !!c.v; }),
  settle: (w, st, i, c, pl) => { const p = c.p; if (!int(p) || p < 0 || p >= w.nP || !w.land[p]) return no('Здесь не поселиться'); const v = st.prov[p]; if (v.o >= 0) return no('Земля занята'); if (v.claim) return no('Сюда уже идут поселенцы'); if (v.gar >= 1 || v.kind === 'tribe' || v.kind === 'lair') return no('Сначала победи тех, кто здесь живёт'); if (st.armies.some(a => a.p === p && war(st, a.o, i))) return no('Здесь враг');
    const gate=islandGate(w,st,i,p); if(gate) return no(gate);
    if (!w.nb[p].some(o => st.prov[o].o === i) && !st.armies.some(a=>a.o===i && a.p===p && a.to<0 && !a.bt && a.landed===p)) return no('Нужна соседняя земля или высадка на берег'); return need(pl, settleCost(pl), () => { const mine=miningPlan(w,v,p), T=settleTime(st); v.claim={o:i,t:T,T,...(mine?{mine}:{})}; }); },
  convert: (w, st, i, c, pl) => { const p = c.p; if (!int(p) || !st.prov[p]) return no('Нет такой провинции'); const v = st.prov[p]; if (v.kind !== 'tribe' || v.o >= 0) return no('Обратить можно только племя'); if (st.battles.some(b => b.p === p)) return no('Здесь идёт бой'); if (!w.nb[p].some(o => st.prov[o].o === i)) return no('Нужна соседняя своя провинция'); const x = { faith: Math.ceil(30 + v.gar * 5 + pl.provs * 2) };
    return need(pl, x, () => { Object.assign(v, { o: i, kind: '', gar: Math.min(4, v.gar), mood: 75, unrest: 0, claim: null }); st.events.push({ e: 'taken', p, pid: i, to: -1, pr: 1, txt: 'Племя приняло твою веру' }); }); },
  cancelTrain: own((w, st, i, c, pl, v) => {
    const job = int(c.i) && v.tr?.[c.i];
    if (!job || (c.u != null && job.u !== c.u)) return no('Очередь изменилась');
    return ok(() => {
      const unit = D.UNIT[job.u];
      for (const [r,n] of Object.entries(unit.cost)) pl.res[r] += n * job.n;
      v.pop = Math.min(popCap(st,c.p), v.pop + unit.pop * job.n);
      v.tr.splice(c.i,1);
      staff(v);
    });
  }),
  raise: own((w, st, i, c, pl, v) => { const U = Object.hasOwn(D.UNIT, c.u) && D.UNIT[c.u]; if (!U || !U.at) return no('Нет такого войска'); const n = Math.min(50, c.n | 0); if (n < 1) return no('Сколько?'); if (U.era > pl.era) return no('Нужна эпоха: ' + D.ERAS[U.era].n); if (!v.b.some(b => b.k === U.at && !b.off)) return no('Нужно здание: ' + D.BLD[U.at].n); if (v.unrest) return no('Провинция бунтует'); if (v.pop < 4 + U.pop) return no('Мало жителей'); if (!can(pl, U.cost)) return no(lack(pl, U.cost)); return ok(() => train(st, c.p, c.u, n)); }),
  group: (w,st,i,c,pl) => {
    if (!['move','amode','stop'].includes(c.act) || !Array.isArray(c.ids) ||
        c.ids.length>32 || !c.ids.every(int)) return no('Некорректный приказ группе');
    const orders=[];
    for (const a of new Set(c.ids)) {
      const order=C[c.act](w,st,i,{a,p:c.p,q:!!c.q,auto:!!c.auto,keep:true},pl);
      if (!order.err) orders.push(order.fn);
    }
    return orders.length ? ok(()=>orders.forEach(fn=>fn())) : no('Нет доступных отрядов');
  },
  move: (w, st, i, c, pl) => { const a = army(st, i, c.a); if (!a) return no('Нет такой армии'); if (!int(c.p) || c.p < 0 || c.p >= w.nP) return no('Туда не пройти'); const o = st.prov[c.p].o; if (o >= 0 && !ally(st, i, o) && !war(st, i, o)) return no('Мир с этим царством: сначала объяви войну');
    if (a.bt) { if (!w.nb[a.p].includes(c.p) || !passTiles(w,st,a.p,c.p).length || (o >= 0 && !ally(st, i, o)) || st.prov[c.p].gar >= 1 && o < 0) return no('Из боя можно отступить только в соседнюю безопасную землю'); return ok(() => { a.auto = false; directOrder(a, c.p); retreat(w, st, a, c.p); }); }
    const from = { ...a }; if (c.q && a.path.length) { from.p = a.path[a.path.length - 1]; from.to = -1; } const path = findPath(w, st, from, c.p); if (!path) return no('Пути нет');
    return ok(() => { directOrder(a, c.p); a.path = c.q ? a.path.concat(path) : path; a.mode = 'move'; if (!c.sys) a.auto = false; a.keep = !!c.keep; }); },
  stop: (w, st, i, c) => { const a = army(st, i, c.a); return a ? ok(() => { directOrder(a, a.to >= 0 ? a.to : a.p); if (a.stance === 'attack') a.stance = 'hold'; a.path = []; a.mode = 'hold'; a.auto = false; }) : no('Нет такой армии'); },
  merge: (w, st, i, c) => { const a = army(st, i, c.a), b = army(st, i, c.b); return a && b && a !== b && a.p === b.p && a.to < 0 && b.to < 0 && !a.bt && !b.bt ? ok(() => mergeInto(st, a, b)) : no('Армии должны стоять рядом'); },
  split: (w, st, i, c) => { const a = army(st, i, c.a); if (!a || a.to >= 0 || a.bt) return no('Армия занята'); if (count(a.u) < 4) return no('Слишком мала'); return ok(() => { const u = {}; for (const k of D.UK) { const h = Math.floor(a.u[k] / 2); u[k] = h; a.u[k] -= h; } const n = newArmy(st, i, a.p, u); n.mor = a.mor; n.xp = a.xp; n.sup = a.sup; n.keep = a.keep = true; st.armies.push(n); }); },
  amode: (w, st, i, c) => { const a = army(st, i, c.a); return a ? ok(() => { a.auto = !!c.auto; }) : no('Нет такой армии'); },
  giveArmy: (w, st, i, c) => { const a = army(st, i, c.a), t = st.players[c.to]; if (!a || !t || !t.alive || t.id === i || t.team !== st.players[i].team) return no('Только союзнику по команде'); return a.bt ? no('Армия в бою') : ok(() => { a.o = t.id; a.path = []; a.auto = false; }); },
  giveProv: own((w, st, i, c, pl, v) => { const t = st.players[c.to]; if (!t || t.id === i || t.team !== pl.team) return no('Только союзнику по команде'); if(t.submittedTo!=null) return no('Держава капитулировала'); if (isCap(st, c.p)) return no('Столицу отдать нельзя'); return ok(() => { v.o = t.id; v.q = []; v.tr = []; if (!t.alive || st.prov[t.cap].o !== t.id) { t.alive = true; t.cap = c.p; t.capLost = 0; } }); }),
  give: (w, st, i, c, pl) => { const t = st.players[c.to], n = Math.floor(+c.n); if (!t || t.id === i || !t.alive || !ally(st, i, t.id)) return no('Только союзнику'); if (!D.RES.includes(c.r) || !(n > 0) || !Number.isFinite(n)) return no('Сколько?'); if (pl.res[c.r] < n) return no('Столько нет'); return ok(() => { pl.res[c.r] -= n; t.res[c.r] += n; st.events.push({ e: 'gift', pid: t.id, to: i, pr: 1, txt: `${pl.name} прислал: ${n} ${D.RG[c.r]}` }); }); },
  tech: (w, st, i, c, pl) => { const t = Object.hasOwn(D.TB, c.id) && D.TB[c.id]; if (!t) return no('Нет такой технологии'); if (pl.tech.includes(t.id)) return no('Уже изучено'); if (t.era > pl.era) return no('Нужна эпоха: ' + D.ERAS[t.era].n); const r = t.req.find(x => !pl.tech.includes(x)); if (r) return no('Сначала: ' + D.TB[r].n);
    return need(pl, { know: techCost(st, pl, t) }, () => { pl.tech.push(t.id); if (t.id === 'pontoon') equipPontoons(w, st, i); st.events.push({ e: 'tech', pid: i, pr: 2, txt: 'Изучено: ' + t.n }); }); },
  era: (w, st, i, c, pl) => { const E = D.ERAS[pl.era + 1]; if (!E) return no('Последняя эпоха'); if (pl.tech.length < E.need) return no(`Нужно технологий: ${E.need}, изучено ${pl.tech.length}`); return need(pl, E.cost, () => { pl.era++; st.events.push({ e: 'era', p: pl.cap, pid: i, pr: 1, txt: `${pl.name}: эпоха «${E.n}»` }); }); },
  perf: (w, st, i, c, pl) => { if (!Object.hasOwn(D.PERF, c.k)) return no('Нет такого'); if (pl.era < D.PERFK.era) return no('Нужна эпоха: ' + D.ERAS[D.PERFK.era].n); return need(pl, perfCost(pl, c.k), () => { pl.perf[c.k] = (pl.perf[c.k] || 0) + 1; }); },
  tax: (w, st, i, c, pl) => [0, 1, 2].includes(c.v) ? ok(() => { pl.tax = c.v; }) : no('?'),
  draft: (w, st, i, c, pl) => [0, 1, 2].includes(c.v) ? ok(() => { pl.draft = c.v; }) : no('?'),
  buy: (w, st, i, c, pl) => { const n = [10, 50, 200].includes(c.n) ? c.n : 0; if (!n || !Object.hasOwn(D.MARKET, c.r)) return no('?'); return need(pl, { gold: Math.ceil(price(st, c.r) * n) }, () => { pl.res[c.r] += n; st.market[c.r] *= 1 + n * .0006; }); },
  sell: (w, st, i, c, pl) => { const n = [10, 50, 200].includes(c.n) ? c.n : 0; if (!n || !Object.hasOwn(D.MARKET, c.r)) return no('?'); if (pl.res[c.r] < n) return no('Столько нет'); return ok(() => { pl.res[c.r] -= n; pl.res.gold += Math.floor(price(st, c.r) * n * (1 - D.ECON.spread)); st.market[c.r] *= 1 - n * .0006; }); },
  power: (w, st, i, c, pl) => { const P = Object.hasOwn(D.POWERS, c.k) && D.POWERS[c.k]; if (!P || !int(c.p) || !w.land[c.p]) return no('Укажи провинцию'); if (P.era > pl.era) return no('Нужна эпоха: ' + D.ERAS[P.era].n); if ((pl.cd[c.k] || 0) > st.time) return no(`Перезарядка: ${Math.ceil(pl.cd[c.k] - st.time)} с`);
    const o = st.prov[c.p].o, foe = o >= 0 ? war(st, i, o) : st.prov[c.p].gar >= 1; const foeA = st.armies.some(a => a.p === c.p && war(st, a.o, i)), myA = st.armies.some(a => a.p === c.p && a.o >= 0 && ally(st, a.o, i)); if (P.on === 'own' && !(o >= 0 && ally(st, i, o)) && !myA) return no('Только на свои или союзные земли и войска'); if (P.on === 'foe' && !foe && !foeA) return no('Только на врага');
    return need(pl, { faith: powerCost(pl, c.k) }, () => { pl.cd[c.k] = st.time + powerCd(pl, c.k); castPower(w, st, i, c.k, c.p); }); },
  embargo, joint,
  dip: (w, st, i, c) => { const t = int(c.to) && st.players[c.to]; if (!t || t.id === i || !t.alive) return no('Нет такого царства'); return dipAct(st, i, c.to, c.act); },
  answer: (w, st, i, c) => answer(st, i, c.id, !!c.yes),
  ping: (w, st, i, c, pl) => int(c.p) && c.p >= 0 && c.p < w.nP ? ok(() => st.events.push({ e: 'ping', p: c.p, pid: i, team: pl.team, k: ['go', 'help', 'danger', 'need'].includes(c.k) ? c.k : 'go', pr: 1, txt: pl.name + ': ' + ({ help: 'нужна помощь', danger: 'опасность', need: 'нужны ресурсы' }[c.k] || 'сюда') })) : no('?'),
  chat: (w, st, i, c, pl) => { const t = String(c.text || '').slice(0, 200).trim(); return t ? ok(() => st.events.push({ e: 'chat', pid: i, team: c.team ? pl.team : -1, pr: 2, txt: t })) : no('Пусто'); },
  pause: (w, st, i, c, pl) => pl.kind === 'human' ? ok(() => { st.paused = !!c.v; st.events.push({ e: 'pause', pid: i, pr: 1, txt: pl.name + (c.v ? ': пауза' : ': продолжаем') }); }) : no('?'),
  speed: (w, st, i, c, pl) => pl.kind === 'human' && [.5, 1, 2, 4].includes(c.v) ? ok(() => { st.speed = c.v; }) : no('?'),
};
export const price = (st, r) => st.market[r];
export function check(w, st, i, c) {
  const pl = st.players[i]; if (!pl || !c || typeof c !== 'object' || typeof c.t !== 'string' || !Object.hasOwn(C, c.t)) return { ok: false, err: 'Неизвестная команда' };
  if (!pl.alive && !['chat', 'ping', 'pause', 'speed'].includes(c.t)) return { ok: false, err: 'Царство пало' }; if (st.over && c.t !== 'chat') return { ok: false, err: 'Партия окончена' };
  const gate = campaignGate(st, pl, c);
  if (gate) return { ok: false, err: gate };
  const r = C[c.t](w, st, i, c, pl); return r.err ? { ok: false, err: r.err } : { ok: true, fn: r.fn };
}
export function applyCommand(w, st, i, c) { const r = check(w, st, i, c); if (r.ok) r.fn(); return r.ok ? { ok: true } : r; }
