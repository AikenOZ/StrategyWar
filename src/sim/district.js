import { TPP } from './hex.js';

// LOCAL упорядочен кольцами. За стеной остаются угодья и отдельные промыслы.
export function districtSize(st,p) {
  const v=st.prov[p];
  if (v.o>=0 && st.players?.[v.o]?.cap===p) return TPP;
  const type=v.type || (v.lv>2 ? 'city' : v.wall>1 ? 'fort' : 'village');
  return type==='city' || type==='fort' ? 19 : 7;
}

const rural=new Set(['farm','mill','fish','hunt','lumber','quarry','mine','goldmine','yard','stable','manatower','watchtower']);
export const outsideDistrict=(st,p,s,k)=>!rural.has(k) && s>=districtSize(st,p);
