import { climate } from './weather.js';
import { TPS } from './data.js';
import { TPP, hexDist } from './hex.js';
import { can, lack, pay, war } from './rules.js';
import { seaTile, waterPath } from './sea.js';

export const SHIPS={
  skiff:{n:'Разведочная лодка',hp:42,atk:0,range:0,speed:2.1,t:10,cost:{wood:24,gold:5}},
  transport:{n:'Транспорт',hp:90,atk:0,range:0,speed:1,t:16,cost:{wood:45,gold:12}},
  galley:{n:'Галера',hp:120,atk:19,range:2,speed:1.55,t:22,cost:{wood:60,gold:18}},
  frigate:{n:'Фрегат',hp:160,atk:14,range:4,speed:1,t:34,cost:{wood:95,gold:35}}
};
export const distance=(w,a,b)=>hexDist(w.tq[a]-w.tq[b],w.tr[a]-w.tr[b]);
export const contacts=st=>[...st.fleet.filter(f=>!f.cargo),...st.armies.filter(a=>a.sea)];
export function spotted(w,st,i,f) {
  const team=st.players[i]?.team, tile=seaTile(f);
  return i<0 || team===st.players[f.o].team ||
    st.fleet.some(x=>!x.cargo && st.players[x.o].team===team && distance(w,x.tile,tile)<=8) ||
    st.armies.some(a=>a.sea && st.players[a.o].team===team && distance(w,seaTile(a),tile)<=5) ||
    st.prov.some((v,p)=>v.o>=0 && st.players[v.o].team===team && w.ports[p].some(t=>distance(w,t,tile)<=5));
}
const launch=(w,p,s)=>w.ports[p].find(t=>distance(w,p*TPP+s,t)===1);
export function ship(w,st,i,{p,s,k}) {
  const v=Number.isInteger(p) && st.prov[p], b=v?.b?.find(x=>x.k==='yard' && x.s===s);
  if(!b || v.o!==i || b.off || b.move>0 || launch(w,p,s)==null) return {err:'Нужна действующая верфь'};
  if(typeof k!=='string' || !Object.hasOwn(SHIPS,k)) return {err:'Нет такого корабля'};
  if(b.dock?.length>=5) return {err:'Очередь верфи заполнена'};
  const d=SHIPS[k], pl=st.players[i];
  if(!can(pl,d.cost)) return {err:lack(pl,d.cost)};
  return {fn(){
    pay(pl,d.cost);
    (b.dock??=[]).push({o:i,kind:k,t:d.t});
  }};
}
// По туману можно кликнуть и на скрытый берег. Выбираем ближайшую к
// указателю воду, не перепрыгивая перешейки и не раскрывая цель заранее.
function searchSea(w,start,goal,unseen) {
  const prev=new Map([[start,start]]), queue=[start];
  let end=start, best=unseen?Infinity:distance(w,start,goal);
  for(let j=0;j<queue.length;j++) {
    const a=queue[j];
    if(unseen) {
      if(a!==start && unseen(a)) { end=a; break; }
    } else {
      const d=distance(w,a,goal);
      if(d<best) { best=d; end=a; }
      if(!best) break;
    }
    for(let d=0;d<6;d++) {
      const b=w.tnb[a*6+d];
      if(b>=0 && w.t[b]<=1 && !prev.has(b)) { prev.set(b,a); queue.push(b); }
    }
  }
  const path=[];
  for(let a=end;a!==start;a=prev.get(a)) path.push(a);
  return path.reverse();
}

function explore(w,st,f) {
  const team=st.players[f.o].team, bit=1<<team;
  const others=st.fleet.filter(g=>g!==f && g.order==='explore' && g.path.length && st.players[g.o].team===team);
  f.path=searchSea(w,f.tile,null,a=>!(st.prov[Math.floor(a/TPP)].seen&bit) &&
    !others.some(g=>distance(w,a,g.dest)<=8));
  f.dest=f.path.at(-1)??f.tile;
  if(!f.path.length) {
    f.order='hold';
    st.events.push({e:'charted',pid:f.o,p:Math.floor(f.tile/TPP),txt:'Разведка завершена · корабль №'+f.id+' на якоре',pr:1});
  }
}

