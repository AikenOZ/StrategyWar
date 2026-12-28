// Народная оборона без казарм: ополченцы и охотники, набат, колья и псы.
import { ally, count, militia, popCap } from './rules.js';
import { newArmy } from './state.js';
import { staff } from './workers.js';

export const MUSTER = { share: .5, keep: 2, wood: 1, mood: 4, hunters: 3 };
export const ALARM = { t: 60, cd: 90, out: .3, mil: 1.5 };
const lv = (v, k) => v.b.reduce((n, b) => n + (b.k === k && !b.off ? b.lv : 0), 0);
/** Сколько жителей можно поднять сейчас. */
export function musterMax(st, p) { const v = st.prov[p]; let out = v.mob || 0; return Math.max(0, Math.min(Math.floor(v.pop) - MUSTER.keep, Math.floor((v.pop + out) * MUSTER.share - out + 1e-6))); }
export function huntersLeft(st, pid) { let n = 0; for (const v of st.prov) if (v.o === pid) n += lv(v, 'hunt') * MUSTER.hunters; for (const a of st.armies) if (a.o === pid) n -= a.u.hunter; return Math.max(0, Math.floor(n + 1e-6)); }

export function musterOrder(st, i, c) {
  const v = Number.isInteger(c.p) && st.prov[c.p], pl = st.players[i];
  if (!v || v.o !== i) return { err: 'Это не твоя провинция' };
  const n = c.n, max = musterMax(st, c.p);
  if (!Number.isInteger(n) || n < 1) return { err: 'Сколько человек поднять?' };
  if (v.unrest) return { err: 'Провинция бунтует' };
  if (max < 1) return { err: 'Больше поднять некого: кто-то должен работать' };
  if (n > max) return { err: 'Можно поднять не больше ' + max };
  if (pl.res.wood < n * MUSTER.wood) return { err: `Нужно ${n * MUSTER.wood} дерева на копья` };
  return { fn() {
    const h = Math.min(n, lv(v, 'hunt') * MUSTER.hunters, huntersLeft(st, i)); pl.res.wood -= n * MUSTER.wood;
    v.pop -= n; v.mob = (v.mob || 0) + n; v.mood = Math.max(0, v.mood - MUSTER.mood); staff(v);
    let a = st.armies.find(x => x.o === i && x.p === c.p && x.to < 0 && !x.path.length && !x.plan);
    if (!a) { st.armies.push(a = newArmy(st, i, c.p, {})); const b = st.battles.find(x => x.p === c.p); if (b) a.bt = b.id; }
    a.u.mob += n - h; a.u.hunter += h;
    st.events.push({ e: 'muster', p: c.p, pid: i, pr: 2, txt: 'Ополчение собрано: ' + n });
  } };
}
/** Распустить ополчение по домам: люди возвращаются к работе. */
export function dismissOrder(st, i, c) {
  const a = st.armies.find(x => x.id === c.a && x.o === i); if (!a) return { err: 'Нет такой армии' };
  if (a.bt || a.to >= 0) return { err: 'Сначала выведи отряд из боя и останови' };
  const v = st.prov[a.p], n = a.u.mob + a.u.hunter; if (n < .5) return { err: 'В отряде нет ополченцев' };
  if (v.o !== i) return { err: 'Распускать можно только в своей земле' };
  return { fn() { v.pop = Math.min(Math.max(v.pop, popCap(st, a.p)), v.pop + n); a.u.mob = a.u.hunter = 0; v.mob = Math.max(0, (v.mob || 0) - n); staff(v); if (count(a.u) < .5) st.armies.splice(st.armies.indexOf(a), 1); } };
}
/** Набат: минуту все защищают дом, работа почти встаёт. */
export function alarmOrder(st, i, c) {
  const v = Number.isInteger(c.p) && st.prov[c.p]; if (!v || v.o !== i) return { err: 'Это не твоя провинция' };
  if (v.alarm > 0) return { err: 'Набат уже бьёт' };
  if (v.alarmCd > st.time) return { err: 'Люди устали. Снова через ' + Math.ceil(v.alarmCd - st.time) + ' с' };
  return { fn() { const was = militia(st, c.p); v.alarm = ALARM.t; v.alarmCd = st.time + ALARM.t + ALARM.cd; const b = st.battles.find(x => x.p === c.p); if (b && b.mil > 0) b.mil += militia(st, c.p) - was;
    st.events.push({ e: 'alarm', p: c.p, pid: i, pr: 1, txt: 'Набат! Жители берутся за вилы' }); } };
}
export function homeTick(st) { for (const v of st.prov) {
    for (const b of v.b) if (b.move > 0 && --b.move <= 0) { delete b.move; b.off = false; } if (v.alarm > 0) v.alarm--; if (v.mob > 0 && st.tick % 25 === 0) v.mob = Math.max(0, v.mob - .1); } }
/** Колья встречают нападающих там, где стены нет или она пробита. */
export const stakesK = v => 1 - Math.min(.3, (v.forts?.stakes || lv(v, 'stakes')) * .1);
export const dogs = v => lv(v, 'kennel') * 3;
