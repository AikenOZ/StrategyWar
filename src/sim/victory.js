import { ally, war } from './rules.js';
import { blockader } from './voyages.js';
import { liege } from './vassals.js';

export const LIMIT=180;
const solvent=pl=>pl.res.gold>=100 && pl.res.food>=100;
export function embargo(w,st,i,{to},pl) {
  if(pl.embargo===to && to!=null) return {fn(){delete pl.embargo;}};
  if(!Number.isInteger(to)||!st.players[to]?.alive||!war(st,i,to)) return {err:'Эмбарго возможно только во время войны'};
  if(!solvent(pl)) return {err:'Для эмбарго нужны запасы по 100 золота и еды'};
  return {fn(){
    pl.embargo=to;
    st.events.push({e:'pressure',pid:to,pr:1,txt:pl.name+' вводит эмбарго · доход от договоров снижен вдвое'});
  }};
}
export function partners(st) {
  const live=st.players.filter(x=>x.alive && !liege(st,x));
  if(live.length<2 || !live.every(a=>a.kind==='human' && live.every(b=>ally(st,a.id,b.id)))) return [];
  return live.map(x=>x.id);
}
export function joint(w,st,i) {
  const j=st.joint;
  if(!j || !j.ids.includes(i) || j.ids.join()!==partners(st).join()) return {err:'Сначала должны остаться только союзники'};
  if(j.votes.includes(i)) return {err:'Ты уже согласился'};
  return {fn(){j.votes.push(i);}};
}
function submit(st,pl,by) {
  const id=pl.id;
  pl.alive=false; pl.submittedTo=by;
  delete pl.pressure; delete pl.embargo;
  for(const v of st.prov) {
    if(v.claim?.o===id) v.claim=null;
    if(v.o!==id) continue;
    Object.assign(v,{o:by,q:[],tr:[],auto:false,unrest:30});
    for(const b of v.b) if(b.dock) b.dock=[];
  }
  for(const key of ['armies','fleet','scouts','carts']) if(st[key]) st[key]=st[key].filter(a=>a.o!==id);
  st.battles=st.battles.filter(b=>b.aid!==id && b.did!==id);
  for(const a of st.armies) if(a.bt && !st.battles.some(b=>b.id===a.bt)) a.bt=0;
  st.offers=st.offers.filter(o=>o.to!==id && o.from!==id);
  st.events.push({e:'submit',pid:id,to:by,p:pl.cap,pr:0,txt:pl.name+' капитулирует. Земли получает '+st.players[by].name});
}
function pressure(w,st,pl) {
  const candidates=new Map();
  function source(by) {
    if(by<0 || !st.players[by]?.alive || !war(st,pl.id,by) || !solvent(st.players[by])) return null;
    if(!candidates.has(by)) candidates.set(by,{by,ports:[],sieges:[],embargo:false,t:0});
    return candidates.get(by);
  }
  if(pl.res.food<30 || pl.res.gold<20) {
    for(const x of st.players) if(x.embargo===pl.id) {
      const a=source(x.id); if(a) a.embargo=true;
    }
    for(const b of st.battles) if(st.prov[b.p].o===pl.id && ['siege','keep'].includes(b.phase)) source(b.aid)?.sieges.push(b.p);
    if(st.fleet.length) for(let p=0;p<w.nP;p++) if(st.prov[p].o===pl.id && w.ports[p].length)
      source(blockader(w,st,p,pl.id))?.ports.push(p);
  }
  const old=pl.pressure, score=x=>x.ports.length+x.sieges.length+Number(x.embargo);
  const next=candidates.get(old?.by) || [...candidates.values()].sort((a,b)=>score(b)-score(a)||a.by-b.by)[0];
  if(!next) {
    if(old) st.events.push({e:'pressure',pid:pl.id,pr:1,txt:'Угроза капитуляции миновала'});
    delete pl.pressure; return;
  }
  if(old?.by===next.by) next.t=old.t;
  else st.events.push({e:'pressure',pid:pl.id,pr:0,txt:'До капитуляции 3 минуты. Запаси 30 еды и 20 золота или сними давление'});
  pl.pressure=next;
  if(++next.t>=LIMIT) submit(st,pl,next.by);
}
export function goalsTick(w,st) {
  if(st.over) return;
  for(const pl of st.players) if(pl.embargo!=null && (!pl.alive || !st.players[pl.embargo]?.alive ||
    !war(st,pl.id,pl.embargo) || !solvent(pl))) delete pl.embargo;
  for(const pl of st.players) if(pl.alive) pressure(w,st,pl);
  const ids=partners(st);
  if(ids.length) {
    if(st.joint?.ids.join()!==ids.join()) st.joint={ids,votes:[]};
    if(!ids.every(id=>st.joint.votes.includes(id))) return;
  } else delete st.joint;
  const live=st.players.filter(x=>x.alive && !liege(st,x)); // вассалы побеждают вместе с господином
  if(!ids.length && (new Set(live.map(x=>x.team)).size>1 || st.players.every(x=>x.alive && !liege(st,x)))) return;
  const team=live[0]?.team??-1;
  const economic=st.players.some(x=>x.submittedTo!=null && live.some(y=>y.id===x.submittedTo));
  st.over={team,how:economic?'economic':'conquest',time:Math.round(st.time)};
  if(ids.length) st.over.winners=ids;
  st.events.push({e:'over',team,pr:0,txt:'Партия окончена'});
}
