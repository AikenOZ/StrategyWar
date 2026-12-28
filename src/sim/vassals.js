// Вассалы: побеждённый платит дань и даёт войска, а при слабости господина готовит мятеж.
import * as D from './data.js';
import { war, relOf } from './rules.js';
import { declare, setRel } from './diplo.js';
import { newArmy } from './state.js';

export const VASSAL = { tribute: .2, ratio: .5, rebel: 50, levy: 300 };
const ev = (st, pid, pr, txt, p) => st.events.push({ e: 'vassal', pid, pr, txt, p: p ?? st.players[pid].cap });
export const liege = (st, pl) => pl.lord != null && st.players[pl.lord]?.alive ? st.players[pl.lord] : null;
export const vassalsOf = (st, pid) => st.players.filter(x => x.alive && x.lord === pid);
/** Почему нельзя требовать покорности; пустая строка — можно. */
export function demandCheck(st, i, to) {
  const a = st.players[i], b = st.players[to]; if (!war(st, i, to)) return 'Требовать покорности можно на войне'; if (liege(st, a)) return 'Ты сам чей-то вассал'; if (liege(st, b)) return 'Он уже служит другому';
  return (b.power || 1) > (a.power || 1) * VASSAL.ratio && !b.capLost ? 'Он ещё слишком силён: ослабь войско вдвое или возьми столицу' : '';
}
export function swear(st, i, to) {
  const lord = st.players[i], pl = st.players[to]; for (const v of vassalsOf(st, to)) { delete v.lord; delete v.liberty; }
  pl.lord = i; pl.liberty = 0; pl.levyAt = 0; for (const x of st.players) if (x.id !== to && x.id !== i && x.alive && x.team === lord.team && war(st, x.id, to)) setRel(st, x.id, to, 'peace'); setRel(st, i, to, 'ally'); ev(st, i, 0, pl.name + ' присягает на верность'); ev(st, to, 0, 'Ты стал вассалом: ' + lord.name);
}
/** Команда vassal {act, to}. */
export function vassalOrder(st, i, c, pl) {
  const err = e => ({ err: e });
  if (c.act === 'rebel') { const L = liege(st, pl); return !L ? err('У тебя нет господина') : pl.liberty < VASSAL.rebel ? err(`Народ не готов: мятежный дух ${Math.floor(pl.liberty)} из ${VASSAL.rebel}`) : { fn() { rebel(st, pl); } }; }
  const t = Number.isInteger(c.to) && st.players[c.to]; if (!t || !t.alive || t.lord !== i) return err('Это не твой вассал');
  if (c.act === 'free') return { fn() { delete t.lord; delete t.liberty; st.op[t.id][i] = Math.min(100, st.op[t.id][i] + 30); ev(st, t.id, 0, pl.name + ' дарует тебе свободу'); } };
  if (c.act !== 'levy') return err('Неизвестный приказ'); if (t.levyAt > st.time) return err(`Новый призыв через ${Math.ceil(t.levyAt - st.time)} с`);
  const v = st.prov[t.cap], n = Math.min(40, Math.floor(v.pop * .2)); if (n < 3) return err('У вассала нет людей');
  return { fn() { v.pop -= n; t.levyAt = st.time + VASSAL.levy; t.liberty = Math.min(100, t.liberty + 12); const a = newArmy(st, i, t.cap, { spear: n - Math.floor(n / 3), bow: Math.floor(n / 3) }); st.armies.push(a); ev(st, i, 1, `${t.name} прислал ${n} бойцов`, t.cap); ev(st, t.id, 1, `Господин забрал ${n} бойцов`); } };
}
function rebel(st, pl) { const L = pl.lord; delete pl.lord; delete pl.liberty; for (const x of st.players) if (x.id !== L && x.id !== pl.id && x.alive && war(st, x.id, L)) st.op[x.id][pl.id] = Math.min(100, st.op[x.id][pl.id] + 20); declare(st, pl.id, L); ev(st, L, 0, 'Мятеж вассала: ' + pl.name); ev(st, pl.id, 0, 'Мы больше никому не платим дань!'); }
/** Раз в секунду. */
export function vassalTick(st) {
  for (const pl of st.players) {
    if (pl.lord == null) continue; const L = pl.alive && liege(st, pl);
    if (!L || relOf(st, pl.id, pl.lord).st !== 'ally') { delete pl.lord; delete pl.liberty; continue; }
    for (const r of ['gold', 'food']) { const x = Math.min(pl.res[r], Math.max(0, pl.rate[r] || 0) * VASSAL.tribute); if (x > 0) { pl.res[r] -= x; L.res[r] += x; } }
    const k = (pl.power || 1) / (L.power || 1), busy = st.players.some(x => x.alive && x.id !== pl.id && war(st, x.id, L.id));
    pl.liberty = Math.max(0, Math.min(100, pl.liberty + (k > .8 ? .25 : k > .5 ? .1 : -.02) + (busy ? .05 : 0) - Math.max(0, st.op[pl.id][L.id]) * .0005));
    if (pl.kind === 'ai' && pl.liberty >= 80 && k > .6 && st.time % 15 === 0) rebel(st, pl);
  }
}
