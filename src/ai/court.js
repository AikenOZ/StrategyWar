// Двор ИИ: полководцы, наследник, лазутчики, дары богам, вассалы.
import { war } from '../sim/rules.js';
import { heroesOf, heroLimit, hireCost, giftCost, ransomCost } from '../sim/heroes.js';
import { age, ADULT, wedCheck } from '../sim/dynasty.js';
import { spiesOf, spyLimit, spyCost, danger } from '../sim/spies.js';
import { demandCheck, vassalsOf } from '../sim/vassals.js';
import { GODS, giftOf } from '../sim/favor.js';

const size = a => { let n = 0; for (const k in a.u) n += a.u[k]; return n; };
export function court(c) {
  const { st, pid, pl, m, L } = c; if (st.time < 120) return; const spare = pl.res.gold - 120, my = st.armies.filter(a => a.o === pid && !a.bt && !a.sea);
  // Полководцы: нанять, поставить к крупнейшим отрядам, удержать, выкупить.
  const H = heroesOf(st, pid);
  if (H.length < Math.min(heroLimit(pl), 1 + L.lvl) && my.length && spare > hireCost(st, pl).gold && pl.cand?.length) c.cmd({ t: 'hero', act: 'hire', id: pl.cand[0].id }, hireCost(st, pl));
  const led = new Set(H.map(h => h.army)), big = my.filter(a => !led.has(a.id) && size(a) >= 8).sort((a, b) => size(b) - size(a) || a.id - b.id);
  for (const h of H) { if (h.held >= 0) { if (spare > ransomCost(h).gold * 1.5) c.cmd({ t: 'hero', act: 'ransom', id: h.id }, ransomCost(h)); continue; } if (!h.army && h.hurt <= st.time && big.length) c.cmd({ t: 'hero', act: 'assign', id: h.id, a: big.shift().id }); if (h.loyal < 35 && spare > giftCost(h).gold) c.cmd({ t: 'hero', act: 'gift', id: h.id }, giftCost(h)); }
  for (const h of st.heroes || []) if (h.held === pid) c.cmd({ t: 'hero', act: h.loyal <= 45 && spare > ransomCost(h).gold ? 'turn' : st.op[pid][h.o] > 0 ? 'free' : 'turn', id: h.id }, null);
  if (pl.heir == null && pl.heirs?.length > 1) { let b = -1; pl.heirs.forEach((h, i) => { if (age(st, h) >= ADULT && b < 0) b = i; }); if (b >= 0 && L.lvl > 0) c.cmd({ t: 'heir', i: b }); }
  if (pl.kin == null && !(st.time < m.nextWed)) for (const o of st.players) if (o.id !== pid && o.alive && o.team !== pl.team && c.encounters.has(o.id) && st.op[pid][o.id] > 15 && !wedCheck(st, pid, o.id)) { m.nextWed = st.time + 300; c.cmd({ t: 'dip', to: o.id, act: 'wed' }); break; }
  // Лазутчики: один дома, остальные против врагов.
  const S = spiesOf(st, pid); if (L.lvl > 0 && S.length < Math.min(spyLimit(pl), 1 + L.lvl) && spare > spyCost(st, pid).gold * 2) c.cmd({ t: 'spy', act: 'hire' }, spyCost(st, pid));
  for (const x of st.spies || []) if (x.held === pid) c.cmd({ t: 'spy', act: L.lvl > 1 && spare > 80 ? 'turn' : 'hang', id: x.id });
  S.forEach((x, i) => {
    if (x.job || x.held != null) return; if (!i && S.length > 1) { if (!x.guard) c.cmd({ t: 'spy', act: 'guard', id: x.id }); return; } if (st.time < (m.spyAt || 0)) return;
    const siege = st.battles.find(b => b.aid === pid && b.phase === 'siege' && b.did >= 0 && st.prov[b.p].wall > 1 && b.t >= 120 && !b.traitor); if (siege && c.cmd({ t: 'spy', act: 'send', id: x.id, p: siege.p, job: 'gate' })) { m.spyAt = st.time + 60; return; }
    for (const o of c.enemies) { const p = st.players[o].cap, job = ['fire', 'poison', 'steal'][(Math.floor(st.time) + pid) % 3]; if (danger(st, p, job) < .7 && c.cmd({ t: 'spy', act: 'send', id: x.id, p, job })) { m.spyAt = st.time + 100; return; } }
  });
  // Боги: исполняем желание Мораны и задабриваем гневных.
  const own = { war: 'perun', harvest: 'veles', craft: 'svarog', wisdom: 'mokosh' }[pl.domain];
  for (const g of Object.keys(GODS)) { const [r, n] = Object.entries(giftOf(pl, g))[0]; if (pl.res[r] > n * 3 && (pl.wish?.g === 'morana' && g === 'morana' || pl.favor?.[g] < -30 || g === own && pl.favor?.[g] < 75)) { if (c.cmd({ t: 'offer', g }, { [r]: n })) break; } }
  for (const o of c.enemies) if (!demandCheck(st, pid, o) && !(st.time < m['dem' + o])) { m['dem' + o] = st.time + 150; c.cmd({ t: 'dip', to: o, act: 'vassal' }); }
  for (const v of vassalsOf(st, pid)) if (c.enemies.length && v.liberty < 40) c.cmd({ t: 'vassal', act: 'levy', to: v.id });
}
/** Ответ ИИ на сватовство и требование покорности. */
export function reply(c, offer) {
  const { st, pid, pl } = c, o = st.players[offer.from];
  if (offer.act === 'wed') return st.op[pid][offer.from] > 5 && !wedCheck(st, pid, offer.from);
  return !demandCheck(st, offer.from, pid) && ((pl.power || 1) < (o.power || 1) * .3 || pl.capLost > 0 && pl.provs < 8) && war(st, pid, offer.from);
}
