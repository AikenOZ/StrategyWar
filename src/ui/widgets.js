import { delegate, esc } from './dom.js';
import * as D from '../sim/data.js';
import { TPP, wx, wz } from '../sim/hex.js';

export function order(G, cmd, html, cls = 'btn sm', hint = '') {
  const err = G.can(cmd).err;
  return `<button class="${cls}${err ? ' blocked' : ''}" data-a="order" data-c="${esc(JSON.stringify(cmd))}" title="${esc([hint, err].filter(Boolean).join(' · '))}">${html}</button>`;
}
/** Главное действие земли: крупная кнопка с пояснением, ценой и причиной, если пока нельзя. */
export function hero(G, cmd, ic, title, text, price) {
  const err = G.can(cmd).err;
  return order(G, cmd, `<i class="ic-big">${ic}</i><span class="g"><b>${title}</b><span>${text}</span><em>${price}</em>${err ? '<small>' + esc(err) + '</small>' : ''}</span>`, 'btn hero' + (err ? '' : ' main'));
}
export function bind(G, node, fn) {
  delegate(node, 'click', (a, d, e, target) => {
    if (a === 'order') {
      const cmd = JSON.parse(d.c);
      if (G.send(cmd) && cmd.t === 'build') { G.sel.s = -1; G.view.buildGhost = null; }
    } else if (a === 'sheet') G.openSheet(d.s, d.tab);
    else if (a === 'visit') {
      const p = +d.p, w = G.world;
      G.openSheet('');
      G.select({p,resource:+d.resource || null,scout:d.scout == null ? null : +d.scout});
      if (d.site != null) {
        const a = p*TPP + Number(d.site);
        G.R.cam.set({x:wx(w.tq[a],w.tr[a]),z:wz(w.tr[a]),d:17});
      } else G.focus(p,23);
    } else fn(a, d, e, target);
  });
}
export const sec = text => `<div class="sec">${text}</div>`;
export const bar = (n, red = false) => `<div class="bar${red ? ' red' : ''}"><i style="width:${Math.max(0, Math.min(100,n*100))}%"></i></div>`;
export function queueName(j) {
  if (j.b) return D.BLD[j.b].n + (j.lv ? ' ' + j.lv : '');
  if (j.k === 'wall') return D.WALL[j.lv].n;
  return j.k === 'lv' ? D.SETTLE[j.lv].n : 'Дорога';
}
