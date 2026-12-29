// Приказы войскам: нападение со сбором у границы и режимы «нападение», «оборона», «стоять».
import * as D from './data.js';
import { war, ally, count, might, defence, findPath, stepTime } from './rules.js';
import { bfs, newArmy } from './state.js';

export const STANCES = { attack: 'Нападение', defend: 'Оборона', hold: 'Стоять', border:'К границе', patrol:'Патруль' };
export const stanceOf = a => a.stance || (a.auto ? 'defend' : 'hold');
export const GATHER_MAX = 150; // секунд ждём отставших
const int = Number.isInteger;

/** Есть ли в провинции кого бить или что обыскать. */
export function isTarget(st, pid, p) {
  const v = st.prov[p];
  if (v.o >= 0) return war(st, pid, v.o);
  return v.gar >= 1 || v.kind === 'ruin' || st.armies.some(a => a.p === p && a.to < 0 && war(st, a.o, pid));
}
const calm = (st, pid, p) => { const v = st.prov[p]; return v.o >= 0 ? ally(st, pid, v.o) : v.gar < 1; };

/** Место сбора: соседняя с целью безопасная земля, куда быстрее всего подойдут все. */
export function gatherPlace(world, st, pid, p, armies) {
  const ds = armies.map(a => bfs(world, [a.p]));
  let best = -1, bs = Infinity;
  for (const q of world.nb[p]) {
    if (!world.land[q] || !calm(st, pid, q)) continue;
    let far = 0; for (const d of ds) far = Math.max(far, d[q] < 0 ? 999 : d[q]);
    const own = st.prov[q].o >= 0 ? 0 : 1, s = far * 2 + own;
    if (s < bs || s === bs && q < best) { bs = s; best = q; }
  }
  return best;
}
export const clearPlan = a => { if (a.plan) { a.keep = a.plan.k; delete a.plan; } };
function strike(world, st, a, p) {
  clearPlan(a);
  const path = findPath(world, st, a, p); if (!path?.length) return false;
  a.path = path; a.mode = 'attack'; return true;
}

/** Отделить n бойцов в новый отряд, сохраняя пропорции родов войск. Остальные остаются на месте. */
export function detach(st, a, n) {
  const all = count(a.u); if (n >= all - .5) return a;
  const u = {}, rest = []; let left = n;
  for (const k of D.UK) { const x = a.u[k] * n / all; u[k] = Math.floor(x); left -= u[k]; rest.push([x - u[k], k]); }
  rest.sort((x, y) => y[0] - x[0] || (x[1] < y[1] ? -1 : 1));
  while (left > 0) { let ok = false; for (const [, k] of rest) if (left > 0 && a.u[k] - u[k] >= 1) { u[k]++; left--; ok = true; } if (!ok) break; }
  if (count(u) < 1) return a;
  for (const k of D.UK) a.u[k] -= u[k];
  const b = newArmy(st, a.o, a.p, u); Object.assign(b, { mor: a.mor, sup: a.sup, xp: a.xp }); if (a.stance) { b.stance = a.stance; b.post = a.p; }
  st.armies.push(b); return b;
}

/** Команда assault: проверка и действие. n — сколько бойцов взять из каждого отряда ids; без n идут целиком. */
export function assaultOrder(world, st, i, c) {
  const p = c.p;
  if (!int(p) || p < 0 || p >= world.nP || !world.land[p]) return { err: 'Туда не пройти' };
  if (!Array.isArray(c.ids) || !c.ids.length || c.ids.length > 32 || !c.ids.every(int)) return { err: 'Выбери войско' };
  if (!(st.prov[p].seen & (1 << st.players[i].team))) return { err: 'Сначала разведай эти земли' };
  const o = st.prov[p].o;
  if (o >= 0 && ally(st, i, o)) return { err: 'Это свои или союзные земли' };
  if (o >= 0 && !war(st, i, o)) return { err: 'Мир с этим царством: сначала объяви войну' };
  if (!isTarget(st, i, p)) return { err: 'Там некого атаковать' };
  if (c.n !== undefined && (!Array.isArray(c.n) || c.n.length !== c.ids.length || !c.n.every(x => int(x) && x > 0))) return { err: 'Сколько бойцов отправить?' };
  const ids = new Map(c.ids.map((id, k) => [id, c.n ? c.n[k] : 0])), all = st.armies.filter(a => ids.has(a.id) && a.o === i && !a.bt);
  const part = a => ids.get(a.id) > 0 && ids.get(a.id) < count(a.u) - .5;
  if (all.some(a => a.to >= 0 && part(a))) return { err: 'Отряд в пути идёт только целиком. Сначала останови его' };
  if (!all.length) return { err: 'Свободных отрядов нет' };
  const go = all.filter(a => findPath(world, st, a, p)?.length);
  if (!go.length) return { err: 'Пути нет' };
  return { fn() {
    for (let k = 0; k < go.length; k++) if (part(go[k])) go[k] = detach(st, go[k], ids.get(go[k].id));
    const s = c.gather && go.length > 1 ? gatherPlace(world, st, i, p, go) : -1;
    for (const a of go) {
      directOrder(a,p);
      const path = s >= 0 ? findPath(world, st, a, s) : null;
      if (!path) { strike(world, st, a, p); continue; }
      a.plan = { p, s, t: st.time, k: !!a.keep }; a.keep = true; a.path = path; a.mode = 'move';
    }
  } };
}

