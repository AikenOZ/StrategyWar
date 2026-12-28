import * as D from './data.js';
import { ally, can, lack, pay, war } from './rules.js';
import { burnNear, sortie } from './engines.js';

export const fortLevel = (v, k) => v.forts?.[k] || v.b.find(b => b.k === k && !b.off)?.lv || 0;
export const TACTICS = {
  normal: { n: 'Осада', d: 'Равномерный обстрел и подступ к воротам' },
  storm: { n: 'Штурм', d: 'По стене +80%, по гарнизону +100%. Ответный огонь +55%' },
  blockade: { n: 'Блокада', d: 'Запас уходит вдвое быстрее. Обе стороны стреляют слабее, машины стоят' }
};
export const DEFENCE = {
  repair: { n: 'Заделать бреши', cost: { wood: 25, stone: 20 }, d: 'Вернуть 25% прочности стене' },
  oil: { n: 'Горящая смола', cost: { wood: 30, gold: 15 }, d: 'Атакующие теряют 12% войска. Сжигает таран и лестницы. Против блокады не действует' },
  sortie: { n: 'Вылазка', cost: { weap: 5 }, d: 'Сжечь самую ценную машину врага. Гарнизон теряет десятую часть' }
};
export function beginSiege(b, v) {
  b.phase = 'siege'; b.tactic = 'normal'; b.stores = 260 + 160 * fortLevel(v, 'granary');
  b.maxStores = b.stores; b.cd = {}; b.eng = {}; b.eq = []; b.auto = true;
}

export const CONVOY = { cost: { food: 75, wood: 10 }, supply: 60, cooldown: 90 };
const drain = b => (b.tactic === 'blockade' ? 2 : 1) + (b.ring === 6 ? 2 : b.ring >= 3 ? 1 : 0);
export const hungerIn = b => Math.ceil((b.stores || 0) / drain(b));

// Соседняя провинция даёт выход на дорогу. Все параметры обоза входят в снимок боя.
function depot(st, pid, q) {
  const v = st.prov[q];
  return v.o === pid && !st.battles.some(b => b.p === q) &&
    (fortLevel(v, 'granary') || fortLevel(v, 'bakery'));
}
export function convoyRoute(w, st, pid, p) {
  const v = st.prov[p], carts = st.players[pid].tech.includes('carts');
  let best = null;
  for (const q of w.nb[p]) {
    if (!depot(st, pid, q)) continue;
    const road = !!(v.road && st.prov[q].road);
    const eta = (road ? 12 : 24) - (carts ? 6 : 0);
    if (!best || eta < best.eta) best = { from:q, pid, eta, guarded:road && carts };
  }
  return best;
}
export function convoyOrder(w, st, pid, p) {
  if (!Number.isInteger(p) || !w.land[p]) return { err:'Укажи крепость' };
  const b = st.battles.find(x => x.p === p && x.phase === 'siege'), v = st.prov[p];
  if (!b?.cd || v.whp <= 0 || !ally(st, pid, v.o)) return { err:'Нужна своя или союзная крепость в осаде' };
  if (b.convoy) return { err:'Обоз уже в пути' };
  if (b.cd.convoy > st.time) return { err:'Новый обоз через ' + Math.ceil(b.cd.convoy-st.time) + ' с' };
  if (b.stores >= b.maxStores) return { err:'Гарнизон полностью снабжён' };
  const route = convoyRoute(w, st, pid, p), pl = st.players[pid];
  if (!route) return { err:'Нужен свой амбар или пекарня по соседству, вне боя' };
  if (b.tactic === 'blockade' && !route.guarded) return { err:'Для прорыва нужны Повозки и дороги с обеих сторон' };
  if (!can(pl, CONVOY.cost)) return { err:lack(pl, CONVOY.cost) };
  return { fn:() => {
    pay(pl, CONVOY.cost);
    b.cd.convoy = st.time + CONVOY.cooldown;
    b.convoy = route;
    st.events.push({ e:'convoy', pid, to:v.o, p, pr:1, txt:pl.name + ' отправляет обоз в крепость' });
  }};
}
function deliver(st, b, v) {
  const c = b.convoy;
  if (!c || --c.eta > 0) return;
  const blocked = b.tactic === 'blockade';
  const arrived = ally(st, c.pid, v.o) && depot(st, c.pid, c.from) && (!blocked || c.guarded);
  const gain = Math.min(b.maxStores - b.stores, CONVOY.supply / (blocked ? 2 : 1));
  if (arrived) b.stores += gain;
  delete b.convoy;
  st.events.push({ e:'convoy', pid:c.pid, to:v.o, p:b.p, pr:1,
    txt:arrived ? 'Обоз доставил припасы · +' + gain : 'Путь отрезан, обоз потерян' });
}

