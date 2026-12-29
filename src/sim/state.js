// Создание партии, честные старты, хеш и сохранение.
import { rand, hash2 } from './rng.js';
import { TPP } from './hex.js';
import { START, DOMAINS } from './data.js';
import { T } from './worldgen.js';

/** Шаги по суше от набора провинций (-1 — недостижимо). */
export function bfs(world, from) {
  const d = new Int32Array(world.nP).fill(-1), q = []; for (const p of from) { d[p] = 0; q.push(p); }
  for (let k = 0; k < q.length; k++) for (const o of world.nb[q[k]]) if (d[o] < 0) { d[o] = d[q[k]] + 1; q.push(o); }
  return d;
}
/** Дальнейшие друг от друга провинции из списка cand. */
function spread(world, cand, n, first) {
  const out = [first]; let d = bfs(world, out);
  while (out.length < n) { let b = -1, bd = -1; for (const p of cand) if (d[p] > bd) { bd = d[p]; b = p; } if (b < 0 || bd <= 0) break; out.push(b); d = bfs(world, out); }
  return out;
}
/** Считаем пригодные участки на землях, которые действительно достанутся игроку. */
function startingLands(w, campaign) {
  const plots = w.prov.map((_, p) => {
    let fields = 0, forest = 0, rocks = 0;
    for (let s = 1; s < TPP; s++) {
      const a = p * TPP + s, t = w.t[a]; if (w.river[a]) continue;
      if (t === T.GRASS || t === T.STEPPE || t === T.SWAMP) fields++;
      else if (t === T.FOREST) forest++;
      else if (t === T.HILL || t === T.MOUNT) rocks++;
    }
    return { fields, forest, rocks };
  });
  const choices = [];
  for (let p = 0; p < w.nP; p++) {
    const near = w.nb[p], home = plots[p]; if (w.isle[p] || near.length < 4 || campaign && !home.fields) continue;
    const region = new Set(near);
    for (const q of near) for (const r of w.nb[q]) region.add(r);
    if (region.size < (w.islands ? 8 : 12)) continue;
    let best;
    for (let i = 0; i < near.length; i++) for (let j = 0; j < i; j++) {
      const a = plots[near[i]], b = plots[near[j]];
      const food = home.fields + a.fields + b.fields, wood = home.forest + a.forest + b.forest, stone = home.rocks + a.rocks + b.rocks;
      // В столице можно сразу заложить фермы. Две соседние земли дают дерево и руду.
      const rank = home.fields >= 3 && food >= 8 && wood >= 3 && stone >= 3 && (!campaign || home.forest && home.rocks) ? 2 :
        home.fields && food >= 4 && wood >= 2 && stone >= 2 && (!campaign || home.forest) ? 1 : 0;
      const value = rank * 100 + Math.min(food, 16) + Math.min(wood, 12) + Math.min(stone, 10)
        + Math.min(a.fields, 3) + Math.min(b.fields, 3) + (w.hasRiver[near[i]] ? 2 : 0) + (w.hasRiver[near[j]] ? 2 : 0);
      if (!best || value > best.value) best = { rank, value, lands: [p, near[j], near[i]] };
    }
    choices[p] = best;
  }
  return choices;
}

