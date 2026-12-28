import { TPP } from './hex.js';
import { T } from './worldgen.js';
import { districtSize } from './district.js';

export const cleared=v=>!!(v?.lv || v?.claim?.mine?.t<=0);
export const clearRadius=(st,p)=>cleared(st.prov[p])?districtSize(st,p):0;
export const walkable=(w,st,a)=>w.t[a]>T.WATER && (w.t[a]!==T.MOUNT || a%TPP<clearRadius(st,Math.floor(a/TPP)));
import { tide } from './weather.js';
const cache=new WeakMap();
const flats=new WeakMap();
export function shoals(w) {
  if (flats.has(w)) return flats.get(w);
  const tiles=new Set();
  for(let a=0;a<w.nT;a++) if(w.t[a]===T.WATER) {
    let banks=0;
    for(let d=0;d<6;d++) if(w.t[w.tnb[a*6+d]]>=T.BEACH) banks++;
    if(banks>=2) tiles.add(a);
  }
  flats.set(w,tiles);
  return tiles;
}
export const edgeId=(p,q)=>Math.min(p,q)+'-'+Math.max(p,q);
export const closed=(st,p,q)=>st.slides?.[edgeId(p,q)]>st.time;

// Марш и отрисовка используют один переход между центрами двух земель.
export function passTiles(w,st,p,q,low=tide(st).low) {
  if(closed(st,p,q)) return [];
  let routes=cache.get(w);
  if(!routes) cache.set(w,routes=new Map());
  const id=(((p*w.nP+q)*38+clearRadius(st,p))*38+clearRadius(st,q))*2+Number(low);
  if(routes.has(id)) return routes.get(id);
  const a=p*TPP,end=q*TPP,queue=[a],prev=new Map([[a,-1]]);
  for(let i=0;i<queue.length && !prev.has(end);i++) for(let d=0;d<6;d++) {
    const b=w.tnb[queue[i]*6+d],o=Math.floor(b/TPP);
    if((o===p||o===q) && !prev.has(b) && (walkable(w,st,b) || low && shoals(w).has(b))) { prev.set(b,queue[i]); queue.push(b); }
  }
  const path=[];
  if(prev.has(end)) for(let t=end;t!==-1;t=prev.get(t)) path.unshift(t);
  routes.set(id,path);
  return path;
}
