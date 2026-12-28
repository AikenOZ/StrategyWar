// Мир из seed: клетки, реки, провинции. Не сохраняется и не пересылается — каждый строит его сам одинаково.
import { fbm, hash2 } from './rng.js';
import { LOCAL, TPP, PDIRS, DIRS, provCenter, key, wx, wz } from './hex.js';

// w, h ограничивают наклонную решётку. nP — фактическое число провинций с морем.
const INLAND = [
  { id: 'small', n: 'Малая', w: 28, h: 24, nP: 477 },
  { id: 'medium', n: 'Средняя', w: 36, h: 32, nP: 817 },
  { id: 'large', n: 'Большая', w: 52, h: 48, nP: 1765 },
  { id: 'huge', n: 'Огромная', w: 80, h: 76, nP: 4291 },
];
// Сохранённые индексы материка остаются в начале массива. Новый пояс — по 42–45 единиц моря с каждой стороны.
export const SIZES = INLAND.map((s,i) => {
  const nP = [969,1433,2629,5585][i];
  return { ...s, w:s.w+8, h:s.h+14, nP, nT:nP*TPP };
});

// Сохранения содержат индекс размера и массив провинций, но не геометрию мира.
const LEGACY = [
  { w: 17, h: 11, nP: 135 }, { w: 25, h: 17, nP: 303 },
  { w: 36, h: 24, nP: 613 }, { w: 49, h: 33, nP: 1143 },
];
// Типы клеток
export const T = { DEEP: 0, WATER: 1, BEACH: 2, GRASS: 3, STEPPE: 4, FOREST: 5, HILL: 6, MOUNT: 7, SWAMP: 8, DESERT: 9, SNOW: 10 };
export const TN = ['Глубокая вода', 'Мелководье', 'Берег', 'Луг', 'Степь', 'Лес', 'Холмы', 'Горы', 'Болото', 'Пустыня', 'Снега'];
// Ресурсы на клетках
export const R = { NONE: 0, IRON: 1, GOLD: 2, STONE: 3, HORSE: 4, FISH: 5, GAME: 6, MANA: 7 };
export const RESN = ['', 'Железо', 'Золото', 'Камень', 'Кони', 'Рыба', 'Дичь', 'Мана'];
export const isWater = t => t <= 1;
/** Можно ли строить на клетке (горы — только шахты и каменоломни). */
export const isLand = t => t > 1;

// Несколько цепочек в открытом море. У каждого участка есть берег, а соседние
// участки одного острова соединены сушей до расчёта дорог, портов и рек.
function offshore({seed,pr,cw,ch,HW,HH,adjacent,t,h,tnb,sea,isle,isles}) {
  const sites = new Set(), sides = [[],[],[],[]];
  pr.forEach(({x,z},p) => {
    const dx=Math.abs(x)-cw, dz=Math.abs(z)-ch;
    if (Math.max(dx,dz)<9 || HW-Math.abs(x)<7 || HH-Math.abs(z)<7) return;
    const side=dx>dz ? (x>0 ? 0 : 1) : (z>0 ? 2 : 3);
    sides[side].push(p);
    sites.add(p);
  });
  const groups = Math.max(8,Math.ceil(pr.length/220));
  for (let i=0;i<groups;i++) {
    const side=i%4, far=(Math.floor(i/4)+side)%2, offset=far?34:11;
    const rank = p => Math.abs((side<2 ? Math.abs(pr[p].x)-cw : Math.abs(pr[p].z)-ch)-offset) + hash2(p,31+i,seed)*18;
    const n=1+(i+seed%3+3)%3;
    const candidates=sides[side].filter(p=>sites.has(p)).sort((a,b)=>rank(a)-rank(b));
    const p=candidates.find(p=>adjacent[p].filter(q=>sites.has(q)).length>=n-1) ?? candidates[0];
    if (p==null) continue;
    const group = [p,...adjacent[p].filter(q=>sites.has(q)).sort((a,b)=>hash2(a,32,seed)-hash2(b,32,seed)).slice(0,n-1)];
    for (const q of group) {
      sites.delete(q);
      for (const r of adjacent[q]) sites.delete(r);
      isle[q]=1; isles.push(q);
      for (let s=0;s<TPP;s++) {
        const a=q*TPP+s, roll=hash2(a,33,seed);
        const join=s>=19 && tnb.subarray(a*6,a*6+6).some(b=>b>=0 && Math.floor(b/TPP)!==q && group.includes(Math.floor(b/TPP)));
        const dry=join || s<7 || s<19 && (roll>.24 || LOCAL[s][1]===2 || s===15 || group.length>1);
        t[a]=!dry ? T.WATER : s===0 || s>=3 && s<7 || join ? T.GRASS :
          s===1 ? T.HILL : s===2 || roll<.52 ? T.FOREST : roll<.72 ? T.HILL : T.GRASS;
        h[a]=dry ? sea+.04+roll*.06 : sea-.055;
      }
    }
  }
}