function pickStarts(world, slots, h) {
  const choices = startingLands(world, h.opts.campaign === true);
  if (world.islands) {
    const byIsland = new Map();
    choices.forEach((v,p)=>{
      if(!world.ports[p].length) return;
      const id=world.comp[p];
      if(!byIsland.has(id) || byIsland.get(id).value<v.value) byIsland.set(id,v);
    });
    const starts = [...byIsland.values()].sort((a,b)=>hash2(a.lands[0],17,world.seed)-hash2(b.lands[0],17,world.seed));
    if(starts.length<slots.length) throw Error('Недостаточно островов');
    return starts.slice(0,slots.length).map(x=>x.lands);
  }
  let best, bs = -1;
  for (let rank = 2; rank >= 0 && bs < 4; rank--) {
    const cand = [];
    choices.forEach((v, p) => { if (v.rank >= rank) cand.push(p); });
    if (cand.length < slots.length) continue;
    for (let k = 0; k < 6; k++) {
      const s = spread(world, cand, slots.length, cand[Math.floor(rand(h) * cand.length)]);
      let min = world.nP;
      for (let i = 1; i < s.length; i++) {
        const d = bfs(world, [s[i]]);
        for (let j = 0; j < i; j++) min = Math.min(min, d[s[j]]);
      }
      if (min > bs) { bs = min; best = s; }
    }
  }
  // При расстоянии от трёх шагов стартовые владения гарантированно не пересекаются.
  if (bs < 3) throw new RangeError('На карте не хватает места для всех столиц');
  // союзники получают соседние места
  const free = best.slice(), res = new Array(slots.length).fill(-1);
  for (let i = 0; i < slots.length; i++) {
    let mate = -1; for (let j = 0; j < i; j++) if (slots[j].team === slots[i].team) mate = j;
    let k = 0; if (mate >= 0) { const d = bfs(world, [res[mate]]); for (let x = 1; x < free.length; x++) if (d[free[x]] < d[free[k]]) k = x; }
    res[i] = free.splice(k, 1)[0];
  }
  return res.map(cap => choices[cap].lands);
}

export const newProv = () => ({ o: -1, pop: 0, lv: 0, role: 'bal', auto: false, wall: 0, whp: 0, road: 0, b: [], q: [], gar: 0, unrest: 0, mood: 60, seen: 0, vis: 0, kind: '' });

