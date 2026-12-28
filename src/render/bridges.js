// Направление задаёт сток речной клетки. Мост поперёк текущей ветви, до ступени рельефа.
import * as THREE from 'three';
import { crossings } from '../sim/river.js';
import { tx, tz, TPP } from './util.js';
import { Pool } from './pool.js';

export function bridgePoint(w, { tile, down }) {
  const x = tx(w, tile), z = tz(w, tile);
  const vx = tx(w, down) - x, vz = tz(w, down) - z, len = Math.hypot(vx, vz);
  const dx = vx / len, dz = vz / len;
  return { x: x + .28 * dx, z: z + .28 * dz, dx, dz };
}

const timber = new THREE.Color(0x714021), plank = new THREE.Color(0xc1894b);
const light = new THREE.Color(0xe3b56c), coal = new THREE.Color(0x46342d);
const stone = new THREE.Color(0xb9ac91), ochre = new THREE.Color(0xff9a27);

function chevron() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -.5,0,-.5, 0,0,.15, .5,0,-.5, .5,0,-.15, 0,0,.5, -.5,0,-.15
  ], 3));
  g.setIndex([0,1,5, 5,1,4, 1,2,3, 1,3,4]);
  return g;
}

// Динамические объекты занимают два инстансных пакета для всей видимой области.
export class Bridges {
  constructor(w, Y, scene) {
    this.sites = crossings(w).map(e => {
      const { x, z, dx, dz } = bridgePoint(w, e);
      return { e, x, z, dx, dz, yaw: Math.atan2(dx, dz), y: Y[e.tile], p: Math.floor(e.tile / TPP), phase: '' };
    });
    this.byKey = new Map(this.sites.map(s => [s.e.key, s]));
    this.wood = new Pool(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 4096);
    this.signs = new Pool(chevron(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 1024, { shadow: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.87, 1, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffdd76, transparent: true, depthWrite: false, depthTest: false }));
    this.ring.renderOrder = 8;
    this.ring.visible = this.wood.mesh.visible = this.signs.mesh.visible = false;
    scene.add(this.wood.mesh, this.signs.mesh, this.ring);
    this.dirty = true;
  }

  update(st, fog) {
    for (const s of this.sites) {
      const e = s.e, f = fog(s.p);
      // Знание местности не даёт права наблюдать за чужой стройкой.
      const bridge = f === 2 && (fog(e.a) === 2 || fog(e.b) === 2) && st?.bridges?.[e.key];
      const phase = bridge?.status || '';
      const progress = bridge?.T ? Math.min(9, Math.max(0, Math.floor(10 * (1 - bridge.t / bridge.T)))) : 0;
      if (s.f !== f || s.phase !== phase || s.progress !== progress) {
        Object.assign(s, { f, phase, progress });
        this.dirty = true;
      }
    }
  }

  frame({ x, z, d }, time, key, flat) {
    const focus = this.byKey.get(key);
    this.ring.visible = !!focus?.f;
    if (this.ring.visible) {
      this.ring.position.set(focus.x, focus.y * (1 - flat) + .09, focus.z);
      this.ring.scale.setScalar(Math.max(.92, d * .018) * (1 + .07 * Math.sin(time * 5)));
      this.ring.material.opacity = .82 + .16 * Math.sin(time * 5);
    }
    const level = d > 140 ? 0 : d > 55 ? 1 : d > 26 ? 2 : 3;
    const radius = d * 1.55 + 7;
    if (!this.dirty && this.level === level && (!level ||
      (Math.hypot(x - this.x, z - this.z) < this.r * .2 && Math.abs(radius - this.r) < this.r * .18))) return;
    this.dirty = false;
    this.x = x; this.z = z; this.r = radius; this.level = level;
    this.wood.begin(); this.signs.begin();
    if (level) for (const s of this.sites) {
      if (!s.f || (s.x - x) ** 2 + (s.z - z) ** 2 > radius ** 2) continue;
      if (level > 1) {
        // От одного до трёх штрихов по силе течения. Все лежат на той же террасе.
        const n = s.e.strength, dim = s.f === 2 ? 1 : .36;
        for (let i = 0; i < n; i++) {
          const off = .39 + (i - (n - 1) * .5) * .126;
          this.signs.add(s.x + s.dx * off, s.y + .048, s.z + s.dz * off, s.yaw,
            .26 + n * .075, 1, .14, dim * .75, dim, dim);
        }
      }
      if (s.phase || (s.e.ford && level > 1)) this.emit(s, level);
    }
    this.wood.end(); this.signs.end();
  }

  emit({ e, x, y, z, dx, dz, yaw, f, phase, progress }, level) {
    const dim = f === 2 ? 1 : .45;
    const box = (u, h, v, w, height, depth, c, angle = 0) => {
      this.wood.add(x + dz * u + dx * v, y + h, z - dx * u + dz * v, yaw + angle,
        w, height, depth, dim * c.r, dim * c.g, dim * c.b);
    };
    const side = .16 + .11 * e.strength;
    if (!phase) {
      for (let i = -2; i <= 2; i++) box(i * side * .47, .043, .048 * Math.sin(i * 2), .11, .047, .14, stone, .31 * i);
      return;
    }
    const broken = phase === 'ruined', work = phase === 'building' || phase === 'repairing';
    const span = side + .22, beam = broken ? coal : timber;
    if (level === 1) {
      for (const k of [-1, 1]) box(k * (broken ? .47 : .34), .12, 0, broken ? .4 : .7, .15, .44, broken ? coal : work ? ochre : light);
      return;
    }
    // Устои, продольные балки и перила. У разрушенной переправы в середине пролом.
    for (const k of [-1, 1]) {
      box(k * (span - .08), .07, 0, .17, .14, .42, broken ? coal : stone);
      if (broken) box(k * (span - .14), .16, 0, .28, .065, .4, beam, k * .18);
      else box(0, .125, k * .139, span * 2, .08, .062, beam);
      if (level === 3) for (const v of [-.17, .17]) {
        box(k * side, .17, v, .062, .36, .061, beam);
        box(k * side, .35, v, .07, .03, .07, broken ? coal : light);
      }
      if (phase === 'ready') box(0, .304, k * .17, side * 2 + .05, .044, .041, timber);
    }
    if (broken) {
      box(-.1, .066, -.1, .25, .043, .071, timber, -.45);
      box(.12, .063, .056, .22, .038, .064, coal, .7);
    } else {
      const step = span * .2;
      for (let i = 0; i < (work ? progress : 10); i++)
        box(-span + step * (i + .5), .18, 0, step * .94, .055, .39, i % 3 ? plank : light);
      if (work) {
        box(-side, .31, -.19, .047, .62, .047, timber);
        box(-side + .091, .55, -.19, .18, .104, .019, ochre);
        for (let i = 0; i < 3; i++) box(side + .084, .18 + .049 * i, 0, .083, .044, .43, light, i * .12);
      }
    }
  }
}
