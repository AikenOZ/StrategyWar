import { districtSize } from '../sim/district.js';
// Поселение, здания, стройки, стены, дороги и объекты провинции. Пишет в пулы, возвращает занятые клетки.
import { T, tx, tz, hashf, TPP } from './util.js';
import { CORN } from './terrain.js';
import { WALL } from '../sim/data.js';
import { isHut } from '../sim/campaign.js';
import { wallSegs, attackSegs } from './walls.js';
import { crumbled, towerAt, towerScale } from './posts.js';
import { STYLE } from './roads.js';
import { kindOf } from '../sim/realm.js';

const HOUSES = [0, 1, 3, 6, 10]; // клеток с домами по уровню поселения
const flatOK = t => t === T.GRASS || t === T.STEPPE || t === T.BEACH || t === T.DESERT || t === T.SNOW || t === T.SWAMP || t === T.FOREST || t === T.HILL;
const detailed = new Set(['mill', 'bakery', 'inn', 'granary', 'watchtower', 'moat', 'fish', 'mine', 'goldmine']);

/** busy — Uint8Array(37), отметить занятые клетки. */
export function emitCity(c, p, v, dim, street, busy) {
  const { w, Y, P } = c, base = p * TPP, own = v.o >= 0;
  if (!w.land[p] || w.t[base] <= T.WATER) return;
  const size = districtSize(c.state,p);
  const dry = s => Number.isInteger(s) && s>0 && s<TPP && w.t[base+s]>T.WATER && !w.river[base+s];
  const bAt = new Int16Array(TPP).fill(-1);
  for (let i = 0; i < (v.b || []).length; i++) { const b = v.b[i]; if (b && dry(b.s)) { bAt[b.s] = i; busy[b.s] = 1; } }
  // тропы: от зданий и строек к центру, главная улица к воротам; клетки дороги свободны от домов и деревьев
  let next = null;
  if (c.roads && (v.lv > 0 || v.claim || isHut(c.state, p))) {
    const targets = []; for (const b of v.b || []) if (b && dry(b.s) && !targets.includes(b.s)) targets.push(b.s);
    for (const q of v.q || []) if (q?.k === 'build' && dry(q.s) && !targets.includes(q.s)) { targets.push(q.s); busy[q.s] = 1; }
    let kind = 'village'; try { kind = own ? kindOf(c.state, p) : 'village'; } catch { /* старые сохранения */ }
    const style = kind === 'capital' || kind === 'city' ? STYLE.paved : v.road ? STYLE.dirt : STYLE.path;
    next = c.roads.inner(p, targets, busy, style);
    for (let s = 1; s < TPP; s++) if (!busy[s] && c.roads.has(base + s)) busy[s] = 4;
  }
  // здания
  for (let i = 0; i < (v.b || []).length; i++) { const b = v.b[i]; if (!b || bAt[b.s] !== i) continue; const a = base + b.s, pool = P['b_' + b.k] || P.house2; // неизвестный ключ — простой дом
    const lv = b.lv || 1, s = 0.82 + lv * 0.12, sy = s * (1 + (lv - 1) * 0.12);
    const x = tx(w, a), y = Y[a], z = tz(w, a), shade = dim * (b.off ? .62 : 1);
    const nt = next?.get(b.s); let yaw = detailed.has(b.k) ? (hashf(a, 5) - .5) * 1.25 : Math.floor(hashf(a, 5) * 6) * 1.047;
    if (nt != null && nt >= 0) yaw = Math.atan2(tx(w, nt) - x, tz(w, nt) - z) + (detailed.has(b.k) ? (hashf(a, 5) - .5) * .3 : 0); // входом к дороге
    pool.add(x, y, z, yaw, s, sy, s, shade);
    const working = !b.off && b.w !== 0 && !b.st?.startsWith('Нет сырья');
    if (b.k === 'mill') c.sails.push({ x: x + .409 * s * Math.sin(yaw), y: y + 1.025 * sy, z: z + .409 * s * Math.cos(yaw),
      size: s, yaw, phase: hashf(a, 1) * 6.28, speed: working ? .83 + hashf(a, 2) * .21 : 0, dim: shade });
    if (b.k === 'bakery' && working) c.chimneys.push({
      x: x + (.32 * Math.cos(yaw) - .03 * Math.sin(yaw)) * s, y: y + sy,
      z: z - (.32 * Math.sin(yaw) + .03 * Math.cos(yaw)) * s, phase: hashf(a, 34), dim
    });
    if (b.s<size && size>7 && !detailed.has(b.k)) {
      if (lv >= 2) P.house.add(x - 0.5, y, z + 0.35, 0.5, 0.7, 0.7, 0.7, dim);
      if (lv >= 3) P.house.add(x + 0.45, y, z + 0.4, 1.2, 0.6, 0.8, 0.6, dim);
    }
  }
  // стройки
  for (const q of v.q || []) { if (!q) continue;
    let s = q.k === 'build' ? q.s : q.k === 'up' ? (q.s ?? v.b?.[q.i]?.s) : q.k === 'lv' ? 0 : -1;
    if (s !== 0 && !dry(s)) continue; const a = base + s, pr = q.T ? 1 - q.t / q.T : 0.5;
    if (q.k === 'build') busy[s] = 1;
    P.scaffold.add(tx(w, a) + (q.k === 'lv' ? 0.55 : 0), Y[a], tz(w, a) + (q.k === 'lv' ? -0.4 : 0), 0, 1.1, 0.5 + pr * 0.8, 1.1, dim);
  }
  // поселение
  const lv = v.lv | 0, pop = v.pop || 0;
  if (lv > 0 || v.claim) {
    const a0 = base, cx = tx(w, a0), cz = tz(w, a0), y0 = Y[a0]; busy[0] = 1;
    const k = v.kind === 'tribe' && !own;
    if (k) { P.tribe.add(cx, y0, cz, hashf(p, 1) * 6, 1.3, 1.3, 1.3, dim); for (const s of [2, 5]) { const a = base + s; if (!flatOK(w.t[a])) continue; busy[s] = 1; P.tribe.add(tx(w, a), Y[a], tz(w, a), hashf(a, 1) * 6, 0.9, 0.9, 0.9, dim); } }
    else if (isHut(c.state,p)) P.hut.add(cx,y0,cz,0,1,1,1,dim);
    else if (v.claim && !lv) P.scaffold.add(cx, y0, cz, 0, 1.2, 0.8, 1.2, dim);
    else {
      const capital = own && c.state.players?.[v.o]?.cap === p;
      const castle = (capital && !c.state.opts?.campaign) || v.wall >= 2 || lv >= 3;
      if (castle) {
        const sc = capital ? 1.04 : .84, sy = sc * (1 + .067 * (lv - 2)), color = c.colors[v.o];
        P.keep.add(cx, y0, cz, 0, sc, sy, sc, dim);
        if (color) P.pennant.add(cx, y0 + 2.396 * sy, cz - .08 * sc, 0, sc, sc, sc, color.r * dim, color.g * dim, color.b * dim);
      } else {
        P.house2.add(cx, y0, cz, hashf(p, 2) * 6, 1.1 + lv * 0.15, 1.1 + lv * 0.15, 1.1 + lv * 0.15, dim);
        if (!capital) for (let i = 0; i < lv - 1; i++) { const an = i * 1.57 + 0.6; P.house.add(cx + Math.cos(an) * 0.6, y0, cz + Math.sin(an) * 0.6, an, 0.8, 0.8, 0.8, dim); }
        else if (c.colors[v.o]) {
          const color = c.colors[v.o];
          P.pennant.add(cx,y0+1.19,cz,0,.76,.76,.76,color.r*dim,color.g*dim,color.b*dim);
        }
      }
      const cap = [0, 14, 30, 60, 100][lv] || 14, nT = Math.max(1, Math.round(HOUSES[lv] * Math.min(1.2, 0.45 + pop / cap * 0.75)));
      let made = 0;
      for (let s = 1; s < size && made < nT; s++) { const a = base + s; if (busy[s] || !flatOK(w.t[a]) || w.t[a] === T.FOREST || w.river[a]) continue; busy[s] = 3; made++;
        const x = tx(w, a), z = tz(w, a), y = Y[a], n = size===7 ? 2 : 3 + (lv >= 3), rr = Math.floor(hashf(a, 9) * 6) * 1.047;
        for (let j = 0; j < n; j++) { const an = rr + j * 6.283 / n, d = 0.48; const big = lv >= 3 && j === 0;
          (big ? P.house2 : street ? P.cottage : P.house).add(x + Math.cos(an) * d, y, z + Math.sin(an) * d, -an - 1.57, 0.85 + hashf(a, j) * 0.25, 0.85 + hashf(a, j + 9) * 0.3 + (lv >= 3) * 0.2, 0.85, dim * (0.92 + hashf(a, j + 3) * 0.12)); }
      }
      // поля вокруг: пустые ровные клетки 1-2 кольца
      if (own) { let f = 0; const nf = Math.min(4,lv + (v.b || []).filter(b => b && b.k === 'farm').length);
        for (let s = 1; s < 19 && f < nf; s++) { const a = base + s; if (busy[s] || (w.t[a] !== T.GRASS && w.t[a] !== T.STEPPE)) continue; busy[s] = 2; f++;
          const x = tx(w, a), z = tz(w, a), y = Y[a], ro = hashf(a, 3) < 0.5 ? 0 : 1.047, gold = hashf(a, 4) < 0.5;
          for (let j = -2; j <= 2; j++) { const ox = Math.sin(ro) * j * 0.27, oz = Math.cos(ro) * j * 0.27; P.crop.add(x + ox, y, z + oz, ro, 2.1 - Math.abs(j) * 0.35, 1, 1, dim * (gold ? 1 : 0.75), dim * (gold ? 0.95 : 1.05), dim * (gold ? 0.8 : 0.55)); }
          if (street && hashf(a, 7) < 0.5) P.sheep.add(x + 0.5, y, z - 0.3, hashf(a, 8) * 6, 1, 1, 1, dim);
        } }
    }
  }
  // объекты ничьих провинций
  const site = preferred => {
    if (dry(preferred) && !busy[preferred]) return preferred;
    for (let s=1;s<TPP;s++) if (dry(s) && !busy[s]) return s;
    return 0;
  };
  if (v.kind === 'ruin') { const s=site(1), a = base+s; P.ruin.add(tx(w, a), Y[a], tz(w, a), hashf(p, 3) * 6, 1.3, 1.3, 1.3, dim); busy[s] = 1; }
  if (v.kind === 'lair') { const s=site(2), a = base+s; P.lair.add(tx(w, a), Y[a], tz(w, a), hashf(p, 4) * 6, 1.3, 1.3, 1.3, dim); busy[s] = 1; }
  if (v.kind === 'shrine') { const s = lv > 0 ? site(4) : 0, a = base + s; P.shrine.add(tx(w, a), Y[a], tz(w, a), 0, 1.25, 1.25, 1.25, dim); busy[s] = 1; c.glow.push(tx(w, a), Y[a] + 3.2, tz(w, a)); }
  // стены по периметру: ворота открыты для своих и закрыты в бою, пролом — на атакованном участке
  const wl = v.wall | 0;
  if (wl > 0) { const max = WALL[wl]?.hp || 1, hp = Math.max(0, (v.whp ?? max) / max), pool = P['wall' + Math.min(3, wl)];
    const moat = !!v.forts?.moat || (v.b || []).some(b => b.k === 'moat' && !b.off), { segs, gate } = wallSegs(w, Y, c.edges, p, moat,c.state);
    const B = (c.state.battles || []).find(b => b.p === p), atk = B ? attackSegs(w, Y, c.edges, c.state, B, moat) : [];
    const near = i => { for (const j of atk) { const s = segs[j], t = segs[i]; if (Math.hypot(s.x - t.x, s.z - t.z) < 1.05) return j === i ? 2 : 1; } return 0; };
    const fill = B?.fill || 0;
    for (let i = 0; i < segs.length; i++) { const s = segs[i], nr = near(i), isGate = i === gate;
      let broken;
      if (B) broken = hp <= 0 && (nr === 2 || (nr === 1 && hashf(s.e, 11) < .5));
      else broken = crumbled(s, hp);
      if(v.forts?.stakes && !isGate && !broken) {
        const offset=moat?.33:.19;
        P.spikes.add(s.x+s.nx*offset,s.y+.03,s.z+s.nz*offset,s.ang,1,1+.12*v.forts.stakes,1,dim);
      }
      if (moat) { const k = nr ? fill : 0; P.channel.add(s.cx + (s.c0[0] + s.c1[0]) * .5, Y[s.a] + .035 + k * .03, s.cz + (s.c0[1] + s.c1[1]) * .5, s.ang, 1.12, 1, 1.28, dim * (1 - k * .35), dim * (1 - k * .5), dim * (1 - k * .6)); }
      const crack = B && nr === 2 && hp > 0 && hp < .55;
      const shade = dim * (nr && B ? .72 + .28 * hp : 1);
      const model = broken ? (wl === 1 ? P.palisadeBroken : P.wallBroken) : isGate ? (wl === 1 ? (B ? P.gate1 : P.gate1Open) : (B ? P.gate : P.gateOpen)) : crack && wl > 1 ? P.wallCrack : pool;
      model.add(s.x, s.y, s.z, s.ang, 1, crack && wl === 1 ? .8 : 1, 1, shade);
      const tw = !broken && towerAt(s, Math.min(3, wl), moat, isGate);
      if (tw) { const [kw, kh] = towerScale(wl); (wl === 1 ? P.tower1 : P.tower).add(tw.x, s.y, tw.z, wl === 1 ? s.ang : 0, kw, kh, kw, dim); }
    }
  }

}
