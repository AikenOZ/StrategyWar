import * as sim from './sim/index.js';
import { createAI } from './ai/index.js';
import { PROFILES } from './ai/profiles.js';
import { AI_COLORS, HUMAN_LIMIT, MAX_BOTS, MIN_BOTS, MAX_SLOTS, uidHash, slot } from './net/lobby.js';
import { DOMAINS } from './sim/data.js';
import { SIZES } from './sim/worldgen.js';

export const BUILD = 'pantheon-0.11.0';
export const botCount = n => Number.isInteger(n) ? Math.min(MAX_BOTS, Math.max(MIN_BOTS, n)) : MIN_BOTS;

function teamFor(mode, i) {
  if (mode === 'coop') return 0;
  if (mode === 'pairs') return i % 2;
  return i;
}

export function matchSlots(me, cfg) {
  const people = Array.from({ length: HUMAN_LIMIT }, (_, i) => slot(i ? 'open' : 'human', i, {
    team: teamFor(cfg.mode, i), ...(i ? {} : { name: me.name, u: uidHash(me.uid), connected: true, domain: cfg.domain ?? 'harvest' })
  }));
  return people.concat(Array.from({ length: botCount(cfg.ai) }, (_, n) => slot('ai', HUMAN_LIMIT + n, {
    name: PROFILES[n].name, domain: PROFILES[n].domain, color: AI_COLORS[n], level: cfg.level ?? 1
  })));
}

export function configure(session, cfg, me) {
  const wanted = matchSlots(me, cfg);
  session.setCfg({ size: cfg.size, opts: { season: cfg.season ?? 0, campaign: cfg.campaign === 1, speed: cfg.speed, peace: cfg.peace, mode: cfg.mode } });
  for (let i = 0; i < Math.max(session.lobby.slots.length, wanted.length); i++) {
    if (!session.lobby.slots[i]) session.addSlot('ai');
    if (i < HUMAN_LIMIT) session.edit({ team: wanted[i].team, ...(i ? {} : { domain: cfg.domain, name: me.name }) }, i);
    else session.edit(wanted[i] || { kind: 'closed' }, i);
  }
}

// Только ведущий вызывает think. На остальные компьютеры идут обычные команды.
export function matchAdapter() {
  let world, ai;
  function setup(seed, size, count, islands=false, outlands=true) {
    if (!Number.isInteger(seed) || !Number.isInteger(size) || !SIZES[size]) throw Error('Некорректная карта');
    if (!world || world.seed !== seed || world.size !== size || world.islands!==islands || world.outlands!==outlands || world.nP !== (count ?? SIZES[size].nP)) world = sim.makeWorld(seed, size, count, islands, outlands);
    if (count && world.nP !== count) throw Error('Размер карты не совпадает с сохранением');
    ai = createAI(world);
  }
  return {
    get world() { return world; },
    create(cfg) {
      const humans = cfg.slots.filter(s => s.kind === 'human').length;
      const bots = cfg.slots.filter(s => s.kind === 'ai').length;
      if (!humans || humans > HUMAN_LIMIT || bots !== botCount(bots) || humans + bots !== cfg.slots.length)
        throw Error('В партии могут участвовать от 1 до 4 игроков и от 4 до 6 правителей ИИ');
      setup(cfg.seed, cfg.size);
      const domains = Object.keys(DOMAINS);
      const slots = cfg.slots.map((x, i) => ({ ...x, domain: Object.hasOwn(DOMAINS, x.domain) ? x.domain : domains[i % domains.length] }));
      return sim.createGame(world, { ...cfg, slots });
    },
    deserialize(str, slots) {
      const st = sim.deserialize(str);
      if (st.v !== 1 || !st.players.length || st.players.length > MAX_SLOTS || !st.prov?.length || st.players.some((p,i) =>
        p.id !== i || !Number.isInteger(p.team) || p.team < 0 || p.team >= MAX_SLOTS || !st.prov[p.cap] || !Object.hasOwn(DOMAINS, p.domain))) throw Error('Некорректное сохранение');
      if (slots) {
        const active = slots.filter(s => s.kind === 'ai' || s.kind === 'human');
        if (active.length !== st.players.length || active.some((s, i) => s.pid !== i || s.kind !== st.players[i].kind || s.team !== (st.players[i].initialTeam ?? st.players[i].team)))
          throw Error('Состав лобби не совпадает с сохранённой партией');
      }
      setup(st.seed, st.size, st.prov.length, st.opts?.islands===true, st.opts?.outlands===true);
      return st;
    },
    step: (state, cmds) => sim.step(world, state, cmds),
    ai: state => ai.think(state),
    hash: sim.hash, serialize: sim.serialize
  };
}
