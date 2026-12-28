import { hash2 } from './rng.js';
import { can, lack, pay, relOf } from './rules.js';
import { waterPath } from './sea.js';
import { distance, SHIPS } from './fleet.js';

export const DIG={gold:120,wood:80,food:100};
export const FREIGHT={food:12,wood:6};
export const revenue=(st,i,steps)=>12+Math.min(30,steps+1)+(st.relic?.owner===i?10:0);

// Один обход моря для всех портов. Сетка воды постоянна, хранить достаточно
// расстояний от последнего выбранного причала, без состояния конкретной партии.
const lastPort=new WeakMap();
function sailingDistances(w,tile) {
  const cached=lastPort.get(w);
  if(cached?.tile===tile) return cached.dist;
  const dist=new Int32Array(w.nT).fill(-1), queue=[tile];
  dist[tile]=0;
  for(let i=0;i<queue.length;i++) {
    const a=queue[i];
    for(let d=0;d<6;d++) {
      const b=w.tnb[6*a+d];
      if(b>=0 && w.t[b]<=1 && dist[b]<0) { dist[b]=dist[a]+1; queue.push(b); }
    }
  }
  lastPort.set(w,{tile,dist});
  return dist;
}
export function destinations(w,st,i,p,tile) {
  if(!w.ports[p]?.includes(tile) || st.prov[p].o!==i) return [];
  const dist=sailingDistances(w,tile), options=[], bit=1<<st.players[i].team;
  for(let q=0;q<w.nP;q++) {
    if(q===p || !w.ports[q].length || !(st.prov[q].seen & bit) || !tradingPort(st,i,q)) continue;
    let steps=Infinity;
    for(const a of w.ports[q]) if(dist[a]>=0 && dist[a]<steps) steps=dist[a];
    if(steps>0 && Number.isFinite(steps)) options.push({q,steps,gold:revenue(st,i,steps)});
  }
  return options.sort((a,b)=>a.steps-b.steps || a.q-b.q);
}
export const DIG_TIME=120;
export function seedIslands(w,st) {
  if(!w.isles?.length) return;
  const p=w.isles[Math.floor(hash2(11,37,st.seed)*w.isles.length)];
  st.relic={p,owner:-1};
  for(const q of w.isles) st.prov[q].cache=25+Math.floor(hash2(q,93,st.seed)*41);
}
const message=(st,p,pid,txt)=>st.events.push({e:'voyage',p,pid,txt,pr:1});
export function salvage(w,st,i,{p},pl) {
  const v=Number.isInteger(p) && st.prov[p];
  if(!v?.cache || !(v.seen & (1<<pl.team))) return {err:'Находок нет'};
  if(v.o>=0 && v.o!==i) return {err:'Чужой берег'};
  if(!st.fleet.some(f=>f.o===i && !f.cargo && !f.trade && f.order==='hold' && w.ports[p].includes(f.tile)))
    return {err:'Поставь судно на якорь у берега острова'};
  return {fn(){
    pl.res.gold+=v.cache;
    message(st,p,i,'Береговой тайник · +'+v.cache+' золота');
    delete v.cache;
  }};
}
export function excavate(w,st,i,{p},pl) {
  const r=st.relic,v=Number.isInteger(p) && st.prov[p];
  if(!v || !r || r.p!==p || r.owner>=0 || r.dig || v.o!==i || !v.lv) return {err:'Нужно своё поселение на острове с руинами'};
  if(pl.era<3 || v.pop<4) return {err:'Нужны III эпоха и 4 жителя'};
  if(!can(pl,DIG)) return {err:lack(pl,DIG)};
  return {fn(){pay(pl,DIG); r.dig={i,left:DIG_TIME};}};
}
export const blockade=(w,st,p,i)=>blockader(w,st,p,i)>=0;
export function blockader(w,st,p,i) {
  const attacks=new Map();
  let power=0;
  for(const f of st.fleet) {
    const atk=SHIPS[f.kind].atk;
    if(!atk || f.cargo || !w.ports[p].some(a=>distance(w,a,f.tile)<=2)) continue;
    const side=f.o===i?'ally':relOf(st,i,f.o)?.st;
    if(side==='war') {power+=atk; attacks.set(f.o,(attacks.get(f.o)||0)+atk);}
    if(side==='ally') power-=atk;
  }
  return power>0 ? [...attacks].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0][0] : -1;
}
export function tradingPort(st,i,p) {
  const v=st.prov[p];
  return v?.lv && v.o>=0 && (v.o===i || relOf(st,i,v.o)?.trade);
}
function depart(f,path) {
  f.order='move'; f.path=path.slice(1); f.dest=path.at(-1); f.k=0;
}
export function freight(w,st,i,{id,p,q},pl) {
  const f=st.fleet.find(x=>x.id===id && x.o===i);
  if(!f || f.kind!=='transport' || f.order!=='hold' || f.cargo || f.trade) return {err:'Нужен свободный транспорт на якоре'};
  if(!Number.isInteger(p)||!Number.isInteger(q)||p===q||st.prov[p]?.o!==i||!st.prov[p].lv||
    !w.ports[p].includes(f.tile)||!tradingPort(st,i,q)||!(st.prov[q].seen & (1<<pl.team))) return {err:'Нужны свой порт и открытый берег торгового партнёра или своего поселения'};
  if(!can(pl,FREIGHT)) return {err:lack(pl,FREIGHT)};
  const path=waterPath(w,[f.tile],w.ports[q]);
  if(!path || path.length<2) return {err:'Нет морского пути'};
  if(blockade(w,st,p,i)) return {err:'Порт блокирован'};
  return {fn(){
    pay(pl,FREIGHT);
    f.trade={p,q,path,loaded:true,owner:st.prov[q].o,trips:0};
    depart(f,path);
  }};
}
function tradeTick(w,st,f) {
  const t=f.trade, i=f.o, pl=st.players[i], v=st.prov[t.q];
  if(st.prov[t.p].o!==i || v.o!==t.owner || !tradingPort(st,i,t.q)) {
    delete f.trade;
    Object.assign(f,{order:'hold',path:[],k:0});
    message(st,t.p,i,'Торговый путь закрыт'+(t.loaded?' · груз потерян':''));
    return;
  }
  if(f.path.length) return;
  if(t.wait>0) { t.wait--; return; }
  const port=t.loaded?t.q:t.p;
  if(blockade(w,st,port,i)) {
    if(t.delay!=='Блокада') message(st,port,i,'Блокада · транспорт №'+f.id+' ждёт помощи');
    t.delay='Блокада'; return;
  }
  if(t.loaded) {
    const income=revenue(st,i,t.path.length-1);
    pl.res.gold+=income;
    if(v.o!==i) st.players[v.o].res.food+=FREIGHT.food;
    v.sup=Math.min(100,(v.sup??50)+18);
    t.trips++; t.loaded=false;
    if(t.trips===1) message(st,t.q,i,'Первая поставка · +'+income+' золота');
    depart(f,[...t.path].reverse());
    t.wait=15;
  } else {
    if(!can(pl,FREIGHT)) { t.delay='Нет припасов'; return; }
    pay(pl,FREIGHT); t.loaded=true; depart(f,t.path);
  }
  delete t.delay;
}
export function voyagesTick(w,st) {
  for(const f of st.fleet) if(f.trade) tradeTick(w,st,f);
  const r=st.relic,d=r?.dig;
  if(!d) return;
  const v=st.prov[r.p];
  if(v.o!==d.i || !v.lv || !st.players[d.i].alive) {
    message(st,r.p,d.i,'Экспедиция потеряна вместе с поселением'); delete r.dig; return;
  }
  d.paused=v.pop<4 || st.battles.some(b=>b.p===r.p) || blockade(w,st,r.p,d.i);
  if(!d.paused && --d.left<=0) {
    r.owner=d.i; delete r.dig;
    st.players[d.i].res.know+=400;
    message(st,r.p,d.i,'Найден Компас приливов · +400 знаний и +10 золота за каждый морской рейс');
  }
}
