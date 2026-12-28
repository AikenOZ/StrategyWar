// Война: марши, бои, осады, захват, снабжение.
import * as D from './data.js';
import { climate, cold, coverage } from './weather.js';
import { mod, war, ally, count, atkOf, defAvg, wallK, militia, isCap, stepTime, armyPop, findPath, might, popCap } from './rules.js';
import { bfs, newArmy, newProv } from './state.js';
import { beginSiege, siegeTick, fortLevel } from './siege.js';
import { fronts, post, ring, strike } from './fronts.js';
import { campTick, holdKeep } from './engines.js';
import { stakesK } from './home.js';
import { crossingTime, crossingAttack } from './river.js';
import { rand } from './rng.js';
import { vacant, landColony } from './sea.js';

const ev = (st, e) => st.events.push(e);
export const teamOf = (st, o) => o < 0 ? -1 : st.players[o].team;
const plOf = (st, o) => o < 0 ? null : st.players[o];

/** Движение — каждый тик. */
import { trail, hazard } from './frontier.js';
import { tide } from './weather.js';
import { heroK, heroMerge } from './heroes.js';
import { passTiles } from './passes.js';
export function moveTick(world, st) {
  for (const a of st.armies.slice()) {
    if (a.bt) continue;
    if (a.victim!=null && a.to<0 && (!a.path.length || st.prov[a.path[0]].o>=0 && st.prov[a.path[0]].o!==a.victim)) {kill(st,a); continue;}
    if (a.to < 0) {
      if (!a.path.length) continue;
      const n = a.path.shift(), patrol = a.stance==='patrol' || a.stance==='border';
      if (!world.nb[a.p].includes(n) || !passTiles(world,st,a.p,n).length || !enterable(st,a,n) || (patrol && !a.plan && a.mode!=='attack' && st.prov[n].o!==a.o)) {
        a.path=[]; a.mode='hold'; continue;
      }
      a.low=tide(st).low;
      if (hazard(world,st,a,n) || count(a.u)<.6) {
        if (count(a.u)<.6) kill(st,a);
        continue;
      }
      a.to=n; a.k=0; a.T=stepTime(world,st,a,a.p,n);
    }
    a.k += (a.sea && a.storm ? .6 : 1) / (D.TPS * a.T); if (a.k < 1) continue;
    if (a.sea && a.to!==a.p && (a.colony ? !vacant(st,a.to,a.o) : !enterable(st,a,a.to))) {
      if(a.colony) ev(st,{e:'landing',pid:a.o,p:a.to,txt:'Берег занят · поселенцы возвращаются',pr:1});
      a.sea.reverse(); a.to=a.p; a.k=0; a.path=[]; continue;
    }
    if(a.colony) { landColony(world,st,a); kill(st,a); continue; }
    if (a.sea) {
      const boats=st.fleet.filter(f=>f.cargo===a.id);
      let total=boats.reduce((n,f)=>n+f.hp,0), hp=a.hull??total;
      for(const f of boats) {
        const left=Math.round(f.hp*hp/total);
        total-=f.hp; hp-=left;
        f.tile=a.sea.at(-1); f.hp=left; delete f.cargo;
      }
      if(boats.length) st.fleet=st.fleet.filter(f=>f.hp>0);
      delete a.hull;
      delete a.sea; delete a.storm; delete a.ships; delete a.from;
      if (a.to===a.p) { a.to=-1; a.k=0; continue; }
      a.landed=a.to;
      ev(st,{e:'landing',pid:a.o,p:a.to,txt:'Высадка на берег',pr:1});
    } else { trail(world,st,a); a.from=a.p; delete a.landed; }
    a.p = a.to; a.to = -1; a.k = 0; arrive(world, st, a);
  }
}
const enterable = (st, a, p) => { const o = st.prov[p].o; return o < 0 || a.o < 0 || ally(st, a.o, o) || war(st, a.o, o); };

// После распада союза отряды могут уже стоять в чужой крепости.
// Начинаем бой с гостя, чтобы ополчение оказалось на стороне защитников.
export function clashAfterSplit(world,st,left,right) {
  const opposite=(a,b)=>a===left && b===right || a===right && b===left;
  const idle=st.armies.filter(a=>a.to<0 && !a.bt && a.o>=0);
  for(const a of idle) {
    if(a.bt) continue;
    const side=teamOf(st,a.o), owner=teamOf(st,st.prov[a.p].o);
    if(opposite(side,owner) || (owner<0 && idle.some(b=>a.p===b.p && opposite(side,teamOf(st,b.o))))) arrive(world,st,a);
  }
}

