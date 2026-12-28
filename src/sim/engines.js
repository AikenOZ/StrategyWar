// Осадный лагерь: машины строят на месте боя, мастера — бойцы рода siege. Чем крепче оборона, тем больше этапов.
import * as D from './data.js';
import { can, lack, pay, mod } from './rules.js';
import { rand } from './rng.js';

// wall — урон стене в секунду; crew — мастеров на машину; climb — сколько бойцов поднимает; near — работает вплотную к стене.
export const ENGINES = {
  ladder: { n: 'Лестницы', era: 1, cost: { wood: 20 }, t: 12, crew: 0, max: 8, climb: 5, near: true, d: 'Поднимают на стену по 5 бойцов. На каменные вдвое меньше, на бастионы не достают' },
  ram: { n: 'Таран', era: 2, cost: { wood: 90, iron: 5 }, t: 22, crew: 1, max: 3, wall: 2.4, near: true, d: 'Ломает ворота. Ров мешает, смола и огонь сжигают' },
  catapult: { n: 'Катапульта', era: 2, cost: { wood: 120, stone: 40 }, t: 28, crew: 1, max: 4, wall: 2, d: 'Бьёт стену издали. Достают вылазка и баллисты' },
  tower: { n: 'Осадная башня', era: 3, cost: { wood: 260, iron: 20 }, t: 50, crew: 2, max: 2, climb: 20, near: true, d: 'Поднимает 20 бойцов на любую стену. Сперва засыпь ров' },
  treb: { n: 'Требушет', era: 3, cost: { wood: 240, stone: 100, gold: 120 }, t: 60, crew: 2, max: 3, wall: 6, d: 'Самый мощный. Можно бить по стене, по городу или забрасывать падалью' },
};
export const EK = Object.keys(ENGINES);
export const AIMS = {
  wall: { n: 'По стене', d: 'Весь урон стене' },
  town: { n: 'По городу', d: 'Убивает гарнизон и останавливает постройки, стена цела' },
  plague: { n: 'Падалью', d: 'Мор выкашивает защитников и портит припасы. 1 еда в секунду за требушет' },
};
export const SORTIE = { cost: {}, cd: 60 };
export const KEEP_MIN = 2; // донжон есть у каменной крепости и выше
const lvl = (v, k) => v.forts?.[k] || v.b.find(b => b.k === k && !b.off)?.lv || 0;

/** Укреплённость 0–10: для подсказок игроку и решений ИИ. */
export function fortRating(v) {
  if (!v.wall) return 0; const part = v.whp / D.WALL[v.wall].hp;
  return Math.min(10, Math.round((1 + (v.wall - 1) * 2) * part + lvl(v, 'moat') * .7 + lvl(v, 'watchtower') * .7 + lvl(v, 'ballista') + (v.wall >= KEEP_MIN ? 1 : 0)));
}
const crewOf = l => { let n = 0; for (const a of l) n += a.u.siege; return n; };
export const crewUsed = b => { let n = 0; for (const k of EK) n += (b.eng?.[k] || 0) * ENGINES[k].crew; for (const q of b.eq || []) n += ENGINES[q.k].crew; return n; };
const attackers = (st, b) => st.armies.filter(a => a.bt === b.id && a.o >= 0 && st.players[a.o].team === st.players[b.aid]?.team);

/** Команда engine: заказать машину в лагере. */
export function engineOrder(st, i, c) {
  const b = st.battles.find(x => x.p === c.p && x.phase === 'siege'), pl = st.players[i];
  if (!b || b.aid !== i) return { err: 'Строить может предводитель осады' };
  if (typeof c.k !== 'string' || !Object.hasOwn(ENGINES, c.k)) return { err: 'Нет такой машины' };
  const E = ENGINES[c.k], have = (b.eng?.[c.k] || 0) + (b.eq || []).filter(q => q.k === c.k).length;
  if (pl.era < E.era) return { err: 'Нужна эпоха: ' + D.ERAS[E.era].n };
  if ((b.eq || []).length >= 4) return { err: 'Лагерь занят: четыре заказа в очереди' };
  if (have >= E.max) return { err: 'Больше не поставить: ' + E.max };
  if (E.crew && crewOf(attackers(st, b)) + .3 < crewUsed(b) + E.crew) return { err: 'Нужны мастера: приведи осадный отряд, ' + E.crew + ' на машину' };
  if (!can(pl, E.cost)) return { err: lack(pl, E.cost) };
  return { fn() { pay(pl, E.cost); (b.eq ??= []).push({ k: c.k, t: E.t, T: E.t }); } };
}
export function aimOrder(st, i, c) {
  const b = st.battles.find(x => x.p === c.p && x.phase === 'siege');
  if (!b || b.aid !== i) return { err: 'Целью управляет предводитель осады' };
  if (typeof c.v !== 'string' || !Object.hasOwn(AIMS, c.v)) return { err: 'Нет такой цели' };
  if (!b.eng?.treb) return { err: 'Сначала построй требушет' };
  return { fn() { b.aim = c.v; } };
}
/** Осадный мастер: сам подбирает машины за обычную цену. Всегда у ИИ, у человека по желанию. */
export function autoOrder(st, i, c) {
  const b = st.battles.find(x => x.p === c.p && x.phase === 'siege');
  return b && b.aid === i ? { fn() { b.auto = !!c.v; } } : { err: 'Здесь нет твоей осады' };
}
function master(st, b, v) {
  if (b.eq?.length) return; const pl = st.players[b.aid], n = k => b.eng?.[k] || 0;
  const want = [];
  if (v.wall === 1) { if (n('ladder') < 4) want.push('ladder'); if (n('ram') < 1) want.push('ram'); }
  else { for (const k of ['treb', 'catapult', 'ram', 'tower']) if (n(k) < Math.min(2, ENGINES[k].max)) want.push(k); if (v.wall === 2 && n('ladder') < 6) want.push('ladder'); }
  for (const k of want) { const E = ENGINES[k]; if (!can(pl, E.cost) || pl.res.wood < E.cost.wood * 1.3) continue; const r = engineOrder(st, b.aid, { p: b.p, k }); if (r.fn) { r.fn(); return; } }
}
const drop = (b, k) => { b.eng[k]--; if (!b.eng[k]) delete b.eng[k]; };