export function makeWorld(seed, sizeIdx, savedCount, islands = false, outlands = true) {
  if (!Number.isInteger(sizeIdx) || !SIZES[sizeIdx]) throw new RangeError('Неизвестный размер карты');
  const ocean = !islands && outlands && (savedCount == null || savedCount === SIZES[sizeIdx].nP);
  const S = ocean ? SIZES[sizeIdx] : savedCount === LEGACY[sizeIdx].nP ? LEGACY[sizeIdx] : INLAND[sizeIdx];
  if (savedCount != null && savedCount !== S.nP) throw new RangeError('Размер карты не совпадает с сохранением');
  const SX = 7 * 1.7320508075688772 * 0.93, SZ = 6.02;
  const HW = S.w * SX / 2, HH = S.h * SZ / 2;
  const core = ocean ? INLAND[sizeIdx] : S, cw = core.w*SX/2, ch = core.h*SZ/2;
  // 1. Провинции решётки, попавшие в прямоугольник
  const pr = [], at = new Map(), lim = S.w + S.h + 4;
  for (let j = -lim; j <= lim; j++) for (let i = -lim; i <= lim; i++) {
    const [q, r] = provCenter(i, j), x = wx(q, r), z = wz(r);
    if (x < -HW || x > HW || z < -HH || z > HH) continue;
    at.set(i * 1000 + j, pr.length); pr.push({ i, j, q, r, x, z });
  }
  const outer = p => +(Math.abs(p.x)>cw || Math.abs(p.z)>ch);
  pr.sort((a, b) => outer(a)-outer(b) || a.z - b.z || a.x - b.x); pr.forEach((p, k) => at.set(p.i * 1000 + p.j, k));
  const nP = pr.length, nT = nP * TPP;
  const tq = new Int16Array(nT), tr = new Int16Array(nT), h = new Float64Array(nT), t = new Uint8Array(nT), res = new Uint8Array(nT), river = new Uint8Array(nT);
  const tileId = new Map();
  for (let p = 0; p < nP; p++) for (let k = 0; k < TPP; k++) {
    const id = p * TPP + k; tq[id] = pr[p].q + LOCAL[k][0]; tr[id] = pr[p].r + LOCAL[k][1]; tileId.set(key(tq[id], tr[id]), id);
  }
  const tnb = new Int32Array(nT * 6).fill(-1);
  for (let a = 0; a < nT; a++) for (let d = 0; d < 6; d++) { const b = tileId.get(key(tq[a] + DIRS[d][0], tr[a] + DIRS[d][1])); if (b !== undefined) tnb[a * 6 + d] = b; }
  // 2. Высота: материки с неровным берегом, хребты; край карты — море
  const coreTiles = core.nP * TPP;
  for (let a = 0; a < coreTiles; a++) {
    const x = wx(tq[a], tr[a]), z = wz(tr[a]);
    const ex = Math.abs(x) / cw, ez = Math.abs(z) / ch, e = Math.max(ex, ez), edge = e > .8 ? (e - .8) * 2.2 : 0;
    const base = fbm(x / 62, z / 62, seed, 5), rg = 1 - Math.abs(2 * fbm(x / 38, z / 38, seed + 777, 4) - 1);
    h[a] = base * .75 + (rg > .8 ? (rg - .8) * 1.3 : 0) * (base > .4 ? 1 : .3) - edge;
  }
  const sorted = h.slice(0,coreTiles).sort(), q = f => sorted[Math.floor(f * (coreTiles - 1))];
  const sea = q(.27), deep = q(.14), hill = q(.81), mount = q(.92), top = sorted[coreTiles - 1];
  h.fill(deep-.05,coreTiles);
  // 3. Климат и типы клеток
  for (let a = 0; a < coreTiles; a++) {
    const x = wx(tq[a], tr[a]), z = wz(tr[a]);
    if (h[a] < sea) { t[a] = h[a] < deep ? T.DEEP : T.WATER; continue; }
    const wet = fbm(x / 34, z / 34, seed + 31, 4), temp = .5 + z / ch * .3 + (fbm(x / 45, z / 45, seed + 57, 3) - .5) * .5, rough = hash2(tq[a], tr[a], seed + 5);
    if (h[a] > mount) t[a] = T.MOUNT; else if (h[a] > hill) t[a] = wet > .53 && rough < .55 ? T.FOREST : T.HILL;
    else if (temp < .24) t[a] = T.SNOW; else if (temp > .72 && wet < .47) t[a] = T.DESERT;
    else if (wet > .62 && h[a] < sea + (hill - sea) * .3) t[a] = T.SWAMP;
    else if (wet > .515 + (rough - .5) * .09) t[a] = T.FOREST; else if (wet < .42) t[a] = T.STEPPE; else t[a] = T.GRASS;
  }
  // 4. Основная суша провинции: не меньше 19 клеток. Малые острова добавим отдельно.
  const adjacent = pr.map(p => PDIRS.map(([a, b]) => at.get((p.i + a) * 1000 + p.j + b)).filter(v => v !== undefined).sort((a, b) => a - b));
  const isle = new Uint8Array(nP), isles = [];
  if (ocean) offshore({seed,pr,cw,ch,HW,HH,adjacent,t,h,tnb,sea,isle,isles});
  if (islands) for (let p=0;p<nP;p++) {
    const {i,j} = pr[p], channel = i%4===0 || j%4===0;
    for (let s=0;s<TPP;s++) {
      const a=p*TPP+s, roll=hash2(a,31,seed);
      if (channel) {
        t[a]=roll<.65 ? T.DEEP : T.WATER;
        h[a]=sea-.1;
      } else if (isWater(t[a]) || s<9) {
        t[a]=s===1 ? T.HILL : s===2 ? T.FOREST : s<7 ? T.GRASS :
          roll<.25 ? T.FOREST : roll<.4 ? T.HILL : T.GRASS;
        h[a]=sea+.04;
      }
    }
  }
  const cand = pr.map((_, p) => { let n = 0; for (let k = 0; k < TPP; k++) if (isLand(t[p * TPP + k])) n++; return n >= 19 || !!isle[p]; });
  // Соседство по суше требует непрерывного пути между центрами.
  const reachable = new Uint8Array(nT), links = pr.map(()=>new Set());
  for (let p=0;p<nP;p++) if (cand[p]) {
    const base=p*TPP, queue=[base];
    reachable[base]=1;
    for(let i=0;i<queue.length;i++) for(let d=0;d<6;d++) {
      const b=tnb[queue[i]*6+d];
      if (b<0) continue;
      const q=Math.floor(b/TPP);
      if(q===p && !reachable[b] && isLand(t[b])) { reachable[b]=1; queue.push(b); }
      if(q!==p && reachable[b]) { links[p].add(q); links[q].add(p); }
    }
  }
  const nb = adjacent.map((l,p)=>l.filter(q=>links[p].has(q)));
  const comp = new Int32Array(nP).fill(-1); let best = -1, bestN = 0, nc = 0;
  for (let s = 0; s < nP; s++) { if (!cand[s] || comp[s] >= 0) continue; const qu = [s]; comp[s] = nc; for (let k = 0; k < qu.length; k++) for (const o of nb[qu[k]]) if (cand[o] && comp[o] < 0) { comp[o] = nc; qu.push(o); } if (qu.length > bestN) { bestN = qu.length; best = nc; } nc++; }
  const land = new Uint8Array(nP); for (let p = 0; p < nP; p++) land[p] = islands ? +cand[p] : +(comp[p]===best || !!isle[p]);
  // центр провинции — поселение: ровная клетка
  for (let p = 0; p < nP; p++) if (land[p]) { const c = p * TPP; if (isWater(t[c]) || t[c] === T.MOUNT) t[c] = T.GRASS; }
  if (ocean) {
    // Убираем декоративные клочки суши без доступного места для высадки.
    // Сохраняем выступы береговой линии, даже если центр их провинции лежит в море.
    const active = new Uint8Array(coreTiles), queue = [];
    for (let p=0; p<core.nP; p++) if (land[p]) { active[p*TPP]=1; queue.push(p*TPP); }
    for (let i=0; i<queue.length; i++) for (let d=0; d<6; d++) {
      const b=tnb[queue[i]*6+d];
      if (b>=0 && b<coreTiles && !active[b] && isLand(t[b])) { active[b]=1; queue.push(b); }
    }
    for (let a=0; a<coreTiles; a++) if (!active[a] && isLand(t[a])) {
      t[a]=T.WATER; h[a]=sea-.035; reachable[a]=0;
    }
  }
  if (outlands && !ocean) {
    // Учитываем только воды, в которые можно спустить судно с обжитой суши.
    const seaReach = new Uint8Array(nT), queue = [];
    for (let a = 0; a < nT; a++) {
      if (!land[Math.floor(a / TPP)] || !reachable[a] || !(a % TPP) || t[a] === T.MOUNT) continue;
      for (let d = 0; d < 6; d++) {
        const b = tnb[a * 6 + d];
        if (b >= 0 && !seaReach[b] && isWater(t[b])) { seaReach[b] = 1; queue.push(b); }
      }
    }
    for (let i = 0; i < queue.length; i++) for (let d = 0; d < 6; d++) {
      const b = tnb[queue[i] * 6 + d];
      if (b >= 0 && !seaReach[b] && isWater(t[b])) { seaReach[b] = 1; queue.push(b); }
    }
    const sites = [];
    for (let p = 0; p < nP; p++) {
      if (cand[p] || !seaReach[p * TPP]) continue;
      // Замкнутый пролив сохраняет судоходство вдоль берега, даже когда рядом несколько островов.
      if (seaReach.subarray(p * TPP + 19, (p + 1) * TPP).includes(1)) sites.push(p);
    }
    sites.sort((a,b) => hash2(a,31,seed) - hash2(b,31,seed));
    const available = new Set(sites), groups = Math.ceil(nP / 240);
    const hasGroup = sites.some(q => adjacent[q].some(r => available.has(r)));
    let made = 0;
    for (const p of sites) {
      if (!available.has(p)) continue;
      const group = [p, ...adjacent[p].filter(q => available.has(q)).slice(0, 1 + Math.floor(hash2(p,32,seed) * 2))];
      if (!made && group.length === 1 && hasGroup) continue;
      for (const q of group) {
        isles.push(q); isle[q] = land[q] = 1; comp[q] = nc++;
        available.delete(q);
        for (const r of adjacent[q]) available.delete(r);
        for (let s = 0; s < TPP; s++) {
          const a = q * TPP + s, roll = hash2(a,33,seed);
          // Три соседа клетки (0,1) во втором кольце оставляют место ферме после появления пляжей.
          const dry = s < 7 || s < 19 && (roll > .22 || LOCAL[s][1] === 2 || s === 15);
          reachable[a] = +dry;
          t[a] = !dry ? T.WATER : s === 0 || s >= 3 && s < 7 ? T.GRASS :
            s === 1 ? T.HILL : s === 2 || roll < .55 ? T.FOREST : roll < .7 ? T.HILL : T.GRASS;
          h[a] = dry ? sea + .035 + roll * .045 : sea - .04;
        }
      }
      if (++made >= groups) break;
    }
  }
  // 5. Реки: «заливка от моря» даёт каждой клетке путь вниз без тупиков
  const parent = new Int32Array(nT).fill(-1), seen = new Uint8Array(nT), heap = [];
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = v => { let i = heap.push(v) - 1; while (i) { const u = (i - 1) >> 1; if (!less(v, heap[u])) break; heap[i] = heap[u]; i = u; } heap[i] = v; };
  const pop = () => { const r0 = heap[0], v = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], v)) break; heap[i] = heap[c]; i = c; } heap[i] = v; } return r0; };
  for (let a = 0; a < nT; a++) if (isWater(t[a])) { seen[a] = 1; push([h[a], a]); }
  const order = [];
  while (heap.length) { const [lv, a] = pop(); order.push(a); for (let d = 0; d < 6; d++) { const b = tnb[a * 6 + d]; if (b < 0 || seen[b]) continue; seen[b] = 1; parent[b] = a; push([Math.max(lv, h[b]) + hash2(tq[b], tr[b], seed + 9) * .004, b]); } }
  const flow = new Float64Array(nT); for (let a = 0; a < nT; a++) flow[a] = isWater(t[a]) ? 0 : t[a] === T.MOUNT ? 2.2 : 1;
  for (let k = order.length - 1; k >= 0; k--) { const a = order[k]; if (parent[a] >= 0) flow[parent[a]] += flow[a]; }
  for (let a = 0; a < nT; a++) if (!isWater(t[a]) && a % TPP !== 0 && flow[a] > 95) { river[a] = flow[a] > 420 ? 3 : flow[a] > 200 ? 2 : 1; if (t[a] === T.MOUNT || t[a] === T.DESERT) t[a] = T.HILL === t[a] ? t[a] : T.GRASS; }
  // берег
  for (let a = 0; a < nT; a++) if ((t[a] === T.GRASS || t[a] === T.STEPPE || t[a] === T.DESERT) && !river[a] && a % TPP) for (let d = 0; d < 6; d++) { const b = tnb[a * 6 + d]; if (b >= 0 && isWater(t[b])) { t[a] = T.BEACH; break; } }
  // 6. Ресурсы
  for (let a = 0; a < nT; a++) {
    if (a % TPP === 0 || river[a]) continue; const v = hash2(tq[a], tr[a], seed + 404), y = t[a];
    if (y === T.MOUNT || y === T.HILL) res[a] = v < .1 ? R.IRON : v < .15 ? R.GOLD : v < .27 ? R.STONE : v > .988 ? R.MANA : 0;
    else if (y === T.STEPPE || y === T.GRASS) res[a] = v < .018 ? R.HORSE : v > .996 ? R.MANA : 0;
    else if (y === T.FOREST) res[a] = v < .03 ? R.GAME : v > .994 ? R.MANA : 0;
    else if (y === T.WATER) res[a] = v < .05 ? R.FISH : 0;
    else if (y === T.SNOW || y === T.DESERT || y === T.SWAMP) res[a] = v < .02 ? R.GOLD : v < .05 ? R.IRON : v > .975 ? R.MANA : 0;
  }
  // 7. Сводка по провинциям
  const dom = new Uint8Array(nP), hasRiver = new Uint8Array(nP), coast = new Uint8Array(nP), cnt = [];
  for (let p = 0; p < nP; p++) {
    const c = new Array(11).fill(0); for (let k = 0; k < TPP; k++) { const a = p * TPP + k; c[t[a]]++; if (river[a]) hasRiver[p]++; }
    cnt.push(c); if (c[0] + c[1] > 0 && land[p]) coast[p] = 1;
    let b = 3; for (let y = 2; y < 11; y++) if (c[y] > c[b]) b = y; dom[p] = land[p] ? b : (c[0] + c[1] > 18 ? T.WATER : b);
  }
  const ports=coastlines(t,tnb,land,reachable);
  return { seed, size: sizeIdx, nP, nT, HW, HH, prov: pr, ports, nb: nb.map((l, p) => land[p] ? l.filter(o => land[o]) : []), land, dom, cnt, hasRiver, coast,
    tq, tr, h, t, res, river, parent, tnb, tileId, sea, hill, mount, top, islands, comp, reachable, outlands, isle, isles };
}
export const provName = (w, p) => {
  const A = ['Бело', 'Верхо', 'Гро', 'Дра', 'Заре', 'Кра', 'Лесо', 'Миро', 'Ново', 'Остро', 'Руно', 'Свето', 'Тихо', 'Хол', 'Черно', 'Ясно', 'Велье', 'Сторо', 'Яро', 'Медо'];
  const B = ['град', 'бор', 'речье', 'дол', 'лесье', 'мир', 'горье', 'поль', 'стан', 'вежа', 'озерье', 'брод', 'холм', 'ключ', 'слав', 'гай'];
  const { i, j } = w.prov[p]; return A[Math.floor(hash2(i, j, w.seed + 1) * A.length)] + B[Math.floor(hash2(j, i, w.seed + 2) * B.length)];
};

export function coastlines(t,tnb,land,reachable) {
  const ports=Array.from(land,()=>[]);
  for(let a=0;a<t.length;a++) {
    const p=Math.floor(a/TPP);
    if(!land[p] || !reachable[a]) continue;
    for(let d=0;d<6;d++) {
      const b=tnb[a*6+d];
      if(b>=0 && t[b]<=1 && !ports[p].includes(b)) ports[p].push(b);
    }
  }
  return ports;
}
