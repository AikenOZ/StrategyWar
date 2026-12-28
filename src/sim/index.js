import { seedIslands, voyagesTick } from './voyages.js';
// Точка входа симуляции. Всё детерминировано: одинаковые команды дают одинаковое состояние.
import * as D from './data.js';
import { makeWorld } from './worldgen.js';
import * as S from './state.js';
import { econ } from './econ.js';
import { bridgeTick } from './river.js';
import { frontierTick } from './frontier.js';
import { weatherTick } from './weather.js';
import { fleetTick } from './fleet.js';
import { moveTick, battleTick, upkeepTick } from './war.js';
import { vision, goalsTick } from './gods.js';
import { dipTick } from './diplo.js';
import { sagaTick } from './saga.js';
import { chronicleNotes } from './chronicle.js';
import { ordersTick } from './orders.js';
import { scoutTick } from './scout.js';
import { homeTick } from './home.js';
import { realmTick, cartMove } from './realm.js';
import { beastMove, beastTick } from './beasts.js';
import { applyCommand, check } from './cmds.js';
import { war, ally } from './rules.js';
export { makeWorld, applyCommand, check };
export const { serialize, hash } = S;
export function deserialize(str) {
  const st = S.deserialize(str);
  st.wonders=[]; st.shrine.team=-1; st.shrine.t=0;
  if(!st.fleet) for(const v of st.prov) {
    for(const b of v.b) if(['moat','stakes'].includes(b.k)) (v.forts??={})[b.k]=b.lv;
    v.b=v.b.filter(b=>!['moat','stakes'].includes(b.k));
    for(const j of v.q) if(['moat','stakes'].includes(j.b)) { j.k='fort'; j.lv??=1; delete j.s; }
  }
  st.fleet??=[];
  for (const a of st.armies) for (const k of D.UK) a.u[k] ??= 0;
  let bot = 0;
  for (const pl of st.players) {
    pl.ration ??= 1;
    if (pl.kind === 'ai') pl.personality ??= bot++;
    for (const r of D.RES) { pl.res[r] ??= 0; pl.rate[r] ??= 0; }
  }
  return st;
}

export function createGame(world, cfg) {
  const st = S.createGame(world, cfg); st.fleet=[]; seedIslands(world,st);
  st.market = { ...D.MARKET }; st.wonders = []; st.casts = []; st.peaceOver = st.opts.peace <= 0; delete st.wonder;
  st.speed = [.5, 1, 2, 4].includes(st.opts.speed) ? st.opts.speed : 1;
  let bot = 0;
  for (const pl of st.players) {
    pl.ration = 1;
    if (pl.kind === 'ai') pl.personality = bot++;
  }
  vision(world, st); econ0(world, st); return st;
}
function econ0(world, st) { for (const pl of st.players) { let n = 0; for (const v of st.prov) if (v.o === pl.id) n++; pl.provs = n; pl.store = D.ECON.store; for (const r of D.RES) pl.rate[r] = 0; } }

export function step(world, st, cmds) {
  st.events = []; for (const { pid, cmd } of cmds) applyCommand(world, st, pid, cmd);
  if (st.paused || st.over) return; st.tick++; st.time = st.tick / D.TPS;
  if (st.tick % D.TPS === 0) { weatherTick(st); bridgeTick(world, st); frontierTick(world,st); }
  fleetTick(world,st);
  moveTick(world, st); scoutTick(world, st); beastMove(world, st); cartMove(world, st);
  if (st.tick % D.TPS === 0) {
    voyagesTick(world,st);
    econ(world, st); battleTick(world, st); upkeepTick(world, st); ordersTick(world, st); homeTick(st); realmTick(world, st); beastTick(world, st); claims(world, st);
    for (const f of st.fields) f.t--; st.fields = st.fields.filter(f => f.t > 0);
    for (const r of Object.keys(D.MARKET)) st.market[r] = Math.min(D.MARKET[r] * 4, Math.max(D.MARKET[r] * .3, st.market[r] + (D.MARKET[r] - st.market[r]) * D.ECON.drift * .25));
    vision(world, st); if (st.tick % 25 === 0) dipTick(world, st); goalsTick(world, st); sagaTick(world, st);
  }
  chronicleNotes(st);
}
function claims(world, st) {
  for (let p = 0; p < world.nP; p++) {
    const v = st.prov[p], c = v.claim; if (!c) continue; const pl = st.players[c.o];
    if (v.o >= 0 || !pl.alive || st.armies.some(a => a.p === p && a.to < 0 && war(st, a.o, c.o))) { v.claim = null; continue; }
    if(c.mine?.t>0) {
      if(--c.mine.t>0) continue;
      for(const [k,n] of Object.entries(c.mine.yieldOre)) pl.res[k]+=n;
      st.events.push({e:'mined',p,pid:c.o,pr:1,txt:'Горные работы завершены. Поселенцы в пути'});
    }
    if(c.mine && c.mine.t===0) { c.mine.t=-1; continue; }
    if(--c.t>0) continue;
    if(c.mine) v.b.push({k:c.mine.k,s:c.mine.s,lv:1,w:0,off:false,st:''});
    v.claim = null; const ruin = v.kind === 'ruin';
    Object.assign(v, { o: c.o, lv: 1, pop: D.SETTLE_NEW.pop, mood: 65, gar: 1, kind: v.kind === 'shrine' ? 'shrine' : '' }); if (ruin) pl.res.gold += 60 * pl.era;
    st.events.push({ e: 'settled', p, pid: c.o, pr: 2, txt: 'Основан хутор' + (ruin ? `, в руинах нашли ${60 * pl.era} золота` : '') });
  }
}
