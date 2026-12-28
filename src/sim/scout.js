// Разведчики: отдельные всадники, не войско. Открывают земли и ищут залежи, могут погибнуть.
import * as D from './data.js';
import { war, can, pay, lack, stepTime, mod } from './rules.js';
import { bfs } from './state.js';
import { R, RESN } from './worldgen.js';
import { tide } from './weather.js';
import { passTiles,walkable } from './passes.js';
import { TPP } from './hex.js';
import { rand } from './rng.js';

export const SCOUT = { n: 'Разведчик', cost: { gold: 15, food: 20 }, max: 4, risk: { lair: .3, tribe: .08, foe: .15, tower: .35 } };
export const FINDS = [R.IRON, R.GOLD, R.STONE, R.HORSE, R.FISH, R.GAME, R.MANA];
export const JOBS = { explore: 'Исследует окрестности', find: 'Ищет', go: 'В пути', idle: 'Ждёт приказа', home: 'Возвращается' };
export const scoutLimit = pl => Math.min(SCOUT.max, 1 + (pl.stage == null || pl.stage >= 1 ? 1 : 0) + (pl.era >= 2 ? 1 : 0) + (mod(pl, 'sight') ? 1 : 0));
export const scoutsOf = (st, pid) => (st.scouts || []).filter(x => x.o === pid);
const rider = o => ({ o, u: { spear: 0, sword: 0, bow: 0, horse: 1, siege: 0, mage: 0 } });
const bit = (st, o) => 1 << st.players[o].team;

/** Известные залежи: по одной записи на провинцию и ресурс, ближние первыми. */
export function finds(world, st, pid) {
  const pl = st.players[pid], d = bfs(world, [pl.cap]), out = [];
  for (let p = 0; p < world.nP; p++) {
    if (!world.land[p] || !(st.prov[p].seen & bit(st, pid))) continue; const at = new Map();
    for (let s = 0; s < TPP; s++) { const r = world.res[p * TPP + s]; if (r) { const f = at.get(r); if (f) f.n++; else at.set(r, { p, r, s, n: 1, dist: d[p] < 0 ? 99 : d[p] }); } }
    out.push(...at.values());
  }
  return out.sort((a, b) => a.dist - b.dist || a.p - b.p || a.r - b.r);
}

/** Кратчайший путь по суше: разведчик проходит и через чужие земли. */
function distances(world,st,start) {
  const d=new Int32Array(world.nP).fill(-1),q=[start]; d[start]=0;
  for(let i=0;i<q.length;i++) for(const p of world.nb[q[i]]) {
    if(d[p]<0 && passTiles(world,st,q[i],p).length) { d[p]=d[q[i]]+1; q.push(p); }
  }
  return d;
}
function route(world,st, from, to) {
  const d = distances(world,st,to); if (d[from] < 0) return null; const path = []; let p = from;
  while (p !== to) { let b = -1; for (const o of world.nb[p]) if (d[o] === d[p] - 1 && passTiles(world,st,p,o).length && (b < 0 || o < b)) b = o; if (b < 0) return null; path.push(p = b); }
  return path;
}
/** Ближайшая земля, рядом с которой есть неизведанное; другие разведчики её не дублируют. */
function frontier(world, st, x) {
  const d = distances(world,st,x.p), h = bfs(world, [st.players[x.o].cap]), m = bit(st, x.o); let best = -1, bs = Infinity;
  const taken = new Set(st.scouts.filter(y => y !== x && y.o === x.o && y.path.length).map(y => y.path[y.path.length - 1]));
  for (let p = 0; p < world.nP; p++) {
    if (d[p] < 1 || taken.has(p)) continue; let dark = st.prov[p].seen & m ? 0 : 1;
    for (const o of world.nb[p]) if (!(st.prov[o].seen & m)) dark++; if (!dark) continue;
    const s = d[p] * 3 + (h[p] < 0 ? 99 : h[p]) - Math.min(4, dark); if (s < bs) { bs = s; best = p; }
  }
  return best;
}

function localPath(w,st,p,from,to) {
  const base=p*TPP, queue=[from], prev=new Map([[from,-1]]);
  for(let i=0;i<queue.length && !prev.has(to);i++) for(let j=0;j<6;j++) {
    const b=w.tnb[6*(base+queue[i])+j]-base;
    if(b>=0 && b<TPP && walkable(w,st,base+b) && !prev.has(b)) { prev.set(b,queue[i]); queue.push(b); }
  }
  const path=[];
  if(prev.has(to)) for(let a=to;a!==from;a=prev.get(a)) path.unshift(a);
  return path;
}
function direct(w,st,x,path,goal) {
  x.path=path;
  x.goal=goal;
  x.local=localPath(w,st,x.p,x.s||0,path.length || x.to>=0 ? 0 : goal??0);
  x.progress=0;
}

