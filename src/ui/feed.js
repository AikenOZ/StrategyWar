// Журнал, чат, тосты (П1), баннеры (П0), метки союзников со стрелкой у края экрана.
import { el, esc, patch, delegate } from './dom.js';
import { SIGN, clock } from './fmt.js';
import { provName } from '../sim/worldgen.js';
import { sound } from './sound.js';
import { icon } from './icons.js';
import { isPhone } from './device.js';
import * as home from '../sim/home.js';

// Правило: важное, где можно что-то сделать, идёт всплывающим уведомлением с кнопкой.
// Остальное в ленту слева. В открытом журнале (J) видно всё. Одинаковое складывается в «×3».

const GLOBAL = new Set(['weather', 'flood', 'submit', 'over', 'peaceover', 'fallen']);
const SND = { battle: 'battle', war: 'horn', tech: 'chime', era: 'chime', ping: 'ping', combo: 'chime', lost: 'bad', repelled: 'chime', peace: 'chime' };

export function createFeed(G) {
  const wrap = el('div#feed'), lines = el('div.lines.scroll', { 'aria-live': 'polite' }), form = el('form', { hidden: true });
  const input = el('input', { type: 'text', maxlength: 200, placeholder: 'Сообщение всем… (Enter — отправить, Esc — закрыть)', 'aria-label': 'Чат', 'data-f': 'chat', autocomplete: 'off' });
  form.append(input, el('button.btn.sm', { type: 'submit', text: 'Отправить' })); wrap.append(lines, form); G.root.append(wrap);
  const toasts = el('div#toasts'); G.root.append(toasts);
  const marksL = el('div#marks'); G.root.prepend(marksL);
  const log = [], marks = []; let n = 0, lastP = -1;

  const who = i => { const p = G.st.players[i]; return p ? `<b style="--c:${esc(p.color)}">${SIGN[i % SIGN.length]} ${esc(p.name)}</b>` : ''; };
  function concerns(e) {
    const me = G.pid, T = G.team();
    if (e.e === 'chat') return e.team < 0 || e.team === T;
    if (e.e === 'ping') return e.team === T || G.isAlly(e.pid);
    if (GLOBAL.has(e.e) || e.pid === me || e.to === me) return true;
    if (e.pid >= 0 && G.mate(e.pid)) return (e.pr ?? 2) <= 1;
    return e.e === 'era' && e.pid >= 0;
  }
  function add(html, o = {}) {
    const t = performance.now(), same = log.slice(-6).reverse().find(x => x.html === html && t - x.t < 30000);
    if (same) { same.n++; same.t = t; same.toast = same.toast && !!o.toast; log.splice(log.indexOf(same), 1); log.push(same); }
    else { log.push({ id: ++n, html, t, n: 1, p: o.p ?? -1, toast: !!o.toast }); if (log.length > 120) log.shift(); }
    G.dirty();
  }
  function toast(txt, o = {}) {
    const t = performance.now(), key = (o.bad ? '!' : '') + txt;
    for (const x of toasts.children) if (x._k === key) { x._n++; x.querySelector('.n').textContent = '×' + x._n; clearTimeout(x._tm); x._tm = setTimeout(() => x.remove(), 6000); return; }
    const box = el('div.toast.plate', { role: 'status' }); box._k = key; box._n = 1;
    const sp = el('span'); if (o.html) sp.innerHTML = txt; else sp.textContent = txt; if (o.bad) box.style.borderColor = 'rgba(200,67,43,.7)';
    box.append(sp, el('span.n'));
    const ta = el('div.ta'), nb = (o.acts?.length || 0) + (o.p >= 0 ? 1 : 0); box.classList.toggle('many', nb > 1);
    for (const [label, fn] of o.acts || []) ta.append(el('button.btn.sm.main', { text: label, onclick: () => { fn(); box.remove(); } }));
    if (o.p >= 0) ta.append(el('button.btn.sm', { text: 'Показать', onclick: () => { G.focus(o.p, 45); G.select({ p: o.p }); box.remove(); } }));
    if (nb) box.append(ta);
    box.append(el('button.ib', { html: icon('close', { size: 14 }), 'aria-label': 'Закрыть', onclick: () => box.remove() }));
    toasts.append(box); while (toasts.querySelectorAll('.toast').length > (isPhone() ? 2 : 3)) toasts.querySelector('.toast').remove(); place();
    box._tm = setTimeout(() => box.remove(), o.long ? 12000 : 6000);
  }
  function banner(txt, o = {}) {
    for (const x of toasts.querySelectorAll('.banner')) if (x._k === txt) return;
    const b = el('div.banner.plate' + (o.good ? '.good' : '.bad'), { role: 'alert' }); b._k = txt;
    const sp = el('span', { text: txt }); b.append(sp);
    if (o.goals) b.append(el('button.btn.sm', { text:'Цели', onclick:()=>{ if (G.sheet!=='goals') G.openSheet('goals'); b.remove(); } }));
    if (o.p >= 0) b.append(el('button.btn.sm', { text: 'Показать', onclick: () => { G.focus(o.p, 45); G.select({ p: o.p }); b.remove(); } }));
    b.append(el('button.btn.sm.ghost', { text: 'Понятно', onclick: () => b.remove() }));
    toasts.prepend(b); const all = toasts.querySelectorAll('.banner'); if (all.length > 2) all[all.length - 1].remove(); place();
    if (o.ttl) setTimeout(() => b.remove(), o.ttl);
  }
  function events(list) {
    if (!list?.length) return; const st = G.st;
    for (const e of list) {
      if (!concerns(e)) continue;
      if (['war','peace','ally','trade','betray'].includes(e.e) && e.to === G.pid && e.pid !== G.pid) continue;
      const mine = e.pid === G.pid || e.to === G.pid, ally = !mine && e.pid >= 0 && G.mate(e.pid) && e.e !== 'chat' && e.e !== 'ping';
      const where = e.p >= 0 && G.world.land[e.p] ? ` <span class="muted">(${esc(provName(G.world, e.p))})</span>` : '';
      if (e.p >= 0) lastP = e.p;
      if (e.e === 'chat') { add(`${who(e.pid)}: ${esc(e.txt)}`); if (e.pid !== G.pid) sound.play('ping'); continue; }
      if (e.e === 'ping') { marks.push({ p: e.p, t: performance.now(), txt: st.players[e.pid]?.name || '', k: e.k, c: st.players[e.pid]?.color || '#D9A93A' }); add(`${who(e.pid)}: ${esc(e.txt.split(': ').slice(1).join(': ') || 'сюда')}${where}`, { p: e.p }); sound.play('ping'); continue; }
      const txt = (ally ? (st.players[e.pid]?.name || '') + ': ' : '') + (e.txt || '');
      let pr = e.pr ?? 2; if (ally && pr === 0 && e.e !== 'battle' && e.e !== 'lost') pr = 1; if (ally && e.e === 'built') continue;
      if (e.e === 'battle' && e.to === G.pid) pr = Math.min(pr, 1);
      add(esc(txt) + where, { p: e.p, toast: pr <= 1 });
      if (pr === 0) banner(txt, { p: e.p, good: e.e === 'submit' && G.mate(e.to), goals:e.e === 'pressure' });
      else if (pr === 1) toast(txt, { p: e.p, acts: actsFor(e) });
      const s = SND[e.e] || (e.e === 'built' && e.pid === G.pid ? 'build' : e.e === 'taken' && e.pid === G.pid ? 'chime' : '');
      if (s) sound.play(s);
    }
  }
  /** На свою землю напали: сразу «Набат» и «Поднять ополчение». */
  function actsFor(e) {
    const p = e.p, v = p >= 0 ? G.st.prov[p] : null;
    if (!v || v.o !== G.pid || !['battle', 'lairraid', 'raid'].includes(e.e)) return [];
    const acts = [];
    if (home.alarmOrder && G.can({ t: 'alarm', p }).ok) acts.push(['Набат', () => G.send({ t: 'alarm', p })]);
    if (home.musterMax) { const n = home.musterMax(G.st, p); if (n > 0 && G.can({ t: 'muster', p, n }).ok) acts.push(['Поднять ополчение · ' + n, () => G.send({ t: 'muster', p, n })]); }
    return acts;
  }
  function render() {
    const t = performance.now(), open = wrap.classList.contains('open'), show = open ? log.slice(-60) : log.filter(l => !l.toast).slice(-7);
    place();
    patch(lines, show.map(l => `<div class="ln${t - l.t > 9000 ? ' old' : ''}">${l.html}${l.n > 1 ? ` <span class="gold">×${l.n}</span>` : ''}${open && l.p >= 0 ? `<button class="btn sm ghost" data-a="go" data-p="${l.p}">Показать</button>` : ''}</div>`).join(''));
    if (open && !lines._scrolled) lines.scrollTop = lines.scrollHeight;
  }
  /** Уведомления узкой колонкой у левого края. Под целями, а если открыта карточка решения или «Война» — рядом с ними. */
  function place() {
    const r = G.root.getBoundingClientRect(), box = q => { const x = G.root.querySelector(q), b = x && !x.hidden && x.getBoundingClientRect(); return b && b.width && getComputedStyle(x).visibility !== 'hidden' ? b : null; };
    let left = 10, top = 0; for (const q of ['#top', '#goal', '#ally', ...(isPhone() ? ['#bot .task'] : [])]) { const b = box(q); if (b && b.left - r.left < 200) top = Math.max(top, b.bottom - r.top + 8); }
    const w = box('#war'), f = box('#fate'); if (w) { left = w.right - r.left + 8; top = w.top - r.top; }
    if (f) { if (!w && r.height - (f.bottom - r.top) > 330) top = f.bottom - r.top + 8; else { left = Math.max(left, f.right - r.left + 8); top = f.top - r.top; } }
    if (isPhone()) top = Math.max(top, box('#top').bottom - r.top + 6);
    toasts.style.left = left + 'px'; toasts.style.top = top + 'px';
    // не помещаются над отрядами — убираем самое старое
    while (toasts.children.length > 1 && top + toasts.offsetHeight > r.height - (isPhone() ? 96 : 170)) (toasts.querySelector('.toast') || toasts.lastElementChild).remove();
  }
  delegate(lines, 'click', (a, d) => { if (a === 'go') { G.focus(+d.p, 45); G.select({ p: +d.p }); } });
  lines.addEventListener('scroll', () => { lines._scrolled = lines.scrollTop + lines.clientHeight < lines.scrollHeight - 8; });
  function openChat() { form.hidden = false; wrap.classList.add('open'); input.focus(); render(); }
  function closeChat() { form.hidden = true; wrap.classList.remove('open'); input.blur(); input.value = ''; render(); }
  form.addEventListener('submit', e => { e.preventDefault(); const t = input.value.trim(); if (t) G.send({ t: 'chat', text: t.slice(0, 200) }, true); input.value = ''; closeChat(); });
  input.addEventListener('keydown', e => { if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); closeChat(); } e.stopPropagation(); });

  /** Метки: на экране — кольцо, за краем — стрелка. Каждый кадр. */
  function drawMarks() {
    const t = performance.now(); while (marks.length && t - marks[0].t > 9000) marks.shift();
    while (marksL.children.length < marks.length) marksL.append(el('div.mk', {}, [el('i'), el('span')]));
    while (marksL.children.length > marks.length) marksL.lastChild.remove();
    const W = marksL.clientWidth, H = marksL.clientHeight;
    marks.forEach((m, i) => { const d = marksL.children[i], s = G.R.project(m.p); let x = s.x, y = s.y, edge = !s.visible || x < 20 || y < 50 || x > W - 20 || y > H - 20;
      if (edge) { const cx = W / 2, cy = H / 2; let dx = x - cx, dy = y - cy; if (!s.visible && dx === 0 && dy === 0) dy = -1; const k = Math.min((W / 2 - 40) / Math.abs(dx || 1e-6), (H / 2 - 70) / Math.abs(dy || 1e-6)); x = cx + dx * k; y = cy + dy * k; d.style.setProperty('--a', (Math.atan2(dy, dx) * 180 / Math.PI + 90) + 'deg'); }
      d.className = 'mk' + (edge ? ' edge' : ''); d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.setProperty('--c', m.c); d.lastChild.textContent = m.txt; });
  }
  return { events, toast, banner, add: (txt, o) => add(esc(txt), o), render, marks: drawMarks, openChat, closeChat, get chatOpen() { return !form.hidden; }, toggle() { wrap.classList.toggle('open'); render(); }, get lastP() { return lastP; }, clock };
}
