// Лазутчики: диверсии, кражи, раздоры, охрана дома и двойные агенты.
import * as D from './data.js';
import { war, ally, relOf, isCap } from './rules.js';
import { bfs } from './state.js';
import { rand } from './rng.js';

// t — секунд на дело, risk — прибавка к шансу провала.
export const JOBS = {
  watch: { n: 'Наблюдать', d: 'Минуту открывает земли вокруг и казну врага', t: 15, risk: -.15 },
  fire: { n: 'Поджечь склады', d: 'Сгорает 15% еды и дерева, одно здание встаёт', t: 25, risk: .05 },
  poison: { n: 'Отравить колодец', d: 'Гарнизон теряет 40%, довольство падает', t: 25, risk: .05 },
  gate: { n: 'Открыть ворота', d: 'Только во время твоей осады: враг остаётся без стены', t: 35, risk: .2 },
  steal: { n: 'Украсть знания', d: 'Только в столице: чужая технология или свитки', t: 40, risk: .1 },
  feud: { n: 'Поссорить союзников', d: 'Рушит торговлю и дружбу двора с лучшим другом', t: 40, risk: .1 },
};
export const SPY = { cost: 70, turn: 50, siege: 120, base: .25 };
const ev = (st, pid, pr, txt, p) => st.events.push({ e: 'spy', pid, pr, txt, p });
export const spiesOf = (st, pid) => (st.spies || []).filter(x => x.o === pid);
export const spyLimit = pl => 1 + Math.ceil(pl.era / 2);
export const spyCost = (st, pid) => ({ gold: Math.round(SPY.cost * (1 + spiesOf(st, pid).length * .5)) });
/** Шанс провала дела: башни, колодки и своя охрана мешают лазутчику. */
export function danger(st, p, job) {
  const v = st.prov[p]; let k = SPY.base + JOBS[job].risk + (isCap(st, p) ? .1 : 0), g = 0;
  for (const b of v.b) if (!b.off) g += b.k === 'watchtower' ? .06 * b.lv : b.k === 'stocks' ? .05 * b.lv : 0;
  k += Math.min(.25, g);
  if ((st.spies || []).some(x => x.o === v.o && x.guard && x.held == null)) k += .25;
  return Math.max(.05, Math.min(.9, k));
}
const free = x => x.held == null && x.job == null;
function valid(st, i, p, job) {
  const v = st.prov[p]; if (!v || v.o < 0 || ally(st, i, v.o)) return 'Нужна земля чужого царства';
  if (!(v.seen & (1 << st.players[i].team))) return 'Сначала разведай эти земли';
  if (job !== 'watch' && !relOf(st, i, v.o)) return 'Нельзя';
  if (job === 'steal' && !isCap(st, p)) return 'Свитки хранят в столице';
  if (job === 'gate' && !st.battles.some(b => b.p === p && b.phase === 'siege' && b.aid >= 0 && ally(st, b.aid, i))) return 'Ворота открывают только во время твоей осады'; if (job === 'gate' && st.battles.some(b => b.p === p && (b.traitor || b.t < SPY.siege))) return 'Предателя ищут не раньше двух минут осады и только раз'; return '';
}
/** Команда spy {act, id, p, job}. */
export function spyOrder(w, st, i, c, pl) {
  const err = e => ({ err: e }), pay = (n, fn) => pl.res.gold < n ? err(`Нужно ${n} золота, есть ${Math.floor(pl.res.gold)}`) : { fn() { pl.res.gold -= n; fn(); } };
  if (c.act === 'hire') return spiesOf(st, i).length >= spyLimit(pl) ? err('Больше лазутчиков в следующей эпохе') : pay(spyCost(st, i).gold, () => (st.spies ??= []).push({ id: st.nextId++, o: i, job: null }));
  const x = (st.spies || []).find(s => s.id === c.id); if (!x) return err('Нет такого лазутчика');
  if (c.act === 'hang' || c.act === 'turn') {
    if (x.held !== i) return err('Он не у тебя в темнице');
    if (c.act === 'hang') return { fn() { st.spies = st.spies.filter(s => s !== x); ev(st, x.o, 1, 'Твой лазутчик казнён', pl.cap); } };
    return pay(SPY.turn, () => { delete x.held; x.double = i; x.job = null; ev(st, x.o, 1, 'Лазутчик сбежал из темницы и вернулся', st.players[x.o].cap); });
  }
  if (x.o !== i) return err('Это чужой лазутчик'); if (x.held != null) return err('Он схвачен');
  if (c.act === 'guard') return x.job ? err('Он на задании') : { fn() { x.guard = !x.guard; } };
  if (c.act === 'recall') return { fn() { x.job = null; } };
  if (c.act !== 'send') return err('Неизвестный приказ');
  if (!free(x)) return err('Он на задании'); if (typeof c.job !== 'string' || !Object.hasOwn(JOBS, c.job)) return err('Нет такого дела');
  if (!Number.isInteger(c.p)) return err('Укажи землю'); const bad = valid(st, i, c.p, c.job); if (bad) return err(bad);
  const d = bfs(w, [pl.cap])[c.p], way = Math.min(60, (d < 0 ? 10 : d) * 5);
  return { fn() { Object.assign(x, { job: c.job, p: c.p, t: way + JOBS[c.job].t, T: way + JOBS[c.job].t, guard: false }); } };
}
const friend = (st, o, i) => { let b = -1; for (const y of st.players) if (y.id !== o && y.id !== i && y.alive && !relOf(st, o, y.id).fixed && !war(st, o, y.id) && (b < 0 || st.op[o][y.id] > st.op[o][b])) b = y.id; return b; };
function work(w, st, x) {
  const v = st.prov[x.p], o = v.o, foe = st.players[o], pl = st.players[x.o], job = x.job, fake = x.double === o; let txt = '';
  if (job === 'watch') { if (!fake) st.fields.push({ k: 'reveal', p: x.p, pid: x.o, t: 60, x: 1, nb: [] }); const g = foe.res.gold * (fake ? .3 + 1.5 * rand(st) : 1), n = (foe.sol || 0) * (fake ? .3 + 1.5 * rand(st) : 1); txt = `Донесение: ${foe.name}, золота ${Math.round(g)}, войск ${Math.round(n)}`; }
  else if (job === 'fire') { txt = 'Склады врага горят'; if (!fake) { foe.res.food *= .85; foe.res.wood *= .85; const l = v.b.filter(b => !b.off); if (l.length) l[Math.floor(rand(st) * l.length)].off = true; } }
  else if (job === 'poison') { txt = 'Колодцы отравлены'; if (!fake) { v.gar *= .6; v.mood = Math.max(0, v.mood - 20); for (const b of st.battles) if (b.p === x.p) b.mil *= .75; } }
  else if (job === 'gate') { txt = 'Ворота открыты'; if (!fake) { v.whp = 0; const b = st.battles.find(y => y.p === x.p && y.phase === 'siege'); if (b?.sections) b.sections = b.sections.map(() => 0); } }
  else if (job === 'steal') { const l = foe.tech.filter(t => !pl.tech.includes(t) && D.TB[t].era <= pl.era && D.TB[t].req.every(r => pl.tech.includes(r))); if (fake) txt = 'Украдены свитки'; else if (l.length && rand(st) < .5) { const t = l[Math.floor(rand(st) * l.length)]; pl.tech.push(t); txt = 'Украдена технология: ' + D.TB[t].n; } else { const n = 40 * foe.era; pl.res.know += n; txt = `Украдены свитки: знания +${n}`; } }
  else { const f = friend(st, o, x.o); txt = 'Интрига удалась'; if (f < 0) txt = 'Ссорить не с кем'; else if (!fake) { for (const [a, b] of [[o, f], [f, o]]) st.op[a][b] = Math.max(-100, st.op[a][b] - 30); relOf(st, o, f).trade = false; txt = `${foe.name} и ${st.players[f].name} рассорились`; } }
  ev(st, x.o, 1, txt, x.p); if (fake) ev(st, o, 1, 'Двойной агент сорвал замысел: ' + JOBS[job].n.toLowerCase(), x.p); else if (job !== 'watch') ev(st, o, 1, { fire: 'Поджог на складах!', poison: 'Кто-то отравил колодцы', gate: 'Измена! Ворота открыты', steal: 'Из столицы пропали свитки', feud: 'При дворе плетут интриги' }[job], x.p);
}
/** Раз в секунду. */
export function spyTick(w, st) {
  st.spies ??= []; st.spies = st.spies.filter(x => st.players[x.o].alive);
  for (const x of st.spies.slice()) {
    if (x.held != null && !st.players[x.held].alive) delete x.held; if (x.double != null && !st.players[x.double].alive) delete x.double;
    if (x.held != null || !x.job || --x.t > 0) continue;
    const bad = valid(st, x.o, x.p, x.job); if (bad) { ev(st, x.o, 1, 'Лазутчик вернулся ни с чем: ' + bad.toLowerCase(), x.p); x.job = null; continue; }
    const o = st.prov[x.p].o, sg = x.job === 'gate' && st.battles.find(b => b.p === x.p); if (sg) sg.traitor = true;
    if (x.double !== o && rand(st) < danger(st, x.p, x.job)) {
      st.op[o][x.o] = Math.max(-100, st.op[o][x.o] - 15); const name = st.players[x.o].name;
      if (rand(st) < .6) { x.held = o; x.job = null; ev(st, x.o, 1, 'Лазутчик схвачен', x.p); ev(st, o, 1, 'Схвачен лазутчик: ' + name + '. Казнить или перевербовать?', x.p); }
      else { st.spies = st.spies.filter(s => s !== x); ev(st, x.o, 1, 'Лазутчик погиб', x.p); ev(st, o, 1, 'Стража убила лазутчика: ' + name, x.p); }
      continue;
    }
    work(w, st, x); x.job = null;
  }
}