function arrive(world, st, a) {
  const p = a.p, v = st.prov[p], pl = plOf(st, a.o);
  for (const f of st.fields) if (f.k === 'firewall' && f.p === p && (a.o < 0 || war(st, a.o, f.pid))) { for (const k of D.UK) a.u[k] *= 1 - Math.min(.5, .2 * f.x); ev(st, { e: 'burn', p, pid: a.o, pr: 1, txt: 'Стена огня опалила войско' }); }
  for (const b of st.battles) if (b.p === p) { joinBattle(st, b, a); return; }
  if (!enterable(st, a, p)) { back(world, st, a); return; }
  const foe = st.armies.some(x => x !== a && x.p === p && x.to < 0 && war(st, a.o, x.o) && !(a.o < 0 && x.o < 0));
  const hostile = a.o < 0 ? v.o >= 0 : v.o >= 0 ? war(st, a.o, v.o) : v.gar >= 1;
  if (foe || hostile) {
    const b = { id: st.nextId++, p, aid: a.o, did: v.o, t: 0, mil: hostile || (v.o >= 0 && !ally(st, a.o, v.o)) ? militia(st, p) : 0, wall: hostile && v.wall > 0 && v.whp > 0, phase: 'field', sa: 0, sd: 0, a0: 0, d0: 0, sides: [] };
    if (b.wall) beginSiege(b, v); st.battles.push(b);
    for (const x of st.armies) if (x.p === p && x.to < 0) joinBattle(st, b, x);
    if (v.o >= 0) ev(st, { e: 'battle', p, pid: v.o, to: a.o, pr: isCap(st, p) ? 0 : 1, txt: (isCap(st, p) ? 'Столица под ударом: ' : 'Бой: ') + (a.o < 0 ? 'дикари' : pl.name) });
    return;
  }
  if (v.kind === 'ruin' && a.o >= 0) ruin(st, p, a.o);
  if (!a.path.length) a.mode = 'hold'; else return;
  const independent = x => x.keep || x.chase || x.stance==='patrol' || x.stance==='border';
  if (a.o >= 0 && !independent(a)) for (const x of st.armies) if (x !== a && x.o === a.o && x.p === p && x.to < 0 && !x.path.length && !x.bt && !independent(x)) { mergeInto(st, x, a); break; }
}
export function mergeInto(st, x, a) { heroMerge(st, a, x); const n = count(x.u), m = count(a.u), s = Math.max(.01, n + m); x.mor = (x.mor * n + a.mor * m) / s; x.xp = (x.xp * n + a.xp * m) / s; x.sup = Math.min(x.sup, a.sup); for (const k of D.UK) x.u[k] += a.u[k]; x.auto = x.auto || a.auto; kill(st, a); }
const kill = (st, a) => { const i = st.armies.indexOf(a); if (i >= 0) st.armies.splice(i, 1); };
function joinBattle(st, b, a) { a.bt = b.id; if (side(st, b, a.o) === 0 && a.from !== undefined && !b.sides.includes(a.from)) b.sides.push(a.from); }
/** 0 — нападающие, 1 — обороняющиеся. */
export const side = (st, b, o) => o === b.aid || (o >= 0 && b.aid >= 0 && ally(st, o, b.aid)) ? 0 : 1;
function escapeTime(world, st, a) {
  return D.WAR.step * crossingTime(world, st, a.p, a.to, st.players[a.o]?.tech.includes('pontoon'));
}
function back(world, st, a) { const t = a.from; a.path = []; a.mode = 'hold'; a.bt = 0; if (t !== undefined && t !== a.p && enterable(st, a, t)) { a.to = t; a.k = 0; a.T = escapeTime(world, st, a) * .8; } }
export function retreat(world, st, a, to) { a.bt = 0; for (const k of D.UK) a.u[k] *= .92; a.path = []; a.mode = 'move'; a.to = to; a.k = 0; a.T = escapeTime(world, st, a); }

