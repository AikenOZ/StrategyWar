import { tt } from './device.js';
import { routes } from './voyages.js';
import { SHIPS } from '../sim/fleet.js';
import { carriers,vessels } from '../sim/sea.js';
import { bestSite,bldCost } from '../sim/rules.js';
import { order,sec } from './widgets.js';
import { cost,secs } from './fmt.js';

const status={hold:'На якоре',move:'В пути',patrol:'Патруль',attack:'Перехват',explore:'Авторазведка'};
function row(f) {
  const d=SHIPS[f.kind];
  return '<button class="it" data-a="vessel" data-id="'+f.id+'">'+d.n+' №'+f.id+' · '+f.hp+'/'+d.hp+' · '+(f.fire!=null?'Бой':(f.trade?.delay || (f.trade?'Торговый рейс':status[f.order])))+'</button>';
}
export function dock(G,p,b) {
  let html=sec('Верфь · очередь '+(b.dock?.length||0)+'/5');
  for(const j of b.dock||[]) html+='<p>'+SHIPS[j.kind].n+' · '+secs(j.t/(1+.25*(b.lv-1)))+'</p>';
  for(const [k,d] of Object.entries(SHIPS)) html+=order(G,{t:'ship',p,s:b.s,k},
    '<span>'+d.n+' · '+secs(d.t/(1+.25*(b.lv-1)))+'<br>'+cost(d.cost,G.me)+'<br><small>'+d.hp+' прочности · '+(d.atk?d.atk+' урона · дальность '+d.range:k==='transport'?'30 мест':'Быстрая · без оружия и десанта')+'</small></span>','it');
  return html+'<p class="why">У верфи корабли на якоре восстанавливают 4 прочности в секунду.</p>';
}
export function navy(G,p,v) {
  let html=v.b.filter(b=>b.k==='yard').map(b=>dock(G,p,b)).join('');
  if(!html && !v.q.some(j=>j.b==='yard')) {
    const site=bestSite(G.world,v,p,'yard');
    html=site?order(G,{t:'build',k:'yard',p,s:site.s},'Построить верфь · '+cost(bldCost(G.me,'yard',1),G.me),'btn main'):'Нет свободного берега под верфь';
  }
  return html+sec('Мой флот')+G.st.fleet.filter(f=>f.o===G.pid && !f.cargo).map(row).join('');
}
export function embark(G,a) {
  const n=carriers(G.world,G.st,a).length;
  return n?'<button class="btn main" data-a="sail" data-own="1">Свои транспорты · '+n+' из '+vessels(a)+' нужно</button>':'';
}
export function flotilla(G,ships) {
  const ids=ships.map(f=>f.id);
  let html=ships.map(row).join('')+'<p class="why">'+tt('ПКМ по воде или туману — идти. Shift добавляет корабль к группе.','Коснись воды или тумана, чтобы плыть.')+'</p>';
  html+=order(G,{t:'naval',act:'explore',ids},'Авторазведка','btn main','Искать неизведанные воды и открывать берега')+' ';
  for(const [k,n] of Object.entries({move:'Идти',patrol:'Патруль',...(ships.every(f=>SHIPS[f.kind].atk)?{attack:'Перехват'}:{})}))
    html+='<button class="btn" data-a="naval" data-k="'+k+'">'+n+'</button> ';
  html+=order(G,{t:'naval',act:'hold',ids},'На якорь','btn');
  html+='<p class="why">Обзор — 8 клеток. Авторазведка ищет новые воды, патруль ходит туда и обратно.</p>';
  if(ships.some(f=>f.storm)) html+='<p class="warn">Шторм · скорость −40%, урон 4 каждые 5 с</p>';
  if(ships.every(f=>SHIPS[f.kind].atk)) html+=order(G,{t:'naval',act:'board',ids},ships.every(f=>f.board)?'Отменить абордаж':'Взять на абордаж','btn')+
    '<p class="why">Сблизиться и захватить корабль с прочностью до 40%. Цена захвата — до 12 прочности. Десант взять нельзя.</p>';
  html+=routes(G,ships);
  if(ships.some(f=>f.kind==='transport' && !f.trade)) {
    html+=sec('Десант')+'<p>Брось якорь у берега и выбери отряд для посадки.</p>';
    for(const a of G.st.armies) if(a.o===G.pid && a.to<0 && !a.bt && carriers(G.world,G.st,a).some(f=>ids.includes(f.id)))
      html+='<button class="it" data-a="army" data-id="'+a.id+'">Отряд №'+a.id+' · выбрать</button>';
  }
  return html;
}
