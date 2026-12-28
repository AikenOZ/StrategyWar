// Судьбоносные решения: раз в несколько минут история с выбором и последствиями. Последний вариант — если не ответить.
import { rand } from './rng.js';
import { newArmy } from './state.js';

const cap = (st, pl) => st.prov[pl.cap], G = (pl, r, n) => { pl.res[r] = Math.max(0, pl.res[r] + n); }, mood = (st, pl, n) => { for (const v of st.prov) if (v.o === pl.id) v.mood = Math.max(0, Math.min(100, v.mood + n)); };
const world = (st, pl, n) => { for (const x of st.players) if (x.id !== pl.id && x.alive) st.op[x.id][pl.id] = Math.max(-100, Math.min(100, st.op[x.id][pl.id] + n)); };
const later = (st, pl, x, k, t) => (pl.later ??= []).push({ k, x, t: st.time + t }), pop = (st, pl, n) => { const v = cap(st, pl); v.pop = Math.max(2, v.pop + n); };
const guard = (st, pl, u) => st.armies.push(newArmy(st, pl.id, pl.cap, u));
// need — золото или другой ресурс для выбора; ai — насколько вариант нравится ботам.
export const TALES = {
  refugees: { n: 'Беженцы у ворот', d: 'Сотни людей бегут от войны и просят крова. Среди них есть больные.', o: [
    { n: 'Впустить всех', d: '+12 жителей, но возможна болезнь', ai: 2, f(st, pl, x) { pop(st, pl, 12); world(st, pl, 5); if (rand(st) < .4) later(st, pl, x, 'sick', 60); } },
    { n: 'Взять мастеров', d: '+4 жителя, соседи недовольны', ai: 1, f(st, pl, x) { pop(st, pl, 4); world(st, pl, -4); } },
    { n: 'Прогнать', d: 'Соседи запомнят', ai: 0, f(st, pl, x) { world(st, pl, -10); } }] },
  deserters: { n: 'Вольный отряд', max: 5, d: 'Бойцы потеряли хозяина и ищут службу.', o: [
    { n: 'Нанять', d: '−{60} золота, +{20} бойцов', need: { gold: 60 }, ai: 3, f(st, pl, x) { guard(st, pl, { sword: 12 * x, bow: 8 * x }); } },
    { n: 'Поселить на земле', d: '+8 жителей', ai: 1, f(st, pl, x) { pop(st, pl, 8); } },
    { n: 'Отказать', d: 'Могут начать грабить', ai: 0, f(st, pl, x) { if (rand(st) < .5) later(st, pl, x, 'robbers', 45); } }] },
  prophet: { n: 'Пророк на площади', d: 'Он обещает милость богов и требует построить алтарь. Народ слушает.', o: [
    { n: 'Поддержать', d: '−{60} дерева, +{80} веры', need: { wood: 60 }, ai: 2, f(st, pl, x) { G(pl, 'faith', 80 * x); } },
    { n: 'Спросить мудрецов', d: '+{50} знаний, довольство −4', ai: 1, f(st, pl, x) { G(pl, 'know', 50 * x); mood(st, pl, -4); } },
    { n: 'Изгнать', d: 'Довольство −10', ai: 0, f(st, pl, x) { mood(st, pl, -10); } }] },
  merchant: { n: 'Заморский купец', d: 'Он предлагает вложиться в дальнее плавание. Корабль может не вернуться.', o: [
    { n: 'Вложить {100} золота', d: 'Через две минуты вернётся {260} или ничего', need: { gold: 100 }, ai: 2, f(st, pl, x) { later(st, pl, x, rand(st) < .65 ? 'ship' : 'wreck', 120); } },
    { n: 'Взять пошлину', d: '+{35} золота', ai: 1, f(st, pl, x) { G(pl, 'gold', 35 * x); } }] },
  drought: { n: 'Спор о зерне', d: 'Урожай плох. Крестьяне просят открыть амбары.', o: [
    { n: 'Раздать еду', d: '−{80} еды, довольство +12', need: { food: 80 }, ai: 2, f(st, pl, x) { mood(st, pl, 12); } },
    { n: 'Продать излишки', d: '−{60} еды, +{70} золота, довольство −8', need: { food: 60 }, ai: 1, f(st, pl, x) { G(pl, 'gold', 70 * x); mood(st, pl, -8); } },
    { n: 'Ждать', d: 'Довольство −5', ai: 0, f(st, pl, x) { mood(st, pl, -5); } }] },
  tomb: { n: 'Древний курган', d: 'Строители наткнулись на могилу забытого вождя.', o: [
    { n: 'Раскопать', d: '+{120} золота, но возможно проклятие', ai: 2, f(st, pl, x) { G(pl, 'gold', 120 * x); if (rand(st) < .45) later(st, pl, x, 'curse', 40); } },
    { n: 'Почтить', d: '+{50} веры, довольство +4', ai: 1, f(st, pl, x) { G(pl, 'faith', 50 * x); mood(st, pl, 4); } }] },
  smith: { n: 'Мастер-оружейник', d: 'Он сбежал от соседа и принёс секреты. Сосед требует его вернуть.', o: [
    { n: 'Укрыть', d: '+{25} оружия, +{30} знаний, соседи злятся', ai: 2, f(st, pl, x) { G(pl, 'weap', 25 * x); G(pl, 'know', 30 * x); world(st, pl, -8); } },
    { n: 'Вернуть', d: 'Отношения со всеми +8', ai: 1, f(st, pl, x) { world(st, pl, 8); } }] },
  fair: { n: 'Большая ярмарка', d: 'Старейшины просят устроить праздник на всю державу.', o: [
    { n: 'Устроить', d: '−{70} золота, довольство +15, отношения +4', need: { gold: 70 }, ai: 2, f(st, pl, x) { mood(st, pl, 15); world(st, pl, 4); } },
    { n: 'Собрать налог', d: '+{60} золота, довольство −8', ai: 1, f(st, pl, x) { G(pl, 'gold', 60 * x); mood(st, pl, -8); } },
    { n: 'Не время', d: 'Ничего не изменится', ai: 0, f() {} }] },
};
const LATER = {
  sick: ['Беженцы принесли болезнь: в столице умирают люди', (st, pl, x) => { cap(st, pl).pop = Math.max(2, cap(st, pl).pop * .8); }], robbers: ['Отвергнутый отряд ограбил обоз: −{50} золота', (st, pl, x) => G(pl, 'gold', -50 * x)],
  ship: ['Корабль купца вернулся: +{260} золота', (st, pl, x) => G(pl, 'gold', 260 * x)], wreck: ['Корабль купца пропал в море', () => {}], curse: ['Проклятие кургана: народ напуган', (st, pl, x) => mood(st, pl, -14)],
};
export const FATE = { first: 300, every: 540, till: 90, max: 40 };
/** Размах истории: у большой и богатой державы ставки выше. Числа в фигурных скобках растут вместе с ним. */
export const fateScale = (st, pl, k) => { let n = 0; for (const v of st.prov) if (v.o === pl.id) n++; return Math.min(TALES[k].max || FATE.max, Math.floor(Math.max(1 + n / 8, Math.min(pl.res.gold, pl.res.food) / 1500))); };
export const fateText = (s, x = 1) => s.replace(/\{(\d+)\}/g, (_, n) => n * x);
export function choose(st, pl, i) { const T = TALES[pl.fate.k], o = T.o[i], x = pl.fate.x || 1; for (const r in o.need || {}) pl.res[r] -= o.need[r] * x; o.f(st, pl, x); st.events.push({ e: 'fate', pid: pl.id, p: pl.cap, pr: 2, txt: T.n + ': ' + fateText(o.n, x).toLowerCase() }); delete pl.fate; pl.fateAt = st.time + FATE.every + Math.floor(rand(st) * 180); }
const able = (pl, o) => Object.entries(o.need || {}).every(([r, n]) => pl.res[r] >= n * (pl.fate.x || 1));
/** Команда fate {i}. */
export function fateOrder(st, i, c, pl) { const o = pl.fate && Number.isInteger(c.i) && TALES[pl.fate.k].o[c.i]; return !o ? { err: 'Решать нечего' } : !able(pl, o) ? { err: 'Не хватает запасов' } : { fn() { choose(st, pl, c.i); } }; }
export function fateTick(st) {
  for (const pl of st.players) {
    if (!pl.alive) continue; pl.fateAt ??= st.time + FATE.first + pl.id * 20;
    if (pl.later) { for (const x of pl.later.filter(y => y.t <= st.time)) { LATER[x.k][1](st, pl, x.x || 1); st.events.push({ e: 'fate', pid: pl.id, p: pl.cap, pr: 1, txt: fateText(LATER[x.k][0], x.x) }); } pl.later = pl.later.filter(y => y.t > st.time); if (!pl.later.length) delete pl.later; }
    if (pl.fate) { const l = TALES[pl.fate.k].o; if (pl.kind === 'ai' && st.time >= pl.fate.till - FATE.till + 5) { let b = l.length - 1; l.forEach((o, i) => { if (able(pl, o) && o.ai + (pl.id + i) % 2 * .5 > l[b].ai) b = i; }); choose(st, pl, b); } else if (st.time >= pl.fate.till) choose(st, pl, l.length - 1); }
    else if (st.time >= pl.fateAt) { const K = Object.keys(TALES).filter(k => k !== pl.lastFate), k = K[Math.floor(rand(st) * K.length)]; pl.fate = { k, x: fateScale(st, pl, k), till: st.time + FATE.till }; pl.lastFate = k; st.events.push({ e: 'fatecall', pid: pl.id, p: pl.cap, pr: 2, txt: TALES[k].n }); }
  }
}
