// Династия: правитель стареет, наследники растут, браки скрепляют мир, спор о престоле раскалывает державу.
import { ally, war } from './rules.js';
import { rand } from './rng.js';

export const REIGN = {
  warrior: { n: 'Воитель', d: 'Атака +8%', m: { atk: .08 } }, builder: { n: 'Строитель', d: 'Стройка +15%', m: { build: .15 } },
  merchant: { n: 'Купец', d: 'Золото +10%', m: { gold: .1 } }, wise: { n: 'Мудрец', d: 'Знания +12%', m: { know: .12 } },
  pious: { n: 'Благочестивый', d: 'Вера +15%, довольство +3', m: { faith: .15, mood: 3 } }, stern: { n: 'Суровый', d: 'Обучение войск +20%, довольство −4', m: { train: .2, mood: -4 } },
};
export const YEAR_S = 60; // год жизни — минута партии
const RK = Object.keys(REIGN), M = ['Игорь', 'Олег', 'Владислав', 'Борис', 'Глеб', 'Роман', 'Даниил', 'Лев'], F = ['Ольга', 'Предслава', 'Анна', 'Елена', 'Ярослава', 'Мария', 'Василиса', 'Верхуслава'];
const pick = (st, l) => l[Math.floor(rand(st) * l.length)], ev = (st, pid, pr, txt) => st.events.push({ e: 'dynasty', pid, p: st.players[pid].cap, pr, txt });
const person = (st, age) => ({ name: pick(st, rand(st) < .5 ? M : F), trait: pick(st, RK), born: st.time - age * YEAR_S });
export const age = (st, x) => Math.floor((st.time - x.born) / YEAR_S);
export const ADULT = 14;

export function rulerTick(w, st) {
  for (const pl of st.players) {
    if (!pl.alive) continue;
    if (!pl.ruler) { pl.ruler = person(st, 34 + Math.floor(rand(st) * 10)); pl.ruler.dies = 58 + Math.floor(rand(st) * 16); pl.heirs = [person(st, 6 + Math.floor(rand(st) * 10))]; pl.birth = st.time + 300; }
    if (st.time >= pl.birth) { pl.birth = st.time + 360 + Math.floor(rand(st) * 240); if (pl.heirs.length < 3 && age(st, pl.ruler) < 55) { const h = person(st, 0); pl.heirs.push(h); ev(st, pl.id, 2, 'Родился наследник: ' + h.name); } }
    if (pl.strife && st.time >= pl.strife) { delete pl.strife; ev(st, pl.id, 1, 'Смута закончилась'); }
    if (pl.kin != null && (!st.players[pl.kin].alive || war(st, pl.id, pl.kin))) delete pl.kin;
    if (age(st, pl.ruler) >= pl.ruler.dies) succeed(w, st, pl);
  }
}
export function succeed(w, st, pl) {
  const old = pl.ruler, l = pl.heirs, grown = l.filter(h => age(st, h) >= ADULT), named = l[pl.heir];
  const next = named || grown[0] || l[0] || person(st, 24), dispute = !named && grown.length > 1 || !l.length;
  pl.heirs = l.filter(h => h !== next); delete pl.heir; delete pl.kin; const a = age(st, next);
  pl.ruler = { name: next.name, trait: next.trait, born: next.born, dies: Math.max(a + 12, 56 + Math.floor(rand(st) * 18)) };
  st.events.push({ e: 'succession', pid: pl.id, p: pl.cap, pr: dispute ? 0 : 1, txt: `${old.name} умирает. Престол занимает ${next.name}, ${REIGN[next.trait].n.toLowerCase()}` });
  if (!dispute) return;
  pl.strife = st.time + 120; let weak = -1;
  for (let p = 0; p < w.nP; p++) { const v = st.prov[p]; if (v.o !== pl.id || p === pl.cap || st.battles.some(b => b.p === p) || st.armies.some(x => x.p === p && x.o === pl.id && x.to < 0)) continue; if (weak < 0 || v.mood < st.prov[weak].mood) weak = p; }
  if (weak >= 0 && pl.provs > 4) { Object.assign(st.prov[weak], { o: -1, kind: 'tribe', gar: 6 + Math.round(st.prov[weak].pop * .2), q: [], tr: [], auto: false, unrest: 0 }); st.events.push({ e: 'strife', pid: pl.id, p: weak, pr: 0, txt: 'Спор о престоле: земля отделилась' }); }
  else ev(st, pl.id, 0, 'Спор о престоле: две минуты смуты');
}
/** Команда heir {i}: назвать преемника. */
export function heirOrder(st, i, c, pl) { return Number.isInteger(c.i) && pl.heirs?.[c.i] ? { fn() { pl.heir = c.i; } } : { err: 'Нет такого наследника' }; }
export function wedCheck(st, i, to) {
  const a = st.players[i], b = st.players[to]; if (war(st, i, to)) return 'Сначала мир'; if (a.kin != null || b.kin != null) return 'Один из дворов уже связан браком';
  if (!(a.heirs || []).some(h => age(st, h) >= ADULT) || !(b.heirs || []).some(h => age(st, h) >= ADULT)) return 'Наследникам нужно подрасти до ' + ADULT; return '';
}
export function wed(st, a, b) { st.players[a].kin = b; st.players[b].kin = a; for (const [x, y] of [[a, b], [b, a]]) { st.op[x][y] = Math.min(100, st.op[x][y] + 30); ev(st, x, 1, 'Свадьба скрепила дома: ' + st.players[a].name + ' и ' + st.players[b].name); } }