export function createGame(world, { seed, size, slots, opts = {} }) {
  const s = { v: 1, seed, size, tick: 0, time: 0, rng: (seed ^ 0x5bd1e995) | 0, speed: 1, paused: false, opts: { peace: 480, ...opts }, over: null, nextId: 1,
    players: [], prov: [], armies: [], battles: [], rel: {}, op: [], offers: [], shrine: { list: [], team: -1, t: 0 }, wonder: null, market: {}, fields: [] };
  for (let p = 0; p < world.nP; p++) s.prov.push(newProv());
  s.opts.outlands = world.outlands;
  s.opts.islands = world.islands;
  const lands = pickStarts(world, slots, s), st = lands.map(owner => owner[0]);
  slots.forEach((sl, i) => {
    const cap = st[i], dom = DOMAINS[sl.domain] ? sl.domain : Object.keys(DOMAINS)[i % 4];
    s.players.push({ id: i, name: sl.name, color: sl.color, team: sl.team, kind: sl.kind, level: sl.level ?? 1, domain: dom, alive: true, cap, era: 1, res: { ...START.res }, store: 0, rate: {}, flow: {}, tech: [], perf: {}, tax: 1, draft: 1, mood: 60, cd: {}, buff: {}, need: [], provs: 0, power: 0, capLost: 0 });
    if (opts.campaign === true) {
      const pl = s.players[i];
      Object.assign(pl, { stage: 0, pop: 5, draft: 0 });
      Object.assign(pl.res, { wood: 75, stone: 20, gold: 45, food: 110, weap: 0, faith: 0 });
      Object.assign(s.prov[cap], { o: i, lv: 1, pop: 5, mood: 65, gar: 1 });
    } else {
      lands[i].forEach((p, k) => Object.assign(s.prov[p], { o: i, lv: k ? 1 : 2, pop: k ? START.pop1 : START.pop, mood: 65, gar: k ? 2 : 6 }));
      s.armies.push(newArmy(s, i, cap, { ...START.army }));
    }
  });
  // Войска человека по умолчанию стоят на границе, а не в замке. Прямой приказ это отменяет.
  for (const pl of s.players) if (pl.kind === 'human') { pl.frontier = true; for (const a of s.armies) if (a.o === pl.id) a.stance = 'border'; }
  // Святыни: далеко от стартов и друг от друга
  const ds = bfs(world, st), nS = world.size === 0 ? 5 : 7;
  if(world.islands) for(let p=0;p<world.nP;p++) if(ds[p]<0 && world.land[p] && !world.isle[p]) ds[p]=6;
  const cand = []; for (let p = 0; p < world.nP; p++) if (world.land[p] && ds[p] >= 3) cand.push(p);
  if (cand.length > nS) { // первая — самая равноудалённая
    const each = st.map(c => bfs(world, [c])); let b = cand[0], bv = 1e9;
    for (const p of cand) { let lo = 1e9, hi = 0; for (const d of each) { lo = Math.min(lo, d[p]); hi = Math.max(hi, d[p]); } const v = (hi - lo) * 3 + hi; if (v < bv) { bv = v; b = p; } }
    if (world.islands) {
      const ids = new Set();
      s.shrine.list = cand.filter(p=>!ids.has(world.comp[p]) && ids.add(world.comp[p])).slice(0,nS);
    } else s.shrine.list = spread(world, cand, nS, b).sort((a, c) => a - c);
  }
  for (const p of s.shrine.list) Object.assign(s.prov[p], { kind: 'shrine', gar: 26 });
  // Племена, руины, логова
  for (let p = 0; p < world.nP; p++) {
    const v = s.prov[p]; if (!world.land[p] || world.isle[p] || v.o >= 0 || v.kind || opts.campaign === true && ds[p] === 1) continue;
    const r = hash2(p, 17, seed), far = Math.min(1, ds[p] / 9);
    if (r < .3) Object.assign(v, { kind: 'tribe', gar: Math.round(5 + 16 * far + 4 * hash2(p, 3, seed)), lv: 1, pop: 8 });
    else if (r < .37) v.kind = 'ruin';
    else if (r < .43 && ds[p] >= 3) Object.assign(v, { kind: 'lair', gar: Math.round(14 + 20 * far) });
  }
  for (const c of st) { // у каждого рядом есть племя, руины и земля для мирного расширения
    const d = bfs(world, [c]), near = [];
    for (let p = 0; p < world.nP; p++) if (d[p] >= 1 && d[p] <= 2 && s.prov[p].o < 0) near.push(p);
    if (!near.some(p => d[p] === 1 && s.prov[p].gar < 1)) {
      const p = near.find(q => d[q] === 1);
      if (p !== undefined) s.prov[p] = newProv();
    }
    for (const k of ['tribe', 'ruin']) if (!near.some(p => s.prov[p].kind === k)) {
      const p = near.find(q => d[q] === 2 && !s.prov[q].kind) ?? near.find(q => d[q] === 2);
      if (p !== undefined) s.prov[p] = { ...newProv(), ...(k === 'tribe' ? { kind: k, gar: 6, lv: 1, pop: 8 } : { kind: k }) };
    }
  }
  for (let a = 0; a < slots.length; a++) { s.op.push(slots.map((_, b) => a === b ? 0 : Math.round(hash2(a, b, seed) * 30 - 15)));
    for (let b = a + 1; b < slots.length; b++) s.rel[a + '-' + b] = slots[a].team === slots[b].team ? { st: 'ally', signed: true, trade: true, fixed: true, since: 0 } : { st: 'peace', signed: false, trade: false, fixed: false, since: 0 }; }
  s.events = [];
  return s;
}
export const newArmy = (s, o, p, u) => ({ id: s.nextId++, o, p, to: -1, k: 0, path: [], u: { spear: 0, sword: 0, bow: 0, horse: 0, siege: 0, mage: 0, mob: 0, hunter: 0, ...u }, mor: 1, sup: 1, xp: 0, mode: 'hold', auto: false, bt: 0 });
export const tileOf = (p, s) => p * TPP + s;

export function serialize(s) { const { events, ...r } = s; return JSON.stringify(r); }
export function deserialize(str) { const s = JSON.parse(str); s.events = []; return s; }
export function hash(s) { const t = serialize(s); let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); return h >>> 0; }
