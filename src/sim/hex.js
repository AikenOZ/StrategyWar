// Геометрия «мир в мире»: единая сетка мелких гексов, нарезанная на провинции по 37 клеток (радиус 3).
// Осевые координаты (q,r). Мировые: x = √3·(q + r/2), z = 1.5·r (радиус клетки = 1).
export const SQ3 = 1.7320508075688772;
export const PR = 3, TPP = 37; // радиус провинции, клеток в провинции
export const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const wx = (q, r) => SQ3 * (q + r / 2);
export const wz = r => 1.5 * r;
export const key = (q, r) => (q + 2048) * 4096 + (r + 2048);
export const hexDist = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
/** Смещения 37 клеток от центра: 0 — центр, затем кольца 1, 2, 3. */
export const LOCAL = (() => {
  const a = [];
  for (let q = -PR; q <= PR; q++) for (let r = -PR; r <= PR; r++) if (hexDist(q, r) <= PR) a.push([q, r]);
  return a.sort((x, y) => hexDist(...x) - hexDist(...y) || x[1] - y[1] || x[0] - y[0]);
})();
/** Центр провинции (i,j) решётки; базис (7,-3),(3,4) замощает плоскость без щелей. */
export const provCenter = (i, j) => [7 * i + 3 * j, -3 * i + 4 * j];
/** Шесть соседей провинции в решётке. */
export const PDIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
/** Клетка под точкой мира. */
export function tileAt(x, z) {
  const r = z / 1.5, q = x / SQ3 - r / 2;
  let a = Math.round(q), b = Math.round(r); const c = Math.round(-q - r);
  const da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c + q + r);
  if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
  return [a, b];
}
