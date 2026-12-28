import { TPP } from './hex.js';
import { T,R } from './worldgen.js';
import { bestSite } from './rules.js';

// Первая партия породы — разовый доход. Промышленную добычу ведут работники.
export function miningPlan(w,v,p) {
  let peaks=0, iron=0, gold=0, stone=0;
  for(let a=p*TPP;a<(p+1)*TPP;a++) {
    if(w.t[a]===T.MOUNT) peaks++;
    if(w.res[a]===R.IRON) iron++;
    if(w.res[a]===R.GOLD) gold++;
    if(w.res[a]===R.STONE) stone++;
  }
  if(peaks<8 && w.t[p*TPP]!==T.MOUNT) return null;
  const yieldOre={stone:peaks+stone*5};
  if(iron) yieldOre.iron=iron*3;
  if(gold) yieldOre.gold=gold*5;
  for(const k of [...(gold?['goldmine']:[]),...(iron?['mine']:[]),'quarry']) {
    const site=bestSite(w,v,p,k);
    if(site) return {k,s:site.s,yieldOre,t:12+Math.ceil(peaks/3)};
  }
  return null;
}
