// Слой подписей поверх холста (DOM): названия, столицы, силы армий, бои, цели. Элементы переиспользуются.
// Подписи сначала собираются в очередь, затем раскладываются по важности без наложений.
const CSS = `.pn-lbl{position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;font:600 13px 'Golos Text',system-ui,sans-serif;color:#ECE3CF;
text-shadow:0 1px 2px #000,0 0 6px rgba(0,0,0,.7);will-change:transform;transform-origin:50% 100%}
.pn-cap{font:700 20px 'Old Standard TT',Georgia,serif;letter-spacing:.04em}.pn-cap small{display:block;font:600 11px 'Golos Text',sans-serif;text-align:center;opacity:.85}
.pn-prov{font:500 12px 'Old Standard TT',Georgia,serif;opacity:.85}.pn-kind{font:500 11px 'Golos Text',sans-serif;color:#d9d1bd;opacity:.9}
.pn-lbl small{display:block;text-align:center;font:500 10px 'Golos Text',sans-serif;opacity:.8;letter-spacing:0}
.pn-army{font:700 12px 'Golos Text',sans-serif;padding:1px 6px 1px 4px;border-radius:9px;background:rgba(27,38,41,.85);border:1.5px solid var(--c);font-variant-numeric:tabular-nums;display:flex;align-items:center;gap:3px;text-shadow:none}
.pn-army b{color:var(--c)}.pn-army svg{width:11px;height:11px;fill:currentColor;opacity:.85}
.pn-army.fight{border-color:#C8432B;flex-wrap:wrap;justify-content:center;max-width:180px}.pn-army .vs{color:#ffb090;margin:0 2px}
.pn-army .sg{display:block;flex-basis:100%;height:3px;background:#3a2a24;border-radius:2px;margin:2px 0 1px;overflow:hidden}.pn-army .sg i{display:block;height:100%;background:#d9a93a}
.pn-army .sg.br i{background:#c8432b}
.pn-army.enemy{background:rgba(48,24,22,.88)}.pn-army.wild{border-style:dashed}
.pn-tgt{font:700 18px 'Golos Text',sans-serif;color:var(--c);text-shadow:0 0 4px #000,0 1px 2px #000}
.pn-scout{font:700 12px 'Golos Text',sans-serif;color:var(--c);background:rgba(27,38,41,.8);border-radius:50%;width:18px;height:18px;line-height:18px;text-align:center;border:1.5px solid var(--c);text-shadow:none}
.pn-ping{font:700 13px 'Golos Text',sans-serif;color:#ffe9a8}`;

const plain = s => s.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '·');

export class Labels {
  constructor(canvas) {
    const host = canvas.parentElement || document.body;
    if (!document.getElementById('pn-lbl-css')) { const st = document.createElement('style'); st.id = 'pn-lbl-css'; st.textContent = CSS; document.head.appendChild(st); }
    else document.getElementById('pn-lbl-css').textContent = CSS;
    this.root = document.createElement('div');
    Object.assign(this.root.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: 1 });
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(this.root); this.canvas = canvas; this.els = []; this.n = 0; this.q = []; this.hits = []; this.placed = [];
  }
  begin() { this.n = 0; this.q.length = 0; const r = this.canvas.getBoundingClientRect(), h = this.root.parentElement.getBoundingClientRect(); this.ox = r.left - h.left; this.oy = r.top - h.top; }
  /** В очередь: html — безопасная строка; pri — важность; ids — отряды под плашкой (для выбора). opt.h — высота в px. */
  add(cls, html, sx, sy, scale = 1, color = '', op = 1, pri = 0, ids = null, opt = null) {
    let len = opt?.len; if (len == null) { len = 0; for (const line of plain(html).split('\n')) len = Math.max(len, line.length); }
    const big = cls.includes('pn-cap') ? 11 : cls.includes('pn-army') ? 7.4 : 7;
    const wd = (Math.min(len, 28) * big + (cls.includes('pn-army') ? 18 : 6)) * scale, ht = (opt?.h ?? (cls.includes('pn-cap') ? 34 : cls.includes('fight') ? 26 : 18)) * scale;
    this.q.push({ cls, html, sx, sy, scale, color, op, pri, ids, wd, ht, stack: !!opt?.stack });
  }
  /** Раскладка без наложений: важные первыми; плашки войск при столкновении поднимаются, названия пропускаются. */
  end() {
    const q = this.q.sort((a, b) => b.pri - a.pri), placed = this.placed; placed.length = 0; this.hits.length = 0;
    const hit = (x0, y0, x1, y1) => { for (const r of placed) if (x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]) return true; return false; };
    for (const it of q) {
      let y = it.sy, x0 = it.sx - it.wd / 2, x1 = it.sx + it.wd / 2, ok = !hit(x0, y - it.ht, x1, y);
      if (!ok && it.stack) for (let k = 1; k <= 3 && !ok; k++) { y = it.sy - k * (it.ht + 2); ok = !hit(x0, y - it.ht, x1, y); }
      if (!ok) continue;
      placed.push([x0, y - it.ht, x1, y]); if (it.ids) this.hits.push({ x0, y0: y - it.ht, x1, y1: y, ids: it.ids });
      this.put(it.cls, it.html, it.sx, y, it.scale, it.color, it.op);
    }
    for (let i = this.n; i < this.els.length; i++) if (this.els[i].style.display !== 'none') this.els[i].style.display = 'none';
  }
  put(cls, html, sx, sy, scale, color, op) {
    let e = this.els[this.n];
    if (!e) { e = document.createElement('div'); e.className = 'pn-lbl'; this.root.appendChild(e); this.els.push(e); e._h = ''; e._c = ''; e._k = ''; }
    if (e._c !== cls) { e.className = 'pn-lbl ' + cls; e._c = cls; }
    if (e._h !== html) { e.innerHTML = html; e._h = html; }
    if (e._k !== color) { e.style.setProperty('--c', color); e._k = color; }
    e.style.transform = `translate(${(sx + this.ox).toFixed(1)}px,${(sy + this.oy).toFixed(1)}px) translate(-50%,-100%) scale(${scale.toFixed(2)})`;
    e.style.opacity = op; e.style.display = ''; this.n++;
  }
  /** Отряды под точкой экрана (координаты холста). */
  at(x, y) { for (let i = this.hits.length - 1; i >= 0; i--) { const h = this.hits[i]; if (x >= h.x0 - 3 && x <= h.x1 + 3 && y >= h.y0 - 3 && y <= h.y1 + 3) return h.ids; } return null; }
  dispose() { this.root.remove(); }
}
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
