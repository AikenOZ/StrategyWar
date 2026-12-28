// Переправы привязаны к переходам между двумя соседними землями.
// Неизменные русла выводятся из карты, в сохранение попадают только работы и мосты.
import { TPP } from './hex.js';
import { hash2 } from './rng.js';
import { RG } from './data.js';
import { climate, seasonal, SEASON, YEAR, yearPhase } from './weather.js';

const cache = new WeakMap();
const edgeKey = (a, b) => a < b ? a + '-' + b : b + '-' + a;

function geography(w) {
  const cached = cache.get(w);
  if (cached) return cached;
  const edges = new Map(), banks = Array.from({ length: w.nP }, () => []);
  for (let tile = 0; tile < w.nT; tile++) {
    const strength = w.river[tile], down = w.parent[tile], p = Math.floor(tile / TPP);
    if (!strength || !w.land[p] || down < 0 || !w.river[down]) continue;
    for (let d = 0; d < 6; d++) {
      const neighbor = w.tnb[tile * 6 + d], q = Math.floor(neighbor / TPP);
      if (p === q || neighbor < 0 || w.t[neighbor] <= 1 || !w.nb[p].includes(q)) continue;
      const a = Math.min(p, q), b = Math.max(p, q), A = w.prov[a], B = w.prov[b];
      // Пересекаются ли отрезок A→B и течение tile→down? Считаем в целых
      // осевых координатах. Русло, идущее вдоль дороги, её не перегораживает.
      const x = B.q - A.q, y = B.r - A.r, u = w.tq[tile] - A.q, v = w.tr[tile] - A.r;
      const dx = w.tq[down] - w.tq[tile], dy = w.tr[down] - w.tr[tile];
      const det = x * dy - y * dx, flow = Math.sign(det), len = Math.abs(det);
      const road = (u * dy - v * dx) * flow, river = (u * y - v * x) * flow;
      if (!det || 4 * road < len || 4 * road > 3 * len || river < 0 || river > len) continue;
      const key = edgeKey(a, b), prev = edges.get(key);
      // При меандре выбираем самое широкое русло, при равенстве — меньший tile.
      if (prev && prev.strength >= strength) continue;
      const ford = strength === 1 || (strength === 2 && hash2(a, b, w.seed + 901) < .25);
      edges.set(key, { key, a, b, tile, down, strength, ford, flow });
    }
  }
  const all = [...edges.values()].sort((e, f) => e.a - f.a || e.b - f.b);
  for (const e of all) { banks[e.a].push(e); banks[e.b].push(e); }
  const result = { all, banks };
  cache.set(w, result);
  return result;
}

export const crossings = w => geography(w).all;
export const crossingsAt = (w, p) => geography(w).banks[p] || [];
/** flow=1 — по пути a→b вода течёт направо, flow=-1 — налево. */
export function crossing(w, p, q) {
  if (p === q || !Number.isInteger(p) || !Number.isInteger(q)) return null;
  const bank = geography(w).banks[p];
  if (bank) for (const e of bank) if (e.a === q || e.b === q) return e;
  return null;
}

export function bridgeCost(e, act) {
  if (act === 'burn') return { gold: 10 };
  const k = act === 'repair' ? 6 : 12;
  return { wood: (3 + e.strength) * k, stone: e.strength * k };
}
export const bridgeTime = (e, act) => act === 'burn' ? 0 : (2 + e.strength) * (act === 'repair' ? 4 : 8);

// Время задаёт симуляция. Клиенты после переподключения видят тот же прогноз.
const RISE = 8 * 60, FALL = RISE + 120, WARNING = RISE - 120;
const highWater = phase => phase >= RISE && phase < FALL;
// В старых кампаниях паводок повторялся каждые 15 минут. Сохраняем тот же
// календарь после загрузки, чтобы скорость марширующих армий осталась верной.
const floodPhase = st => seasonal(st) ? yearPhase(st) : st.opts?.campaign === true ? st.time % SEASON : -1;
const flooded = st => highWater(floodPhase(st));
export function floodForecast(st) {
  const phase = floodPhase(st);
  if (phase < 0) return null;
  const active = highWater(phase);
  const next = active ? FALL : phase < RISE ? RISE : (seasonal(st) ? YEAR : SEASON) + RISE;
  return { active, warning: phase >= WARNING && phase < RISE, seconds: Math.ceil(next - phase) };
}

function floodTick(w, st) {
  const phase = floodPhase(st);
  if (phase === WARNING) {
    st.events.push({ e: 'flood', pr: 1, txt: 'Через 2 минуты паводок. Успейте перейти реку или построить мост' });
    return;
  }
  if (phase !== RISE && phase !== FALL) return;
  const high = phase === RISE;
  st.events.push({ e: 'flood', pr: 1, txt: high
    ? 'Паводок на 2 минуты. Без мостов переправы медленнее, атака с реки слабее'
    : 'Вода спала. Броды снова мелкие' });
  for (const a of st.armies) {
    if (a.to < 0 || !(a.T > 0)) continue;
    const e = crossing(w, a.p, a.to);
    if (!e) continue;
    const b = st.bridges?.[e.key], pontoon = st.players[a.o]?.tech.includes('pontoon');
    a.T *= delay(e, b, pontoon, high) / delay(e, b, pontoon, !high);
  }
}

