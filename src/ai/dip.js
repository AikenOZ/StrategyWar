// Дипломатия хоста. Сеть оценивает решения, затем фильтруем невозможные приказы.
import { relOf, war, ally } from '../sim/rules.js';
import { bfs } from './know.js';
import { dest } from './mil.js';
import { infer } from './council.js';
import { COUNCIL } from './weights.js';
import { reply } from './court.js';

const r0 = (st, a, b) => relOf(st, a, b);
const clamp = x => Math.max(-1, Math.min(1, x));
const teamPower = (st, team) => st.players.reduce((sum, p) => sum + (p.alive && p.team === team ? p.power || 1 : 0), 0);
const onSide = (st, pid, other) => st.players.some(p => p.alive && p.id !== pid && ally(st, pid, p.id) && war(st, p.id, other));

/** Оценки четырех вариантов внешней политики. Числа не являются шансами на победу. */
export function assess(c, other) {
  const { st, pid, pl, profile, L } = c, r = relOf(st, pid, other.id);
  const own = teamPower(st, pl.team), their = teamPower(st, other.team);
  const shared = c.enemies.some(e => war(st, other.id, e));
  const danger = other.team === c.danger;
  const near = c.encounters.has(other.id);
  const aid = onSide(st, pid, other.id);
  const fronts = new Set(c.enemies.map(id => st.players[id].team)).size;
  const x = [
    clamp(st.op[pid][other.id] / 65),
    clamp(2 * (own - their) / (own + their)),
    Math.min(1, profile.aggression * .8 + L.aggr * .2),
    profile.trade, profile.loyalty, +near, +shared, +danger,
    Math.min(1, fronts / 2), Math.min(1, (pl.weary || 0) / 10),
    r.st === 'war' ? -1 : r.st === 'ally' ? 1 : r.signed ? .5 : 0,
    +r.trade, +aid,
  ];
  const [trade, peace, alliance, attack] = infer(COUNCIL, x);
  return { trade, peace, ally: alliance, war: attack, danger, near, aid, shared };
}

export function dip(c) {
  const { st, pid, pl, m, L } = c;
  const others = st.players.filter(o => o.id !== pid && o.alive && o.team !== pl.team);
  const scores = new Map(others.map(o => [o.id, assess(c, o)]));
  const maxAllies = c.profile.loyalty >= .75 ? 2 : 1;
  let allies = others.filter(o => ally(st, pid, o.id)).length;
  const received = new Set();
  // Явный перевес: мир не нужен, пока война не утомила.
  const winning = id => r0(st, pid, id).st === 'war' && (pl.power || 1) > 1.8 * (st.players[id].power || 1) && (pl.weary || 0) < 10;
  for (const offer of st.offers) {
    if (offer.to !== pid) continue;
    if (offer.act === 'wed' || offer.act === 'vassal') { c.cmd({ t: 'answer', id: offer.id, yes: !!reply(c, offer) }); continue; }
    const s = scores.get(offer.from), r = relOf(st, pid, offer.from);
    const valid = offer.act === 'peace' ? r.st === 'war' || !r.signed
      : r.st !== 'war' && (offer.act === 'trade' ? !r.trade : r.signed && r.st !== 'ally' && allies < maxAllies);
    const yes = !!s && valid && !s.danger && !(offer.act === 'peace' && winning(offer.from)) && (s[offer.act] >= .51 || (offer.act === 'peace' && c.threat.size > 1));
    if (c.cmd({ t: 'answer', id: offer.id, yes }) && yes && offer.act === 'ally') allies++;
    received.add(offer.from);
  }
  if (st.time < 35 + (pid * 11 % 31)) return;

  // Один приоритетный адресат, у войны своя проверка правомочности и перемирия.
  let best = null;
  const consider = (o, act, score) => {
    if (score > 0 && (!best || score > best.score)) best = { o, act, score };
  };
  m.contact ??= {};
  for (const o of others) {
    if (received.has(o.id)) continue;
    const s = scores.get(o.id), r = relOf(st, pid, o.id);
    // Удалённые дворы не успевают стать вечными друзьями, ещё не встретившись.
    // С людьми можно договариваться с начала партии.
    if (o.kind === 'ai' && !s.near && !s.danger && !s.shared && !s.aid && r.st === 'peace' && !r.signed) continue;
    if (st.offers.some(x => x.from === pid && x.to === o.id)) continue;
    if (r.st !== 'war' && st.peaceOver && (s.near || s.danger || s.aid && L.lvl >= 2)) {
      const elapsed = st.time - r.since;
      const ready = !r.signed || elapsed > 120 || s.danger;
      const free = c.enemies.length === 0 || s.danger || (L.lvl >= 2 && s.aid && c.enemies.length < 2);
      const barrier = s.danger ? .25 : .72 - L.aggr * .25;
      if (ready && free && s.war > barrier && (r.st !== 'ally' || s.danger)) consider(o, 'war', 2 + s.war);
    }
    if (s.danger || st.time < m.nextOffer || st.time < m.contact[o.id]) continue;
    if (o.kind === 'human' && (st.time < c.humanOffers.get(o.id) || st.offers.some(x => x.to === o.id))) continue;
    if (r.st === 'war') {
      if (st.time - r.since > 90 && !winning(o.id)) consider(o, 'peace', (s.peace - .6) * 4);
      continue;
    }
    if (s.war > .52 && !s.shared) continue;
    if (r.st === 'peace' && !r.signed) consider(o, 'peace', s.peace - .64 + (r.trade ? .16 : 0));
    if (r.st === 'peace' && r.signed && allies < maxAllies) consider(o, 'ally', 2 * (s.ally - .57));
    if (!r.trade && (c.profile.trade > .5 || st.op[pid][o.id] > 7)) consider(o, 'trade', s.trade - .62 + (s.near ? .06 : 0));
  }
  if (!best) return;
  const { o, act } = best;
  if (!c.cmd({ t: 'dip', to: o.id, act })) return;
  m.contact[o.id] = st.time + (act === 'war' ? 90 : o.kind === 'human' ? 360 : act === 'ally' ? 300 : 105);
  if (act !== 'war') {
    m.nextOffer = st.time + 40;
    if (o.kind === 'human') c.humanOffers.set(o.id, st.time + 95);
  }
}

