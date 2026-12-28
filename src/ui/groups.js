import { check } from '../sim/cmds.js';
import { declare } from '../sim/diplo.js';

// Группы живут в интерфейсе текущей партии. На хост уходят обычные
// приказы отдельным армиям, в том числе для добавления точек маршрута.
export function sendGroup(G,ids,act,params={}) {
  for (let i=0;i<ids.length;i+=32)
    G.session.send({t:'group',act,ids:ids.slice(i,i+32),...params});
}

export function createGroups(G) {
  const slots = new Map();
  const owned = ids => [...new Set(ids)].filter(id => G.army(id)?.o === G.pid);
  const current = () => owned(G.view.group?.length ? G.view.group : [G.sel.army]);

  function select(ids, focus = false) {
    const group = owned(ids);
    if (!group.length) {
      G.view.group = [];
      G.panel.close();
      return;
    }
    const a = G.army(group[0]);
    G.select({ army: a.id, p: a.p });
    G.view.group = group.length > 1 ? group : [];
    if (focus) G.focus(a.p);
  }
  function toggle(id) {
    if (G.army(id)?.o !== G.pid) return;
    const ids = current();
    select(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  }
  function box(start, end) {
    const x0 = Math.min(start.clientX, end.clientX), x1 = Math.max(start.clientX, end.clientX);
    const y0 = Math.min(start.clientY, end.clientY), y1 = Math.max(start.clientY, end.clientY);
    const ids = G.R.armyPoints().filter(({ x, y }) => x >= x0 && x <= x1 && y >= y0 && y <= y1).map(a => a.id);
    const units=G.R.unitPoints?.().filter(({x,y})=>x>=x0 && x<=x1 && y>=y0 && y<=y1)||[];
    if(!ids.length && units.length) {
      const ships=units.filter(x=>x.ship).map(x=>x.id);
      if(ships.length) return G.select({fleet:[...new Set([...(start.shiftKey?G.sel.fleet||[]:[]),...ships])]});
      return G.select({p:units[0].p,scout:units[0].id});
    }
    select(start.shiftKey ? [...current(), ...ids] : ids);
  }
  function shortcut(n, recall) {
    if (recall) {
      const ids = owned(slots.get(n) || []);
      if (ids.length) select(ids, true);
      else G.feed.toast('Группа ' + n + ' пуста');
    } else {
      const ids = current();
      if (!ids.length) return G.feed.toast('Сначала выбери свои армии');
      slots.set(n, ids);
      G.feed.toast('Группа ' + n + ' сохранена · армий ' + ids.length + ' · вызов Alt+' + n);
    }
  }
  return { current, toggle, box, shortcut, select };
}

/** Проверяем путь после возможного объявления войны на копии дипломатии.
 * Если все отряды заблокированы, войну начинать незачем. */
export function planMarch(G, ids, p, queue, enemy = null) {
  let st = G.st;
  if (enemy != null) {
    st = { ...st, rel: structuredClone(st.rel), op: st.op.map(row => row.slice()), events: [] };
    declare(st, G.pid, enemy);
  }
  const orders = [];
  let reason = '';
  for (const a of ids) {
    const cmd = { t: 'move', a, p, q: queue, keep: ids.length > 1 };
    const result = check(G.world, st, G.pid, cmd);
    if (result.ok) orders.push(cmd);
    else reason ||= result.err;
  }
  return { orders, reason };
}

/** «Собрать всех сюда»: свободные отряды идут в p, стоящие там объединяются.
 * Прибывших объединяет gatherTick, пока сбор не закончится. */
export function gatherAll(G, p) {
  const st = G.st, free = st.armies.filter(a => a.o === G.pid && !a.bt);
  let sent = 0, reason = '';
  for (const a of free) {
    if (a.p === p && a.to < 0) continue;
    const r = check(G.world, st, G.pid, { t: 'move', a: a.id, p, keep: false });
    if (r.ok) { G.session.send({ t: 'move', a: a.id, p, keep: false }); sent++; } else reason ||= r.err;
  }
  G.view.gather = { p, until: st.time + 300 };
  gatherTick(G);
  return { sent, reason };
}
export function gatherTick(G) {
  const g = G.view.gather, st = G.st; if (!g) return;
  if (st.time > g.until) { G.view.gather = null; return; }
  const here = st.armies.filter(a => a.o === G.pid && a.p === g.p && a.to < 0 && !a.path.length && !a.bt);
  if (here.length > 1) {
    const cmd = { t: 'merge', a: here[0].id, b: here[1].id };
    if (check(G.world, st, G.pid, cmd).ok) G.session.send(cmd);
  }
  const away = st.armies.some(a => a.o === G.pid && !a.bt && (a.p !== g.p || a.to >= 0));
  if (!away && here.length <= 1) G.view.gather = null;
}