function ruin(st, p, o) {
  const v = st.prov[p], pl = st.players[o], r = rand(st), e = pl.era; v.kind = ''; let t;
  if (r < .35) { pl.res.gold += 120 * e; t = `${120 * e} золота`; } else if (r < .6) { pl.res.know += 45 * e; t = `${45 * e} знаний`; } else if (r < .8) { pl.res.faith += 50 * e; t = `${50 * e} веры`; } else { pl.res.weap += 14 * e; t = `${14 * e} оружия`; }
  ev(st, { e: 'ruin', p, pid: o, pr: 1, txt: 'В руинах найдено: ' + t });
}

/** Бои — раз в секунду. */
export function battleTick(world, st) {
  for (const b of st.battles.slice()) {
    const v = st.prov[b.p], A = [], X = []; for (const a of st.armies) if (a.bt === b.id) (side(st, b, a.o) ? X : A).push(a);
    if (v.o >= 0 && b.aid >= 0 && !war(st, b.aid, v.o) && !X.some(x => war(st, b.aid, x.o))) { // заключён мир: нападавшие уходят
      st.battles.splice(st.battles.indexOf(b), 1);
      for (const a of X) a.bt = 0;
      for (const a of A) { a.bt = 0; if (!ally(st, a.o, v.o)) back(world, st, a); }
      continue;
    }
    b.t++;
    const dp = plOf(st, v.o), ap = plOf(st, b.aid), own = v.o === b.did && b.mil > 0;
    const uA = sum(A), uX = sum(X), nA = count(uA), nX = count(uX), W = own || v.o < 0 || !A.length ? wallK(dp, v) : 1;
    if (b.phase === 'siege' && (v.whp <= 0 || !v.wall)) { b.phase = 'field'; b.wall = false; ev(st, { e: 'breach', p: b.p, pid: v.o, to: b.aid, pr: 1, txt: 'Пролом в стене!' }); }
    const siege = b.phase === 'siege';
    const rows = siege && fronts(world,st,b), hits = Array(6).fill(0);
    if (siege) b.ring = ring(rows);
    const combat = siege && siegeTick(st, b, v, X);
    // Пока стена цела, внутрь достают только стрелки, маги и машины. Без защитников ворота рубят втрое быстрее.
    const camp = siege ? campTick(st, b, v, A, X, b.tactic === 'blockade') : null, up = siege ? Math.min(1, camp.climb / Math.max(1, nA)) : 1;
    const reach = siege ? A.map(a => ({ ...a, u: { ...a.u, spear: a.u.spear * up, sword: a.u.sword * up, mob: a.u.mob * up, horse: 0 } })) : A, open = siege && nX + b.mil < .5 ? 3 : 1;
    if (siege) b.fort = true;
    // Топорами рубят не больше 30 человек разом; камень и бастионы им почти не поддаются.
    const hands = Math.min(1, 30 / Math.max(1, nA)) * [1, 1, .3, .1][v.wall];
    const W2 = b.phase === 'keep' ? 1.6 + v.wall * .4 : 1;
    let pa = 0, pd = 0; const fx = blessed(st, b);
    let target = 0, priority = -1;
    for (let i = 0; i < A.length; i++) {
      const a = A[i], pl = plOf(st,a.o);
      const power = (1 + heroK(st, a, 'atk')) * atkOf(pl, reach[i], uX) * crossingAttack(world, st, a.from, b.p, pl && mod(pl, 'river'));
      if (!siege) { pa += power; continue; }
      const {slot,job} = post(world,b,a,0);
      pa += power * (job === 'sap' ? .5 : job === 'cordon' ? .25 : 1);
      const weight = (job === 'sap' ? 10000 : 0) + a.u.siege;
      if (weight > priority) { priority = weight; target = slot; }
      const force = combat.wall * open * (1 + (pl ? mod(pl,'siege') : 0) + heroK(st, a, 'siege')) *
        (job === 'sap' ? 1.35 : job === 'cordon' ? .25 : 1);
      for (const k of D.UK) hits[slot] += force * a.u[k] * (k === 'siege' ? .15 : D.UNIT[k].wall * hands);
    }
    if (siege) {
      hits[target] += camp.wall * combat.wall;
      strike(b,v,rows,hits);
    }
    for (const a of X) {
      const guard = siege && post(world,b,a,1).job === 'guard';
      pd += (1 + heroK(st, a, 'atk')) * atkOf(plOf(st, a.o), a, uA) * (guard ? .55 : 1);
    }
    pd += b.mil * D.WAR.garAtk * (1 + (dp ? mod(dp, 'atk') : 0)); 
    pa *= (1 + D.WAR.flank * Math.min(2, Math.max(0, b.sides.length - 1))) * fx[0] * (siege ? .05 : v.o >= 0 && b.mil > 0 ? stakesK(v) : 1); pd *= fx[1] * (siege ? .35 : 1);
    if (siege) {
      const towers = fortLevel(v, 'watchtower');
      pd = (pd + towers * (2 + uX.bow * .5)) * combat.returnFire;
      pa *= combat.attack;
    }
    const nD = nX + b.mil, dA = defAvg(ap, uA), dD = nD > .01 ? (defAvg(dp, uX) * nX + D.WAR.garDef * (1 + (dp ? mod(dp, 'def') : 0)) * b.mil) / nD : 5;
    const lossD = pa * D.WAR.k / (dD * W * W2), lossA = pd * D.WAR.k / dA;
    hurt(st, A, nA, lossA, ap); const fD = nD > .01 ? Math.min(1, lossD / nD) : 1; if (b.mil > 0) { const m = b.mil * fD; b.mil -= m; const g = Math.min(v.gar, m); v.gar -= g; if (v.o >= 0) v.pop = Math.max(2, v.pop - (m - g) * .5); if (b.mil < .4) b.mil = 0; }
    hurt(st, X, nX, nX * fD, dp);
    b.sa = Math.round(pa * 10) / 10; b.sd = Math.round(pd * 10) / 10; b.na = Math.round(nA); b.nd = Math.round(nD);
    for (const a of A.concat(X)) { a.xp = Math.min(300, a.xp + .8); if (count(a.u) < .6) { kill(st, a); continue; } if (a.mor < .15 && side(st, b, a.o) === 0) { const t = a.from; ev(st, { e: 'retreat', p: b.p, pid: a.o, pr: 1, txt: 'Войско дрогнуло и отступает' }); if (a.o >= 0 && t !== undefined && t !== a.p && enterable(st, a, t)) retreat(world, st, a, t); else kill(st, a); } }
    const la = st.armies.filter(a => a.bt === b.id && !side(st, b, a.o)), ld = st.armies.some(a => a.bt === b.id && side(st, b, a.o));
    if (!la.length) end(st, b, false); else if (!ld && b.mil <= 0 && (b.phase !== 'siege' || b.stores <= 0 || camp?.climb > 0)) { if (holdKeep(st, b, v)) continue; end(st, b, true); conquer(world, st, b, la); }
  }
}
const sum = l => { const u = {}; for (const k of D.UK) { u[k] = 0; for (const a of l) u[k] += a.u[k]; } return u; };
function hurt(st, l, n, loss, pl) { if (n < .01 || loss <= 0) return; const F = Math.min(1, loss / n); for (const a of l) { const f = F / (1 + heroK(st, a, 'def')); for (const k of D.UK) { a.u[k] *= 1 - f; if (a.u[k] < .05) a.u[k] = 0; } const o = plOf(st, a.o); a.mor = Math.max(0, a.mor - f * .9 * (1 - Math.min(.8, (o ? mod(o, 'morale') : 0) + heroK(st, a, 'morale')))); } }
function blessed(st, b) { let a = 1, d = 1; for (const f of st.fields) if (f.k === 'bless' && f.p === b.p) { if (side(st, b, f.pid)) d = Math.max(d, 1 + .25 * f.x); else a = Math.max(a, 1 + .25 * f.x); } return [a, d]; }
function end(st, b, won) { st.battles.splice(st.battles.indexOf(b), 1); for (const a of st.armies) if (a.bt === b.id) { a.bt = 0; if (!won && !a.path.length) a.mode = 'hold'; } if (!won) ev(st, { e: 'repelled', p: b.p, pid: st.prov[b.p].o, to: b.aid, pr: 1, txt: 'Нападение отбито' }); }