export function naval(w,st,i,{ids,act,tile,target}) {
  if(!Array.isArray(ids)||!ids.length||ids.length>st.fleet.length||!['hold','move','patrol','attack','explore','board'].includes(act)) return {err:'Выбери корабли'};
  const orders=[];
  for(const id of new Set(ids)) {
    const f=st.fleet.find(x=>x.id===id && x.o===i && !x.cargo);
    if(!f) return {err:'Корабль недоступен'};
    if(act==='board') {
      if(!SHIPS[f.kind].atk) return {err:'Для абордажа нужен боевой корабль'};
      orders.push([f,{board:!ids.every(id=>st.fleet.find(x=>x.id===id)?.board)}]);
      continue;
    }
    if(act==='explore' && f.trade) return {err:'Для разведки сначала останови торговый рейс'};
    if(act==='attack') {
      const enemy=contacts(st).find(x=>x.id===target);
      if(!SHIPS[f.kind].atk || !enemy || !war(st,i,enemy.o) || !spotted(w,st,i,enemy)) return {err:'Укажи видимую вражескую цель для боевых кораблей'};
      tile=seaTile(enemy);
    }
    const dest=act==='hold'||act==='explore'?f.tile:tile;
    if(act==='move' && Number.isInteger(dest) && dest>=0 && dest<w.nT &&
       !(st.prov[Math.floor(dest/TPP)].seen & (1<<st.players[i].team))) {
      const path=searchSea(w,f.tile,dest);
      if(!path.length) return {err:'Ближе к этой точке не подойти'};
      orders.push([f,{order:act,origin:f.tile,dest:path.at(-1),path,k:0,target:null}]);
      continue;
    }
    if(!Number.isInteger(dest)||!(w.t[dest]<=1)) return {err:'Укажи воду'};
    const path=waterPath(w,[f.tile],[dest]);
    if(!path || act==='patrol' && path.length===1) return {err:'Выбери другую точку в том же море'};
    orders.push([f,{order:act,origin:f.tile,dest,path:path.slice(1),k:0,target:act==='attack'?target:null}]);
  }
  return {fn(){for(const [f,o] of orders) {
    if(act!=='board') delete f.trade;
    Object.assign(f,o);
  }}};
}

function yards(w,st) {
  for(const [p,v] of st.prov.entries()) for(const b of v.b) {
    if(b.k!=='yard') continue;
    if(b.dock?.length && b.dock[0].o!==v.o) b.dock=[];
    if(v.o<0 || b.off || b.move>0 || !st.players[v.o].alive) continue;
    const tile=launch(w,p,b.s);
    if(tile==null) continue;
    for(const f of st.fleet) if(f.o===v.o && !f.cargo && distance(w,tile,f.tile)<=1 && !f.path.length)
      f.hp=Math.min(SHIPS[f.kind].hp,f.hp+4);
    const j=b.dock?.[0];
    if(!j || (j.t-=1+.25*(b.lv-1))>0) continue;
    b.dock.shift();
    st.fleet.push({id:st.nextId++,o:v.o,home:p,kind:j.kind,tile,k:0,path:[],order:'hold',hp:SHIPS[j.kind].hp});
    st.events.push({e:'ship',pid:v.o,p,txt:SHIPS[j.kind].n+' · спуск на воду',pr:1});
  }
}

