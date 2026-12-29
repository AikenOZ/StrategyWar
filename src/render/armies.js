import { districtSize } from '../sim/district.js';
// Армии: строй по родам войск, марш через ворота, осада снаружи стены, пролом, бой, павшие, разведчики. Только читает state.
// Вблизи фигура собрана из тела, ног и руки с оружием (матрицы считаются только для видимых отрядов),
// на среднем плане — цельные фигуры, на карте — знамёна. Для подписей собираются группы this.groups.
import * as THREE from 'three';
import { spotted } from '../sim/fleet.js';
import { Pool } from './pool.js';
import { armyN, UNITS, hashf, tx, tz } from './util.js';
import { troopModels, teamMaterial } from './troops.js';
import { wallSegs, segToward } from './walls.js';
import { makePosts } from './posts.js';
import { direction, post } from '../sim/fronts.js';
import { side } from '../sim/war.js';
import { ally } from '../sim/rules.js';
import { WALL } from '../sim/data.js';
import { key, tileAt, TPP } from '../sim/hex.js';

import { exposed } from './frontier.js';
import { passTiles, walkable } from '../sim/passes.js';
function dry(w,x,z,st) {
  const [q,r] = tileAt(x,z);
  const a=w.tileId.get(key(q,r));
  return walkable(w,st,a) || exposed(st,a);
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), SPH = new THREE.Sphere();
const ORDER = ['spear', 'sword', 'mob', 'mage', 'bow', 'hunter', 'horse', 'siege'];
const KIND = k => ORDER.includes(k) ? k : 'spear'; // неизвестный род рисуем копейщиком // от первой линии к последней
const WALL_H = [0, .5, .58, .86];
export const stanceOf = a => a.stance || (a.auto ? 'defend' : 'hold');
const frac = x => x - Math.floor(x);
const hostileTo = (st, o, v) => v && v.o !== o && (o < 0 || v.o < 0 || !ally(st, o, v.o));
const w_ok = (w, p) => Number.isInteger(p) && p >= 0 && p < w.nP;
const moatOf = v => !!v?.forts?.moat || !!v?.b?.some(b => b.k === 'moat' && !b.off);

