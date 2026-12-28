import { TPP } from './hex.js';
import { T, R } from './worldgen.js';
import { climate } from './weather.js';

// Промысел выбирает лучший доступный водоём. Глубокая вода в пределах
// двух клеток от берега означает выход в открытый океан.
export function fishery(w,a) {
  let tile=-1, rank=0, shoal=false;
  for(let d=0;d<6;d++) {
    const b=w.tnb[a*6+d];
    if(b<0) continue;
    let value=0;
    if(w.t[b]<=T.WATER) {
      value=2;
      if(w.t[b]===T.DEEP || w.tnb.subarray(b*6,b*6+6).some(t=>w.t[t]===T.DEEP)) value=3;
      if(w.res[b]===R.FISH) shoal=true;
    } else if(w.river[b]) value=1;
    if(value>rank) {rank=value; tile=b;}
  }
  if(!rank) return null;
  const k=[0,.7,1,1.5][rank]*(shoal?1.25:1);
  return {tile,k,name:['','Река','Море','Океан'][rank]};
}

export function underIce(w,st,tile) {
  return climate(w,st,Math.floor(tile/TPP))?.temp<=-5;
}

export function catchLabel(w,st,a) {
  const spot=fishery(w,a);
  if(!spot) return '';
  return spot.name+' ×'+Number(spot.k.toFixed(3)).toLocaleString('ru-RU')+
    (underIce(w,st,spot.tile)?' · подлёдный лов ×0,75':' · открытая вода');
}
