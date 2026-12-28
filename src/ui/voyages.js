import { DIG, DIG_TIME, FREIGHT, destinations, revenue, blockade } from '../sim/voyages.js';
import { provName } from '../sim/worldgen.js';
import { cost, secs } from './fmt.js';
import { order, sec, bar } from './widgets.js';
import { esc } from './dom.js';

export function islandPanel(G,p,v) {
  const r=G.st.relic;
  let html=sec(r?.p===p?'Остров древних мореплавателей':'Дальний остров');
  if(v.cache && (v.o<0 || v.o===G.pid)) {
    html+=order(G,{t:'salvage',p},'Забрать тайник · '+v.cache+' золота','btn');
    if(!G.can({t:'salvage',p}).ok) html+='<p class="why">Поставь лодку на якорь прямо у берега.</p>';
  }
  if(r?.p!==p) return html;
  if(r.owner>=0) return html+'<p>Компас приливов '+(r.owner===G.pid?'у тебя · +10 золота за рейс':'уже найден')+'</p>';
  html+='<p>Компас приливов · единственный в мире. Даёт 400 знаний и ещё 10 золота за каждую поставку по морю.</p>';
  if(r.dig?.i===G.pid) return html+bar(1-r.dig.left/DIG_TIME)+'Раскопки · '+secs(r.dig.left)+
    (r.dig.paused?' · Нужны 4 жителя, мир на острове и свободный порт':'');
  if(v.o!==G.pid) return html+'<p class="why">Для раскопок здесь нужно своё поселение.</p>';
  return html+order(G,{t:'excavate',p},'Начать раскопки · '+secs(DIG_TIME)+'<br>'+cost(DIG,G.me),'btn main')+
    '<p class="why">III эпоха · 4 жителя. Осада и блокада останавливают работы. Потеря поселения срывает экспедицию.</p>';
}

export function routes(G,ships) {
  const {world:w,st,pid,me}=G, name=p=>esc(provName(w,p));
  let html='';
  for(const f of ships) {
    const t=f.trade;
    if(t) html+=sec(name(t.p)+' → '+name(t.q))+'<p>'+(t.delay || (t.loaded?'С грузом':'Обратно без груза'))+
      ' · доставок '+t.trips+' · +'+revenue(st,pid,t.path.length-1)+' золота за рейс</p>'+
      (t.delay==='Блокада'?'<button class="btn sm" data-a="visit" data-p="'+(t.loaded?t.q:t.p)+'">Показать блокаду</button>':'')+
      '<p class="why">Новый приказ прекратит рейсы. Недоставленный груз пропадёт.</p>';
    if(f.order!=='hold' || f.trade) continue;
    for(const p of w.isles||[]) if(st.prov[p].cache && w.ports[p].includes(f.tile) && G.can({t:'salvage',p}).ok)
      html+=order(G,{t:'salvage',p},name(p)+' · забрать '+st.prov[p].cache+' золота','btn main');
    if(ships.length!==1 || f.kind!=='transport') continue;
    html+=sec('Торговый путь');
    const p=st.prov.findIndex((v,p)=>v.o===pid && v.lv && w.ports[p].includes(f.tile));
    if(p<0) { html+='<p>Брось якорь у своего поселения.</p>'; continue; }
    html+='<p>Из '+name(p)+' · за рейс '+cost(FREIGHT,me)+' в обмен на золото и +18 снабжения в пункте назначения. Защити маршрут патрулём.</p>';
    if(blockade(w,st,p,pid)) { html+='<p class="warn">Блокада порта. Пришли боевые корабли к берегу.</p>'; continue; }
    const options=destinations(w,st,pid,p,f.tile);
    for(const {q,steps,gold} of options) {
      const cmd=esc(JSON.stringify({t:'freight',id:f.id,p,q}));
      html+='<button class="it" data-a="order" data-c="'+cmd+'"><span>Начать рейсы → '+name(q)+
        '<br><small>'+steps+' кл. · +'+gold+' золота</small></span></button>';
    }
    if(!options.length) html+='<p class="why">Нужен доступный по воде берег другого своего поселения или торгового партнёра.</p>';
  }
  return html;
}
