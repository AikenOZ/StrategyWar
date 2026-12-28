// Общие помощники рендера: высоты клеток, цвета местности, мировые координаты.
import * as THREE from 'three';
import { SQ3, TPP, LOCAL } from '../sim/hex.js';
import { T } from '../sim/worldgen.js';

export const TCOL = [ // тёплая палитра «Божества»
  0x2f6f8a, 0x4f9fae, 0xe3cf98, 0x8fbf5a, 0xc6b96a, 0x4e8a3e, 0x9c9a5c, 0x8d8578, 0x6f8a5a, 0xe2c27e, 0xdde8f2];
export const tcol = TCOL.map(c => new THREE.Color(c));

/** Высота поверхности клетки (y верха шестигранника). */
export function tileY(w, a) {
  const t = w.t[a];
  if (t === T.DEEP) return -0.55;
  if (t === T.WATER) return -0.28;
  const k = Math.max(0, (w.h[a] - w.sea) / Math.max(1e-6, w.top - w.sea));
  let y = 0.12 + k * 2.2;
  if (t === T.HILL) y += 0.35;
  if (t === T.MOUNT) y += 0.6 + k * 0.7;
  if (t === T.BEACH) y = Math.min(y, 0.12);
  if (w.river[a]) y = Math.min(y, 0.12 + k * 1.2);
  return Math.round(y * 6) / 6; // ступеньки-террасы — диорамный вид
}
export const tx = (w, a) => SQ3 * (w.tq[a] + w.tr[a] / 2);
export const tz = (w, a) => 1.5 * w.tr[a];

/** Кэш высот всех клеток. */
export function heights(w) {
  const y = new Float32Array(w.nT);
  for (let a = 0; a < w.nT; a++) y[a] = tileY(w, a);
  // ядро провинции (кольца 0-2) — мягкие ступени вокруг центра, чтобы город не был набором платформ
  for (let p = 0; p < w.nP; p++) { if (!w.land[p]) continue; const c = y[p * TPP];
    for (let s = 1; s < TPP; s++) { const a = p * TPP + s, t = w.t[a]; if (t <= T.WATER || s>=19 && t!==T.MOUNT) continue; y[a] = c + Math.max(-1 / 6, Math.min(1 / 6, y[a] - c)); } }
  return y;
}
export const hashf = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return ((h ^ (h >>> 12)) >>> 0) / 4294967296; };

/** Позиция клетки s провинции p. */
export function tilePos(w, Y, p, s, out = new THREE.Vector3()) {
  const a = p * TPP + s; return out.set(tx(w, a), Y[a], tz(w, a));
}
export { TPP, LOCAL, SQ3, T };

export const SHAPES = ['circle', 'tri', 'diamond', 'square'];
export const KIND_N = { tribe: 'Племя', ruin: 'Руины', lair: 'Логово', shrine: 'Святыня' };
export const UNITS = ['spear', 'sword', 'bow', 'horse', 'siege', 'mage'];
export const armyN = a => { let n = 0; if (a && a.u) for (const k in a.u) n += a.u[k] || 0; return n; };
