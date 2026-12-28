// ИИ «Пантеона». Работает только у хоста: think(state) раз в тик возвращает [{pid,cmd}].
// Думает по очереди: разные игроки и разные заботы — на разных тиках. Видит только то, что видит его команда.
import { check } from '../sim/cmds.js';
import { war, ally } from '../sim/rules.js';
import { bfs, known, sees } from './know.js';
import { eco } from './eco.js';
import { mil, threats, general } from './mil.js';
import { dip, team } from './dip.js';
import { profileOf } from './profiles.js';

/** Уровни: лёгкий, обычный, сильный, безжалостный. Ресурсы и цены одинаковы. */
export const LEVELS = [
  { lvl: 0, period: 15, builds: 1, qmax: 1, claims: 1, react: .45, K: 1.0, army: .12, raises: 1, reach: 2, aggr: .25, moves: 3 },
  { lvl: 1, period: 9, builds: 2, qmax: 2, claims: 1, react: .8, K: 1.28, army: .17, raises: 2, reach: 3, aggr: .5, moves: 6 },
  { lvl: 2, period: 5, builds: 3, qmax: 2, claims: 2, react: 1, K: 1.36, army: .21, raises: 3, reach: 4, aggr: .7, moves: 8 },
  { lvl: 3, period: 4, builds: 4, qmax: 2, claims: 3, react: 1, K: 1.28, army: .25, raises: 4, reach: 5, aggr: .9, moves: 10 },
];
import { navy } from './navy.js';
import { court } from './court.js';
const PLAN = ['mil', 'eco', 'mil', 'eco', 'dip'];