function conquer(world, st, b, la) {
  const p = b.p, v = st.prov[p], prev = v.o; let win = la[0]; for (const a of la) if (might(plOf(st, a.o), a) > might(plOf(st, win.o), win)) win = a; const o = win.o;
  if (o < 0) { // дикари грабят и уходят
    if (prev >= 0) { v.pop = Math.max(2, v.pop * .6); v.gar = 0; v.mood = Math.max(0, v.mood - 25); const pl = st.players[prev]; pl.res.gold = Math.max(0, pl.res.gold - 40); pl.res.food = Math.max(0, pl.res.food - 60); ev(st, { e: 'raid', p, pid: prev, pr: 1, txt: 'Дикари разграбили провинцию' }); }
    for (const a of la) kill(st, a); return;
  }
  if (prev >= 0 && !war(st, prev, o)) return; // помогли союзнику отбиться
  if (prev < 0 && v.gar < 1 && !v.kind && !v.lv && b.did < 0 && b.mil <= 0 && !v.wasGar) { /* бой в чистом поле */ }
  const wasCap = prev >= 0 && st.players[prev].cap === p, kind = v.kind;
  if (kind === 'lair') { const pl = st.players[o], g = 150 * pl.era; pl.res.gold += g; pl.res.know += 40 * pl.era; Object.assign(v, { kind: '', gar: 0 }); ev(st, { e: 'lair', p, pid: o, pr: 1, txt: `Логово разорено: ${g} золота и ${40 * pl.era} знаний` }); return; }
  if (prev < 0 && !kind) { v.gar = 0; return; }
  if (kind === 'tribe') v.kind = '';
  Object.assign(v, { o, gar: 1, unrest: prev < 0 ? 15 : D.WAR.unrest, mood: 45, q: [], tr: [], auto: false, role: v.role || 'bal' }); if (!v.lv) { v.lv = 1; v.pop = 5; } else v.pop = Math.max(3, v.pop * .75);
  if (v.b.length && prev >= 0 && rand(st) < .4) v.b.splice(Math.floor(rand(st) * v.b.length), 1);
  ev(st, { e: 'taken', p, pid: o, to: prev, pr: 1, txt: kind === 'shrine' ? 'Святыня взята' : prev < 0 ? 'Племя присоединено' : 'Провинция захвачена' });
  if (prev >= 0) { ev(st, { e: 'lost', p, pid: prev, to: o, pr: wasCap ? 0 : 1, txt: wasCap ? 'Столица пала!' : 'Провинция потеряна' }); if (st.players[prev].team !== st.players[o].team) st.op[prev][o] = Math.max(-100, st.op[prev][o] - 8); if (wasCap) fallCap(world, st, prev, o); }
}
/** Падение столицы: двор переезжает, пока есть земли. */
function fallCap(world, st, o, by) {
  const pl = st.players[o]; pl.capLost++; for (const r of ['gold', 'food', 'wood', 'stone', 'iron', 'weap']) { const x = pl.res[r] > 0 ? pl.res[r] * .35 : 0; pl.res[r] -= x; st.players[by].res[r] += x; }
  let b = -1; for (let p = 0; p < world.nP; p++) if (st.prov[p].o === o && (b < 0 || st.prov[p].pop > st.prov[b].pop)) b = p;
  if (b >= 0) { pl.cap = b; ev(st, { e: 'capmove', p: b, pid: o, pr: 0, txt: 'Двор бежал: у царства новая столица' }); return; }
  pl.alive = false; ev(st, { e: 'fallen', p: pl.cap, pid: o, pr: 0, txt: `Царство «${pl.name}» пало` });
  for (const a of st.armies.slice()) if (a.o === o) { a.bt = 0; kill(st, a); }
}