export class Armies {
  constructor(w, Y, models, scene, groundY, edges) {
    this.w = w; this.Y = Y; this.gy = (x,z)=>{
      const h=groundY(x,z);
      if(h>=0 || !this.ctx?.state) return h;
      const [q,r]=tileAt(x,z);
      return exposed(this.ctx.state,w.tileId.get(key(q,r))) ? 0 : h;
    }; this.E = edges;
    this.landRoutes = new WeakMap();
    const T = troopModels(), team = teamMaterial();
    const P = this.P = {}, add = (k, geo, cap, mat = team, shadow = true) => { const p = P[k] = new Pool(geo, mat, cap, { shadow }); scene.add(p.mesh); return p; };
    for (const k of ORDER) { add('tb_' + k, T['tb_' + k], k === 'siege' ? 120 : 1500); add('ta_' + k, T['ta_' + k], k === 'siege' ? 120 : 1500); add('tf_' + k, T['tf_' + k], k === 'siege' ? 200 : 2600); }
    add('skiff',T.skiff,800); add('transport',T.transport,800);
    add('galley',T.galley,800); add('frigate',T.frigate,800);
    this.ships=[];
    add('ta_', T.ta_, 1500); add('tleg', T.tleg, 3000); add('hleg', T.hleg, 1200);
    add('banner', T.banner, 700); add('scout', T.scout, 200); add('rally', T.marker, 64); add('cauldron', T.cauldron, 32);
    add('arrow', T.arrow, 1200, team, false); add('stone', T.stone, 160, new THREE.MeshLambertMaterial({ color: 0x8a8478, flatShading: true }), false);
    const glow = (c, o = .9) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });
    const soft = (c, o) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, flatShading: true });
    add('bolt', T.puff, 200, glow(0x9fe8ff), false);
    add('fire', new THREE.ConeGeometry(.5, 1, 5).translate(0, .5, 0), 300, glow(0xff8a2a, .85), false);
    add('smoke', T.puff, 700, soft(0x6a645e, .38), false);
    add('dust', T.puff, 300, soft(0xc8b896, .6), false);
    add('oil', T.puff, 160, glow(0xffa030, .9), false);
    add('rubble', T.stone, 300, new THREE.MeshLambertMaterial({ color: 0x9a9284, flatShading: true }));
    this.posts = new Map(); this.idle = new Map(); this.spots = []; this.duty = new Map();
    this.prev = new Map(); this.list = []; this.groups = []; this.pos = new Map(); this.scouts = [];
    this.rallies = []; this.loss = new Map(); this.dead = []; this.front = new Map(); this.oil = new Map(); this.now = 0;
  }
  /** Тик симуляции: интерполяция, потери для павших, кипящая смола. */
  onTick(state) {
    const seen = new Set();
    const track = (key, a) => { const o = this.prev.get(key); seen.add(key);
      if (o && o.p === a.p && o.to === a.to) { o.k0 = o.k1; o.k1 = a.k || 0; } else this.prev.set(key, { p: a.p, to: a.to, k0: a.to === o?.p ? 0 : (a.k || 0), k1: a.k || 0 }); };
    for (const a of state.armies || []) {
      track(a.id, a);
      const n = armyN(a), was = this.loss.get(a.id);
      if (a.bt && was != null && n < was - .3) this.fall(a.id, was - n);
      this.loss.set(a.id, n);
    }
    for (const s of state.scouts || []) track('s' + s.id, s);
    for (const id of [...this.prev.keys()]) if (!seen.has(id)) { this.prev.delete(id);
      if (this.loss.has(id)) { if (this.front.get(id)?.bt) this.fall(id, this.loss.get(id)); this.loss.delete(id); this.front.delete(id); } }
    for (const e of state.events || []) if (e.e === 'defence' && /мол/.test(e.txt || '')) this.oil.set(e.p, this.now + 7);
  }
  /** Павшие ложатся у первой линии отряда и уходят в землю. */
  fall(id, lost) {
    const f = this.front.get(id); if (!f) return;
    const n = Math.min(6, Math.max(1, Math.round(lost / Math.max(.5, f.per))));
    for (let i = 0; i < n; i++) {
      if (this.dead.length >= 240) this.dead.shift();
      const r = hashf(id * 7 + i, this.dead.length + 3), lat = (r - .5) * f.w, back = hashf(i, id) * .25 * f.s;
      this.dead.push({ x: f.x - f.fx * back + f.fz * lat, z: f.z - f.fz * back - f.fx * lat, yaw: r * 6.28, k: f.k, s: f.s, c: f.c, t: this.now });
    }
  }
  /** Точки пути отряда p→to: через ворота для своих, к внешней стороне стены для врага, через пролом после него. */
  landRoute(p,to,low) {
    const w=this.w,id=passTiles(w,this.ctx.state,p,to,low);
    if(this.landRoutes.has(id)) return this.landRoutes.get(id);
    const points=id.flatMap(a=>[tx(w,a),tz(w,a)]);
    this.landRoutes.set(id,points);
    return points;
  }
  route(st, a, pts) {
    const w = this.w, pa = w.prov[a.p], pb = w.prov[a.to]; pts.length = 0; pts.push(pa.x, pa.z);
    const va = st.prov[a.p], vb = st.prov[a.to];
    if (va.o===vb.o || w.coast[a.p] || w.coast[a.to] || w.t.subarray(a.p*TPP,(a.p+1)*TPP).includes(7) || w.t.subarray(a.to*TPP,(a.to+1)*TPP).includes(7)) {
      const path=this.landRoute(a.p,a.to,a.low);
      if(path.length) {
        if(vb?.wall && vb.whp>0 && hostileTo(st,a.o,vb)) {
          for(let i=2;i<path.length;i+=2) {
            const [q,r]=tileAt(path[i],path[i+1]);
            const local=w.tileId.get(key(q,r))-a.to*TPP;
            if(local>=0 && local<districtSize(st,a.to)) break;
            pts.push(path[i],path[i+1]);
          }
          return pts;
        }
        return path;
      }
    }
    if (va?.wall > 0 && !hostileTo(st, a.o, va)) { const { segs, gate } = wallSegs(w, this.Y, this.E, a.p, moatOf(va),st), g = segs[gate];
      if (g && (g.x - pa.x) * (pb.x - pa.x) + (g.z - pa.z) * (pb.z - pa.z) > -.5) pts.push(g.x - g.nx * .4, g.z - g.nz * .4, g.x + g.nx * .45, g.z + g.nz * .45); }
    if (vb?.wall > 0) { const { segs, gate } = wallSegs(w, this.Y, this.E, a.to, moatOf(vb),st);
      if (hostileTo(st, a.o, vb)) { const s = segs[segToward(w, segs, a.to, pa.x, pa.z)];
        if (s) { pts.push(s.x + s.nx * .3, s.z + s.nz * .3); if (!(vb.whp > 0)) pts.push(s.x - s.nx * .5, s.z - s.nz * .5, pb.x, pb.z); return pts; } }
      else { const g = segs[gate]; if (g) pts.push(g.x + g.nx * .45, g.z + g.nz * .45, g.x - g.nx * .4, g.z - g.nz * .4); }
    }
    pts.push(pb.x, pb.z); return pts;
  }
  /** Точка на ломаной по доле k: [x, z, fx, fz]. */
  along(pts, k, out) {
    let L = 0; for (let i = 2; i < pts.length; i += 2) L += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    let d = Math.max(0, Math.min(1, k)) * L;
    for (let i = 2; i < pts.length; i += 2) { const sx = pts[i] - pts[i - 2], sz = pts[i + 1] - pts[i - 1], l = Math.hypot(sx, sz);
      if (d <= l || i === pts.length - 2) { const u = l ? Math.min(1, d / l) : 0; out[0] = pts[i - 2] + sx * u; out[1] = pts[i - 1] + sz * u; out[2] = l ? sx / l : 0; out[3] = l ? sz / l : 1; return out; }
      d -= l; }
    out[0] = pts[0]; out[1] = pts[1]; out[2] = 0; out[3] = 1; return out;
  }

  frame(state, view, alpha, time, lvl, colOf, visible, camD, frustum) {
    const w = this.w, P = this.P; this.now = time;
    for (const k in P) P[k].begin(); this.list.length = 0; this.groups.length = 0; this.pos.clear(); this.spots.length = 0; this.duty.clear(); this.ships.length=0; this.scouts.length = 0; this.rallies.length = 0;
    if (!state) return this.end();
    const map = lvl === 'map', street = lvl === 'street', sc = street ? .3 : lvl === 'prov' ? .5 : Math.min(7, camD / 30);
    this.ctx = { state, time, street, map, sc, frustum, colOf };
    // бои: стороны, участок стены, точки строя
    const bmap = new Map();
    for (const b of state.battles || []) {
      const v = state.prov[b.p], pr = w.prov[b.p]; if (!v || !pr) continue;
      const walled = v.wall > 0, max = WALL[v.wall]?.hp || 1, hp = walled ? Math.max(0, Math.min(1, (v.whp ?? max) / max)) : 1;
      const siege = b.phase === 'siege' && walled && hp > 0;
      bmap.set(b.id, { b, v, pr, walled, hp, siege, segs: walled ? wallSegs(w, this.Y, this.E, b.p, moatOf(v),state).segs : null, slots: new Map(), n: [0, 0], o: [-2, -2], ids: [[], []], fronts: [[], []] });
    }
    const fought = new Set((state.battles || []).map(b => b.p));
    // группы для подписей: бой, стоянка (провинция+владелец), марш
    const stay = new Map(), pts = [], at = [0, 0, 0, 1], byProv = new Map();
    for (const a of state.armies || []) {
      const n = armyN(a); if (!n || !(a.p >= 0)) continue; const pa = w.prov[a.p]; if (!pa) continue;
      if (a.sea ? !spotted(w,state,view.pid,a) : !visible(a.p, a.to, a.o)) continue;
      const c = colOf(a.o), B = a.bt ? bmap.get(a.bt) : null;       let x = pa.x, z = pa.z, fx = 0, fz = 1, mode = 'idle', spot = null;
      // Стоящее войско не толпится в замке: люди на башнях, стенах и заставах границы.
      const free = !B && !map && !a.sea && !a.colony && !(a.to >= 0) && !a.path?.length && !fought.has(a.p) && state.prov[a.p].o >= 0 && !hostileTo(state, a.o, state.prov[a.p]);
      if (!free) this.idle.set(a.id, Infinity); else if (this.idle.get(a.id) === Infinity) this.idle.set(a.id, time);
      if (free) {
        const at = this.guard(a.p, a.u, n, c, a);
        if (at) {
          if (a.plan && w_ok(w, a.plan.s)) this.rallies.push(a.plan);
          const key = a.p * 64 + a.o + 1; let g = stay.get(key);
          if (!g) stay.set(key, g = { kind: 'army', x: at.x, y: at.y + (street ? .75 : 1.2), z: at.z, n: 0, o: a.o, ids: [], stance: stanceOf(a) });
          g.n += n; g.ids.push(a.id); continue;
        }
      }
      if (a.sea?.length) {
        const path=a.sea, scale=map?Math.max(1,sc):.86;
        const lead=a.k*(path.length-1);
        for(let i=0;i<Math.min(a.ships,6);i++) {
          const f=lead-i*1.35;
          if(f<0) break;
          const j=Math.floor(f), u=path[j], v=path[j+1]??u;
          const dx=tx(w,v)-tx(w,u), dz=tz(w,v)-tz(w,u);
          const sx=tx(w,u)+dx*(f-j), sz=tz(w,u)+dz*(f-j);
          P.transport.add(sx,.025*Math.sin(time*2+i),sz,Math.atan2(dx,dz),scale,scale,scale,c.r,c.g,c.b);
          if(!i){x=sx;z=sz;}
        }
        this.list.push({a,x,y:scale,z,n,c});
        this.pos.set(a.id,{x,y:0,z,r:scale});
        this.groups.push({kind:'army',x,y:scale*1.7,z,n,o:a.o,ids:[a.id],ships:a.ships});
        continue;
      }
      if (B) {
        const sd = side(state, B.b, a.o); B.n[sd] += n; B.ids[sd].push(a.id); if (B.o[sd] === -2) B.o[sd] = a.o;
        const r = spot = this.battleSpot(B, a, sd); x = r[0]; z = r[1]; fx = r[2]; fz = r[3]; mode = r[4];
      } else if (a.to >= 0 && w.prov[a.to]) {
        const o = this.prev.get(a.id), k = o ? o.k0 + (o.k1 - o.k0) * Math.min(1, alpha) : a.k || 0;
        this.along(this.route(state, a, pts), k, at); x = at[0]; z = at[1]; fx = at[2]; fz = at[3]; mode = 'march';
      } else { const i = byProv.get(a.p) || 0; byProv.set(a.p, i + 1);
        if (i) { const an = i * 2.4 + 1; x += Math.cos(an) * .9; z += Math.sin(an) * .9; } fx = -.5; fz = .87; }
      if (!dry(w,x,z,state)) { x=pa.x; z=pa.z; }
      const y = this.gy(x, z), r = this.form(a, n, x, z, fx, fz, mode, c, B, spot);
      const top = y + (map ? 1.3 * sc : street ? .75 : 1.2);
      this.list.push({ a, x, y: top, z, n, c }); this.pos.set(a.id, { x, y, z, r });
      if (B) continue;
      if (a.to >= 0) this.groups.push({ kind: 'army', x, y: top, z, n, o: a.o, ids: [a.id], stance: stanceOf(a), plan: a.plan });
      else { const key = a.p * 64 + a.o + 1; let g = stay.get(key);
        if (!g) stay.set(key, g = { kind: 'army', x: pa.x, y: top, z: pa.z, n: 0, o: a.o, ids: [], stance: stanceOf(a) });
        g.n += n; g.ids.push(a.id); g.y = Math.max(g.y, top); }
    }
    for (const g of stay.values()) this.groups.push(g);
    // Гарнизон тоже на виду: часовые на стенах и у ворот.
    if (!map) for (let p = 0; p < w.nP; p++) { const v = state.prov[p]; if (v.o < 0 || !(v.gar >= 1) || fought.has(p) || !visible(p, -1, v.o)) continue;
      const k = Math.ceil(v.gar / 2); this.guard(p, { bow: Math.ceil(k * .5), spear: Math.floor(k * .5) }, k, colOf(v.o), null); }
    for (const B of bmap.values()) {
      if (!B.n[0] && !B.n[1]) continue;
      const def = B.n[1] + (B.b.mil || 0), y = this.gy(B.pr.x, B.pr.z) + (map ? 1.6 * sc : street ? 1.6 : 2.2);
      let gx = B.pr.x, gz = B.pr.z; const s0 = B.fronts[0][0]; if (s0 && !map) { gx = s0[0]; gz = s0[1]; }
      this.groups.push({ kind: 'battle', x: gx, y, z: gz, b: B.b, n: [B.n[0], def], o: [B.o[0] === -2 ? B.b.aid : B.o[0], B.o[1] === -2 ? B.v.o : B.o[1]], ids: [...B.ids[0], ...B.ids[1]], enemyIds: B.ids, siege: B.walled ? B.hp : null, phase: B.b.phase });
      if (!map) this.battleFx(B);
    }
    if (!map) this.corpses(time);
    const berths=new Map();
    for(const f of state.fleet||[]) {
      if(f.cargo || !spotted(w,state,view.pid,f)) continue;
      const a=f.tile,b=f.path[0]??a,c=colOf(f.o),scale=map?Math.max(1,sc):.78;
      const n=berths.get(a)||0; berths.set(a,n+1);
      const dx=tx(w,b)-tx(w,a),dz=tz(w,b)-tz(w,a);
      const x=tx(w,a)+dx*f.k+(n?.56*Math.cos(n*2.4):0),z=tz(w,a)+dz*f.k+(n?.56*Math.sin(n*2.4):0);
      P[f.kind].add(x,.036*Math.sin(time*2+f.id),z,Math.atan2(dx,dz),scale,scale,scale,c.r,c.g,c.b);
      if(f.fire!=null) this.shot(P.stone,x,.55,z,[tx(w,f.fire),0,tz(w,f.fire)],frac(time),.9,null,.13);
      this.pos.set('f'+f.id,{x,y:0,z});
      this.ships.push({f,x,y:scale,z});
    }
    this.scoutsFrame(state, view, alpha, colOf, visible, sc, map);
    this.end();
  }

  /** Где стоит отряд в бою: [x, z, fx, fz, mode]. fx,fz — лицом к врагу, точка — середина первой линии. */
  battleSpot(B, a, sd) {
    const w = this.w, C = B.pr, from = w.prov[a.from] || w.prov[B.b.sides?.[0]] || null;
    let key, F;
    if (B.walled) {
      const ox = from ? from.x : C.x + 3, oz = from ? from.z : C.z + 1;
      const slot = B.siege ? post(w,B.b,a,sd).slot : B.b.weak;
      const [dx,dz] = slot == null ? [ox-C.x, oz-C.z] : direction(slot);
      const si = segToward(w,B.segs,B.b.p,C.x+dx,C.z+dz), s = B.segs[si] || B.segs[0];
      if (!s) return [C.x, C.z, 0, 1, 'melee'];
      key = sd + ':' + si;
      if (B.siege) F = sd === 0 ? [s.x + s.nx * .24, s.z + s.nz * .24, -s.nx, -s.nz, 'assault'] : [s.x - s.nx * .3, s.z - s.nz * .3, s.nx, s.nz, 'wall'];
      else { const k = sd === 0 ? .24 : .37; F = [s.x + (C.x - s.x) * k, s.z + (C.z - s.z) * k, 0, 0, 'melee'];
        const dx = sd === 0 ? C.x - s.x : s.x - C.x, dz = sd === 0 ? C.z - s.z : s.z - C.z, L = Math.hypot(dx, dz) || 1; F[2] = dx / L; F[3] = dz / L; }
      if (sd === 0 && !B.fronts[0].length) B.fronts[0].push([s.x, s.z, si]);
      F.seg = s;
    } else {
      let dx = from ? from.x - C.x : 1, dz = from ? from.z - C.z : .3; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      key = String(sd); F = sd === 0 ? [C.x + dx * .3, C.z + dz * .3, -dx, -dz, 'melee'] : [C.x + dx * .02, C.z + dz * .02, dx, dz, 'melee'];
    }
    // несколько отрядов одной стороны встают рядом по фронту
    const i = B.slots.get(key) || 0; B.slots.set(key, i + 1);
    if (i) { const sh = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 3.6 * this.ctx.sc; F[0] += F[3] * sh; F[1] -= F[2] * sh; }
    if (B.siege && F.seg) {
      const s=F.seg, tile=sd===0?s.outside:s.a;
      if (tile>=0 && w.t[tile]>1) {
        F.anchor=[tx(w,tile),tz(w,tile)];
        const dx=F[0]-F.anchor[0], dz=F[1]-F.anchor[1], k=Math.min(1,.56/Math.max(.01,Math.hypot(dx,dz)));
        F[0]=F.anchor[0]+dx*k; F[1]=F.anchor[1]+dz*k;
      } else if(sd===0) {
        // Если со всех сторон вода, держим десант на суше у внешней кромки стены.
        F[0]=s.cx+s.nx*.835;
        F[1]=s.cz+s.nz*.835;
        F.beach=true;
      }
    }
    if (sd === 1 && B.siege) F.wallTop = true;
    return F;
  }
  /** Доли родов войск среди fig фигур методом наибольшего остатка. */
  shares(units, n, fig) {
    const cnt = {}, rem = [], u = {}; let used = 0;
    for (const k in units || {}) if (units[k] > 0) u[KIND(k)] = (u[KIND(k)] || 0) + units[k];
    for (const k of ORDER) { const q = (u[k] || 0) / n * fig; cnt[k] = Math.floor(q); used += cnt[k]; if (u[k] > 0) rem.push([q - cnt[k], k]); }
    rem.sort((p, q) => q[0] - p[0]); for (let i = 0; used < fig && i < rem.length; i++, used++) cnt[rem[i][1]]++;
    if (!used) cnt.spear = 1;
    return cnt;
  }
  /** Караул провинции: стрелки наверху, пехота поровну, конница и машины на земле. Без отряда a рисуем гарнизон. */
  guard(p, units, n, c, a) {
    const { state, street, time, sc, frustum } = this.ctx, w = this.w, v = state.prov[p], C = w.prov[p], P = this.P;
    let post = this.posts.get(p); const sign = v.o + '/' + v.wall + '/' + (v.whp > 0) + '/' + moatOf(v);
    if (!post || post.sign !== sign || time - post.t > 4) this.posts.set(p, post = { ...makePosts(w, this.Y, this.E, state, p, (x, z) => dry(w, x, z, state), WALL_H), sign, t: time });
    const { top, ground } = post; if (!ground.length && !top.length) return null;
    let duty = this.duty.get(p); if (!duty) this.duty.set(p, duty = { top: 0, ground: 0, row: [] });
    const first = ground.length ? ground[duty.ground % ground.length] : top[duty.top % top.length], fy = first.y ?? this.gy(first.x, first.z);
    const seen = !frustum || frustum.intersectsSphere(SPH.set(V.set(C.x, fy, C.z), 7.5));
    const marks = [], main = { x: first.x, y: fy, z: first.z };
    if (seen) {
      const cnt = this.shares(units, n, Math.max(1, Math.min(a ? 26 : 10, Math.round(a ? n / 1.6 : n)))), up = [], down = [];
      for (const k of ORDER) for (let i = 0; i < cnt[k]; i++) {
        const high = k === 'bow' || k === 'hunter' || k === 'mage' || (k !== 'horse' && k !== 'siege' && i % 2 === 1);
        (high && duty.top + up.length < top.length || !ground.length ? up : down).push(k);
      }
      // Только что пришли: из центра расходятся по местам.
      const t0 = a ? this.idle.get(a.id) : undefined, u = t0 === undefined ? 1 : Math.min(1, (time - t0) / 3.5), going = u < 1;
      const put = (k, x, y, z, nx, nz, ph) => {
        let yaw = Math.atan2(nx, nz);
        if (going) { yaw = Math.atan2(x - C.x, z - C.z); x = C.x + (x - C.x) * u; z = C.z + (z - C.z) * u; y = this.gy(x, z); }
        else yaw += Math.sin(time * .35 + ph * 9) * .45;
        this.figure(k, x, y, z, yaw, ph, going ? 'march' : 'idle', c, null, sc, street, time);
      };
      up.forEach((k, i) => { const s = top[(duty.top + i) % top.length]; put(k, s.x, s.y, s.z, s.nx, s.nz, hashf(i + 3, p)); if (a) marks.push({ x: s.x, y: s.y, z: s.z, s: .3 }); });
      duty.top += up.length;
      const squads = Math.min(ground.length, Math.ceil(down.length / 3)), row = [];
      down.forEach((k, i) => {
        const gi = (duty.ground + i % squads) % ground.length, s = ground[gi], j = duty.row[gi] = (duty.row[gi] || 0) + 1, m = (j - 1) % 3, back = Math.floor((j - 1) / 3);
        const sp = sc * (k === 'siege' ? 1.5 : k === 'horse' ? 1.1 : .8), l = m === 0 ? 0 : m === 1 ? sp : -sp, bk = back * sc * .8;
        let x = s.x - s.nz * l - s.nx * bk, z = s.z + s.nx * l - s.nz * bk; if (!dry(w, x, z, state)) { x = s.x; z = s.z; }
        put(k, x, this.gy(x, z), z, s.nx, s.nz, hashf(i, p + 5)); row[gi] = s;
      });
      duty.ground += squads;
      if (a) for (const s of row) if (s) {
        const y = this.gy(s.x, s.z), bx = s.x - s.nx * sc * .7, bz = s.z - s.nz * sc * .7;
        if (!going) P.banner.add(bx, this.gy(bx, bz), bz, Math.atan2(s.nx, s.nz) + Math.PI / 2, sc * .9, sc * .9, sc * .9, c.r, c.g, c.b);
        marks.push({ x: s.x, y, z: s.z, s: Math.max(.45, sc * 1.5) });
      }
    }
    if (a) {
      const y = main.y + (street ? .75 : 1.2);
      this.list.push({ a, x: main.x, y, z: main.z, n, c }); this.pos.set(a.id, { ...main, r: sc, marks });
      for (const m of marks) this.spots.push({ a, x: m.x, y: m.y + sc * .6, z: m.z });
    }
    return main;
  }
  /** Строй отряда: первая линия в (x, z), лицом (fx, fz). Возвращает радиус для кольца выделения. */
  form(a, n, x, z, fx, fz, mode, c, B, spot) {
    const { street, map, sc, time, frustum } = this.ctx, P = this.P, yaw = Math.atan2(fx, fz), y0 = this.gy(x, z);
    if (a.plan && w_ok(this.w, a.plan.s)) this.rallies.push(a.plan);
    if (map) { P.banner.add(x, y0, z, yaw + Math.PI / 2, sc * .8, sc * .8, sc * .8, c.r, c.g, c.b); return sc; }
    const fig = Math.max(1, Math.min(street ? 16 : 12, Math.round(n / 2.5))), sp = sc * .8;
    if (frustum && !frustum.intersectsSphere(SPH.set(V.set(x - fx * sp * 2, y0, z - fz * sp * 2), sp * 6))) return sp * 3;
    const cnt = this.shares(a.u, n, fig);
    const cols = Math.min(5, Math.max(3, Math.ceil(Math.sqrt(fig * 1.5)))), Lx = -fz, Lz = fx; // Lx,Lz — вправо по фронту
    const v = B?.v, seg = spot?.seg, wl = v?.wall | 0;
    let depth = 0, first = null, width = 0;
    const tgt = this.target(mode, x, z, fx, fz, seg, wl);
    for (const k of ORDER) { let m = cnt[k]; if (!m) continue; first = first || k;
      const mul = k === 'horse' ? 1.5 : k === 'siege' ? 3 : 1, gap = sp * mul;
      if (k === 'siege') depth += sp * 1.6;
      const onWall = spot?.wallTop && (k === 'bow' || k === 'hunter') && seg;
      for (let i = 0; m > 0; i++) { const inRow = Math.min(m, onWall ? 8 : cols); m -= inRow;
        for (let j = 0; j < inRow; j++) { const l = (j - (inRow - 1) / 2) * gap, ph = hashf(a.id, i * 9 + j + k.length * 31);
          let px, pz, py, fyaw = yaw;
          if (onWall) { px = seg.x - seg.nz * l * .9 - seg.nx * .03; pz = seg.z + seg.nx * l * .9 - seg.nz * .03; py = seg.y + WALL_H[Math.min(3, wl)] - .02; }
          else { const jit = (ph - .5) * sp * .25; px = x - fx * (depth + jit) + Lx * l; pz = z - fz * (depth + jit) + Lz * l; py = this.gy(px, pz); }
          if (spot?.beach) {
            px=x+Lx*l*.45; pz=z+Lz*l*.45; py=this.gy(px,pz);
          } else if (spot?.anchor && !onWall) {
            const [cx,cz]=spot.anchor, dx=px-cx, dz=pz-cz;
            const k=Math.min(1,.68/Math.max(.01,Math.hypot(dx,dz)));
            px=cx+dx*k; pz=cz+dz*k; py=this.gy(px,pz);
          }
          if (!dry(this.w,px,pz,this.ctx.state)) {
            for (let step=0;step<6 && !dry(this.w,px,pz,this.ctx.state);step++) { px=(px+x)/2; pz=(pz+z)/2; }
            if (!dry(this.w,px,pz,this.ctx.state)) { px=x; pz=z; }
            py=this.gy(px,pz);
          }
          width = Math.max(width, Math.abs(l) * 2 + sp);
          this.figure(k, px, py, pz, fyaw, ph, mode, c, tgt, sc, street, time);
        }
        depth += gap * (k === 'horse' ? 1.3 : 1); if (onWall) depth -= gap; }
    }
    const bx=x-fx*(depth+sp*.3)+Lx*width*.5, bz=z-fz*(depth+sp*.3)+Lz*width*.5;
    const safe=dry(this.w,bx,bz,this.ctx.state);
    P.banner.add(safe?bx:x,safe?this.gy(bx,bz):y0,safe?bz:z,yaw+Math.PI/2,sc*1.1,sc*1.1,sc*1.1,c.r,c.g,c.b);
    if (a.bt) this.front.set(a.id, { x, z, fx, fz, w: Math.max(sp, width), per: n / fig, k: first || 'spear', s: sc, c, bt: a.bt });
    return Math.max(width, depth) * .55 + sp;
  }
  /** Куда летят снаряды отряда. */
  target(mode, x, z, fx, fz, seg, wl) {
    if (mode === 'assault' && seg) return { wall: [seg.x, seg.y + WALL_H[Math.min(3, wl)] * .6, seg.z], in: [seg.x - seg.nx * 1.1, this.gy(seg.x - seg.nx * 1.1, seg.z - seg.nz * 1.1) + .05, seg.z - seg.nz * 1.1] };
    if (mode === 'wall' && seg) { const ox = seg.x + seg.nx * .7, oz = seg.z + seg.nz * .7, p = [ox, this.gy(ox, oz) + .05, oz]; return { wall: p, in: p }; }
    if (mode === 'melee') { const ox = x + fx * .6, oz = z + fz * .6, p = [ox, this.gy(ox, oz) + .05, oz]; return { wall: p, in: p }; }
    return null;
  }
  /** Одна фигура: вблизи — тело, ноги и руки отдельно; дальше — цельная модель. */
  figure(k, px, py, pz, yaw, ph, mode, c, tgt, sc, street, time) {
    const P = this.P, t = time + ph * 7, fight = mode === 'melee' || mode === 'assault', march = mode === 'march';
    const cy = Math.cos(yaw), sy = Math.sin(yaw), fx = sy, fz = cy;
    let lunge = 0;
    if (fight && (k === 'spear' || k === 'sword' || k === 'horse' || k === 'mob')) lunge = Math.max(0, Math.sin(t * 4.5)) * .35 * sc;
    px += fx * lunge; pz += fz * lunge;
    const bob = march ? Math.abs(Math.sin(t * 8)) * .03 * sc : 0;
    // снаряды
    if (tgt) {
      if ((k === 'bow' || k === 'hunter') && street) { const u = frac(t / 1.7); if (u < .45) this.shot(P.arrow, px, py + .62 * sc, pz, tgt.in, u / .45, .5, c); }
      if (k === 'mage') { const u = frac(t / 2.2); if (u < .3) this.shot(P.bolt, px, py + 1.05 * sc, pz, tgt.wall, u / .3, .15, null, .05 * sc / .3);
        else if (u < .42) { const s = (u - .3) / .12; P.bolt.add(tgt.wall[0], tgt.wall[1], tgt.wall[2], 0, .25 * s * sc / .3); } }
      if (k === 'siege') { const u = frac(t / 3.4); if (u > .12 && u < .5) this.shot(P.stone, px, py + 1.2 * sc, pz, tgt.wall, (u - .12) / .38, 1.1, null, .09 * sc / .3);
        else if (u >= .5 && u < .85) { const s = (u - .5) / .35; for (let i = 0; i < 3; i++) P.dust.add(tgt.wall[0] + (i - 1) * .12, tgt.wall[1] + s * .3, tgt.wall[2], 0, (.05 + s * .12) * sc / .3); } }
    }
    if (!street) { // средний план: цельная фигура
      Q.setFromEuler(E.set(fight ? Math.sin(t * 4.5) * .12 : 0, yaw, 0, 'YXZ'));
      P['tf_' + k].addM(M4.compose(V.set(px, py + bob, pz), Q, S.setScalar(sc)), c.r, c.g, c.b); return;
    }
    S.setScalar(sc);
    const rx = (lx, ly, lz) => V.set(px + (lx * cy + lz * sy) * sc, py + ly * sc + bob, pz + (-lx * sy + lz * cy) * sc);
    if (k === 'siege') {
      P.tb_siege.addM(M4.compose(V.set(px, py, pz), Q.setFromEuler(E.set(0, yaw, 0, 'YXZ')), S), c.r, c.g, c.b);
      let u = frac(t / 3.4), ang; if (!fight) ang = -.6; else if (u < .12) ang = -.6 + (u / .12) ** 2 * 2.1; else ang = 1.5 - Math.min(1, (u - .12) / .7) * 2.1;
      P.ta_siege.addM(M4.compose(rx(0, .72, 0), Q.setFromEuler(E.set(ang, yaw, 0, 'YXZ')), S), c.r, c.g, c.b); return;
    }
    if (k === 'horse') {
      const g = march || fight ? t * (march ? 9 : 6) : 0;
      P.tb_horse.addM(M4.compose(rx(0, march ? Math.abs(Math.sin(g)) * .04 : 0, 0), Q.setFromEuler(E.set(fight ? Math.sin(g) * .08 : 0, yaw, 0, 'YXZ')), S), c.r, c.g, c.b);
      const legs = [[-.09, .2, 0], [.09, .2, 1.6], [-.09, -.22, 3.1], [.09, -.22, 4.7]];
      for (const [lx, lz, o] of legs) P.hleg.addM(M4.compose(rx(lx, .44, lz), Q.setFromEuler(E.set(march || fight ? Math.sin(g + o) * .55 : 0, yaw, 0, 'YXZ')), S));
      const lance = fight ? -1.2 - Math.max(0, Math.sin(t * 4.5)) * .3 : -.3;
      P.ta_horse.addM(M4.compose(rx(.19, 1.07, 0), Q.setFromEuler(E.set(lance, yaw, 0, 'YXZ')), S), c.r, c.g, c.b); return;
    }
    const stride = march ? Math.sin(t * 8) * .5 : fight ? Math.sin(t * 4.5) * .15 : 0;
    P['tb_' + k].addM(M4.compose(V.set(px, py + bob, pz), Q.setFromEuler(E.set(fight ? .08 : 0, yaw, 0, 'YXZ')), S), c.r, c.g, c.b);
    if (k !== 'mage') for (const d of [-1, 1]) P.tleg.addM(M4.compose(rx(d * .07, .4, 0), Q.setFromEuler(E.set(stride * d, yaw, 0, 'YXZ')), S));
    let arm = -.2 + stride * .4, off = -.15 - stride * .4;
    if (fight || mode === 'wall') {
      const u = frac(t / 1.4);
      if (k === 'spear') arm = -.35 - Math.max(0, Math.sin(t * 4.5)) * .5;
      else if (k === 'sword') arm = u < .25 ? -2.6 + u / .25 * 2.1 : -.5 - Math.min(1, (u - .25) / .6) * 2.1;
      else if (k === 'mob') arm = u < .3 ? -1.9 + u / .3 * 1.2 : -.7 - Math.min(1, (u - .3) / .6) * 1.2;
      else if (k === 'bow' || k === 'hunter') { arm = mode === 'wall' ? -1.25 : -1.75; off = arm + .1; }
      else if (k === 'mage') arm = -2.6 + Math.sin(t * 3) * .2;
    } else if (k === 'mage') arm = -.9;
    P['ta_' + k].addM(M4.compose(rx(.19, .62, 0), Q.setFromEuler(E.set(arm, yaw, 0, 'YXZ')), S), c.r, c.g, c.b);
    P.ta_.addM(M4.compose(rx(-.19, .62, 0), Q.setFromEuler(E.set(off, yaw, 0, 'YXZ')), S), c.r, c.g, c.b);
  }
  /** Снаряд по дуге из (x0,y0,z0) в цель p1 с долей u. */
  shot(pool, x0, y0, z0, p1, u, arc, c, size) {
    const dx = p1[0] - x0, dz = p1[2] - z0, L = Math.hypot(dx, dz), h = arc * (.4 + L * .25);
    const x = x0 + dx * u, z = z0 + dz * u, y = y0 + (p1[1] - y0) * u + h * 4 * u * (1 - u);
    if (size) { pool.add(x, y, z, 0, size); return; }
    const vy = (p1[1] - y0) + h * 4 * (1 - 2 * u);
    Q.setFromEuler(E.set(-Math.atan2(vy, L), Math.atan2(dx, dz), 0, 'YXZ'));
    pool.addM(M4.compose(V.set(x, y, z), Q, S.setScalar(.9)), c ? c.r : 1, c ? c.g : 1, c ? c.b : 1);
  }
  /** Огонь, дым, обломки и смола у атакованного участка стены. */
  battleFx(B) {
    const { time, sc } = this.ctx, P = this.P, f = B.fronts[0][0]; if (!B.walled || !f) return;
    const s = B.segs[f[2]]; if (!s) return;
    const dmg = 1 - B.hp, tx_ = -s.nz, tz_ = s.nx, wh = WALL_H[Math.min(3, B.v.wall)];
    // обломки у подножия растут вместе с уроном
    const nr = Math.round(dmg * 10) + (B.hp <= 0 ? 6 : 0);
    for (let i = 0; i < nr; i++) { const r1 = hashf(f[2] + B.b.p * 13, i), r2 = hashf(i, B.b.p), out = (r2 - .4) * .7, l = (r1 - .5) * .9;
      const x = s.x + tx_ * l + s.nx * out, z = s.z + tz_ * l + s.nz * out; P.rubble.add(x, this.gy(x, z), z, r1 * 6, .05 + r2 * .06); }
    // дым и огонь
    const cols = dmg > .15 ? 1 + Math.round(dmg * 3) : 0;
    for (let j = 0; j < cols; j++) { const l = (hashf(j, f[2]) - .5) * .9, bx = s.x + tx_ * l, bz = s.z + tz_ * l, by = s.y + wh * (B.hp > 0 ? .8 : .2);
      for (let i = 0; i < 5; i++) { const k = frac(time * .28 + i / 5 + j * .37), r = .06 + k * .22;
        P.smoke.add(bx + k * .5 + Math.sin(k * 6 + j) * .06, by + k * 1.6, bz + k * .2, k * 3, r, r, r); }
      if (dmg > .35) { const fl = .7 + .3 * Math.sin(time * 13 + j * 2); P.fire.add(bx, by - .1, bz, time + j, .14, .3 * fl, .14); } }
    // пыль у ворот, пока рубят
    if (B.siege) for (let i = 0; i < 3; i++) { const k = frac(time * 1.3 + i / 3), x = s.x + s.nx * .12 + tx_ * (i - 1) * .2, z = s.z + s.nz * .12 + tz_ * (i - 1) * .2;
      P.dust.add(x, s.y + .05 + k * .2, z, 0, .03 + k * .07); }
    // кипящая смола
    if ((this.oil.get(B.b.p) || 0) > time) {
      const x = s.x - s.nx * .08, z = s.z - s.nz * .08; P.cauldron.add(x, s.y + wh, z, s.ang, 1.2);
      for (let i = 0; i < 10; i++) { const k = frac(time * 1.1 + i / 10), l = (hashf(i, 3) - .5) * .4, ox = s.x + s.nx * (.12 + k * .1) + tx_ * l, oz = s.z + s.nz * (.12 + k * .1) + tz_ * l;
        P.oil.add(ox, s.y + wh - k * wh, oz, 0, .03 + k * .02); }
      for (let i = 0; i < 4; i++) { const k = frac(time * .5 + i / 4); P.smoke.add(s.x + s.nx * .4, s.y + .1 + k * .8, s.z + s.nz * .4 + (i - 2) * .1, 0, .06 + k * .12); }
    }
  }
  corpses(time) {
    const P = this.P;
    for (let i = this.dead.length - 1; i >= 0; i--) { const d = this.dead[i], age = time - d.t;
      if (age > 10 || age < 0) { this.dead.splice(i, 1); continue; }
      const sink = Math.max(0, age - 6) * .1 * d.s;
      Q.setFromEuler(E.set(-1.45, d.yaw, 0, 'YXZ'));
      P['tf_' + d.k].addM(M4.compose(V.set(d.x, this.gy(d.x, d.z) + .03 * d.s - sink, d.z), Q, S.setScalar(d.s)), d.c.r * .7, d.c.g * .7, d.c.b * .7); }
  }
  scoutsFrame(state, view, alpha, colOf, visible, sc, map) {
    const w = this.w, team = view.team ?? state.players?.[view.pid]?.team ?? 0;
    for (const s of state.scouts || []) {
      const pa = w.prov[s.p]; if (!pa) continue;
      const mine = state.players?.[s.o]?.team === team; if (!mine && !visible(s.p, s.to, s.o)) continue;
      const a=s.p*TPP+(s.s||0), b=s.local?.length?s.p*TPP+s.local[0]:a;
      const dx=tx(w,b)-tx(w,a), dz=tz(w,b)-tz(w,a);
      let x=tx(w,a)+dx*(s.progress||0), z=tz(w,a)+dz*(s.progress||0), yaw=Math.atan2(dx,dz);
      if (s.to >= 0 && w.prov[s.to]) { const pb = w.prov[s.to], o = this.prev.get('s' + s.id), k = o ? o.k0 + (o.k1 - o.k0) * Math.min(1, alpha) : s.k || 0;
        x = pa.x + (pb.x - pa.x) * k; z = pa.z + (pb.z - pa.z) * k; yaw = Math.atan2(pb.x - pa.x, pb.z - pa.z); }
      if (s.to>=0) {
        const path=this.landRoute(s.p,s.to,s.low);
        if(path.length) [x,z]=this.along(path,s.k,[]);
      }
      if(!dry(w,x,z,state)) { x=pa.x; z=pa.z; }
      const c = colOf(s.o), y = this.gy(x, z), g = this.ctx.street && s.to >= 0 ? Math.abs(Math.sin(this.now * 9 + s.id)) * .03 : 0;
      this.P.scout.add(x, y + g, z, yaw, map ? sc * .9 : sc * 1.1, map ? sc * .9 : sc * 1.1, map ? sc * .9 : sc * 1.1, c.r, c.g, c.b);
      this.pos.set('s'+s.id,{x,y,z});
      this.scouts.push({ s, x, y: y + (map ? 1.3 * sc : this.ctx.street ? .6 : 1), z, o: s.o, mine });
    }
    for (const p of this.rallies) { const pr = w.prov[p.s]; if (pr) this.P.rally.add(pr.x + .5, this.gy(pr.x + .5, pr.z), pr.z, 0, map ? sc : sc * 2.5, map ? sc : sc * 2.5, map ? sc : sc * 2.5, 1, .85, .3); }
  }
  end() { for (const k in this.P) this.P[k].end(); }
  tris() { let n = 0; for (const k in this.P) n += this.P[k].triCount(); return n; }
}
