// Стройка одним путём: «Строить» (B) → карточка → клетка на карте. Shift — ставить ещё, Esc и ПКМ — отмена.
// view.buildSites.tiles содержит доступные участки и коэффициенты из siteK.
import { catchLabel } from '../sim/fishing.js';
import * as D from '../sim/data.js';
import { TPP } from '../sim/hex.js';
import { siteK, busy, bestSite, bldCost, bldTime, used, plots } from '../sim/rules.js';
import { outOf } from '../sim/econ.js';
import { provName } from '../sim/worldgen.js';
import { el, esc, patch, delegate } from './dom.js';
import { cost, lackTxt, out, secs, BI } from './fmt.js';
import { icon } from './icons.js';
import { queueName } from './widgets.js';
import { isPhone, tt } from './device.js';

export const BGROUPS = Object.fromEntries(Object.entries({
  'Еда': ['farm', 'fish', 'hunt', 'mill', 'bakery', 'granary'],
  'Сырьё': ['lumber', 'quarry', 'mine', 'goldmine', 'forge', 'storehouse'],
  'Город': ['inn', 'garden', 'stocks', 'temple', 'market', 'academy', 'manatower'],
  'Войско': ['barracks', 'stable', 'workshop', 'yard'],
  'Оборона': ['watchtower', 'kennel', 'ballista'],
}).map(([g, l]) => [g, l.filter(k => D.BLD[k])]));
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const groupOf = k => Object.keys(BGROUPS).find(g => BGROUPS[g].includes(k)) || 'Еда';

/** Одна строка пользы при первом уровне. */
export function benefit(k) {
  const B = D.BLD[k];
  if (B.out) return Object.entries(B.out).filter(([r]) => r !== 'grain' || !B.out.food).map(([r, v]) => '+' + String(+(v * 3).toFixed(1)).replace('.', ',') + ' ' + D.RG[r]).join(', ') + ' в секунду';
  return B.site.split('.')[0];
}

