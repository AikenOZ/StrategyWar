import { TPP } from './hex.js';
import { T } from './worldgen.js';

// На лесной клетке четыре дерева, как в подробном режиме карты. Запись
// нужна только для начатого сруба или пня. Весь остальной лес задаёт карта.
const WORK = 36, REGROW = 120;
const key = (tile, tree) => tile * 4 + tree;
const matches = (a, b) => a && b && a.tile === b.tile && a.tree === b.tree;

export function treeAlive(st, tile, tree) {
  return !(st?.forest?.[key(tile, tree)]?.until > st?.time);
}

export function forestMask(st, tile) {
  if (!st?.forest) return 15;
  let mask = 0;
  for (let i = 0; i < 4; i++) if (treeAlive(st, tile, i)) mask |= 1 << i;
  return mask;
}

export function forestTargets(w, st, p, s) {
  const list = [], owner = st.prov[p]?.o;
  if (!(owner >= 0) || !Number.isInteger(s) || s < 1 || s >= TPP) return list;
  for (let d = 0; d < 6; d++) {
    const tile = w.tnb[(p * TPP + s) * 6 + d];
    if (tile < 0 || w.t[tile] !== T.FOREST || w.river[tile]) continue;
    const v = st.prov[Math.floor(tile / TPP)], slot = tile % TPP;
    if (!slot || (v.o >= 0 && v.o !== owner) || v.b.some(b => b.s === slot) ||
        v.q.some(j => j.k === 'build' && j.s === slot)) continue;
    for (let tree = 0; tree < 4; tree++) {
      const cut = st.forest?.[key(tile, tree)];
      list.push({ tile, tree, seconds: Math.max(0, Math.ceil((cut?.until || 0) - st.time)),
        progress: (cut?.work || 0) / WORK });
    }
  }
  return list;
}

export function woodcutOrder(w, st, pid, { p, s, tile, tree }) {
  if (!Number.isInteger(p) || st.prov[p]?.o !== pid) return { err: 'Нужна своя провинция' };
  const b = st.prov[p].b.find(b => b.k === 'lumber' && b.s === s);
  if (!b) return { err: 'На участке нет лесопилки' };
  if (tile === -1) return { fn: () => { delete b.target; delete b.cutting; } };
  const target = forestTargets(w, st, p, s).find(t => t.tile === tile && t.tree === tree);
  if (!target) return { err: 'Выбери дерево рядом с лесопилкой на своей или свободной земле' };
  if (target.seconds) return { err: 'Дерево вырастет через ' + target.seconds + ' с' };
  return { fn: () => { b.target = { tile, tree }; delete b.cutting; } };
}

function choose(w, st, p, b) {
  const live = forestTargets(w, st, p, b.s).filter(t => !t.seconds);
  return live.find(t => matches(t, b.target)) || live.find(t => matches(t, b.cutting)) ||
    live.find(t => t.progress) || live[0];
}

// При нехватке спелого леса остаётся сбор хвороста. Это сохраняет возможность
// отстроиться на старте даже с единственной лесной клеткой под лесопилкой.
export function forestYield(w, st, p, b) {
  return choose(w, st, p, b) ? 1 : .25;
}

/** Один раз в секунду для работающей лесопилки. Две бригады могут
 * закончить один сруб вместе. Общая выработка хранится на самом дереве. */
export function harvestWood(w, st, p, b) {
  if (b.off || !b.w) return 0;
  const t = choose(w, st, p, b);
  if (!matches(t, b.target)) delete b.target;
  if (!t) {
    delete b.cutting;
    b.st = 'Нет взрослых деревьев рядом. Сбор хвороста — 25%';
    return .25;
  }
  if (!matches(t, b.cutting)) b.cutting = { tile: t.tile, tree: t.tree };
  const i = key(t.tile, t.tree), forest = st.forest ??= {};
  const work = (forest[i]?.work || 0) + b.w;
  if (work >= WORK) {
    forest[i] = { until: st.time + REGROW };
    st.forestRev = (st.forestRev || 0) + 1;
    delete b.cutting;
    delete b.target;
  } else {
    forest[i] = { work, last: st.time };
  }
  return 1;
}

/** До распределения рабочих. Заброшенный надрез заживает за тот же срок. */
export function forestTick(st) {
  if (!st.forest) return;
  let left = 0;
  for (const i in st.forest) {
    const cut = st.forest[i];
    if ((cut.until ?? cut.last + REGROW) > st.time) { left++; continue; }
    if (cut.until) st.forestRev = (st.forestRev || 0) + 1;
    delete st.forest[i];
  }
  if (!left) delete st.forest;
}
