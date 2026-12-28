import { ally, can, count, lack, pay, settleCost, war } from './rules.js';
import { newArmy } from './state.js';
import { campaignGate, settleTime } from './campaign.js';
import { SETTLE_NEW } from './data.js';
import { miningPlan } from './mining.js';
import { staff } from './workers.js';

export function islandGate(w,st,i,p) {
  if (!w.isle?.[p]) return '';
  const pl=st.players[i];
  if (!(st.prov[p].seen & (1<<pl.team))) return 'Сначала открой остров кораблём';
  return pl.era<3 ? 'Для высадки на дальние острова нужна III эпоха · Железо' : '';
}

export function colonyCost(pl) {
  const price=settleCost(pl);
  return {...price,wood:price.wood+30,gold:price.gold+10};
}

// Маршруты зависят только от географии, панель острова обновляется каждый тик.
const routes=new WeakMap();
function colonyRoute(w,from,p) {
  if(!routes.has(w)) routes.set(w,new Map());
  const cache=routes.get(w), key=from*w.nP+p;
  if(!cache.has(key)) cache.set(key,passage(w,from,p));
  return cache.get(key);
}
export function colonyPorts(w,st,i,p) {
  const ports=[];
  for(let q=0;q<w.nP;q++) {
    const v=st.prov[q];
    if(v.o===i && v.lv && !v.unrest && v.pop>=4+SETTLE_NEW.pop && w.ports[q].length && !w.isle[q] &&
      !st.battles.some(b=>b.p===q)) ports.push(q);
  }
  const dist=q=>Math.hypot(w.prov[q].x-w.prov[p].x,w.prov[q].z-w.prov[p].z);
  return ports.sort((a,b)=>dist(a)-dist(b));
}

export function vacant(st,p,i) {
  const v=st.prov[p];
  return v.o<0 && !v.claim && v.gar<1 && v.kind!=='tribe' && v.kind!=='lair' &&
    !st.armies.some(a=>a.p===p && a.to<0 && war(st,i,a.o));
}

export function colonize(w,st,i,{p,from},pl) {
  if(!Number.isInteger(p) || !w.isle?.[p]) return {err:'Выбери дальний остров'};
  const gate=islandGate(w,st,i,p) || campaignGate(st,pl,{t:'settle',p});
  if(gate) return {err:gate};
  if(!vacant(st,p,i)) return {err:'Для поселенцев нужен свободный берег'};
  if(st.armies.some(a=>a.o===i && a.colony && a.to===p)) return {err:'Поселенцы уже в пути'};
  if(!colonyPorts(w,st,i,p).includes(from)) return {err:'Нужно спокойное поселение на побережье с 8 жителями'};
  const price=colonyCost(pl);
  if(!can(pl,price)) return {err:lack(pl,price)};
  const path=colonyRoute(w,from,p);
  if(!path) return {err:'Нет морского пути от этого берега'};
  return {fn:()=>{
    pay(pl,price);
    st.prov[from].pop-=SETTLE_NEW.pop;
    staff(st.prov[from]);
    // В море экспедиция так же уязвима для перехвата, как и военные транспорты.
    const a=newArmy(st,i,from,{mob:SETTLE_NEW.pop});
    Object.assign(a,{sea:path.slice(),ships:1,hull:55,to:p,T:8+path.length,mode:'move',colony:settleCost(pl)});
    st.armies.push(a);
    st.events.push({e:'sail',p:from,pid:i,txt:'Поселенцы отплыли к острову',pr:1});
  }};
}

export function landColony(w,st,a) {
  const p=a.to, v=st.prov[p];
  if(p===a.p) {
    const home=v.o===a.o?v:st.prov[st.players[a.o].cap];
    home.pop+=SETTLE_NEW.pop;
    staff(home);
    for(const [k,n] of Object.entries(a.colony)) st.players[a.o].res[k]+=n;
    st.events.push({e:'landing',pid:a.o,p,txt:'Поселенцы вернулись с припасами',pr:1});
  } else {
    const mine=miningPlan(w,v,p), T=settleTime(st);
    v.claim={o:a.o,t:T,T,...(mine?{mine}:{})};
    st.events.push({e:'landing',pid:a.o,p,txt:'Поселенцы на берегу · закладка хутора',pr:1});
  }
}

// Судно нанимается на рейс. Путь состоит только из соседних морских клеток.
export function passage(w,from,to) {
  const starts=w.ports[from], ends=w.ports[to];
  if (!starts?.length || !ends?.length || from===to) return null;
  return waterPath(w,starts,ends);
}

export function waterPath(w,starts,ends) {
  const goal=new Set(ends), prev=new Int32Array(w.nT).fill(-1), queue=[...starts];
  for (const a of starts) prev[a]=a;
  for (let i=0;i<queue.length;i++) {
    let a=queue[i];
    if (goal.has(a)) {
      const path=[a];
      while (prev[a]!==a) { a=prev[a]; path.push(a); }
      return path.reverse();
    }
    for (let j=0;j<6;j++) {
      const b=w.tnb[a*6+j];
      if (b>=0 && prev[b]<0 && w.t[b]<=1) { prev[b]=a; queue.push(b); }
    }
  }
  return null;
}

export const vessels = a => Math.max(1,Math.ceil((count(a.u)+a.u.horse+2*a.u.siege)/30));
export const fare = a => ({wood:30*vessels(a),gold:10*vessels(a)});
export const seaTile = a => a.sea ? a.sea[Math.round(a.k*(a.sea.length-1))] : a.tile;
export function carriers(w,st,a) {
  return st.fleet.filter(f=>f.o===a.o && f.kind==='transport' && !f.cargo && !f.trade && f.order==='hold' && w.ports[a.p].includes(f.tile));
}
export function sail(w,st,i,{a:id,p,own}) {
  const a=st.armies.find(x=>x.id===id && x.o===i);
  if (!a || a.bt || a.to>=0 || a.path.length) return {err:'Нужен свободный отряд на берегу'};
  if (!Number.isInteger(p) || !w.land[p] || !w.ports[p].length || p===a.p) return {err:'Укажи другую прибрежную землю'};
  const o=st.prov[p].o, pl=st.players[i];
  const gate=islandGate(w,st,i,p);
  if(gate) return {err:gate};
  if (o>=0 && !ally(st,i,o) && !war(st,i,o)) return {err:'Для высадки у чужого города сначала объяви войну'};
  const boats=own ? carriers(w,st,a).slice(0,vessels(a)) : [];
  if(own && boats.length<vessels(a)) return {err:'Не хватает свободных транспортов на берегу'};
  const price=own ? {} : fare(a);
  if (!can(pl,price)) return {err:lack(pl,price)};
  const path=own ? waterPath(w,[boats[0].tile],w.ports[p]) : passage(w,a.p,p);
  if(own && boats.some(f=>!waterPath(w,[f.tile],[boats[0].tile]))) return {err:'Транспорты в разных морях'};
  if (!path) return {err:'Нет морского пути между берегами'};
  return {fn:()=>{
    pay(pl,price);
    for(const f of boats) f.cargo=a.id;
    a.hull=boats.length ? boats.reduce((n,f)=>n+f.hp,0) : 55*vessels(a);
    delete a.plan; delete a.hunt; delete a.chase;
    Object.assign(a,{sea:path,ships:vessels(a),to:p,k:0,T:8+path.length,mode:'move',auto:false,stance:'hold',post:p});
    st.events.push({e:'sail',p:a.p,pid:i,txt:'Транспорты вышли в море · '+a.ships,pr:1});
  }};
}
