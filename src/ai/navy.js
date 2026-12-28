import { SHIPS, contacts, distance, spotted } from '../sim/fleet.js';
import { seaTile, waterPath, colonyPorts, colonyCost } from '../sim/sea.js';
import { known } from './know.js';
import { DIG, FREIGHT, destinations, tradingPort, blockade } from '../sim/voyages.js';
import { bestSite,bldCost,war } from '../sim/rules.js';

export function navy(c) {
  const {w,st,pid,pl,mine}=c;
  const coast=mine.filter(p=>w.ports[p].length);
  if(!coast.length) return;
  const ships=st.fleet.filter(x=>x.o===pid);
  const merchant=ships.find(f=>f.trade);
  const markets=coast.length>1 || st.prov.some((v,q)=>v.o>=0 && v.o!==pid &&
    w.ports[q].length && known(st,pid,q) && tradingPort(st,pid,q));
  const canTrade=markets && c.res.food>=110 && c.res.wood>=40;
  const transports=ships.filter(x=>x.kind==='transport');
  // В войну оставляем один транспорт под высадку.
  const wartime=!!c.enemies?.length;
  let needRoute=!merchant && canTrade && (!wartime || transports.length>1);
  const islands=(w.isles||[]).filter(p=>known(st,pid,p));
  const relic=st.relic?.p;
  if(islands.includes(relic)) {
    islands.sort((a,b)=>(b===relic)-(a===relic));
    if(st.prov[relic].o===pid && st.relic.owner<0 && !st.relic.dig) c.cmd({t:'excavate',p:relic},DIG);
  }
  const caches=islands.filter(p=>st.prov[p].cache && (st.prov[p].o<0 || st.prov[p].o===pid));
  for(const p of caches) if(ships.some(f=>!f.cargo && !f.trade && f.order==='hold' && w.ports[p].includes(f.tile)))
    c.cmd({t:'salvage',p});
  if(pl.era>=3 && !st.armies.some(a=>a.o===pid && a.colony)) {
    const price=colonyCost(pl);
    if(c.res.food>=price.food+60 && c.res.wood>=price.wood && c.res.gold>=price.gold) {
      expedition: for(const p of islands) {
        if(st.prov[p].o>=0 || st.prov[p].claim) continue;
        for(const from of colonyPorts(w,st,pid,p)) {
          if(c.cmd({t:'colonize',p,from},price)) break expedition;
        }
      }
    }
  }
  const yards=coast.flatMap(p=>st.prov[p].b.filter(b=>b.k==='yard').map(b=>({p,b})));
  if(!yards.length && st.time>(w.islands?25:160) && !coast.some(p=>st.prov[p].q.some(j=>j.b==='yard'))) {
    for(const p of coast) {
      const site=bestSite(w,st.prov[p],p,'yard');
      if(site && c.cmd({t:'build',p,k:'yard',s:site.s},bldCost(pl,'yard',1))) break;
    }
  }
  const yard=yards.find(x=>!x.b.dock?.length && !x.b.off);
  if(yard && ships.length<(w.islands?6:4) && c.res.food>30) {
    const k=w.isles?.length && !ships.some(f=>f.kind==='skiff')?'skiff':
      !ships.some(f=>f.kind==='galley')?'galley':
      (w.islands || canTrade) && !transports.length?'transport':
      w.islands && merchant && transports.length===1 && wartime?'transport':
      ships.filter(f=>f.kind==='frigate').length<2?'frigate':'galley';
    c.cmd({t:'ship',p:yard.p,s:yard.b.s,k},SHIPS[k].cost);
  }
  const targets=contacts(st).filter(x=>war(st,pid,x.o)&&spotted(w,st,pid,x));
  const escort=merchant && ships.find(f=>f.kind==='galley');
  for(const f of ships) {
    if(f.cargo || f.trade || f.order==='move') continue;
    const cmd=(act,tile,target)=>c.cmd({t:'naval',ids:[f.id],act,tile,target});
    if(f.kind==='skiff') {
      const sent=c.m.surveyors??=new Set();
      const shore=caches.find(p=>w.ports[p].some(a=>distance(w,a,f.tile)<=8));
      if(shore!=null && !w.ports[shore].includes(f.tile)) {
        const path=waterPath(w,[f.tile],w.ports[shore]);
        if(path && cmd('move',path.at(-1))) { sent.delete(f.id); continue; }
      }
      if(f.order==='explore' || (!sent.has(f.id) && cmd('explore'))) sent.add(f.id);
      continue;
    }
    const home=coast.includes(f.home)?f.home:coast[0];
    const ports=w.ports[home];
    if(f.kind==='transport') {
      if(needRoute && ports.includes(f.tile) && !blockade(w,st,home,pid)) {
        const score=x=>x.gold/(2*x.steps+15)+(st.prov[x.q].o===pid && st.prov[x.q].sup<40?1:0);
        const options=destinations(w,st,pid,home,f.tile).sort((a,b)=>score(b)-score(a));
        const dest=options.find(x=>!blockade(w,st,x.q,pid));
        if(dest && c.cmd({t:'freight',id:f.id,p:home,q:dest.q},FREIGHT)) {
          needRoute=false;
          continue;
        }
      }
      if(!ports.includes(f.tile)) cmd('move',waterPath(w,[f.tile],ports)?.at(-1));
      continue;
    }
    const score=x=>distance(w,f.tile,seaTile(x))-(x.sea?20:0);
    const enemy=targets.sort((a,b)=>score(a)-score(b))[0];
    if(enemy && (enemy.id===f.target || cmd('attack',null,enemy.id))) continue;
    if(f===escort) {
      const path=merchant.trade.path, a=path[0], b=path.at(-1);
      if(f.order==='patrol' && ((f.origin===a && f.dest===b)||(f.origin===b && f.dest===a))) continue;
      if(f.tile===a || f.tile===b) {
        if(cmd('patrol',f.tile===a?b:a)) continue;
      } else if(cmd('move',a)) continue;
    }
    if(f.order==='patrol') continue;
    const land=st.players.filter(x=>x.alive && x.id!==pid && w.ports[x.cap].length);
    const dest=land.flatMap(x=>w.ports[x.cap]).sort((a,b)=>distance(w,f.tile,a)-distance(w,f.tile,b));
    const route=waterPath(w,[f.tile],dest.length?dest:ports);
    const end=route?.[Math.min(route.length-1,5+f.id%6)];
    if(end!=null && end!==f.tile) cmd('patrol',end);
    else cmd('patrol',ports.at(-1));
  }
}