export function capture(w,st,f,x) {
  if (!f || !x || f.cargo || x.cargo || x.sea || !SHIPS[f.kind].atk || f.hp<=0 || x.hp<=0 ||
      !war(st,f.o,x.o) || x.hp>SHIPS[x.kind].hp*.4 || distance(w,f.tile,x.tile)>1) return false;
  const old=x.o;
  delete x.trade; delete x.fire;
  Object.assign(x,{o:f.o,home:f.home,order:'hold',path:[],target:null,k:0,board:false});
  f.hp=Math.max(1,f.hp-12);
  for(const pid of [old,f.o]) st.events.push({e:'boarding',pid,p:Math.floor(x.tile/TPP),pr:1,
    txt:(pid===old?'Враг захватил корабль · ':'Абордаж удался · ')+SHIPS[x.kind].n});
  return true;
}
export function stormAt(w,st,tile) {
  return !!climate(w,st,Math.floor(tile/TPP))?.storm;
}
function engage(w,st,f,all,damage,boarding) {
  const d=SHIPS[f.kind];
  delete f.fire;
  let prey=null, route=null;
  if(d.atk) {
    const radius=f.order==='patrol'?7:d.range;
    const options=all.filter(x=>war(st,f.o,x.o) && (x.id===f.target ? spotted(w,st,f.o,x) : distance(w,f.tile,seaTile(x))<=radius));
    const score=x=>x.id===f.target?-100:(x.sea?-10:0)+distance(w,f.tile,seaTile(x));
    options.sort((a,b)=>score(a)-score(b));
    for(const x of options) {
      const path=waterPath(w,[f.tile],[seaTile(x)]);
      if(path && (x.id===f.target || path.length-1<=radius)) { prey=x; route=path.slice(1); break; }
    }
  }
  const board=prey && !prey.sea && (f.board || st.players[f.o].kind==='ai') && prey.hp<=SHIPS[prey.kind].hp*.4;
  if(board && route.length<=1) { boarding.push([f,prey]); return; }
  if(board) { f.path=route; return; }
  if(prey && route.length<=d.range) {
    f.fire=seaTile(prey);
    damage.set(prey,(damage.get(prey)||0)+d.atk);
  }
  if(f.order==='attack' && prey?.id!==f.target) { f.order='move'; f.target=null; }
  if(f.order==='patrol' || f.order==='attack') {
    if(prey) {
      if(f.order==='attack') f.dest=seaTile(prey);
      f.path=route.length<=d.range?[]:route;
    } else {
      if(f.tile===f.dest) [f.origin,f.dest]=[f.dest,f.origin];
      f.path=waterPath(w,[f.tile],[f.dest]).slice(1);
    }
  }
}
export function fleetTick(w,st) {
  if(st.tick%TPS===0) {
    yards(w,st);
    const all=contacts(st), damage=new Map(), boarding=[];
    for(const x of all) {
      const tile=seaTile(x);
      const storm=stormAt(w,st,tile);
      if(storm && !x.storm) st.events.push({e:'storm',pid:x.o,p:Math.floor(tile/TPP),pr:1,txt:'Шторм · корабли замедлены и получают урон'});
      x.storm=storm;
      if(storm && st.time%5===0) damage.set(x,x.sea?10:4);
    }
    for(const f of st.fleet) if(!f.cargo && st.players[f.o].alive) {
      if(f.order==='explore' && !f.path.length) explore(w,st,f);
      engage(w,st,f,all,damage,boarding);
    }
    for(const [x,n] of damage) {
      if(x.sea) x.hull=(x.hull??55*x.ships)-n; else x.hp-=n;
      if((x.sea?x.hull:x.hp)<=0) st.events.push({e:'sunk',p:x.sea?x.to:x.home,pid:x.o,txt:x.sea?'Десант погиб в море':'Потерян корабль · '+SHIPS[x.kind].n+(x.trade?.loaded?' · груз потерян':''),pr:1});
    }
    const taken=new Set();
    for(const [f,x] of boarding) if(!taken.has(f) && !taken.has(x) && capture(w,st,f,x)) {taken.add(x); taken.add(f);}
    st.armies=st.armies.filter(a=>!a.sea || !(a.hull<=0));
    st.fleet=st.fleet.filter(f=>f.hp>0 && st.players[f.o].alive && (!f.cargo || st.armies.some(a=>a.id===f.cargo && a.sea)));
  }
  for(const f of st.fleet) {
    if(f.cargo || !f.path.length) continue;
    f.k+=SHIPS[f.kind].speed/TPS*(f.storm ? .6 : 1);
    if(f.k>=1) {
      f.tile=f.path.shift(); f.k-=1;
      if(!f.path.length) { f.k=0; if(f.order==='move') f.order='hold'; }
    }
  }
}
