// Числа, время, значки и названия для интерфейса.
import * as D from '../sim/data.js';
import { esc } from './dom.js';
import { icon } from './icons.js';

/** Значки ресурсов: SVG того же рисунка и цвета, что в верхней полосе. */
export const RI = Object.fromEntries(D.RES.map(r => [r, icon(r, { size: 16, title: D.RN[r] })]));
export const SIGN = ['●', '▲', '◆', '■', '✚', '✱', '⬟', '⬢', '✧', '☀'];
export const UI_ = Object.fromEntries(D.UK.map(k => [k, icon('u-' + k, { size: 16 })]));
export const BI = new Proxy({}, { get: (_, k) => icon('b-' + String(k), { size: 18 }) });
export const PI = Object.fromEntries(Object.keys(D.POWERS).map(k => [k, icon('p-' + k, { size: 22 })]));
export const LVN = ['Лёгкий', 'Обычный', 'Сильный', 'Безжалостный'];

export function num(v) {
  v = +v || 0; const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(1).replace('.', ',') + ' млн';
  if (a >= 1e4) return Math.round(v / 1e3) + ' тыс';
  return String(Math.floor(v));
}
export const rate = v => { v = +v || 0; const s = Math.abs(v) < .05 ? '0' : (v > 0 ? '+' : '−') + (Math.abs(v) >= 10 ? Math.round(Math.abs(v)) : Math.abs(v).toFixed(1).replace('.', ',')); return s; };
export const dec = (v, n = 1) => (+v || 0).toFixed(n).replace('.', ',');
export const pct = v => Math.round((+v || 0) * 100) + '%';
export const clock = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
export const secs = s => { s = Math.ceil(s || 0); return s >= 60 ? Math.floor(s / 60) + ' мин' + (s % 60 ? ' ' + (s % 60) + ' с' : '') : s + ' с'; };

/** Склонение: plural(5, 'провинция', 'провинции', 'провинций') → «5 провинций». bare — только слово. */
export function plural(n, one, few, many, bare = false) {
  const a = Math.abs(Math.trunc(n)), d = a % 10, h = a % 100;
  const w = d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  return bare ? w : n + ' ' + w;
}
/** Цена значками, как в верхней полосе; то, чего не хватает, подсвечено. */
export function cost(c, pl) {
  const out = [];
  for (const r of D.RES) if (c && c[r]) {
    const low = pl && pl.res[r] < c[r];
    out.push(`<span class="c${low ? ' neg' : ''}" title="${D.RN[r]}${low ? ', есть ' + Math.floor(pl.res[r]) : ''}">${num(c[r])}${RI[r]}</span>`);
  }
  return out.join(' ') || 'бесплатно';
}
/** Чего не хватает: «18 дерева и 5 камня». Пусто, если всего хватает. */
export function lackTxt(c, pl) {
  const a = []; for (const r of D.RES) if (c && c[r] && pl.res[r] < c[r]) a.push(Math.ceil(c[r] - pl.res[r]) + ' ' + D.RG[r]);
  return a.length ? a.slice(0, -1).join(', ') + (a.length > 1 ? ' и ' : '') + a.at(-1) : '';
}
export const out = o => Object.keys(o || {}).filter(r => o[r] > 0.0005).map(r => `+${dec(o[r], o[r] < .1 ? 2 : 1)} ${D.RG[r]}/с`).join(', ');
export const pname = (st, i) => i >= 0 && st.players[i] ? esc(st.players[i].name) : 'Дикари';
export const ptag = (st, i) => i >= 0 && st.players[i] ? `<span style="color:${esc(st.players[i].color)}">${SIGN[i % SIGN.length]}</span> ${esc(st.players[i].name)}` : '<span class="muted">ничья земля</span>';
export const unitsTxt = u => D.UK.filter(k => u[k] >= .5).map(k => `${Math.round(u[k])} ${D.UNIT[k].n.toLowerCase()}`).join(', ') || 'никого';