export function createBuild(G) {
  const box = el('section#buildbar.plate', { hidden: true, 'aria-label': 'Стройка' });
  const tabs = el('div.btabs', { role: 'tablist' }), cards = el('div.bcards.scroll'), side = el('div.bside');
  box.append(tabs, cards, side); G.root.append(box);
  let group = 'Еда', page = 0, pageSize = 1;

  const own = p => p >= 0 && G.st.prov[p]?.o === G.pid && G.st.prov[p].lv > 0;
  function cardHtml(k) {
    const B = D.BLD[k], pl = G.me, c = bldCost(pl, k, 1), era = B.era || 1, on = G.mode?.build === k;
    const why = era > pl.era ? 'нужна эпоха ' + ROMAN[era] : lackTxt(c, pl) ? 'не хватает ' + lackTxt(c, pl) : '';
    return `<button class="bcard${on ? ' on' : ''}${why ? ' off' : ''}" data-a="pick" data-k="${k}" aria-pressed="${on}" title="${esc(B.site)}">
      <i class="ico">${BI[k]}</i><b>${B.n}</b><span class="ben">${esc(benefit(k))}</span>
      <span class="bc">${cost(c, pl)} <small>${icon('time', { size: 13 })} ${bldTime(pl, k, 1)} с</small></span>${why ? `<span class="bwhy">${esc(why)}</span>` : ''}</button>`;
  }
  function queueHtml() {
    const st = G.st, q = [];
    st.prov.forEach((v, p) => { if (v.o === G.pid) v.q.forEach((j, i) => q.push({ p, j, i })); });
    if (!q.length) return G.mode?.build ? '' : '<p class="why">Очередь пуста. Выбери здание и ' + tt('щёлкни клетку', 'коснись клетки') + ' своей земли.</p>';
    return `<b class="qt">${icon('time', { size: 16 })} Строится · ${q.length}</b><ul class="bq scroll">` + q.map(({ p, j, i }) => `<li><span class="g"><b>${esc(queueName(j))}</b><small>${esc(provName(G.world, p))} · ${i ? 'ждёт' : secs(j.t)}</small></span>
      ${i ? '' : `<span class="bar"><i style="width:${Math.round((1 - j.t / j.T) * 100)}%"></i></span>`}
      <button class="ib" data-a="cancel" data-p="${p}" data-i="${i}" title="Отменить, вернуть 80% цены" aria-label="Отменить">${icon('close', { size: 14 })}</button></li>`).join('') + '</ul>';
  }
  function render() {
    if (box.hidden) return;
    box.classList.toggle('placing', !!G.mode?.build);
    const pl = G.me;
    const list = BGROUPS[group].filter(k => (D.BLD[k].era || 1) <= pl.era + 1);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const capacity = isPhone() ? 99 : Math.max(1, Math.floor((cards.clientWidth / rem + .4) / 9.5));
    if (capacity !== pageSize) page = Math.floor(page * pageSize / capacity);
    pageSize = capacity;
    const pages = Math.ceil(list.length / capacity);
    page = Math.max(0, Math.min(page,pages-1));
    const nav = pages > 1 ? `<span class="bpages"><button class="ib" data-a="prev" aria-label="Предыдущие здания" ${page?'':'disabled'}>‹</button>${page+1} / ${pages}<button class="ib" data-a="next" aria-label="Следующие здания" ${page+1<pages?'':'disabled'}>›</button></span>` : '';
    patch(tabs, Object.keys(BGROUPS).map(g => `<button role="tab" aria-selected="${g === group}" class="${g === group ? 'on' : ''}" data-a="grp" data-g="${g}">${g}</button>`).join('') +
      `<span class="sp"></span>${nav}<button class="ib" data-a="close" aria-label="Закрыть стройку" title="Закрыть · B">${icon('close', { size: 16 })}</button>`);
    patch(cards, list.slice(page*capacity,(page+1)*capacity).map(cardHtml).join(''));
    const k = G.mode?.build;
    if (k) updateSites(k);
    const info = G.view.buildSites;
    patch(side, (k ? `<div class="bmode"><b>${BI[k]} ${D.BLD[k].n}</b>
      <div class="site-key"><span>◆ Бонус</span> <span>◆ Норма</span> <span>◆ Ниже</span></div>
      <span class="why">${esc(info.reason || tt('Щёлкни подсвеченную клетку. Shift — повторить.', 'Коснись подсвеченной клетки'))}</span>
      <button class="btn main sm" data-a="best">${icon('star', { size: 14 })} ${isPhone() ? 'Лучшее место' : 'Поставить на лучшее место'}</button><button class="btn sm drop" data-a="drop">Отмена</button></div>` : '') + queueHtml());
  }
  function open(on = box.hidden) { if (on) G.solo('build'); box.hidden = !on; if (!on && G.mode?.build) G.setMode(null); G.dirty(); }
  function pick(k) { if (!D.BLD[k]) return; G.solo('build'); group = groupOf(k); page = Math.floor(BGROUPS[group].indexOf(k)/pageSize); box.hidden = false; G.setMode({ build: k }); G.dirty(); }

  /** Клетки провинции для режима постановки. */
  function updateSites(k) {
    const old = G.view.buildSites;
    if (old?.k === k && old.t === G.st.tick && old.selected === G.sel.p) return;
    const tiles = [], reasons = new Map();
    for (let p=0;p<G.st.prov.length;p++) {
      if (!own(p)) continue;
      const v = G.st.prov[p], best = bestSite(G.world,v,p,k, G.st);
      const err = used(v)>=plots(G.st,p) ? 'Нет свободных участков. Улучши поселение.' :
        !best ? D.BLD[k].site : G.can({t:'build',p,k,s:best.s}).err;
      if (err) { reasons.set(p,err); continue; }
      for (let s=1;s<TPP;s++) {
        if (busy(v,s)) continue;
        const m = siteK(G.world,v,p,s,k, G.st);
        if (m>0) tiles.push({a:p*TPP+s,m});
      }
    }
    const reason = reasons.get(G.sel.p) || (!tiles.length && reasons.values().next().value);
    G.view.buildSites = {k,tiles,reason,p:old?.p ?? G.sel.p,selected:G.sel.p,t:G.st.tick,key:JSON.stringify(tiles)};
  }
  /** Вызывается из input при движении курсора в режиме постановки. Возвращает текст подсказки. */
  function hover(hit) {
    const k = G.mode?.build; if (!k) return '';
    const p = hit?.p ?? -1;
    if (!own(p)) { G.view.buildGhost = null; return '<b>' + D.BLD[k].n + '</b><br>Наведи на свою землю'; }
    updateSites(k);
    G.view.buildSites.p = p;
    const s = hit.s, cmd = { t: 'build', p, s, k }, err = s > 0 ? G.can(cmd).err : 'Выбери участок, а не центр';
    const m = siteK(G.world,G.st.prov[p],p,s,k, G.st);
    G.view.buildGhost = s > 0 && G.world.t[p*TPP+s]>1 ? { ...cmd, ok: !err } : null;
    const gain = !err ? out(outOf(G.world, G.st, p, k, s, 1)) : '';
    return `<b>${D.BLD[k].n}</b> · ${esc(provName(G.world, p))}${k==='fish' && m>0 ? '<br>'+catchLabel(G.world,G.st,p*TPP+s) : m>0 ? '<br>Место · '+Math.round(m*100)+'%' : ''}<br>${err ? '<span class="neg">' + esc(err) + '</span>' : gain ? 'Даст ' + esc(gain) : 'Можно ставить'}`;
  }
  /** Щелчок по карте в режиме постановки. true — щелчок обработан. */
  function click(hit, e) {
    const k = G.mode?.build; if (!k || !hit) return false;
    const p = hit.p, s = hit.s;
    if (!own(p)) { G.feed.toast('Строить можно только на своей земле', { bad: true }); return true; }
    const cmd = { t: 'build', p, s, k };
    // Пальцем легко промахнуться: сначала показываем место, ставим по кнопке.
    if (e.pointerType === 'touch') {
      if (!(G.world.t[p*TPP+s] > 1) && !G.can(cmd).ok) { G.send(cmd); return true; }
      const html = hover(hit), ok = G.can(cmd).ok; G.view.buildGhost = { ...cmd, ok }; G.dirty();
      G.input.ask(e, html, ok ? [['Поставить', () => { if (G.send(cmd)) G.setMode(null); }], ['И ещё', () => G.send(cmd)]] : []);
      return true;
    }
    if (G.send(cmd) && !e.shiftKey) { G.setMode(null); G.view.buildSites = G.view.buildGhost = null; }
    return true;
  }
  function best() {
    const k = G.mode?.build; if (!k) return;
    const p0 = G.view.buildSites?.p, v = own(p0) ? G.st.prov[p0] : null, here = v && bestSite(G.world, v, p0, k, G.st);
    const b = here ? { p: p0, s: here.s } : G.bestFor(k);
    if (!b) return G.feed.toast('Нет подходящего места: улучши поселение или займи новую землю', { bad: true });
    if (G.send({ t: 'build', p: b.p, s: b.s, k })) { G.focus(b.p, 30); G.setMode(null); G.view.buildSites = G.view.buildGhost = null; }
  }
  delegate(box, 'click', (a, d) => {
    if (a === 'grp') { group = d.g; page = 0; render(); }
    if (a === 'next' || a === 'prev') { page += a === 'next' ? 1 : -1; render(); }
    if (a === 'close') open(false);
    if (a === 'pick') { if (G.mode?.build === d.k) G.setMode(null); else { const c = box.querySelector(`[data-k="${d.k}"] .bwhy`); if (c) { c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); } G.setMode({ build: d.k }); } G.dirty(); }
    if (a === 'best') best();
    if (a === 'drop') G.setMode(null);
    if (a === 'cancel') G.send({ t: 'cancel', p: +d.p, i: +d.i });
  });
  return { render, open, pick, hover, click, get visible() { return !box.hidden; } };
}
