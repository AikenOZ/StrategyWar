import * as THREE from 'three';
import { villagers } from './models.js';
import { workersOf } from '../sim/workers.js';
import { hashf, TPP, tx, tz } from './util.js';
import { treePosition } from './nature.js';

const tools = { lumber:'axe', quarry:'pickaxe', mine:'pickaxe', goldmine:'pickaxe',
  forge:'pickaxe', farm:'hoe', bakery:'loaf' };
const palette = [0x47a59a,0x6682c3,0xb95540,0xe5ab46,0xa568a3,0x779341];
function outfit(k,id) {
  const tool = tools[k] || (k ? 'sack' : '');
  const head = tool === 'pickaxe' ? 'helm' : k === 'lumber' || (!k && id%2) ? 'cap' : 'straw';
  return { tool, head, color:new THREE.Color(palette[(id + k.length) % palette.length]) };
}

export function makePortrait(k = '', id = 0) {
  const group = new THREE.Group(), models = villagers(), { head, tool, color } = outfit(k || '',id);
  function add(key,x=0,y=0,angle=0,tint=0xffffff) {
    const m = new THREE.Mesh(models[key], new THREE.MeshLambertMaterial({ vertexColors:true, color:tint }));
    m.position.set(x,y,0); m.rotation.x = angle; group.add(m);
  }
  add('tunic',0,0,0,color); add(head);
  for (const side of [-1,1]) {
    add('leg',side*.072,.4);
    add('arm',side*.194,.625,side === 1 ? -.82 : -.14);
  }
  if (tool) add(tool,.194,.625,-.82);
  return group;
}

// Маршрут привязан к входу рабочего здания. Лесорубы выходят на соседнюю клетку.
export function placePeople(c,p,v,people,busy) {
  const { w, Y } = c, base = p * TPP, counts = new Map();
  const squares = [base];
  for (let i=1;i<TPP;i++) if (busy[i]===3 || busy[i]===2) squares.push(base+i);
  for (const { id,k,s } of workersOf(c.state,p)) {
    const b = s < 0 ? null : v.b.find(x=>x.s===s);
    const i = counts.get(s) || 0; counts.set(s,i+1);
    if (b && (w.t[base+s]<=1 || w.river[base+s])) continue;
    const tile = b ? base+s : squares[i%squares.length], cx = tx(w,tile), cz = tz(w,tile);
    const angle = (b ? i : Math.floor(i/squares.length)) * 2.4 + hashf(tile,20);
    const r = b ? .68 : tile===base ? .855 : busy[tile-base]===3 ? .17 : .71;
    let x0 = cx + Math.sin(angle-.48)*r, z0 = cz + Math.cos(angle-.48)*r;
    let x1 = cx + Math.sin(angle+.48)*r, z1 = cz + Math.cos(angle+.48)*r;
    let y1 = Y[tile], face = angle+.48+Math.PI;
    if (b?.cutting && i < 3) {
      const {tile:a,tree} = b.cutting, [x,z] = treePosition(w,a,tree);
      face = Math.atan2(x-cx,z-cz);
      x0 = cx + Math.sin(face + (i-1)*.34)*r; z0 = cz + Math.cos(face + (i-1)*.34)*r;
      face += (i-1)*1.22;
      x1 = x - Math.sin(face)*.23; z1 = z - Math.cos(face)*.23; y1 = Y[a];
    }
    const dist = Math.hypot(x1-x0,z1-z0);
    people.push({ p,id,k,x0,z0,x1,z1,y0:Y[tile],y1,face,heading:Math.atan2(x1-x0,z1-z0),
      moving:dist/.45,phase:hashf(p+1,id+30), ...outfit(k,id),
      active:!!b && !b.off && !b.st?.startsWith('Нет сырья') });
  }
}

const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
const pos = new THREE.Vector3(), scale = new THREE.Vector3();
const keys = ['tunic','arm','leg','axe','hoe','pickaxe','sack','loaf','helm','cap','straw','workerCircle'];
export function animatePeople(P,people,time,selected) {
  for (const k of keys) P[k].begin();
  for (const a of people) {
    const highlight = selected?.p === a.p && selected.id === a.id;
    a.visible = highlight || P.tunic.n < 240;
    if (!a.visible) continue;
    const run = a.moving, period = run*2+3, t = (time + a.phase*period)%period;
    const back = t>run+2.4, walk = t<run || (back && t<run*2+2.4);
    const u = back ? Math.max(0,1-(t-run-2.4)/run) : Math.min(1,t/run);
    const work = !walk && !back && a.active;
    const yaw = walk ? a.heading + (back ? Math.PI : 0) : back ? a.heading : a.face;
    const stride = walk ? Math.sin((back ? t-run-2.4 : t)*9)*.51 : 0;
    const action = work ? .5-.5*Math.cos((t-run)*Math.PI*2.5) : 0;
    const s = .342 + a.phase*.041, dx=Math.cos(yaw)*s, dz=-Math.sin(yaw)*s;
    const x = a.x = a.x0+(a.x1-a.x0)*u, z = a.z = a.z0+(a.z1-a.z0)*u;
    const ground = a.y = a.y0+(a.y1-a.y0)*Math.max(0,Math.min(1,(u-.35)/.3));
    const y = ground - stride*stride*.042 - action*.012;
    if (highlight) P.workerCircle.add(x,ground+.022,z,time,1.12);
    P.tunic.add(x,y,z,yaw,s,s,s,a.color.r,a.color.g,a.color.b);
    P[a.head].add(x,y,z,yaw+.09*Math.sin(t*3),s);
    scale.setScalar(s);
    for (let side=-1; side<=1; side+=2) {
      q.setFromEuler(e.set(stride*side,yaw,0,'YXZ'));
      P.leg.addM(mat.compose(pos.set(x+side*.072*dx,y+.4*s,z+side*.072*dz),q,scale));
      const swing = side===1 && a.tool ? -.28-action*1.23-stride*.4 : -stride*side-.12-action*.46;
      q.setFromEuler(e.set(swing,yaw,0,'YXZ'));
      P.arm.addM(mat.compose(pos.set(x+side*.194*dx,y+.625*s,z+side*.194*dz),q,scale));
      if (side===1 && a.tool) P[a.tool].addM(mat);
    }
  }
  for (const k of keys) P[k].end();
}