export function createAI(world) {
  const humanOffers = new Map();
  const w = world; let mem = new Map(), lastSt = null, lastTick = -1;
  // Общая цель разведки на просторных картах — центр материка.
  // Ориентир вычисляется из географии, без доступа к чужим столицам.
  let centre = -1, distance = Infinity;
  for (let p = 0; p < w.nP; p++) {
    const { x, z } = w.prov[p], d = x * x + z * z;
    if (w.land[p] && d < distance) { centre = p; distance = d; }
  }
  const inland = bfs(w, [centre]);
  const memOf = pid => { let m = mem.get(pid); if (!m) mem.set(pid, m = { r: (pid * 2654435761 + 12345) >>> 0, step: pid, tgt: null, pings: [] }); return m; };

  function ctx(st, pid, out) {
    const pl = st.players[pid], L = LEVELS[pl.level] || LEVELS[1], m = memOf(pid), mine = [];
    for (let p = 0; p < w.nP; p++) if (st.prov[p].o === pid) mine.push(p);
    const dHome = bfs(w, mine, 12), near = [], border = new Set();
    for (let p = 0; p < w.nP; p++) if (dHome[p] === 1) { near.push(p); for (const o of w.nb[p]) if (dHome[o] === 0) border.add(o); }
    const enemies = [], nearFoe = new Set(); for (const o of st.players) if (o.id !== pid && o.alive && war(st, pid, o.id)) enemies.push(o.id);
    for (let p = 0; p < w.nP; p++) { const o = st.prov[p].o; if (o >= 0 && o !== pid && dHome[p] <= L.reach && known(st, pid, p)) nearFoe.add(o); }
    // Точки контакта до появления общей границы. Учитываем только
    // видимые колонны и стройки, в том числе в нейтральных землях.
    const encounters = new Set(nearFoe);
    if (w.islands) for(const other of st.players) if(other.id!==pid && other.alive && known(st,pid,other.cap)) encounters.add(other.id);
    for (const a of st.armies) if (a.o >= 0 && a.o !== pid && dHome[a.p] <= L.reach && sees(st, pid, a.p)) encounters.add(a.o);
    for (const p of near) {
      const claim = st.prov[p].claim;
      if (claim && claim.o !== pid && sees(st, pid, p)) encounters.add(claim.o);
    }
    // лидер чужих команд и его близость к победе
    let leader = -1, ls = -1; for (const o of st.players) if (o.alive && o.team !== pl.team) { const s = o.provs * 3 + o.era * 6 + o.tech.length; if (s > ls) { ls = s; leader = o.id; } }
    const leaderNear=leader>=0 && st.players.some(x=>x.pressure?.by===leader);
    const danger=pl.pressure ? st.players[pl.pressure.by].team : -1;
    const c = { w, st, pid, pl, L, m, inland, humanOffers, profile: profileOf(pl), mine, danger, dHome, near, border, enemies, nearFoe, leader, leaderNear, res: { ...pl.res }, got: new Set(), out, nMoves: 0, front: -1, needSiege: !!m.needSiege };
    // Вдали от других царств обе службы продвигают одну линию снабжения.
    // Хребты и заливы обходим по суше. Вражеские столицы под туманом не ищем.
    c.encounters = encounters;
    // Валовой доход золота и «лишняя» казна: больше пяти минут дохода сверх запаса
    let inc = 0; const fg = pl.flow?.gold || {}; for (const k in fg) if (fg[k] > 0) inc += fg[k];
    c.income = inc; c.rich = pl.res.gold > Math.max(500, inc * 300);
    c.advance = st.size > 0 && mine.length >= 5 && !enemies.some(id => nearFoe.has(id));
    c.distance = Math.min(...mine.map(p => inland[p]));
    c.cmd = (cmd, cost) => {
      if (cmd.t === 'move' && c.nMoves >= L.moves) return false;
      if (cost) for (const k in cost) if (cost[k] > 0 && !(c.res[k] >= cost[k])) return false;
      const r = check(w, st, pid, cmd); if (!r.ok) return false;
      if (cmd.t === 'move') c.nMoves++;
      if (cost) for (const k in cost) c.res[k] -= cost[k]; out.push({ pid, cmd }); return true;
    };
    c.threat = threats(c);
    if (enemies.length) { const src = []; for (let p = 0; p < w.nP; p++) { const o = st.prov[p].o; if (o >= 0 && enemies.includes(o) && known(st, pid, p) && dHome[p] <= 6) src.push(p); }
      if (src.length) { const d = bfs(w, src, 8); for (const p of mine) if (c.front < 0 || d[p] < d[c.front]) c.front = p; } }
    return c;
  }

  function think(st) {
    const out = []; if (!st || st.over) return out;
    if (st !== lastSt || st.tick < lastTick) { mem = new Map(); humanOffers.clear(); lastSt = st; }
    lastTick = st.tick;
    // метки союзников-людей: в событиях последнего тика
    for (const e of st.events || []) if (e.e === 'ping' && e.pid >= 0 && st.players[e.pid] && st.players[e.pid].kind === 'human')
      for (const pl of st.players) if (pl.kind === 'ai' && pl.alive && ally(st, pl.id, e.pid)) { const m = memOf(pl.id); m.pings.push({ p: e.p, k: e.k, pid: e.pid, t: st.time }); m.urgent = true; }
    if (st.paused) return out;
    const ais = st.players.filter(p => p.kind === 'ai' && p.alive);
    ais.forEach((pl, k) => {
      const L = LEVELS[pl.level] || LEVELS[1], m = memOf(pl.id);
      if (m.urgent) { m.urgent = false; const c = ctx(st, pl.id, out); team(c); m.needSiege = c.needSiege; return; }
      if ((st.tick + k) % L.period) return;
      const c = ctx(st, pl.id, out), what = PLAN[m.step++ % PLAN.length];
      if (what === 'mil') { navy(c); mil(c); } else if (what === 'eco') eco(c); else { dip(c); team(c); court(c); }
      m.needSiege = c.needSiege;
    });
    // армии людей в режиме «Полководец»
    if (st.tick % 10 === 7) for (const pl of st.players) if (pl.kind === 'human' && pl.alive && st.armies.some(a => a.o === pl.id && a.auto)) general(ctx(st, pl.id, out));
    return out;
  }
  return { think, memory: () => mem };
}