/** Команда stance: режим сразу для нескольких отрядов. */
export function stanceOrder(st, i, c) {
  if (typeof c.v !== 'string' || !Object.hasOwn(STANCES, c.v)) return { err: 'Нет такого режима' };
  if (!Array.isArray(c.ids) || c.ids.length > 32 || !c.ids.every(int)) return { err: 'Выбери войско' };
  const ids = new Set(c.ids), my = st.armies.filter(a => ids.has(a.id) && a.o === i);
  if (!my.length) return { err: 'Нет такой армии' };
  return { fn() { for (const a of my) {
    if (a.chase || ['patrol','border'].includes(c.v) || ['patrol','border'].includes(a.stance)) {
      directOrder(a,a.p); a.path=[];
    }
    a.stance = c.v; a.auto = false; a.post = a.path.length ? a.path[a.path.length - 1] : a.to >= 0 ? a.to : a.p;
  } } };
}
/** Прямой приказ игрока: сбор отменяется, пост обороны переносится. */
export function directOrder(a, post) {
  clearPlan(a); delete a.hunt; delete a.chase;
  if (a.stance==='patrol' || a.stance==='border') a.stance='hold';
  if (a.stance) a.post = post;
}

export function visibleEnemy(st,pid,a) {
  const mask=1<<st.players[pid].team;
  return !!a && !a.sea && war(st,pid,a.o) && !!((st.prov[a.p].vis | (st.prov[a.to]?.vis || 0)) & mask);
}
export function chaseOrder(world,st,pid,{ids,target}) {
  const foe=st.armies.find(x=>x.id===target);
  if (!visibleEnemy(st,pid,foe)) return {err:'Выбери видимый вражеский отряд'};
  if (!Array.isArray(ids) || ids.length>32 || !ids.every(int)) return {err:'Выбери отряды'};
  const p=foe.to>=0 ? foe.to : foe.p;
  const orders=st.armies.filter(a=>a.o===pid && ids.includes(a.id) && !a.bt && !a.sea)
    .map(a=>({a,path:findPath(world,st,a,p)})).filter(x=>x.path);
  if(!orders.length) return {err:'Свободных войск с сухопутным путём нет'};
  return {fn(){
    for (const {a,path} of orders) {
      directOrder(a,p);
      Object.assign(a,{path,chase:{target,p},stance:'hold',mode:'attack',auto:false});
    }
    st.events.push({e:'plan',p,pid,pr:1,txt:'На перехват отправлено отрядов · '+orders.length});
  }};
}

// Прокладываем дозор только по своим владениям. Сначала идём на угрожаемую границу.
function frontier(w,st,a) {
  if(st.prov[a.p].o!==a.o) return;
  const queue=[a.p], prev=new Map([[a.p,-1]]), edges=[];
  for(let i=0;i<queue.length;i++) {
    const p=queue[i];
    let score=0;
    for(const q of w.nb[p]) {
      const owner=st.prov[q].o;
      if(owner===a.o) {
        if(!prev.has(q)) { prev.set(q,p); queue.push(q); }
      } else if(!ally(st,a.o,owner)) {
        const danger=sees(st,a,q) && ((owner>=0 && war(st,a.o,owner)) ||
          st.armies.some(x=>x.p===q && x.to<0 && war(st,a.o,x.o)));
        score=Math.max(score,danger?3:1);
      }
    }
    if(score || w.ports[p].length) edges.push({p,score});
  }
  if (!edges.length) return;
  // Отряды делят границу между собой: где уже стоят свои, туда идут в последнюю очередь.
  const load=new Map();
  for(const x of st.armies) if(x!==a && x.o===a.o && x.stance==='border' && !x.bt && !x.sea) {
    const p=x.path.length ? x.path[x.path.length-1] : x.to>=0 ? x.to : x.p; load.set(p,(load.get(p)||0)+1);
  }
  const worth=e=>(e.score+.1)/(1+(load.get(e.p)||0));
  let dest=edges.reduce((b,e)=>worth(e)>worth(b)+1e-9 ? e : b, edges.find(e=>e.p===a.p) || edges[0]).p;
  if(a.stance==='patrol') {
    edges.sort((x,y)=>x.p-y.p);
    const at=edges.findIndex(e=>e.p===a.p);
    if(at>=0) dest=edges[(at+1)%edges.length].p;
  }
  const path=[];
  for(let p=dest;p!==a.p;p=prev.get(p)) path.push(p);
  if(path.length) { a.mode='move'; a.path=path.reverse(); }
}

