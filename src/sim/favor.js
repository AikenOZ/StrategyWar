// Боги с характером: у каждого желания, дары и гнев. Милость −100…100. Избранник бога только один.
import * as D from './data.js';
import { ally } from './rules.js';
import { rand } from './rng.js';

export const GODS = {
  perun: { n: 'Перун', of: 'война', d: 'Любит победы, презирает долгий мир', boon: { atk: .08 }, txt: 'атака +8%', gift: { weap: 12 }, curse: 'Молния бьёт в постройку' },
  veles: { n: 'Велес', of: 'стада и торговля', d: 'Любит сытые амбары и сделки', boon: { gold: .08, food: .06 }, txt: 'золото +8%, еда +6%', gift: { food: 120 }, curse: 'Падёж скота: пропадает еда' },
  mokosh: { n: 'Мокошь', of: 'дом и семья', d: 'Любит довольных жителей', boon: { mood: 5, grow: .1 }, txt: 'довольство +5, рост +10%', gift: { gold: 80 }, curse: 'Раздоры в домах: довольство падает' },
  svarog: { n: 'Сварог', of: 'ремесло', d: 'Любит, когда строят', boon: { build: .1, stone: .1, iron: .1 }, txt: 'стройка, камень и железо +10%', gift: { stone: 80 }, curse: 'Горны гаснут: пропадают камень и дерево' },
  morana: { n: 'Морана', of: 'зима и смерть', d: 'Требует жертв и даёт стойкость', boon: { def: .08, morale: .15 }, txt: 'защита +8%, дух +15%', gift: { faith: 60 }, curse: 'Мор уносит жителей' },
};
export const GK = Object.keys(GODS), FAVOR = { boon: 30, chosen: 60, wrath: -40, gift: 12, envy: 4, cd: 60, win: 25, fail: 12, every: 240, till: 300 };
const ev = (st, pid, pr, txt, g) => st.events.push({ e: 'god', pid, pr, txt, g, p: st.players[pid].cap });
const add = (pl, g, n) => { pl.favor[g] = Math.max(-100, Math.min(100, (pl.favor[g] || 0) + n)); };
const built = (st, pid) => { let n = 0; for (const v of st.prov) if (v.o === pid) for (const b of v.b) n += b.lv; return n; };
/** Дар дорожает с эпохой. Остальные боги ревнуют: угодить всем сразу нельзя. */
export const giftOf = (pl, g) => Object.fromEntries(Object.entries(GODS[g].gift).map(([r, n]) => [r, n * pl.era]));
/** Избранник: выше всех в милости и не ниже порога. */
export function chosen(st, g) { let b = null; for (const pl of st.players) if (pl.alive && pl.favor && pl.favor[g] >= FAVOR.chosen && (!b || pl.favor[g] > b.favor[g])) b = pl; return b ? b.id : -1; }
/** Текст желания и доля выполнения. */
export function wishInfo(st, pl) {
  const x = pl.wish; if (!x) return null; const have = x.g === 'svarog' ? built(st, pl.id) - x.base : x.g === 'mokosh' ? pl.mood : x.g === 'veles' ? pl.res.food : x.have;
  const txt = { perun: `Одержи побед: ${x.n}`, veles: `Накопи еды: ${x.n}`, mokosh: `Подними довольство до ${x.n}%`, svarog: `Построй или улучши зданий: ${x.n}`, morana: `Принеси жертв Моране: ${x.n}` }[x.g];
  return { g: x.g, txt, have: Math.max(0, Math.floor(have)), n: x.n, left: Math.max(0, x.till - st.time) };
}
/** Команда offer {g}: принести дар. */
export function offerOrder(st, i, c, pl) {
  if (typeof c.g !== 'string' || !Object.hasOwn(GODS, c.g)) return { err: 'Нет такого бога' }; if ((pl.cd['god_' + c.g] || 0) > st.time) return { err: `Бог ещё принимает прошлый дар: ${Math.ceil(pl.cd['god_' + c.g] - st.time)} с` };
  const [r, n] = Object.entries(giftOf(pl, c.g))[0]; if (pl.res[r] < n) return { err: `Нужно ${n} ${D.RG[r]}, есть ${Math.floor(pl.res[r])}` };
  return { fn() { pl.res[r] -= n; pl.favor ??= {}; add(pl, c.g, Math.round(FAVOR.gift * (1 - Math.max(0, pl.favor[c.g] || 0) / 110))); for (const g of GK) if (g !== c.g && (pl.favor[g] || 0) > -20) add(pl, g, -FAVOR.envy); pl.cd['god_' + c.g] = st.time + FAVOR.cd; if (pl.wish?.g === 'morana' && c.g === 'morana') pl.wish.have++; } };
}
function anger(st, pl, g) {
  const mine = []; st.prov.forEach((v, p) => { if (v.o === pl.id) mine.push(p); }); if (!mine.length) return; const p = mine[Math.floor(rand(st) * mine.length)], v = st.prov[p];
  if (g === 'perun') { const l = v.b.filter(b => !b.off); if (l.length) l[Math.floor(rand(st) * l.length)].off = true; } else if (g === 'veles') pl.res.food *= .85; else if (g === 'mokosh') v.mood = Math.max(0, v.mood - 25); else if (g === 'svarog') { pl.res.stone *= .85; pl.res.wood *= .85; } else v.pop = Math.max(2, v.pop * .85);
  st.events.push({ e: 'wrath', pid: pl.id, p, g, pr: 1, txt: `${GODS[g].n} гневается. ${GODS[g].curse}` });
}
/** Раз в секунду. events — события этого тика до вызова. */
export function favorTick(st) {
  const wins = st.events.filter(e => e.e === 'taken' || e.e === 'repelled');
  for (const pl of st.players) {
    if (!pl.alive || (pl.stage ?? 9) < 1) continue;
    if (!pl.favor) { pl.favor = {}; for (const g of GK) pl.favor[g] = 0; pl.wishAt = st.time + 60 + pl.id * 7; }
    const x = pl.wish;
    for (const e of wins) if (e.pid >= 0 && ally(st, pl.id, e.pid) && pl.id === e.pid) { add(pl, 'perun', 4); if (x?.g === 'perun') x.have++; }
    if (x) {
      const w = wishInfo(st, pl);
      if (w.have >= w.n) { add(pl, x.g, FAVOR.win); delete pl.wish; pl.wishAt = st.time + FAVOR.every; ev(st, pl.id, 1, `${GODS[x.g].n} доволен: милость +${FAVOR.win}`, x.g); }
      else if (st.time >= x.till) { add(pl, x.g, -FAVOR.fail); delete pl.wish; pl.wishAt = st.time + FAVOR.every; ev(st, pl.id, 1, `Желание не исполнено. ${GODS[x.g].n}: милость −${FAVOR.fail}`, x.g); }
    } else if (st.time >= pl.wishAt) {
      let g = GK[Math.floor(rand(st) * GK.length)];
      // уже исполненное не просим: у сытых и довольных бог просит стройку
      if (g === 'veles' && pl.res.food >= pl.store * .75 || g === 'mokosh' && pl.mood >= 84) g = 'svarog';
      const n = g === 'perun' ? 1 : g === 'veles' ? Math.min(Math.round(pl.store * .8), Math.ceil((pl.res.food + 80 * pl.era) / 10) * 10) : g === 'mokosh' ? Math.min(90, Math.ceil((pl.mood || 50) + 8)) : g === 'svarog' ? 2 + pl.era : 2;
      pl.wish = { g, n, have: 0, base: built(st, pl.id), till: st.time + FAVOR.till }; ev(st, pl.id, 1, `${GODS[g].n} просит. ${wishInfo(st, pl).txt}`, g);
    }
    if (st.time % 60 === 0) for (const g of GK) { pl.favor[g] = Math.round(pl.favor[g] * .97 * 10) / 10 || 0; if (g === 'perun' && st.opts.peace < st.time && !st.players.some(y => y.id !== pl.id && y.alive && st.rel[Math.min(y.id, pl.id) + '-' + Math.max(y.id, pl.id)].st === 'war')) add(pl, g, -1.5); if (pl.favor[g] <= FAVOR.wrath && rand(st) < .3) anger(st, pl, g); }
  }
}