/** Снабжение, боевой дух, автонабор, логова — раз в секунду. */
export function upkeepTick(world, st) {
  const S5 = st.tick % 25 === 0;
  if (S5) { const near = [];
    for (const a of st.armies) { if (a.o < 0) continue; const pl = st.players[a.o], t = pl.team; let d = near[t]; if (!d) { const src = []; for (let p = 0; p < world.nP; p++) if (st.prov[p].o >= 0 && st.players[st.prov[p].o].team === t) src.push(p); d = near[t] = bfs(world, src); } a.far = d[a.p] - D.WAR.range - mod(pl, 'supply'); } }
  for (const a of st.armies.slice()) {
    if (a.o < 0) continue;
    const camp = st.prov[a.p].camp;
    if (camp?.o===a.o && camp.until>st.time && a.to<0 && !a.sea) {
      a.sup=Math.min(1,a.sup+.08);
      if(!a.bt) a.mor=Math.min(1,a.mor+.025);
    } else if (a.far > 0) a.sup = Math.max(0, a.sup - .012 / (1 + heroK(st, a, 'supply')) * (1 + cold(climate(world, st, a.p)) * (1 - coverage(st.players[a.o])))); else a.sup = Math.min(1, a.sup + .05);
    if (a.sup <= 0) { for (const k of D.UK) a.u[k] *= 1 - D.WAR.attr * (1 + a.far * .3); if (count(a.u) < .6) { kill(st, a); continue; } }
    if (!a.bt) a.mor = Math.min(a.sup > 0 ? 1 : .5, a.mor + .012);
  }
  // автонабор: войско растёт само до выбранной доли населения
  if (S5) for (const pl of st.players) { const k = D.DRAFTK[pl.draft]; if (!k || !pl.alive || (pl.sol || 0) >= (pl.pop || 0) * k || pl.res.gold < 60 || (pl.rate.gold || 0) < -1.5) continue;
    for (let p = 0; p < world.nP; p++) { const v = st.prov[p]; if (v.o !== pl.id || (v.tr && v.tr.length) || v.pop < 8) continue; const o = []; for (const b of v.b) if (!b.off) for (const u of D.UK) if (D.UNIT[u].at === b.k && D.UNIT[u].era <= pl.era && u !== 'siege') o.push(u); if (!o.length) continue; train(st, p, o[Math.floor(rand(st) * o.length)], 2); } }
  if (st.time >= Math.max(600, st.opts.peace || 0) && st.time % 15 === 0) raids(world, st);
}

