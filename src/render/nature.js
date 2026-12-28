// Природа на клетке: деревья, камни, кусты, тростник, кактусы, метки ресурсов. Детерминированно от индекса клетки.
import { T, tx, tz, hashf } from './util.js';
import { treeAlive } from '../sim/forest.js';

export function treePosition(w, a, i) {
  const k = 10 + i * 7, angle = hashf(a, k) * 6.283, radius = Math.sqrt(hashf(a, k + 1)) * .62;
  return [tx(w,a) + Math.cos(angle)*radius, tz(w,a) + Math.sin(angle)*radius];
}

const RESCOL = [null, [0.45, 0.42, 0.44], [1.0, 0.82, 0.25], [0.8, 0.78, 0.72], [0.55, 0.38, 0.22], [0.6, 0.85, 1.0], [0.62, 0.42, 0.24], [0.7, 0.5, 1.0]];

/** P — пулы, a — клетка, dim — множитель цвета, dense — 0..1 густота, busy — клетка занята городом. */
export function emitNature(w, Y, P, a, dim, dense, busy, state, street) {
  if (w.river[a]) return; // русло и устои переправ оставляем свободными
  const t = w.t[a], x = tx(w, a), z = tz(w, a), y = Y[a];
  const h = k => hashf(a, k);
  const spot = (k, r = 0.62) => { const an = h(k) * 6.283, d = Math.sqrt(h(k + 1)) * r; return [x + Math.cos(an) * d, z + Math.sin(an) * d]; };
  const tree = (k, pine, s) => { const [px, pz] = spot(k); const c = dim * (0.85 + h(k + 2) * 0.3); (pine ? P.pine : P.tree).add(px, y, pz, h(k + 3) * 6.28, s, s * (0.85 + h(k + 4) * 0.4), s, c * (pine ? 1 : 0.95 + h(k + 5) * 0.1), c, c * (pine ? 1 : 0.9)); };
  const cold = z < -w.HH * 0.45 || y > 1.6;
  if (!busy) switch (t) {
    case T.FOREST: {
      let left = street || dense > .6 ? 4 : 2;
      for (let i = 0; i < 4; i++) {
        if (!treeAlive(state,a,i)) {
          const [px,pz] = treePosition(w,a,i);
          P.stump.add(px,y,pz,h(i)*6,1,1,1,dim);
        } else if (left-- > 0) tree(10 + i * 7, cold || h(9) > 0.65, 0.9 + h(11 + i) * 0.5);
      }
      break;
    }
    case T.GRASS: if (h(20) < 0.16) tree(21, false, 0.8 + h(22) * 0.4); if (dense > 0.6 && h(23) < 0.35) { const [px, pz] = spot(24); P.bush.add(px, y, pz, 0, 1, 1, 1, dim); } break;
    case T.STEPPE: if (h(25) < 0.3) { const [px, pz] = spot(26); P.bush.add(px, y, pz, 0, 1, 0.8, 1, dim * 1.1, dim, dim * 0.7); } break;
    case T.HILL: { const n = 1 + (h(30) > 0.5); for (let i = 0; i < n; i++) { const [px, pz] = spot(31 + i * 3); P.rock.add(px, y, pz, h(32 + i) * 6, 0.8 + h(33 + i) * 0.8, 0.8 + h(33 + i), 0.9, dim); } if (h(40) < 0.3) tree(41, true, 0.9); break; }
    case T.MOUNT: if (h(45) < 0.5) { const [px, pz] = spot(46, 0.8); P.rock.add(px, y, pz, h(47) * 6, 1.2, 1, 1.2, dim); } break;
    case T.SWAMP: for (let i = 0; i < (dense > 0.6 ? 4 : 2); i++) { const [px, pz] = spot(50 + i * 3); P.reed.add(px, y, pz, 0, 1, 0.8 + h(51 + i), 1, dim); } if (h(60) < 0.35) tree(61, false, 0.7); break;
    case T.DESERT: if (h(65) < 0.25) { const [px, pz] = spot(66); P.cactus.add(px, y, pz, h(67) * 6, 1, 0.8 + h(68) * 0.6, 1, dim); } if (h(69) < 0.15) { const [px, pz] = spot(70); P.rock.add(px, y, pz, 0, 0.7, 0.5, 0.7, dim * 1.1, dim, dim * 0.85); } break;
    case T.SNOW: if (h(75) < 0.25) tree(76, true, 0.8); break;
    case T.BEACH: if (h(80) < 0.08) { const [px, pz] = spot(81); P.rock.add(px, y, pz, 0, 0.6, 0.4, 0.6, dim); } break;
  }
  const r = w.res[a];
  if (r) { const c = RESCOL[r];
    if (r === 4) { for (let i = 0; i < 2; i++) { const [px, pz] = spot(90 + i * 2, 0.45); P.horse.add(px, y, pz, h(91 + i) * 6, 1.1, 1.1, 1.1, dim * 0.8, dim * 0.6, dim * 0.4); } }
    else if (r === 5) P.marker.add(x + 0.2, -0.02, z, h(95) * 6, 1.6, 0.35, 0.9, c[0] * dim, c[1] * dim, c[2] * dim);
    else if (r === 6) { const [px, pz] = spot(96, 0.4); P.horse.add(px, y, pz, h(97) * 6, 0.8, 0.9, 0.7, dim * 0.75, dim * 0.5, dim * 0.3); }
    else P.marker.add(x + 0.35, y, z - 0.2, h(98) * 6, r === 7 ? 1.6 : 1.1, r === 7 ? 2.2 : 1.2, r === 7 ? 1.6 : 1.1, c[0] * dim, c[1] * dim, c[2] * dim);
  }
}