/** Раз в секунду. */
export function ordersTick(world, st) {
  for(const a of st.armies) if(a.chase) {
    const foe=st.armies.find(x=>x.id===a.chase.target);
    if(a.bt || !visibleEnemy(st,a.o,foe)) {
      if(a.bt || (foe && !war(st,a.o,foe.o))) a.path=[];
      delete a.chase;
      continue;
    }
    const p=foe.to>=0 ? foe.to : foe.p;
    if(p!==a.chase.p || (!a.path.length && a.to<0)) {
      const path=findPath(world,st,a,p);
      if(!path) { delete a.chase; a.path=[]; continue; }
      a.path=path; a.chase.p=p;
    }
  }
  const plans = new Map();
  for (const a of st.armies) if (a.plan) {
    const k = a.o + ':' + a.plan.p + ':' + a.plan.s, l = plans.get(k); if (l) l.push(a); else plans.set(k, [a]);
  }
  for (const l of plans.values()) gather(world, st, l);
  if (st.tick % (D.TPS * 2) === 0) for (const a of st.armies)
    if (a.o >= 0 && !a.bt && a.to < 0 && !a.path.length && !a.plan && !a.hunt) {
      if (a.stance === 'attack') hunt(world, st, a); else if (a.stance === 'defend') guard(world, st, a);
      else if(a.stance==='patrol' || a.stance==='border') frontier(world,st,a);
    }
}
function gather(world, st, l) {
  const { p, s } = l[0].plan, pid = l[0].o, o = st.prov[p].o;
  if (!isTarget(st, pid, p) || o >= 0 && !war(st, pid, o)) {
    for (const a of l) { clearPlan(a); a.path = []; }
    st.events.push({ e: 'plan', p, pid, pr: 2, txt: 'Нападение отменено: цель исчезла' }); return;
  }
  const ready = []; let late = false, since = st.time;
  for (const a of l) {
    since = Math.min(since, a.plan.t);
    if (a.bt) { clearPlan(a); continue; }
    if (a.to < 0 && !a.path.length) { if (a.p === s) ready.push(a); else clearPlan(a); } else late = true;
  }
  if (!ready.length || late && st.time - since < GATHER_MAX) return;
  // Выходят вместе и идут со скоростью самого медленного, чтобы ударить разом.
  let T = 0; for (const a of ready) T = Math.max(T, stepTime(world, st, a, s, p));
  for (const a of ready) { clearPlan(a); a.path = []; a.to = p; a.k = 0; a.T = T; a.mode = 'attack'; }
  for (const a of l) if (a.plan) strike(world, st, a, p);
  st.events.push({ e: 'plan', p, pid, pr: 1, txt: 'Войска собрались и пошли на приступ' });
}
const sees = (st, a, p) => (st.prov[p].vis & (1 << st.players[a.o].team)) !== 0;
const strong = (st, a, p, k) => { const m = might(st.players[a.o], a), d = defence(st, p, a.o); return m >= d * k ? d : -1; };

/** Режим нападения: ближайшая посильная цель не дальше двух переходов. Мир не нарушается. */
function hunt(world, st, a) {
  if (a.mor < .7 || a.sup < .5 || count(a.u) < 1) return;
  const d = bfs(world, [a.p]); let best = -1, bs = Infinity;
  for (let p = 0; p < world.nP; p++) {
    if (d[p] < 1 || d[p] > 2 || !sees(st, a, p) || !isTarget(st, a.o, p)) continue;
    const def = strong(st, a, p, 1.3); if (def < 0) continue;
    const s = d[p] * 40 + def; if (s < bs) { bs = s; best = p; }
  }
  if (best >= 0) strike(world, st, a, best);
}
/** Режим обороны: бьём пришельцев рядом с постом, потом возвращаемся. */
function guard(world, st, a) {
  a.post ??= a.p; const d = bfs(world, [a.post]); let best = -1, bs = Infinity;
  for (let p = 0; p < world.nP; p++) {
    if (d[p] < 0 || d[p] > 2 || p === a.p) continue; const o = st.prov[p].o; if (o < 0 || !ally(st, a.o, o)) continue;
    let foe = 0; for (const x of st.armies) if ((x.to < 0 ? x.p : x.to) === p && war(st, x.o, a.o) && sees(st, a, x.p)) foe += might(x.o >= 0 ? st.players[x.o] : null, x);
    if (!foe || might(st.players[a.o], a) < foe * .8) continue;
    const s = d[p] * 40 - (o === a.o ? 20 : 0); if (s < bs) { bs = s; best = p; }
  }
  const to = best >= 0 ? best : a.p !== a.post && calm(st, a.o, a.post) ? a.post : -1;
  if (to < 0) return; const path = findPath(world, st, a, to); if (path?.length) { a.path = path; a.mode = 'move'; }
}
