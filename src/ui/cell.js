// Карточка клетки: что это за место, что оно даёт и что здесь можно построить.
import * as D from '../sim/data.js';
import { TPP } from '../sim/hex.js';
import { TN, RESN, R, T } from '../sim/worldgen.js';
import { siteK, used, plots, bldCost, bldTime } from '../sim/rules.js';
import { outOf } from '../sim/econ.js';
import { districtSize } from '../sim/district.js';
import { esc } from './dom.js';
import { cost, out, secs, lackTxt, BI } from './fmt.js';
import { order, queueName, sec } from './widgets.js';
import { benefit } from './build.js';

const LAND = {
  [T.DEEP]: 'Море. Здесь ходят корабли', [T.WATER]: 'Мелкая вода у берега. Рядом хорошо ставить рыбаков и верфь', [T.BEACH]: 'Ровный берег. Подходит для верфи, рыбаков и городских зданий',
  [T.GRASS]: 'Плодородная земля, лучшее место для ферм', [T.STEPPE]: 'Сухая равнина. Годится для ферм и конюшен', [T.FOREST]: 'Здесь рубят дерево и охотятся',
  [T.HILL]: 'Здесь добывают камень и железо, мельница и храм работают лучше', [T.MOUNT]: 'Скалы. Годятся для каменоломни и шахты', [T.SWAMP]: 'Сырая земля. Ферма даёт чуть меньше обычного',
  [T.DESERT]: 'Песок. Поля не растут, городские здания ставить можно', [T.SNOW]: 'Мёрзлая земля. Поля не растут, городские здания ставить можно',
};
const RES = {
  [R.IRON]: ['Из железа куют оружие, нужно для сильных войск и машин', 'mine'], [R.GOLD]: ['Золото идёт на войска, договоры и подъём городов', 'goldmine'], [R.STONE]: ['Камень нужен для стен, дорог и зданий', 'quarry'],
  [R.HORSE]: ['Табун. Конница рядом обучается вдвое быстрее', 'stable'], [R.FISH]: ['Косяк рыбы, улов больше на четверть', 'fish'], [R.GAME]: ['Дичь. Охотники приносят в полтора раза больше', 'hunt'], [R.MANA]: ['Кристаллы маны, источник силы для магов', 'manatower'],
};
/** Здания, которым важно место. Они идут в списке первыми. */
const FIELD = new Set(['farm', 'fish', 'hunt', 'lumber', 'quarry', 'mine', 'goldmine', 'yard', 'stable', 'manatower']);

export function cellInfo(w, p, s) {
  const a = p * TPP + s, t = w.t[a], r = w.res[a], river = !!w.river[a];
  return { a, t, r, river, name: (river ? 'Река' : TN[t]) + (r ? ' · ' + RESN[r].toLowerCase() : ''), text: river ? 'Вода крутит мельницы и поит поля на соседних клетках' : LAND[t], res: RES[r] };
}
const head = i => `<p>${esc(i.text)}.</p>${i.res ? `<p class="gold">${esc(RESN[i.r])}. ${esc(i.res[0])}. Сюда просится: ${esc(D.BLD[i.res[1]].n.toLowerCase())}.</p>` : ''}`;

/** Чужая или ничья клетка: пояснение и чем она пригодится. */
export function cellNote(G, p, s) {
  const w = G.world, v = G.st.prov[p], i = cellInfo(w, p, s);
  const fit = Object.keys(D.BLD).filter(k => FIELD.has(k) && siteK(w, v, p, s, k) > 0).map(k => D.BLD[k].n.toLowerCase());
  return `<div class="cell"><b>${esc(i.name)}</b>${head(i)}${fit.length ? `<p class="why">Когда земля станет твоей, сюда подойдут: ${esc(fit.join(', '))}.</p>` : ''}</div>`;
}
/** Своя клетка: список построек или понятная причина, почему нельзя. */
export function cellBuild(G, p, s, more) {
  const w = G.world, st = G.st, v = st.prov[p], pl = G.me, i = cellInfo(w, p, s), top = `<div class="cell">${head(i)}</div>`;
  const no = txt => top + `<div class="cell-no"><b>Строить нельзя</b><span>${txt}</span></div>`;
  const job = v.q.find(j => j.k === 'build' && j.s === s);
  if (job) return top + `<div class="cell-no"><b>Уже строится</b><span>${esc(queueName(job))} · ${secs(job.t)}</span></div>`;
  if (i.river) return no('Это русло реки. Выбери клетку рядом.');
  if (i.t <= 1) return no('Это вода. Рыбаков и верфь ставят на берегу рядом.');
  if (used(v) >= plots(st, p)) return no(`Все участки заняты: ${used(v)} из ${plots(st, p)}. Подними поселение или снеси лишнее.`);
  const fit = Object.keys(D.BLD).map(k => ({ k, m: siteK(w, v, p, s, k, st), era: D.BLD[k].era || 1 })).filter(x => x.m > 0);
  if (!fit.length) return no(s >= districtSize(st, p) ? 'Клетка за чертой поселения, а для полей и промыслов земля не подходит.' : 'Для зданий эта земля не подходит.');
  const rank = x => (i.res?.[1] === x.k ? 100 : 0) + (FIELD.has(x.k) ? 10 : 0) + x.m;
  const can = fit.filter(x => x.era <= pl.era).sort((a, b) => rank(b) - rank(a)), later = fit.length - can.length, max = 4;
  const row = ({ k, m }) => {
    const c = bldCost(pl, k, 1), lack = lackTxt(c, pl), err = G.can({ t: 'build', p, s, k }).err, gain = out(outOf(w, st, p, k, s, 1)) || benefit(k), pc = Math.round(m * 100);
    return order(G, { t: 'build', p, s, k }, `<i class="ico">${BI[k]}</i><span class="g"><b>${D.BLD[k].n}${pc !== 100 ? ` <small class="${pc > 100 ? 'pos' : 'muted'}">${pc}%</small>` : ''}</b><span>${esc(gain)}</span><small>${cost(c, pl)} · ${bldTime(pl, k, 1)} с</small>${err ? `<small class="lack">${esc(lack ? 'не хватает ' + lack : err)}</small>` : ''}</span>`, 'it');
  };
  return top + sec('Здесь можно построить') + `<div class="list">${(more ? can : can.slice(0, max)).map(row).join('') || '<p class="why">Подходящие здания откроются в следующих эпохах.</p>'}</div>` +
    (can.length > max ? `<button class="btn sm ghost wide" data-a="cellmore">${more ? 'Свернуть' : 'Ещё ' + (can.length - max)}</button>` : '') +
    (s >= districtSize(st, p) ? '<p class="why">За чертой поселения ставят только поля и промыслы.</p>' : '') + (later && can.length ? `<p class="why">Позже, с новыми эпохами, откроется ещё ${later}.</p>` : '');
}
