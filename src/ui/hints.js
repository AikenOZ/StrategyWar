// Редкие подсказки у края экрана. Каждая показывается один раз, не чаще раза в полторы минуты.
import * as D from '../sim/data.js';
import { used, plots } from '../sim/rules.js';
import { provName } from '../sim/worldgen.js';
import { tt } from './device.js';

const GAP = 90;
/** Ничья земля рядом, где уже можно поставить хутор. Богатая ресурсами идёт первой. */
export function settleSpot(G) {
  const w = G.world, seen = new Set(); let best = null;
  for (let p = 0; p < w.nP; p++) if (G.st.prov[p].o === G.pid) for (const q of w.nb[p]) {
    if (seen.has(q) || G.st.prov[q].o >= 0) continue; seen.add(q);
    if (!G.can({ t: 'settle', p: q }).ok) continue;
    let m = 0; for (let a = q * 37; a < q * 37 + 37; a++) m += w.res[a] ? 2 : w.t[a] === 3 || w.t[a] === 5 ? .2 : 0;
    if (!best || m > best.m) best = { p: q, m };
  }
  return best ? best.p : -1;
}
/** Поселение, которое уже можно поднять на уровень. */
export const raiseSpot = G => G.st.prov.findIndex((v, p) => v.o === G.pid && D.SETTLE[v.lv + 1] && G.can({ t: 'lvup', p }).ok);

export function createHints(G) {
  let next = 25, at = 0;
  const go = (p, o = {}) => () => { G.focus(p, 30); G.select({ p, ...o }); };
  const mine = () => G.st.prov.map((v, p) => p).filter(p => G.st.prov[p].o === G.pid);
  const list = [
    ['cell', () => ({ txt: tt('Щёлкни', 'Коснись') + ' любой клетки своей земли: покажу, что там можно построить', acts: [['Показать', go(G.me.cap, { s: 1 })]] })],
    ['settle', () => { const p = settleSpot(G); return p >= 0 && { txt: 'Хватает запасов на новый хутор. Рядом свободна земля «' + provName(G.world, p) + '»', acts: [['Основать хутор', go(p)]] }; }],
    ['raise', () => { const p = raiseSpot(G); return p >= 0 && { txt: '«' + provName(G.world, p) + '» можно поднять: ' + D.SETTLE[G.st.prov[p].lv + 1].n.toLowerCase() + '. Больше участков и жителей', acts: [['Открыть', go(p)]] }; }],
    ['border', () => { const a = G.me.frontier && G.st.armies.find(a => a.o === G.pid && a.stance === 'border' && a.to < 0 && !a.bt); return a && { txt: 'Войска сами держат границу. Прямой приказ снимает отряд с поста, вернуть его можно режимом «К границе»', acts: [['К отряду', () => { G.focus(a.p, 24); G.select({ army: a.id, p: a.p }); }]] }; }],
    ['wall', () => { const p = mine().find(p => !G.st.prov[p].wall && G.can({ t: 'wall', p }).ok); return p >= 0 && { txt: 'Хватает дерева на частокол. Часовые встанут на вышки, а врагу придётся ломать стену', acts: [['Открыть', go(p)]] }; }],
    ['road', () => { const l = mine().filter(p => !G.st.prov[p].road); return l.length > 1 && G.can({ t: 'road', p: l[0] }).ok && { txt: 'Проложи дороги между своими землями: войска и обозы пойдут в 1,6 раза быстрее', acts: [['Открыть', go(l[0])]] }; }],
    ['plots', () => { const p = mine().find(p => plots(G.st, p) - used(G.st.prov[p]) >= 2 && !G.st.prov[p].q.length && G.st.time > 240); return p >= 0 && { txt: 'В «' + provName(G.world, p) + '» пустуют участки: ' + (plots(G.st, p) - used(G.st.prov[p])), acts: [['Строить', () => { G.focus(p, 30); G.build.open(true); }]] }; }],
  ];
  function tick() {
    const st = G.st, now = performance.now(); if (!G.prefs.hints || !st || st.over || st.paused || now - at < 3000) return; at = now;
    if (!G.me?.alive || st.time < next || G.menu.visible || G.sheet || G.mode || G.panel.visible || G.build.visible || G.war.open || document.querySelector('#toasts .toast,#toasts .banner,#fate:not([hidden])')) return;
    const seen = G.prefs.hinted ??= [];
    for (const [id, when] of list) {
      if (seen.includes(id)) continue; const h = when(); if (!h) continue;
      seen.push(id); G.savePrefs(); next = st.time + GAP;
      return G.feed.toast(h.txt, { acts: h.acts, long: true });
    }
    next = st.time + 15;
  }
  // Новая партия или загрузка: первая подсказка не сразу.
  next = G.st.time + 25;
  return { tick };
}
