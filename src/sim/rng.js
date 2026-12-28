// Детерминированные случайные числа: только целочисленная арифметика, одинаково во всех браузерах.
/** Следующее число [0,1) из состояния holder.rng (uint32). */
export function rand(holder) {
  let t = (holder.rng = (holder.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (h, n) => Math.floor(rand(h) * n);
export const pick = (h, a) => a[randInt(h, a.length)];
/** Хеш целых координат в [0,1). */
export function hash2(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
/** Гладкий шум [0,1). */
export function noise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, seed, oct = 4) {
  let s = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += noise(x, y, seed + i * 101) * amp; n += amp; amp *= 0.5; x *= 2; y *= 2; }
  return s / n;
}
