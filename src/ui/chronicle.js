// Летопись: перемотка границ и событий. До конца партии видно только разведанное.
import { ownersAt } from '../sim/chronicle.js';
import { provName } from '../sim/worldgen.js';
import { esc } from './dom.js';
import { clock } from './fmt.js';

export function openChronicle(G, card, back) {
  const st = G.st, w = G.world, c = st.chron, bit = 1 << G.team(), all = !!st.over; if (!c) return;
  const seen = p => all || (st.prov[p]?.seen & bit), notes = c.n.filter(x => all || x[2] === G.pid || x[2] < 0 || x[1] >= 0 && seen(x[1])), end = Math.max(1, Math.round(st.time)); let t = end, timer = 0;
  card._h = null; card.innerHTML = `<h2>Летопись</h2><canvas class="chron" width="640" height="400" aria-label="Карта границ"></canvas>
    <div class="row"><button class="btn sm main" data-c="play">Показать с начала</button><b class="ct"></b><span class="sp"></span><button class="btn sm" data-c="back">Назад</button></div>
    <input type="range" min="0" max="${end}" value="${end}" aria-label="Время"><div class="row leg">${st.players.map(p => `<span><i style="background:${esc(p.color)}"></i>${esc(p.name)}</span>`).join('')}</div><div class="cn scroll"></div>`;
  const cv = card.querySelector('canvas'), x = cv.getContext('2d'), rg = card.querySelector('input'), k = Math.min(cv.width / (2 * w.HW), cv.height / (2 * w.HH)), R = 6.2 * k;
  function draw() {
    const o = ownersAt(c, w.nP, t); x.fillStyle = '#17323b'; x.fillRect(0, 0, cv.width, cv.height);
    for (let p = 0; p < w.nP; p++) { if (!w.land[p] || !seen(p)) continue; const X = cv.width / 2 + w.prov[p].x * k, Y = cv.height / 2 + w.prov[p].z * k; x.beginPath(); for (let i = 0; i < 6; i++) x.lineTo(X + R * Math.cos((i + .28) * Math.PI / 3), Y + R * Math.sin((i + .28) * Math.PI / 3)); x.fillStyle = o[p] >= 0 ? st.players[o[p]].color : '#52604f'; x.fill(); }
    const now = notes.filter(n => n[0] <= t && n[0] > t - Math.max(45, end / 40)); for (const n of now) if (n[1] >= 0 && seen(n[1])) { x.beginPath(); x.arc(cv.width / 2 + w.prov[n[1]].x * k, cv.height / 2 + w.prov[n[1]].z * k, R * 1.3, 0, 7); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); }
    rg.value = t; card.querySelector('.ct').textContent = clock(t); card.querySelector('.cn').innerHTML = notes.filter(n => n[0] <= t).slice(-7).reverse().map(n => `<button class="it" data-t="${n[0]}"><span class="gold">${clock(n[0])}</span> ${esc(n[3])}${n[1] >= 0 && seen(n[1]) ? ` <span class="why">${esc(provName(w, n[1]))}</span>` : ''}</button>`).join('') || '<p class="why">Событий ещё нет</p>';
  }
  const stop = () => { clearInterval(timer); timer = 0; card.querySelector('[data-c=play]')?.replaceChildren('Показать с начала'); };
  rg.oninput = () => { stop(); t = +rg.value; draw(); };
  card.querySelector('[data-c=back]').onclick = e => { e.stopPropagation(); stop(); back(); };
  card.querySelector('[data-c=play]').onclick = e => { e.stopPropagation(); if (timer) return stop(); t = 0; e.target.textContent = 'Остановить'; timer = setInterval(() => { if (!card.isConnected || !card.contains(cv)) return clearInterval(timer); t = Math.min(end, t + end / 400); draw(); if (t >= end) stop(); }, 50); };
  card.querySelector('.cn').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { stop(); t = +b.dataset.t; draw(); } }; draw();
}
