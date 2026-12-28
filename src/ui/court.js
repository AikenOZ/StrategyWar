// Лист «Двор»: полководцы, престол, лазутчики, боги. Карточка судьбоносного решения.
import * as D from '../sim/data.js';
import { SKILLS, TEMPERS, HERO, heroesOf, heroLimit, hireCost, giftCost, ransomCost, xpNeed, heroLine } from '../sim/heroes.js';
import { REIGN, age, ADULT } from '../sim/dynasty.js';
import { JOBS, SPY, spiesOf, spyLimit, spyCost, danger } from '../sim/spies.js';
import { GODS, GK, FAVOR, wishInfo, chosen, giftOf } from '../sim/favor.js';
import { TALES, FATE, fateText } from '../sim/fate.js';
import { liege, vassalsOf, VASSAL } from '../sim/vassals.js';
import { provName } from '../sim/worldgen.js';
import { count, isCap } from '../sim/rules.js';
import { el, esc, patch } from './dom.js';
import { cost, ptag, secs, num, plural } from './fmt.js';
import { sec, bar, order, bind } from './widgets.js';
import { icon } from './icons.js';

export const TABS = [['hero', 'Полководцы'], ['throne', 'Престол'], ['spy', 'Лазутчики'], ['god', 'Боги']];
const mood = n => n >= 60 ? 'pos' : n >= 30 ? 'gold' : 'neg';
const face = h => `<i class="face" aria-hidden="true">${esc(h.name[0])}</i>`;
export function createCourt(G) {
  let tab = 'hero', open = -1, led = 0, place = -1;
  const squad = a => `${esc(provName(G.world, a.p))} · ${plural(Math.round(count(a.u)), 'боец', 'бойца', 'бойцов')}`;
  function heroes() {
    const st = G.st, me = G.me, my = heroesOf(st, G.pid), armies = st.armies.filter(a => a.o === G.pid && !a.sea && !a.colony).sort((a, b) => count(b.u) - count(a.u) || a.id - b.id), price = hireCost(st, me);
    let h = `<div class="summary"><b>Полководцы: ${my.length} из ${heroLimit(me)}</b><span>Поставь полководца во главе отряда, и отряд станет сильнее</span></div>`;
    for (const x of my) {
      if (open === x.id && (x.army || 0) !== led) open = -1;
      const a = st.armies.find(y => y.id === x.army), S = SKILLS[x.skill];
      h += `<section class="court hero"><div class="row">${face(x)}<div class="g"><b>${esc(x.name)}</b><span class="why">${S.n}, ${TEMPERS[x.temper].n} · уровень ${x.lv}</span></div><span class="${mood(x.loyal)}">Верность ${Math.round(x.loyal)}</span></div>
        <p>${heroLine(x)}</p>${x.lv < HERO.max ? bar(x.xp / xpNeed(x)) : ''}
        ${x.held >= 0 ? `<p class="neg">В плену: ${ptag(st, x.held)}</p>${order(G, { t: 'hero', act: 'ransom', id: x.id }, 'Выкупить · ' + cost(ransomCost(x), me), 'btn main')}`
          : x.hurt > st.time ? `<p class="gold">Ранен, вернётся через ${secs(x.hurt - st.time)}</p>`
          : `<div class="row">${a ? `Ведёт: ${squad(a)}` : '<span class="gold">Без отряда скучает и теряет верность</span>'}</div>
        <div class="row"><button class="btn sm" data-a="pick" data-id="${x.id}">${open === x.id ? 'Скрыть отряды' : a ? 'Сменить отряд' : 'Назначить'}</button>${a ? order(G, { t: 'hero', act: 'assign', id: x.id, a: 0 }, 'Отозвать') : ''}${order(G, { t: 'hero', act: 'gift', id: x.id }, 'Наградить · ' + cost(giftCost(x), me), 'btn sm', 'Верность +' + HERO.gift)}</div>
        ${open === x.id ? (armies.map(y => order(G, { t: 'hero', act: 'assign', id: x.id, a: y.id }, squad(y), 'it')).join('') || '<p class="why">Отрядов пока нет</p>') : ''}`}</section>`;
    }
    const held = (st.heroes || []).filter(x => x.held === G.pid);
    if (held.length) h += sec('У нас в плену') + held.map(x => `<section class="court"><div class="row">${face(x)}<b>${esc(x.name)}</b><span class="why">${SKILLS[x.skill].n} · служит: ${ptag(st, x.o)} · верность ${Math.round(x.loyal)}</span></div><div class="row">${order(G, { t: 'hero', act: 'turn', id: x.id }, 'Переманить · ' + cost(ransomCost(x), me))}${order(G, { t: 'hero', act: 'free', id: x.id }, 'Отпустить', 'btn sm', 'Отношения +20')}</div></section>`).join('');
    h += sec('Ищут службу · новые через ' + secs(Math.max(0, (me.candT || 0) - st.time))) + (me.cand || []).map(x => `<section class="court"><div class="row">${face(x)}<div class="g"><b>${esc(x.name)}</b><span class="why">${SKILLS[x.skill].n}, ${TEMPERS[x.temper].n}. ${SKILLS[x.skill].d}</span><span class="pos">${heroLine(x)}</span></div>${order(G, { t: 'hero', act: 'hire', id: x.id }, 'Нанять · ' + cost(price, me), 'btn sm main')}</div></section>`).join('');
    return h;
  }
  function throne() {
    const st = G.st, me = G.me, r = me.ruler; if (!r) return '<p class="why">Двор собирается</p>'; const L = liege(st, me), V = vassalsOf(st, G.pid);
    let h = `<section class="court hero"><div class="row">${face(r)}<div class="g"><b>${esc(r.name)}, ${plural(age(st, r), 'год', 'года', 'лет')}</b><span class="why">${REIGN[r.trait].n}. ${REIGN[r.trait].d}</span></div></div>${me.strife ? `<p class="neg">Смута: ещё ${secs(me.strife - st.time)}. Доход и довольство ниже</p>` : ''}${me.kin != null ? `<p>Породнились с: ${ptag(st, me.kin)} · золото +4%</p>` : ''}</section>
      ${sec('Наследники')}<p class="why">Год жизни длится минуту. Назови преемника заранее: если взрослых несколько, а имя не названо, начнётся смута и одна земля может отделиться.</p>`;
    h += (me.heirs || []).map((x, i) => `<section class="court"><div class="row">${face(x)}<div class="g"><b>${esc(x.name)}, ${plural(age(st, x), 'год', 'года', 'лет')}</b><span class="why">${REIGN[x.trait].n}. ${REIGN[x.trait].d}${age(st, x) < ADULT ? ' · ещё ребёнок' : ''}</span></div>${me.heir === i ? '<b class="gold">Преемник</b>' : order(G, { t: 'heir', i }, 'Назвать преемником')}</div></section>`).join('') || '<p class="gold">Наследников нет. Смерть правителя вызовет смуту.</p>';
    h += sec('Вассалы');
    if (L) h += `<section class="court"><b>Ты служишь: ${ptag(st, L.id)}</b><p>Пятая часть дохода золота и еды уходит господину. Мятежный дух: ${Math.floor(me.liberty || 0)} из ${VASSAL.rebel}</p>${bar((me.liberty || 0) / VASSAL.rebel)}${order(G, { t: 'vassal', act: 'rebel' }, 'Поднять мятеж', 'btn danger')}</section>`;
    h += V.map(x => `<section class="court"><div class="row"><b>${ptag(st, x.id)}</b><span class="why">Мятежный дух ${Math.floor(x.liberty || 0)}%</span></div><div class="row">${order(G, { t: 'vassal', act: 'levy', to: x.id }, 'Призвать бойцов', 'btn sm', 'Пятая часть жителей столицы вассала. Мятежный дух +12')}${order(G, { t: 'vassal', act: 'free', to: x.id }, 'Освободить', 'btn sm', 'Отношения +30')}</div></section>`).join('');
    if (!L && !V.length) h += '<p class="why">Победи соседа в войне и потребуй присяги в разделе «Союзы». Вассал платит дань и даёт бойцов, а ослабнешь — восстанет.</p>';
    return h;
  }
  function spies() {
    const st = G.st, me = G.me, my = spiesOf(st, G.pid), bit = 1 << G.team(), held = (st.spies || []).filter(x => x.held === G.pid);
    const lands = []; st.prov.forEach((v, p) => { if (v.o >= 0 && v.o !== G.pid && !G.isAlly(v.o) && v.seen & bit) lands.push(p); }); lands.sort((a, b) => isCap(st, b) - isCap(st, a) || st.prov[a].o - st.prov[b].o || a - b);
    if (!lands.includes(place)) place = lands[0] ?? -1;
    let h = `<div class="summary"><b>Лазутчики: ${my.length} из ${spyLimit(me)}</b>${order(G, { t: 'spy', act: 'hire' }, 'Нанять · ' + cost(spyCost(st, G.pid), me), 'btn main')}</div>`;
    if (my.length) h += lands.length ? `<label class="row">Куда послать <select data-f="spyplace">${lands.map(p => `<option value="${p}"${p === place ? ' selected' : ''}>${isCap(st, p) ? '♜ ' : ''}${esc(provName(G.world, p))} · ${esc(st.players[st.prov[p].o].name)}</option>`).join('')}</select></label>` : '<p class="why">Чужих царств пока не видно. Сначала пошли разведчика.</p>';
    my.forEach((x, i) => {
      h += `<section class="court"><div class="row"><b>Лазутчик ${i + 1}</b><span class="sp"></span>${x.held != null ? `<span class="neg">В темнице: ${ptag(st, x.held)}</span>` : x.job ? `<span class="gold">${JOBS[x.job].n} · ${esc(provName(G.world, x.p))} · ${secs(x.t)}</span>` : order(G, { t: 'spy', act: 'guard', id: x.id }, x.guard ? 'Стережёт дом' : 'Стеречь дом', 'btn sm' + (x.guard ? ' on' : ''), 'Чужим лазутчикам на 25% труднее')}</div>
      ${x.held != null ? '' : x.job ? bar(1 - x.t / x.T) + order(G, { t: 'spy', act: 'recall', id: x.id }, 'Отозвать') : place >= 0 ? `<div class="jobs">${Object.entries(JOBS).map(([k, J]) => order(G, { t: 'spy', act: 'send', id: x.id, p: place, job: k }, `<b>${J.n}</b><span>${J.d}</span><small class="${danger(st, place, k) > .5 ? 'neg' : 'pos'}">Риск ${Math.round(danger(st, place, k) * 100)}%</small>`, 'tc')).join('')}</div>` : ''}</section>`;
    });
    if (held.length) h += sec('В нашей темнице') + held.map(x => `<div class="row"><b>Лазутчик: ${ptag(st, x.o)}</b><span class="sp"></span>${order(G, { t: 'spy', act: 'turn', id: x.id }, 'Перевербовать · ' + cost({ gold: SPY.turn }, me), 'btn sm', 'Вернётся к хозяину и будет обманывать его')}${order(G, { t: 'spy', act: 'hang', id: x.id }, 'Казнить', 'btn sm danger')}</div>`).join('');
    return h;
  }
  function gods() {
    const st = G.st, me = G.me, f = me.favor; if (!f) return '<p class="why">Боги заметят тебя, когда шалаш станет хутором.</p>'; const w = wishInfo(st, me);
    let h = w ? `<section class="court wish"><b class="gold">${GODS[w.g].n} просит: ${w.txt}</b><p>${num(w.have)} из ${num(w.n)} · осталось ${secs(w.left)} · награда: милость +${FAVOR.win}</p>${bar(w.have / w.n)}</section>` : `<p class="why">Новое желание богов через ${secs(Math.max(0, (me.wishAt || 0) - st.time))}</p>`;
    h += `<p class="why">Милость ${FAVOR.boon} и выше даёт дар бога, самый милый ему правитель (от ${FAVOR.chosen}) получает двойной. Боги ревнивы: подношение одному обижает остальных. Ниже ${FAVOR.wrath} начинаются беды.</p>`;
    for (const g of GK) { const x = f[g] || 0, c = chosen(st, g); h += `<section class="court"><div class="row"><b>${GODS[g].n}</b><span class="why">${GODS[g].of}. ${GODS[g].d}</span><span class="sp"></span><b class="${x >= FAVOR.boon ? 'pos' : x <= FAVOR.wrath ? 'neg' : ''}">${x > 0 ? '+' : ''}${Math.round(x)}</b></div>${bar((x + 100) / 200, x <= FAVOR.wrath)}<div class="row"><span class="${x >= FAVOR.boon ? 'pos' : 'why'}">${x >= FAVOR.boon ? 'Действует' : 'Дар'}: ${GODS[g].txt}${c === G.pid ? ' ×2' : ''}</span>${c >= 0 ? `<span class="gold">Избранник: ${ptag(st, c)}</span>` : ''}<span class="sp"></span>${order(G, { t: 'offer', g }, 'Поднести · ' + cost(giftOf(me, g), me))}</div></section>`; }
    return h;
  }
  const pages = { hero: heroes, throne, spy: spies, god: gods };
  const html = () => `<div class="seg tabs">${TABS.map(([k, n]) => `<button data-a="ctab" data-t="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>` + pages[tab]();
  function act(a, d) { if (a === 'ctab') { tab = d.t; G.dirty(); } else if (a === 'pick') { open = open === +d.id ? -1 : +d.id; led = (G.st.heroes || []).find(x => x.id === open)?.army || 0; G.dirty(); } }
  const card = el('section#fate.plate', { hidden: true, role: 'dialog', 'aria-label': 'Решение' }); G.root.append(card); bind(G, card, () => {});
  function renderFate() {
    const f = G.me?.fate; card.hidden = !f || !G.me.alive || !!G.st.over; if (card.hidden) return; const T = TALES[f.k], left = Math.max(0, f.till - G.st.time);
    patch(card, `<h2>${T.n}</h2><p>${T.d}</p>${T.o.map((o, i) => order(G, { t: 'fate', i }, `<b>${fateText(o.n, f.x)}</b><span>${fateText(o.d, f.x)}</span>`, 'tc')).join('')}${bar(left / FATE.till)}<p class="why">Без ответа через ${secs(left)}: ${T.o.at(-1).n.toLowerCase()}</p>`);
  }
  return { html, act, renderFate, place(p) { place = p; G.dirty(); }, set tab(t) { tab = t; } };
}