export function scoutOrder(world, st, i, c) {
  const pl = st.players[i];
  if (c.act === 'hire' || c.act === 'dispatch') {
    const directed = c.act === 'dispatch';
    const path = directed && Number.isInteger(c.p) && world.land[c.p] ? route(world,st,pl.cap,c.p) : null;
    if (directed && !path) return {err:'Нет сухопутного пути'};
    if (scoutsOf(st, i).length >= scoutLimit(pl)) return { err: 'Больше разведчиков пока не нанять: ' + scoutLimit(pl) };
    if (!can(pl, SCOUT.cost)) return { err: lack(pl, SCOUT.cost) };
    return { fn() { pay(pl, SCOUT.cost); (st.scouts ??= []).push({ id: st.nextId++, o: i, p: pl.cap, to: -1, k: 0, T: 1, path: path || [], job: directed?'go':'explore', r: 0 }); } };
  }
  const x = (st.scouts || []).find(y => y.id === c.id && y.o === i); if (!x) return { err: 'Нет такого разведчика' };
  const start = x.to >= 0 ? x.to : x.p;
  if (c.act === 'explore') return { fn() { x.job = 'explore'; x.r = 0; direct(world,st,x,[],null); } };
  if (c.act === 'find') return FINDS.includes(c.r) ? { fn() { x.job = 'find'; x.r = c.r; direct(world,st,x,[],null); } } : { err: 'Такого не ищут' };
  if (c.act === 'go' || c.act === 'recall') {
    const p = c.act === 'go' ? c.p : pl.cap;
    if (!Number.isInteger(p) || p < 0 || p >= world.nP || !world.land[p]) return { err: 'Туда не пройти' };
    const goal=c.act==='go' ? c.s : null;
    if(goal!=null && (!Number.isInteger(goal)||goal<0||goal>=TPP||!world.reachable[p*TPP+goal] || goal!==0 && !localPath(world,st,p,0,goal).length)) return {err:'Выбери доступную клетку суши'};
    const path = route(world,st, start, p); if (!path) return { err: 'Пути нет' };
    return { fn() { x.job = c.act === 'go' ? 'go' : 'home'; x.r = 0; direct(world,st,x,path,goal); } };
  }
  return { err: 'Неизвестный приказ' };
}

/** Движение — каждый тик. */
export function scoutTick(world, st) {
  if (!st.scouts?.length) return; const gone = new Set();
  for (const x of st.scouts) {
    const pl = st.players[x.o]; if (!pl.alive) { gone.add(x.id); continue; }
    if(x.local?.length) {
      x.progress+=2/D.TPS;
      if(x.progress>=1) { x.s=x.local.shift(); x.progress-=1; }
      continue;
    }
    if (x.to < 0) {
      if (!x.path.length) {
        if (x.job === 'home') { gone.add(x.id); continue; }
        if (x.job === 'go') x.job = 'idle';
        if (x.job === 'idle' || st.tick % D.TPS) continue;
        const p = frontier(world, st, x), path = p < 0 ? null : route(world,st, x.p, p);
        if (!path?.length) { st.events.push({ e: 'scout', p: x.p, pid: x.o, pr: 1, txt: x.job === 'find' ? 'Разведчик всё обошёл. Не найдено: ' + RESN[x.r].toLowerCase() : 'Разведчик исследовал все доступные земли' }); x.job = 'idle'; continue; }
        x.path = path;
      }
      if (!passTiles(world,st,x.p,x.path[0]).length) { x.path=[]; x.job='idle'; delete x.goal; continue; }
      x.low=tide(st).low;
      x.to = x.path.shift(); x.k = 0; x.T = stepTime(world, st, rider(x.o), x.p, x.to) * .8;
    }
    x.k += 1 / (D.TPS * x.T); if (x.k < 1) continue;
    x.p = x.to; x.to = -1; x.k = 0; x.s=0; look(world, st, x);
    if(!x.path.length && x.goal!=null) x.local=localPath(world,st,x.p,0,x.goal);
    if (caught(st, x)) { gone.add(x.id); st.events.push({ e: 'scoutlost', p: x.p, pid: x.o, pr: 1, txt: 'Разведчик погиб' }); }
  }
  if (gone.size) st.scouts = st.scouts.filter(x => !gone.has(x.id));
}
function look(world, st, x) {
  const m = bit(st, x.o), names = []; let found = -1, at = -1;
  for (const p of [x.p, ...world.nb[x.p]]) {
    if (st.prov[p].seen & m) continue; st.prov[p].seen |= m;
    for (let s = 0; s < TPP; s++) { const r = world.res[p * TPP + s]; if (!r) continue;
      if (r === x.r && found < 0) found = p; if (r !== R.FISH && r !== R.GAME && !names.includes(RESN[r])) { names.push(RESN[r]); if (at < 0) at = p; } }
  }
  if (x.job === 'find' && found >= 0) { st.events.push({ e: 'find', p: found, pid: x.o, r: x.r, pr: 1, txt: 'Разведчик нашёл: ' + RESN[x.r].toLowerCase() }); x.job = 'idle'; x.r = 0; x.path = []; }
  else if (names.length) st.events.push({ e: 'find', p: at, pid: x.o, pr: 2, txt: 'Разведаны залежи: ' + names.join(', ').toLowerCase() });
}
function caught(st, x) {
  const v = st.prov[x.p]; let k = 0;
  if (v.o >= 0) { if (war(st, v.o, x.o)) k = v.b.some(b => b.k === 'watchtower' && !b.off) ? SCOUT.risk.tower : SCOUT.risk.foe; }
  else if (v.kind === 'lair') k = SCOUT.risk.lair; else if (v.kind === 'tribe') k = SCOUT.risk.tribe;
  return k > 0 && rand(st) < k;
}