export function siegeOrder(st, i, { p, k }) {
  const b = st.battles.find(x => x.p === p && x.phase === 'siege');
  const v = st.prov[p];
  if (!b || v.whp <= 0 || !b.cd) return { err: 'Здесь нет осады' };
  if (typeof k === 'string' && Object.hasOwn(TACTICS, k)) {
    if (b.aid !== i || !war(st, i, v.o)) return { err: 'Приказ отдаёт предводитель осады' };
    if (b.tactic === k) return { err: 'Тактика уже выбрана' };
    if (b.cd.switch > st.time) return { err: 'Смена тактики через ' + Math.ceil(b.cd.switch - st.time) + ' с' };
    return { fn: () => {
      b.tactic = k; b.cd.switch = st.time + 12;
      st.events.push({ e: 'tactic', p, pid: i, to: v.o, txt: st.players[i].name + ' • ' + TACTICS[k].n, pr: 1 });
    } };
  }
  if (v.o !== i || typeof k !== 'string' || !Object.hasOwn(DEFENCE, k)) return { err: 'Требуется комендант крепости' };
  const action = DEFENCE[k], pl = st.players[i];
  if (b.cd[k] > st.time) return { err: 'Готовность через ' + Math.ceil(b.cd[k] - st.time) + ' с' };
  if (k === 'repair' && v.whp >= D.WALL[v.wall].hp) return { err: 'Стены целы' };
  if (k === 'oil' && b.tactic === 'blockade') return { err: 'Враг отошёл от стен' };
  if (k === 'sortie' && b.mil < 5) return { err: 'Гарнизон слишком мал для вылазки' };
  if (!can(pl, action.cost)) return { err: lack(pl, action.cost) };
  return { fn: () => {
    pay(pl, action.cost); b.cd[k] = st.time + 45;
    if (k === 'repair') {
      const hp = D.WALL[v.wall].hp;
      v.whp = Math.min(hp, v.whp + .25 * hp);
    } else if (k === 'sortie') { sortie(st, b, v); return; } else for (const a of st.armies) if (a.bt === b.id && war(st, i, a.o)) {
      for (const u of D.UK) a.u[u] *= .88;
    }
    if (k === 'oil') burnNear(st, b, v);
    st.events.push({ e: 'defence', p, pid: i, to: b.aid, txt: k === 'repair' ? 'Стена укреплена' : 'Смола обожгла нападающих', pr: 1 });
  } };
}

export function siegeTick(st, b, v, defenders) {
  if (!b.cd) beginSiege(b, v);
  deliver(st, b, v);
  const closed = b.tactic === 'blockade', assault = b.tactic === 'storm';
  if (b.stores > 0) {
    b.stores = Math.max(0, b.stores - drain(b));
    if (!b.stores) st.events.push({ e: 'famine', p: b.p, pid: v.o, to: b.aid, txt: 'В крепости кончилось продовольствие', pr: 1 });
  } else {
    b.mil *= .974;
    if (b.mil < .4) b.mil = 0;
    for (const a of defenders) for (const k of D.UK) a.u[k] *= .986;
  }
  const moat = fortLevel(v, 'moat');
  return {
    wall: (closed ? 0 : assault ? 1.8 : 1) * (moat ? .8 - .1 * moat : 1),
    attack: closed ? .15 : assault ? 2 : 1,
    returnFire: closed ? .12 : assault ? 1.55 : 1
  };
}