/** Раз в секунду, пока стена держится. Возвращает урон стене и сколько бойцов на стене. */
export function campTick(st, b, v, A, X, calm) {
  const pl = b.aid >= 0 ? st.players[b.aid] : null, out = { wall: 0, climb: 0 }, moat = lvl(v, 'moat'); let men = 0;
  for (const a of A) for (const k of D.UK) men += a.u[k];
  if (moat && (b.fill || 0) < 1) { if (!calm) b.fill = Math.min(1, (b.fill || 0) + men * .0004 / moat); if (b.fill >= 1) st.events.push({ e: 'siege', p: b.p, pid: b.aid, to: v.o, pr: 1, txt: 'Ров засыпан' }); }
  const dry = !moat || b.fill >= 1; b.eng ??= {};
  if (!pl) return out;
  if ((pl.kind === 'ai' || b.auto) && b.t % 5 === 0) master(st, b, v);
  const q = b.eq?.[0];
  if (q) { q.t -= Math.min(1.6, 1 + men / 150) * (1 + mod(pl, 'build') * .5); if (q.t <= 0) { b.eq.shift(); b.eng[q.k] = (b.eng[q.k] || 0) + 1; st.events.push({ e: 'siege', k: q.k, p: b.p, pid: b.aid, to: v.o, pr: 1, txt: 'Осадный лагерь: готово · ' + ENGINES[q.k].n }); } }
  if (calm) return out;
  let crew = crewOf(A) + .3;
  for (const k of ['treb', 'ram', 'catapult', 'tower', 'ladder']) { const E = ENGINES[k]; let n = b.eng[k] || 0; if (E.crew) { n = Math.min(n, Math.floor(crew / E.crew)); crew -= n * E.crew; }
    if (!n || (k === 'ram' || k === 'tower') && !dry) continue;
    if (k === 'treb' && b.aim === 'town') { b.mil *= 1 - .006 * n; for (const a of X) for (const u of D.UK) a.u[u] *= 1 - .004 * n; const up = v.b.filter(x => !x.off); if (up.length && rand(st) < .012 * n) up[Math.floor(rand(st) * up.length)].off = true; continue; }
    if (k === 'treb' && b.aim === 'plague' && pl.res.food >= n) { pl.res.food -= n; b.mil *= 1 - .008 * n; b.stores = Math.max(0, b.stores - n); v.mood = Math.max(0, v.mood - .2 * n); continue; }
    if (E.wall) out.wall += E.wall * n * (1 + mod(pl, 'siege'));
    if (E.climb) out.climb += E.climb * n * (k === 'ladder' ? [1, 1, .5, 0][v.wall] : 1);
  }
  out.climb /= 1 + lvl(v, 'watchtower') * .5; // с башен сбивают лезущих на стену
  // Защитники жгут подведённые вплотную машины; дальние достают только баллисты.
  if (b.t % 5 === 0) {
    let bows = 0; for (const a of X) bows += a.u.bow; const fire = Math.min(.3, .01 + bows * .004 + b.mil * .0015 + lvl(v, 'watchtower') * .04), far = Math.min(.25, lvl(v, 'ballista') * .06);
    for (const k of EK) if (b.eng[k] && rand(st) < (ENGINES[k].near ? fire : 0) + far * (ENGINES[k].near ? .5 : 1)) lose(st, b, v, k, 'Защитники уничтожили: ');
  }
  return out;
}
function lose(st, b, v, k, txt) { drop(b, k); st.events.push({ e: 'siege', k, gone: true, p: b.p, pid: b.aid, to: v.o, pr: 1, txt: txt + ENGINES[k].n.toLowerCase() }); }
/** Смола у ворот: сжигает таран и лестницы. */
export function burnNear(st, b, v) { for (const k of ['ram', 'ladder']) if (b.eng?.[k]) lose(st, b, v, k, 'Смола сожгла: '); }
/** Вылазка: гарнизон теряет десятую часть и сжигает самую ценную машину. */
export function sortie(st, b, v) {
  b.mil *= .9; const k = ['treb', 'tower', 'catapult', 'ram', 'ladder'].find(x => b.eng?.[x]);
  if (k && rand(st) < .75) lose(st, b, v, k, 'Вылазка сожгла: '); else st.events.push({ e: 'siege', p: b.p, pid: b.aid, to: v.o, pr: 1, txt: 'Вылазка отбита в лагере' });
}
/** Последний рубеж: в донжон уходит гвардия. Один раз за осаду. */
export function holdKeep(st, b, v) {
  if (b.keep || v.wall < KEEP_MIN || !b.fort || v.o < 0) return false;
  b.keep = 1; b.phase = 'keep'; b.mil = 4 + v.wall * 4 + v.lv * 3;
  st.events.push({ e: 'keep', p: b.p, pid: v.o, to: b.aid, pr: 1, txt: 'Двор взят. Последние защитники заперлись в донжоне' }); return true;
}
