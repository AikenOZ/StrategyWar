import { climate, seasonal } from './weather.js';
import { frozen } from './river.js';
import { edgeId, passTiles } from './passes.js';
import { T } from './worldgen.js';
import { rand } from './rng.js';
import { war, mod } from './rules.js';

const notify=(st,pid,p,txt)=>st.events.push({e:'frontier',pid,p,pr:1,txt});

export function hazard(w,st,a,q) {
  const p=a.p, pl=st.players[a.o];
  if (!seasonal(st)) return false;
  const path=passTiles(w,st,p,q);
  const slide=climate(w,st,q).snow && climate(w,st,q).heavy &&
    path.some(t=>w.t[t]===T.MOUNT || w.tnb.subarray(t*6,t*6+6).some(b=>w.t[b]===T.MOUNT)) && rand(st)<.18;
  const ice=!slide && frozen(w,st,p,q) && !(pl && mod(pl,'river')) && rand(st)<.1;
  if (!slide && !ice) return false;
  for (const k in a.u) a.u[k]*=slide ? .7 : .85;
  a.mor=Math.max(.1,a.mor-.15);
  if (slide) {
    (st.slides??={})[edgeId(p,q)]=st.time+75;
    a.path=[];
    a.mode='hold';
  }
  if (pl) notify(st,a.o,p,slide?'Лавина · потеряно 30% отряда, проход закрыт на 75 с':'Провал под лёд · потеряно 15% отряда');
  return slide;
}

export function trail(w,st,a) {
  if (climate(w,st,a.p)?.snow) st.prov[a.p].trail={o:a.o,to:a.to,until:st.time+90};
}

export function camp(w,st,i,{a}) {
  const x=st.armies.find(u=>u.o===i && u.id===a);
  if (!x || x.bt || x.sea || x.to>=0 || x.path.length) return {err:'Сначала останови отряд'};
  const v=st.prov[x.p];
  if (!(climate(w,st,x.p)?.temp<8)) return {err:'Лагерь нужен при температуре ниже +8 °C'};
  if (v.o>=0 && v.o!==i || v.camp?.until>st.time) return {err:'Нужно свободное место на своей или ничейной земле'};
  if (st.players[i].res.wood<20) return {err:'Нужно 20 дерева'};
  return {fn(){
    st.players[i].res.wood-=20;
    v.camp={o:i,until:st.time+180};
  }};
}

export function frontierTick(w,st) {
  if (!seasonal(st)) return;
  for (const k in st.slides) if (st.slides[k]<=st.time) delete st.slides[k];
  for (const v of st.prov) {
    if (v.trail?.until<=st.time) delete v.trail;
    if (v.camp && (v.camp.until<=st.time || v.o>=0 && v.o!==v.camp.o)) delete v.camp;
  }
  for (const s of st.scouts || []) {
    for (const p of [s.p,...w.nb[s.p]]) {
      const t=st.prov[p].trail;
      if (!t || !war(st,s.o,t.o) || (t.found & (1<<s.o))) continue;
      t.found=(t.found||0)|(1<<s.o);
      st.prov[t.to].seen|=1<<st.players[s.o].team;
      notify(st,s.o,t.to,'Разведчик нашёл следы на снегу · здесь прошёл враг');
    }
  }
  for (const a of st.armies) {
    if (a.sea) continue;
    if (a.o>=0 && st.players[a.o].kind==='ai' && a.sup<.45 && st.players[a.o].res.wood>70)
      camp(w,st,a.o,{a:a.id}).fn?.();
    for (const p of w.nb[a.p]) {
      const v=st.prov[p];
      if (v.o<0 || !war(st,v.o,a.o) || !v.b.some(b=>b.k==='watchtower' && !b.off)) continue;
      if (!(v.signal>st.time)) notify(st,v.o,p,'Сигнальный костёр · враг у границы, соседи подняли дозор');
      v.signal=st.time+45;
      for (const q of w.nb[p]) if (st.prov[q].o===v.o) st.prov[q].watch=st.time+45;
    }
  }
}