function say(c, text) {
  if (c.st.time < c.m.nextReply) return;
  c.m.nextReply = c.st.time + 60;
  c.cmd({ t: 'chat', text, team: true });
}

function donate(c, to, asked) {
  const { res, pl, st, pid, m } = c;
  if (st.time < m.nextGift || !to?.alive || !ally(st, pid, to.id)) return;
  let best = null, priority = -1;
  for (const r of ['food', 'wood', 'stone', 'gold', 'iron', 'weap']) {
    const cap = r === 'gold' ? 2500 : pl.store;
    const reserve = r === 'gold' ? 180 : r === 'food' ? 150 : 60;
    if (res[r] < Math.max(reserve, cap * (asked ? .12 : .8))) continue;
    const diff = (res[r] - to.res[r]) / cap;
    if (diff > priority && (asked || diff > .5)) { best = r; priority = diff; }
  }
  if (!best) return;
  const n = Math.floor(res[best] * (asked ? .25 : .15));
  if (c.cmd({ t: 'give', to: to.id, r: best, n }, { [best]: n })) {
    m.nextGift = st.time + (asked ? 45 : 180);
    if (asked && pl.team === to.team) say(c, 'Отправляю обоз. Сбереги его до следующего урожая.');
  }
}

/** Метки от живых союзников, включая добровольные союзы. */
export function team(c) {
  const { st, w, pid, pl, m, profile } = c;
  const mates = st.players.filter(o => o.kind === 'human' && o.id !== pid && o.alive && ally(st, pid, o.id));
  const pings = m.pings.splice(0);
  if (!mates.length) return;
  for (const pg of pings) {
    const to = mates.find(o => o.id === pg.pid);
    if (!to || st.time - pg.t >= 40) continue;
    if (pg.k === 'need') { donate(c, to, true); continue; }
    if (pg.p < 0 || pg.p >= w.nP || st.time < m.nextAid) continue;
    const o = st.prov[pg.p].o;
    if (o >= 0 && !ally(st, pid, o) && !war(st, pid, o)) continue;
    const dist = bfs(w, [pg.p]);
    const armies = st.armies.filter(a => a.o === pid && !a.bt && !c.threat.has(a.p) && dist[a.p] < 255)
      .sort((a, b) => dist[a.p] - dist[b.p] || a.id - b.id);
    let sent = 0;
    for (const a of armies) {
      if (sent >= (pg.k === 'go' ? 1 : 2)) break;
      if (dest(a) !== pg.p && c.cmd({ t: 'move', a: a.id, p: pg.p })) sent++;
    }
    if (sent) {
      m.nextAid = st.time + 18;
      m.hold = st.time + Math.min(240, 40 + 18 * dist[armies[0].p]);
      m.holdP = pg.p;
      if (pl.team === to.team) say(c, 'Вижу знак. Подкрепление уже в пути.');
    }
  }
  if (!pings.length && profile.loyalty >= .75) for (const to of mates) donate(c, to, false);
}
