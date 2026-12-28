import * as THREE from 'three';
import { TPP,tx,tz } from './util.js';
import { shoals, passTiles } from '../sim/passes.js';
import { fishery, underIce } from '../sim/fishing.js';
import { tide } from '../sim/weather.js';

// Под начавшими переправу колоннами отмель сохраняется до конца перехода.
const visible=new WeakMap();
export const exposed=(st,a)=>visible.get(st)?.has(a);
export function makeFrontier(scene,w,Y) {
  const matrix=new THREE.Matrix4(), flats=shoals(w);
  function instances(geo,color,limit,lit=false) {
    const mat=lit?new THREE.MeshBasicMaterial({color}):new THREE.MeshLambertMaterial({color});
    const m=new THREE.InstancedMesh(geo,mat,Math.max(1,limit));
    m.frustumCulled=false;
    m.count=0;
    scene.add(m);
    return m;
  }
  const sand=instances(new THREE.CylinderGeometry(.999,.999,.16,6),0xd6bc84,flats.size);
  const tents=instances(new THREE.ConeGeometry(.52,.75,5),0xab5233,w.nP);
  const fire=instances(new THREE.ConeGeometry(.2,.8,5),0xffab29,w.nP,true);
  const holes=instances(new THREE.CylinderGeometry(.151,.151,.018,12),0x0b3347,w.nP*4,true);
  const rims=instances(new THREE.CylinderGeometry(.2,.2,.025,12),0xe6fcff,w.nP*4,true);
  const rod=instances(new THREE.BoxGeometry(.033,.36,.033),0x623619,w.nP*4);
  const flag=instances(new THREE.BoxGeometry(.15,.105,.025),0xff5418,w.nP*4,true);
  const all=[sand,tents,fire,holes,rims,rod,flag];
  let prev, tick;
  return (st,fog) => {
    if(st===prev && tick===st?.tick) return;
    prev=st; tick=st?.tick;
    for(const m of all) m.count=0;
    if(!st?.prov) return;
    const low=tide(st).low, tiles=low?flats:new Set();
    if(!low) for(const unit of [...(st.armies||[]),...(st.scouts||[])])
      if(unit.low && unit.to>=0 && !unit.sea)
        for(const a of passTiles(w,st,unit.p,unit.to,true)) if(flats.has(a)) tiles.add(a);
    visible.set(st,tiles);
    for(const a of tiles) if(fog(Math.floor(a/TPP))) sand.setMatrixAt(sand.count++,matrix.makeTranslation(tx(w,a),-.08,tz(w,a)));
    for(let p=0;p<w.nP;p++) {
      const v=st.prov[p];
      if(!v || fog(p)!==2) continue;
      for(const b of v.b||[]) if(b.k==='fish' && !b.off && !b.move && holes.count<holes.instanceMatrix.count) {
        const a=fishery(w,p*TPP+b.s)?.tile;
        if(a==null || !underIce(w,st,a)) continue;
        const x=tx(w,a), z=tz(w,a), y=w.river[a] && w.t[a]>1 ? Y[a]+.04 : tiles.has(a)?0:-.055;
        rims.setMatrixAt(rims.count++,matrix.makeTranslation(x,y+.012,z));
        holes.setMatrixAt(holes.count++,matrix.makeTranslation(x,y+.026,z));
        rod.setMatrixAt(rod.count++,matrix.makeTranslation(x+.17,y+.18,z));
        flag.setMatrixAt(flag.count++,matrix.makeTranslation(x+.24,y+.31,z));
      }
      if(!v.camp && !(v.signal>st.time)) continue;
      const {x,z}=w.prov[p], y=Y[p*TPP];
      if(v.camp) tents.setMatrixAt(tents.count++,matrix.makeTranslation(x,y+.375,z));
      fire.setMatrixAt(fire.count++,matrix.makeTranslation(x+.6,y+(v.camp ? .4 : 1.55),z));
    }
    for(const m of all) m.instanceMatrix.needsUpdate=true;
  };
}