export function raids(world, st) {
  // Одна цель на державу независимо от числа логов. Старые отряды тоже учитываем.
  const busy = new Set(st.armies.filter(a=>a.o<0).map(a=>a.victim ?? st.prov[a.path.at(-1) ?? (a.to>=0?a.to:a.p)]?.o));
  for (let p=0; p<world.nP; p++) {
    const v=st.prov[p];
    if (v.kind!=='lair' || v.o>=0 || v.restUntil>st.time || rand(st)>.12) continue;
    const d=bfs(world,[p]);
    let b=-1;
    for (let q=0; q<world.nP; q++) {
      const o=st.prov[q].o;
      if (o<0 || d[q]<1 || d[q]>4 || busy.has(o) || st.players[o].safeUntil>st.time) continue;
      if (b<0 || d[q]<d[b]) b=q;
    }
    if (b<0) continue;
    const victim=st.prov[b].o;
    const a=newArmy(st,-1,p,{spear:Math.min(24,Math.round(4+st.time/180)),sword:Math.min(12,Math.floor(st.time/300))});
    const path=findPath(world,st,a,b);
    if (!path || path.length>5 || path.slice(0,-1).some(q=>st.prov[q].o>=0 || st.prov[q].gar>=1)) continue;
    Object.assign(a,{path,mode:'raid',victim});
    st.armies.push(a);
    busy.add(victim);
    st.players[victim].safeUntil=st.time+420;
    v.restUntil=st.time+660;
    ev(st,{e:'lairraid',p:b,pid:victim,pr:1,txt:'Дикари вышли в набег · следующая волна не раньше чем через 7 мин'});
  }
}
/** Поставить бойцов в обучение (оплата сразу). Возвращает, сколько вышло. */
export function train(st, p, u, n) {
  const v = st.prov[p], pl = st.players[v.o], U = D.UNIT[u]; let m = Math.min(n, Math.floor((v.pop - 4) / U.pop)); for (const r of D.RES) if (U.cost[r]) m = Math.min(m, Math.floor(pl.res[r] / U.cost[r])); if (m <= 0) return 0;
  for (const r of D.RES) if (U.cost[r]) pl.res[r] -= U.cost[r] * m; v.pop -= U.pop * m; if (!v.tr) v.tr = []; const l = v.tr[v.tr.length - 1]; if (l && l.u === u) l.n += m; else v.tr.push({ u, n: m, t: 0 }); return m;
}