function delay(e, bridge, pontoon, high) {
  if (!e || bridge?.status === 'ready') return 1;
  const debris = bridge?.status === 'ruined' ? bridge.t : bridge?.debris;
  const wait = (e.ford && !high ? .15 : .45) + (high ? .4 : .15) * e.strength + (debris > 0 ? .7 : 0);
  return 1 + wait * (pontoon ? .25 : 1);
}
export function frozen(w,st,p,q) {
  const e=crossing(w,p,q);
  return !!e && st.bridges?.[e.key]?.status!=='ready' && climate(w,st,p)?.temp<=-5 && climate(w,st,q)?.temp<=-5;
}
/** Даже широкая река проходима. Армии могут навести временный настил. */
export function crossingTime(w, st, p, q, pontoon = false) {
  const e = crossing(w, p, q);
  return frozen(w,st,p,q) ? 1 : e ? delay(e, st.bridges?.[e.key], pontoon, flooded(st)) : 1;
}
export function crossingAttack(w, st, p, q, pontoon = false) {
  if (pontoon || frozen(w,st,p,q)) return 1;
  const e = crossing(w, p, q);
  if (!e || st.bridges?.[e.key]?.status === 'ready') return 1;
  const guard = st.prov[q].gar >= 1 ? .08 : 0;
  const high = flooded(st);
  return 1 - (e.ford && !high ? .04 : .12) - (high ? .08 : .04) * e.strength - guard;
}

// Пройденная доля пути остаётся прежней. Меняется скорость на оставшемся участке.
export function equipPontoons(w, st, pid) {
  for (const a of st.armies) {
    if (a.o !== pid || a.to < 0 || !(a.T > 0)) continue;
    a.T *= crossingTime(w, st, a.p, a.to, true) / crossingTime(w, st, a.p, a.to);
  }
}

function retime(st, key, before, after) {
  for (const army of st.armies) {
    if (army.to < 0 || !(army.T > 0) || edgeKey(army.p, army.to) !== key) continue;
    const tech = st.players[army.o]?.tech.includes('pontoon');
    const k = tech ? .25 : 1;
    army.T *= (1 + (after - 1) * k) / (1 + (before - 1) * k);
  }
}
const contested = (st, p) => st.prov[p].unrest > 0 || st.battles.some(b => b.p === p);
const notify = (st, pid, p, txt) => st.events.push({ e: 'bridge', pid, p, pr: 1, txt });

/** Приказы с подконтрольного берега p. Один мост обслуживает оба направления. */
export function bridgeOrder(w, st, pid, c) {
  const { p, to, act } = c, pl = st.players[pid], e = crossing(w, p, to);
  if (!e || !['build', 'repair', 'burn'].includes(act)) return { err: 'Здесь нет такой переправы' };
  if (!pl?.alive || st.prov[p].o !== pid) return { err: 'Нужен свой берег' };
  const old = st.bridges?.[e.key];
  if (act === 'build' && old) return { err: old.status === 'ruined' ? 'Мост можно починить' : 'Здесь уже есть мост или идут работы' };
  if (act === 'repair' && old?.status !== 'ruined') return { err: 'Чинить можно только разрушенный мост' };
  if (act === 'burn') {
    if (old?.status !== 'ready') return { err: 'Здесь нет целого моста' };
    if (st.prov[p].gar < 1 && !st.armies.some(a => a.o === pid && a.p === p && a.to < 0))
      return { err: 'Для подрыва нужен гарнизон или армия на берегу' };
  } else if (contested(st, p)) return { err: 'Строители ждут конца боя или бунта на берегу' };
  const cost = bridgeCost(e, act);
  for (const [r, n] of Object.entries(cost)) if (pl.res[r] < n)
    return { err: `Нужно ${n} ${RG[r]}, есть ${Math.floor(pl.res[r])}` };
  return { fn: () => {
    for (const [r, n] of Object.entries(cost)) pl.res[r] -= n;
    const status = act === 'burn' ? 'ruined' : act === 'repair' ? 'repairing' : 'building';
    const T = act === 'burn' ? 30 : bridgeTime(e, act);
    const bridge = { status, pid, p, to, t: T, T };
    if (act === 'repair' && old.t > 0) bridge.debris = old.t;
    (st.bridges ??= {})[e.key] = bridge;
    if (act === 'burn') {
      retime(st, e.key, 1, delay(e, bridge, false, flooded(st)));
      const txt = 'Мост подорван. Обломки замедлят переправу на 30 с';
      notify(st, pid, p, txt);
      const other = st.prov[to].o;
      if (other >= 0 && other !== pid) notify(st, other, to, txt);
    }
  } };
}

/** Раз в игровую секунду. Бой прерывает работы до его конца, потеря берега отменяет заказ. */
export function bridgeTick(w, st) {
  floodTick(w, st);
  const high = flooded(st);
  for (const key in st.bridges) {
    const b = st.bridges[key];
    if (b.status === 'ready' || (b.status === 'ruined' && !b.t)) continue;
    const e = crossing(w, b.p, b.to);
    if (!e || e.key !== key) { delete st.bridges[key]; continue; }
    const before = delay(e, b, false, high);
    if (b.debris > 0) b.debris--;
    if (b.status === 'ruined') b.t--;
    else if (st.prov[b.p].o !== b.pid || !st.players[b.pid]?.alive) {
      notify(st, b.pid, b.p, 'Берег потерян. Работы на переправе прекращены');
      if (b.status === 'building') delete st.bridges[key];
      else { b.status = 'ruined'; b.t = b.debris || 0; b.T = 30; delete b.debris; }
    } else if (!contested(st, b.p) && --b.t <= 0) {
      notify(st, b.pid, b.p, b.status === 'repairing' ? 'Мост восстановлен' : 'Мост построен');
      b.status = 'ready'; b.t = 0; delete b.debris;
    }
    const after = delay(e, st.bridges[key], false, high);
    if (after !== before) retime(st, key, before, after);
  }
}
