// Режим «Война»: цели рядом с нашими землями от лёгких к трудным. Щелчок открывает план нападения.
import { bfs } from '../sim/state.js';
import { el, esc, patch, delegate } from './dom.js';
import { icon } from './icons.js';
import { targetOf, targetName, gainOf, quickOdds, oddsWord } from './attack.js';

const KINDS = { all: 'Все', tribe: 'Племена', realm: 'Царства', wild: 'Логова и руины' };
const ICON = { tribe: 'tribe', lair: 'lair', ruin: 'ruin', shrine: 'shrine' };

export function createWar(G) {
  const box = el('aside#war.plate', { hidden: true, 'aria-label': 'Цели для нападения' });
  const head = el('div.ph'), body = el('div.pb.scroll');
  box.append(head, body); G.root.append(box);
  let filter = 'all', cache = null, cacheT = -1;

  function targets() {
    const st = G.st; if (cache && st.time - cacheT < 1 && st.time >= cacheT) return cache;
    const own = []; st.prov.forEach((v, p) => { if (v.o >= 0 && G.isAlly(v.o)) own.push(p); });
    const d = bfs(G.world, own), list = [];
    for (let p = 0; p < G.world.nP; p++) {
      if (d[p] < 1 || d[p] > 2) continue;
      const T = targetOf(G, p); if (T.kind === 'none') continue;
      const v = st.prov[p], s = quickOdds(G, p);
      const kind = v.o >= 0 ? 'realm' : v.kind === 'tribe' ? 'tribe' : 'wild';
      list.push({ p, T, s, kind, dist: d[p] });
    }
    const band = r => r >= 99 ? 5 : r >= 2 ? 4 : r >= 1.25 ? 3 : r >= .85 ? 2 : r >= .5 ? 1 : 0;
    list.sort((a, b) => band(b.s.r) - band(a.s.r) || a.dist - b.dist || a.p - b.p);
    cacheT = st.time; return cache = list;
  }
  function render() {
    if (box.hidden) { G.view.warTargets = null; return; }
    const all = targets(), list = all.filter(t => filter === 'all' || t.kind === filter);
    G.view.warTargets = all.map(t => ({ p: t.p, r: t.s.r, cls: oddsWord(t.s.r)[1] }));
    patch(head, `<h2>${icon('war', { size: 22 })} Война</h2><button class="ib" data-a="close" aria-label="Закрыть">${icon('close', { size: 16 })}</button>
      <div class="seg" role="group" aria-label="Какие цели">${Object.entries(KINDS).map(([k, n]) => `<button data-a="f" data-k="${k}" class="${k === filter ? 'on' : ''}" aria-pressed="${k === filter}">${n}</button>`).join('')}</div>`);
    patch(body, list.length ? '<ul class="tgt">' + list.map(t => {
      const v = G.st.prov[t.p], [word, cls] = oddsWord(t.s.r), ic = v.o >= 0 ? 'crown' : ICON[v.kind] || 'skull';
      return `<li><button class="tg${G.view.target === t.p ? ' sel' : ''}" data-a="go" data-p="${t.p}">
        <i class="ico">${icon(ic, { size: 18 })}</i><span class="g"><b>${targetName(G, t.p)}</b>
        <span><span class="odds ${cls}">${word}</span>${t.T.kind === 'war' ? ' · сейчас мир' : ''}</span><small>${esc(gainOf(G, t.p))}</small></span></button></li>`;
    }).join('') + '</ul>' : `<p class="why">${all.length ? 'В этом разделе целей нет.' : 'Рядом нет целей. Расширь границы или найми разведчика.'}</p>`);
  }
  delegate(box, 'click', (a, d) => {
    if (a === 'close') return toggle(false);
    if (a === 'f') { filter = d.k; render(); }
    if (a === 'go') { const p = +d.p; G.select({ p }); G.focus(p, 40); G.dirty(); }
  });
  function toggle(on = box.hidden) { box.hidden = !on; if (on) { cache = null; G.solo('war'); G.openSheet(''); } else G.view.warTargets = null; G.dirty(); }
  return { render, toggle, targets, get open() { return !box.hidden; } };
}
