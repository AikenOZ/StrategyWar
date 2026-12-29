import { tt, isPhone } from './device.js';
import { islandPanel } from './voyages.js';
import { districtSize } from '../sim/district.js';
import { miningPlan } from '../sim/mining.js';
import { isHut, campaignInfo, settleTime } from '../sim/campaign.js';
import { catchLabel } from '../sim/fishing.js';
import { frozen, crossingsAt, crossingTime, crossingAttack, bridgeCost, bridgeTime, floodForecast } from '../sim/river.js';
import { createPortrait } from './portrait.js';
import { sendGroup } from './groups.js';
import { recruitment } from './recruit.js';
import { people, forestPanel } from './people.js';
import { workersOf } from '../sim/workers.js';
import * as D from '../sim/data.js';
import { TN, RESN, provName } from '../sim/worldgen.js';
import { LOCAL, TPP, wx, wz } from '../sim/hex.js';
import { bestSite, siteK, busy, used, plots, bldCost, bldTime, mulCost, costK, count, popCap, isCap, settleCost } from '../sim/rules.js';
import { jobsOf, outOf } from '../sim/econ.js';
import { CONVOY, convoyRoute, DEFENCE, hungerIn, TACTICS } from '../sim/siege.js';
import { el, esc, patch } from './dom.js';
import { cost, out, ptag, pct, num, BI, UI_, secs, lackTxt, plural } from './fmt.js';
import { closed } from '../sim/passes.js';
import { tide, climate, cold, coverage, delay } from '../sim/weather.js';
import { bar, bind, hero, order, queueName, sec } from './widgets.js';
import { cellBuild, cellInfo, cellNote } from './cell.js';
import { createAttack, unitIcon } from './attack.js';
import { siegeScreen, homeGuard } from './siege.js';
import { icon } from './icons.js';
import * as rules from '../sim/rules.js';
import * as orders from '../sim/orders.js';

// «Быт» — то, что меняет настроение и порядок: таверна, сады, колодки, храм.
const GROUPS = Object.fromEntries(Object.entries({
  'Еда': ['farm','fish','hunt','mill','bakery','granary'],
  'Ремёсла': ['lumber','quarry','mine','goldmine','forge','storehouse','market'],
  'Быт': ['inn','garden','stocks','temple'],
  'Войско': ['barracks','stable','workshop','yard'],
  'Оборона': ['watchtower','kennel','ballista'],
  'Знания': ['academy','manatower']
}).map(([k,l]) => [k, l.filter(b => D.BLD[b])]));
const STANCE_ICON = { attack:'attack', defend:'defend', hold:'hold', border:'flag', patrol:'scout' };
const STANCE_KEY = { attack:'Z', defend:'X', hold:'C', border:'Сбор', patrol:'Дозор' };
const STANCE_TIP = { attack:'Сам бьёт слабых врагов рядом, мир не нарушает', defend:'Сторожит свои земли, отбивает набеги и возвращается', hold:'Только твои приказы',border:'Собраться у ближайшей опасной границы',patrol:'Обходить приграничные земли по кругу' };
import { dock, navy, flotilla, embark } from './navy.js';

import { scoutsOf, SCOUT, JOBS } from '../sim/scout.js';
import { fare, vessels, colonyCost, colonyPorts } from '../sim/sea.js';

function overseas(G,p) {
  const {world,st,pid,me}=G;
  const underway=st.armies.find(a=>a.o===pid && a.colony && a.to===p);
  if(underway) return '<p>Поселенцы в пути · '+secs(Math.ceil((1-underway.k)*underway.T))+'</p>'+bar(underway.k);
  if(me.era<3) return '<p>Дальний остров · высадка и основание хутора с III эпохи «Железо».</p>';
  const ports=colonyPorts(world,st,pid,p);
  if(!ports.length) return '<p>Для экспедиции нужно мирное поселение на побережье с 8 жителями.</p>';
  const from=ports.find(from=>G.can({t:'colonize',from,p}).ok)??ports[0];
  return '<p>Из поселения «'+esc(provName(world,from))+'» отплывут 4 жителя. Рейс и основание хутора включены.</p>'+
    order(G,{t:'colonize',p,from},'Отправить поселенцев · '+cost(colonyCost(me),me),'btn main');
}
export function stanceRow(G, ids) {
  if (!rules || !orders.stanceOf || !ids.length) return '';
  const cur = new Set(ids.map(id => G.army(id)).filter(Boolean).map(orders.stanceOf));
  return `<div class="stance" role="group" aria-label="Режим войска">${Object.entries(orders.STANCES).map(([v,n]) => order(G,{t:'stance',ids:ids.slice(0,32),v},
    icon(STANCE_ICON[v],{size:18})+'<span>'+n+'</span>','btn'+(cur.size===1 && cur.has(v)?' on':''), STANCE_TIP[v]+' · '+STANCE_KEY[v])).join('')}</div>`;
}
const TILE = ['#294454','#386079','#cdb68d','#89ab65','#caba66','#518364','#a59473','#877f78','#758873','#d5a976','#d1d8da'];
const LANDMARKS = { ruin:'Руины', shrine:'Святыня', tribe:'Племя', lair:'Логово' };
const hex = Array.from({length:6}, (_, i) => { const a = i * Math.PI / 3; return 13*Math.sin(a) + ',' + 13*Math.cos(a); }).join(' ');

function scheme(w, v, p, selected) {
  return `<svg class="scheme" viewBox="-82 -73 164 146" aria-label="Участки провинции">${LOCAL.map(([q,r],s) => {
    const a = p*TPP + s, b = v.b.find(x => x.s === s), j = v.q.find(x => x.s === s);
    const name = b ? D.BLD[b.k].n : j ? queueName(j) : s === 0 ? 'Центр' : TN[w.t[a]];
    const sign = !s ? '♜' : b ? BI[b.k] : j ? '⌛' : w.river[a] ? '≈' : ['','Fe','Au','К','♞','Р','О','✦'][w.res[a]];
    return `<g transform="translate(${wx(q,r)*13} ${wz(r)*13})"><title>${esc(name)} ${RESN[w.res[a]]}</title>
    <polygon points="${hex}" fill="${w.river[a] ? TILE[1] : TILE[w.t[a]]}" data-a="tile" data-s="${s}"/>
    ${b ? '<circle r="9" class="b"/>' : ''}${j ? '<circle r="10" class="q"/>' : ''}
    <text class="${b || !s ? '' : 'res'}">${sign}</text>${s === selected ? `<polygon class="sel" points="${hex}"/>` : ''}</g>`;
  }).join('')}</svg>`;
}

import { heroOf, heroesOf, heroLine } from '../sim/heroes.js';
/** Полководец отряда: кто ведёт или кого поставить. */
function heroRow(G, a) {
  const h = heroOf(G.st, a); if (h) return '<div class="row gold">★ ' + esc(h.name) + ', уровень ' + h.lv + ' · ' + heroLine(h) + '</div>';
  if (a.o !== G.pid || a.bt) return '';
  const free = heroesOf(G.st, G.pid).filter(x => !x.army && x.held < 0 && x.hurt <= G.st.time);
  return '<div class="row">' + (free.map(x => order(G, { t: 'hero', act: 'assign', id: x.id, a: a.id }, '★ Поставить: ' + esc(x.name))).join('') || '<button class="btn sm ghost" data-a="sheet" data-s="court">★ Найти полководца</button>') + '</div>';
}
export function createPanel(G) {
  const box = el('aside#panel.plate', { hidden:true }), head = el('div.ph'), body = el('div.pb.scroll');
  const atk = createAttack(G);
  box.append(head,atk.root,body); G.root.append(box);
  let portrait, full = -1;
  let tab = 'town', group = 'Еда', prev = -1, demolAsk = -1; const ui = { more: false, muster: 0, swap: -1, reloc: -1, ask: '' };
  function open() {
    G.sheet = ''; box.hidden = false; ui.more = false;
    if (prev !== G.sel.p || G.sel.army != null || G.sel.s>=0) {
      G.view.worker = null; prev = G.sel.p; tab = 'town'; group = 'Еда'; body.scrollTop = 0;
    }
  }
  function close() {
    G.view.group=[]; G.view.worker = null; box.hidden = true; Object.assign(G.sel, { p:-1, s:-1, army:null, target:null, resource:null, scout:null, fleet:null, goal:null }); prev = -1;
    G.view.bridgeKey = G.view.path = G.view.buildGhost = null; atk.reset(); G.setMode(null);
  }
  function selectWorker(p,id) {
    if (G.st.prov[p]?.o!==G.pid) return;
    G.select({p}); tab='people'; G.view.worker={p,id}; body.scrollTop=0;
  }
  /** Окно стоящего здания: что даёт, рабочие и четыре действия. */
  function build(p,v) {
    const pl = G.me, s = G.sel.s, b = v.b.find(x => x.s === s);
    if (!b) return '';
    const k = b.k, B = D.BLD[k], jobs = jobsOf(k,b.lv), up = {t:'upg',p,s};
    const gain = b.st || out(outOf(G.world,G.st,p,k,b.s,b.lv,b.w)) || B.site;
    return `<div class="bcardx">${k==='fish'?'<p class="gold">'+catchLabel(G.world,G.st,p*TPP+b.s)+'</p>':''}<p class="gain">${esc(gain)}</p>
      ${jobs ? `<p>${icon('pop',{size:16})} Работники ${b.w} из ${jobs} <button class="btn sm ghost" data-a="staff" data-s="${s}">Назначить</button></p>` : ''}
      ${b.move > 0 ? '<p class="gold">Переезд: ещё '+secs(b.move)+'</p>' : ''}
      <div class="acts4">
      ${b.lv < 3 ? order(G,up,icon('up',{size:18})+'<span>Улучшить</span><small>'+cost(bldCost(pl,k,b.lv+1),pl)+'</small>','btn') : '<span class="btn" aria-disabled="true">Высший уровень</span>'}
      <button class="btn" data-a="reloc" aria-pressed="${ui.reloc===s}">${icon('relocate',{size:18})}<span>Перенести</span></button>
      <button class="btn" data-a="swap" aria-pressed="${ui.swap===s}">${icon('rebuild',{size:18})}<span>Заменить</span></button>
      ${demolAsk===s ? '<button class="btn danger" data-a="demolok" data-s="'+s+'">'+icon('demolish',{size:18})+'<span>Точно снести?</span><small>вернём 40%</small></button>' : '<button class="btn" data-a="demol" data-s="'+s+'">'+icon('demolish',{size:18})+'<span>Снести</span></button>'}
      </div>${G.can(up).err && b.lv<3 ? '<p class="why lack">'+esc(G.can(up).err)+'</p>' : ''}
      ${ui.reloc===s ? '<p class="why">'+tt('Щёлкни','Выбери')+' новый участок на схеме.</p>'+scheme(G.world,v,p,-1) : ''}${ui.swap===s ? swapList(p,v,b) : ''}
      <div class="row">${order(G,{t:'off',p,s,v:!b.off},b.off?'Запустить':'Остановить работу','btn sm ghost')}</div></div>
      ${k==='lumber' ? forestPanel(G,p,b) : ''}${B.train ? recruitment(G,p,v,b) : ''}`;
  }
  function swapList(p,v,b) {
    return sec('Чем заменить') + '<div class="list">' + Object.keys(D.BLD).filter(k => k !== b.k && (D.BLD[k].era||1) <= G.me.era+1).map(k => {
      const cmd = { t:'rebuild',p,s:b.s,k }, err = G.can(cmd).err;
      return order(G,cmd,`<i class="ico">${BI[k]}</i><div class="g"><b>${D.BLD[k].n}</b><span class="${err?'lack':''}">${esc(err || D.BLD[k].site)}</span></div>`,'it');
    }).join('') + '</div>';
  }
  function banks(p) {
    const st = G.st, w = G.world, forecast = floodForecast(st);
    const weather = forecast ? '<p class="why">'+(forecast.active ? 'Спад воды' : 'Паводок')+' через '+secs(forecast.seconds)+'</p>' : '';
    return weather + crossingsAt(w,p).map(e => {
      const to = e.a === p ? e.b : e.a, b = st.bridges?.[e.key];
      const act = !b ? 'build' : b.status === 'ready' ? 'burn' : b.status === 'ruined' ? 'repair' : '';
      const label = {build:'Построить мост',burn:'Подорвать мост',repair:'Восстановить мост'}[act];
      const effect = Math.round(100*(1-crossingAttack(w,st,to,p)));
      const time = Math.round(100*(crossingTime(w,st,to,p)-1));
      const flow = e.flow * (p===e.a ? 1 : -1);
      return `<section data-cross="${e.key}">${sec('К '+esc(provName(w,to)))}
        <p>${e.ford?'Брод':'Переправа'} · ${['','слабое','среднее','сильное'][e.strength]} течение ${flow>0?'вправо':'влево'}</p>
        ${frozen(w,st,p,to)?'<p>Ледовая переправа · без понтонов 10% риска потерять 15% отряда</p>':''}<p class="why">Враг без понтонов идёт на ${time}% дольше. Атака на этот берег −${effect}%.</p>
        ${b?.status==='ruined' && b.t ? '<p>Обломки · '+secs(b.t)+'</p>' : ''}
        ${act ? order(G,{t:'bridge',p,to,act},label+'<small>'+cost(bridgeCost(e,act),G.me)+(act==='burn'?' · сразу':' · '+secs(bridgeTime(e,act)))+'</small>','btn') :
          (b.status==='building'?'Строительство':'Ремонт')+' · '+secs(b.t)+bar(1-b.t/b.T)}
        <button class="btn sm ghost" data-a="visit" data-p="${to}">Другой берег</button></section>`;
    }).join('') + '<p class="why">Мост ускоряет обе стороны. Для подрыва оставь гарнизон или останови войско на берегу. Обломки мешают переправе 30 секунд.</p>';
  }
  function warmth(p, v) {
    const pl = G.me, c = climate(G.world,G.st,p);
    if (!c) return '';
    const toggle = (key, label) => order(G,{t:'warmth',key,v:!pl[key]},label);
    const heat = cold(c) * .012 * v.pop, k = pl.heat ?? 1;
    return `<div class="why">${heat ? 'Отопление · '+(heat*k).toFixed(2)+' дерева/с · '+Math.round(k*100)+'% потребности' : 'Отопление не требуется'}
      <br>Тёплая одежда в державе · ${pl.coats || 0} комплектов · ${Math.round(coverage(pl)*100)}%
      <br>Нехватка тепла снижает настроение. Одежда бережёт снабжение и ускоряет походы. Осенью и в холода шьём до 5 комплектов каждые 20 с за 1 еды и 1 золота каждый. В запасе оставляем 60 еды и 50 золота.</div>
      <div class="acts2">${toggle('saveWood',pl.saveWood?'Топить полностью':'Экономить 50% дров')}${toggle('stopSewing',pl.stopSewing?'Включить пошив':'Остановить пошив')}</div>`;
  }
  function town(p, v) {
    const pl = G.me, next = D.SETTLE[v.lv+1], wall = D.WALL[v.wall+1];
    const imp = (t,x) => x ? order(G,{t,p},x.n + '<small>' + cost(mulCost(x.cost,costK(pl)),pl) + '</small>', 'btn') : '';
    // Главное сверху: как вырасти. Шалаш растёт сам, когда выполнены условия.
    const info = isHut(G.st,p) && campaignInfo(G.st,pl), rising = v.q.find(j=>j.k==='lv');
    const grow = info ? `<div class="cell-no grow"><b>Шалаш → Хутор</b><span>Нужно: ${esc(info.goal)}. Сейчас жителей ${Math.floor(v.pop)}.</span>${bar(info.progress)}</div>`
      : rising ? '<div class="cell-no grow"><b>Поднимаем поселение</b><span>'+D.SETTLE[rising.lv].n+' · '+secs(rising.t)+'</span>'+bar(1-rising.t/rising.T)+'</div>'
      : next ? hero(G,{t:'lvup',p},icon('up',{size:26}),(isCap(G.st,p)?'Расширить столицу: ':'Поднять: ')+next.n.toLowerCase(),'Участков '+next.plots+', домов на '+next.cap+' жителей',cost(mulCost(next.cost,costK(pl)),pl)+' · '+secs(next.t)) : '';
    return `${grow}${moodBlock(p,v)}${warmth(p,v)}${sec('Развитие')}<div class="acts2">${imp('wall',wall)}
      ${!v.road ? order(G,{t:'road',p},'Проложить дорогу<small>'+ cost(D.ROAD.cost,pl)+'</small>','btn','Между двумя провинциями с дорогами войска идут в 1,6 раза быстрее') : ''}
      ${order(G,{t:'auto',p,v:!v.auto},v.auto ? 'Отключить стройку' : 'Автостройка', 'btn'+(v.auto?' on':''))}</div>
      ${v.wall?sec('Укрепления по всей стене')+['moat','stakes'].map(k=>{
        const lv=v.forts?.[k]||0;
        return '<p>'+BI[k]+' '+D.BLD[k].n+' · '+lv+'/3</p>'+ (lv<3?order(G,{t:'fort',p,k},(lv?'Улучшить':'Построить')+' · '+cost(bldCost(pl,k,lv+1),pl),'btn',D.BLD[k].site):'');
      }).join(''):''}
      ${v.wall || v.road ? '<div class="row raze">'+(v.wall?confirmBtn('razewall',{t:'razewall',p},'Разобрать стены'):'')+(v.road?confirmBtn('razeroad',{t:'razeroad',p},'Убрать дорогу'):'')+'</div>' : ''}
      ${sec('Приоритет работ')}<div class="row">${Object.entries(D.ROLES).map(([role,n]) => order(G,{t:'role',p,role},n,'btn sm'+(v.role===role?' on':''))).join('')}</div>
      ${sec('Постройки')}<div class="list">${v.b.map(b=>`<button class="it" data-a="tile" data-s="${b.s}"><span class="g"><b>${D.BLD[b.k].n} · ${b.lv}</b>${b.st ? '<span>'+esc(b.st)+'</span>' : ''}</span>${b.w}/${jobsOf(b.k,b.lv)}</button>`).join('') || '<span class="why">Здесь пока нет построек.</span>'}</div>
      ${G.st.players.filter(x => G.mate(x.id) && x.id !== G.pid).map(x => order(G,{t:'giveProv',p,to:x.id},'Передать землю · '+esc(x.name))).join('')}`;
  }
  function troops(p,v) {
    return homeGuard(G,p,v,ui) + sec('Армии') + (G.st.armies.filter(a=>a.o===G.pid && a.p===p).map(a => `<button class="it" data-a="army" data-id="${a.id}"><i class="ico">${unitIcon(a.u)}</i><span class="g"><b>${plural(Math.round(count(a.u)),'боец','бойца','бойцов')}</b><span>${orders.stanceOf ? orders.STANCES[orders.stanceOf(a)] : ''}</span></span>Выбрать</button>`).join('') || '<span class="why">Здесь только гарнизон: '+plural(Math.round(v.gar),'боец','бойца','бойцов')+'</span>') +
    order(G,{t:'frontier',on:!G.me.frontier},'Свободные войска и новобранцы к границе · '+(G.me.frontier?'вкл':'выкл'),'btn'+(G.me.frontier?' on':'')) +
    mercs(p,v) + recruitment(G,p,v);
  }
  /** Опасное действие: первый щелчок спрашивает в самой кнопке, второй выполняет. */
  function confirmBtn(key,cmd,label) {
    const err = G.can(cmd).err;
    if (ui.ask === key) return order(G,cmd,label+' · точно?','btn sm danger') + '<button class="btn sm ghost" data-a="askno">Отмена</button>';
    return '<button class="btn sm'+(err?' blocked':'')+'" data-a="ask" data-k="'+key+'" title="'+esc(err)+'">'+label+'</button>' + (err ? '<span class="why">'+esc(err)+'</span>' : '');
  }
  function mercs(p,v) {
    if (!D.MERCS || !rules.mercCost) return '';
    if (!isCap(G.st,p) && !v.b.some(b=>b.k==='barracks')) return '';
    const pl = G.me, left = Math.max(0,(pl.cd?.merc||0)-G.st.time);
    return sec('Наёмники') + '<p class="why">Приходят сразу, жители не нужны. Цена растёт с каждым наймом.'+(left?' Следующие через '+secs(left)+'.':'')+'</p><div class="list">' +
      Object.entries(D.MERCS).map(([k,M]) => { const c = rules.mercCost(G.st,G.pid,k), u = Object.entries(M.u).map(([x,n])=>n+' '+D.UNIT[x].n.toLowerCase()).join(', ');
        return order(G,{t:'merc',p,k},`<i class="ico">${unitIcon(M.u)}</i><div class="g"><b>${esc(M.n)}</b><span>${esc(M.d)}</span><small>${u} · ${cost(c,pl)}</small></div>`,'it'); }).join('') + '</div>';
  }
  function moodBlock(p,v) {
    let html = '';
    if (rules.fear) {
      const f = rules.fear(v), k = rules.fearK ? rules.fearK(v) : 1, pc = Math.round((k-1)*100);
      html += sec('Любовь и страх') + `<div class="fear" style="--f:${(f+5)/10}"><div class="fear-bar" role="meter" aria-valuemin="-5" aria-valuemax="5" aria-valuenow="${f}" aria-label="Любовь или страх"><i></i></div>
        <div class="fear-l"><span>${icon('b-garden',{size:16})} Любовь</span><b>${f<0?'любят, '+(-f):f>0?'боятся, '+f:'равновесие'}</b><span>Страх ${icon('b-stocks',{size:16})}</span></div>
        <p class="why">Сады поднимают настроение, но работают медленнее. Колодки ускоряют работу и гасят бунты, но злят людей. Выработка ${pc>=0?'+':''}${pc}%.</p></div>`;
    }
    if (rules.feastCost) {
      const c = rules.feastCost(G.st,p);
      html += v.feast > 0 ? `<div class="recipe">${icon('feast',{size:18})} Пир идёт: ещё ${secs(v.feast)}. Настроение и рост выше.</div>`
        : order(G,{t:'feast',p},`<i class="ico">${icon('feast',{size:18})}</i><div class="g"><b>Устроить пир</b><span>Настроение +${D.FEAST?.mood??15} и быстрый рост на ${secs(D.FEAST?.t??90)}</span><small>${cost(c,G.me)}</small></div>`,'it');
    }
    return html;
  }
  function battle(p, v) {
    const b = G.st.battles.find(x => x.p === p);
    if (!b) return '';
    if (b.phase === 'siege' || b.phase === 'keep') return siegeScreen(G,p,v,b);
    const siege = false;
    let html = `<div class="combat"><b>${siege ? TACTICS[b.tactic || 'normal'].n : 'Сражение'} · ${secs(b.t)}</b><p>Атака ${b.na || 0} · Оборона ${b.nd || 0}</p>`;
    if (siege) {
      html += `Стена ${Math.ceil(v.whp)}/${D.WALL[v.wall].hp} ${bar(v.whp/D.WALL[v.wall].hp)}<p>${b.stores ? 'До голода · '+secs(hungerIn(b)) : 'Гарнизон голодает'}</p>`;
      if (b.convoy) html += '<p class="gold">Обоз в пути · '+secs(b.convoy.eta)+'</p>';
      else if (G.isAlly(v.o)) {
        const route = convoyRoute(G.world,G.st,G.pid,p), cmd = { t:'convoy', p };
        const hint = G.can(cmd).err || (provName(G.world,route.from)+' · в пути '+secs(route.eta));
        html += order(G,cmd,`<div class="g"><b>Обоз · ${cost(CONVOY.cost,G.me)}</b><span>${esc(hint)}</span></div>`,'it')
          + '<p class="why">До 60 припасов. Через блокаду пройдёт половина при наличии Повозок и дорог. Если базу атакуют или путь закроется, груз пропадёт.</p>';
      }
      const opts = b.aid === G.pid ? TACTICS : v.o === G.pid ? DEFENCE : {};
      for (const [k,d] of Object.entries(opts)) {
        const cd = Math.ceil((b.cd?.[k]||0)-G.st.time);
        html += order(G,{t:'siege',p,k},`<div class="g"><b>${d.n} ${cd>0 ? secs(cd) : d.cost?cost(d.cost,G.me):''}</b><span>${d.d}</span></div>`,'it'+(b.tactic===k?' sel':''));
      }
    }
    return html + '</div>';
  }
  function armyGroup() {
    const units=G.view.group.map(G.army).filter(a=>a?.o===G.pid);
    const total=u=>Math.round(units.reduce((n,a)=>n+a.u[u],0));
    return sec('Состав группы')+D.UK.filter(total).map(u=>'<div class="row">'+UI_[u]+' '+D.UNIT[u].n+'<span class="sp"></span>'+total(u)+'</div>').join('')+
      `${sec('Общий приказ')}<div class="row"><button class="btn sm main" data-a="march">Указать цель</button>
      <button class="btn sm" data-a="halt">Стоп</button></div>${stanceRow(G,units.map(a=>a.id))}
      <p class="why">${tt('ПКМ — идти. Shift и щелчок меняют состав. Shift + цифра запоминает группу, Alt + цифра возвращает её.','Коснись земли, чтобы идти. Долгое касание отряда меняет состав группы.')}</p>
      ${sec('Выбрать отряд')}${units.map(a=>`<button class="it" data-a="army" data-id="${a.id}"><i class="ico">${unitIcon(a.u)}</i>${esc(provName(G.world,a.p))}<span class="sp"></span>${Math.round(count(a.u))} бойцов</button>`).join('')}`;
  }
  function army(a) {
    const p = a.p;
    if (a.sea) return `<div class="summary">${a.colony?'Поселенцы в море':'В море · кораблей '+a.ships}<p>${a.to===a.p?'Возвращение':'Высадка'} · ${esc(provName(G.world,a.to))} · ${secs(Math.ceil((1-a.k)*a.T))}</p>${bar(a.k)}${Math.round(count(a.u))} ${a.colony?'жителя':'бойцов'}</div>`;
    return battle(p,G.st.prov[p]) + `<div class="kv"><dt>Дух</dt><dd>${pct(a.mor)}</dd><dt>Снабжение</dt><dd>${pct(a.sup)}</dd><dt>Опыт</dt><dd>${num(a.xp)}</dd></div>
      ${heroRow(G,a)}
      ${sec('Состав')}${D.UK.filter(u=>a.u[u]>=.5).map(u=>`<div class="row">${UI_[u]} ${D.UNIT[u].n} <span class="sp"></span>${Math.round(a.u[u])}</div>`).join('')}
      ${a.o===G.pid ? `${G.st.prov[p].camp?.o===a.o ? '<p>Зимний лагерь · '+secs(G.st.prov[p].camp.until-G.st.time)+' · восстановление снабжения и духа</p>' : climate(G.world,G.st,p)?.temp<8 ? order(G,{t:'camp',a:a.id},'Зимний лагерь · 20 дерева','btn','Три минуты восстанавливает снабжение и дух стоящих здесь отрядов') : ''}${sec('Режим')}${stanceRow(G,[a.id])}${sec('Приказы')}<p class="why">${tt('Правая кнопка — идти или напасть. Shift — добавить точку пути.','Коснись земли на карте, чтобы идти или напасть.')} Из боя отступай в соседнюю безопасную землю.</p>
      <div class="row"><button class="btn sm main" data-a="march">Указать цель</button>${order(G,{t:'stop',a:a.id},'Стоп')}
      ${order(G,{t:'split',a:a.id},'Разделить')}
      ${G.world.ports[p].length && !a.bt && a.to<0 ? `${embark(G,a)}<button class="btn" data-a="sail">Нанять корабли (${vessels(a)}) · ${cost(fare(a),G.me)}</button>` : ''}
      ${G.st.armies.filter(x=>x.id!==a.id && x.o===a.o && x.p===p).map(x=>order(G,{t:'merge',a:a.id,b:x.id},'Объединить с '+Math.round(count(x.u)))).join('')}
      ${G.st.players.filter(x=>x.id!==G.pid && G.mate(x.id)).map(x=>order(G,{t:'giveArmy',a:a.id,to:x.id},'Передать · '+esc(x.name))).join('')}</div>` : ''}
      <button class="btn sm ghost" data-a="visit" data-p="${p}">К провинции</button>`;
  }
  function render() {
    if (box.hidden) return;
    const a = G.army(G.sel.army), p = a?.p ?? G.sel.p, v = G.st.prov[p];
    if (!a || full !== a.id) full = -1;
    // На телефоне свой отряд занимает угол, а не полэкрана: карта нужна, чтобы указать цель.
    const mini = isPhone() && a?.o === G.pid && !a.bt && !a.sea && full !== a.id; box.classList.toggle('mini', mini);
    if (mini) {
      atk.reset(); G.view.worker = null; const g = G.view.group.map(G.army).filter(x => x?.o === G.pid), all = g.length > 1 ? g : [a], h = all.length < 2 && heroOf(G.st, a);
      patch(head,`<button class="ib x" data-a="close" aria-label="Закрыть">${icon('close',{size:16})}</button><h2>${all.length > 1 ? 'Отряды · ' + all.length : 'Войско'} · ${Math.round(all.reduce((n,x) => n + count(x.u), 0))}</h2><div class="why">${all.length > 1 ? 'Коснись цели на карте' : 'Дух ' + pct(a.mor) + ' · припасы ' + pct(a.sup)}${h ? '<br><span class="gold">★ ' + esc(h.name) + '</span>' : ''}</div>`);
      return patch(body, stanceRow(G, all.map(x => x.id)) + `<div class="row">${all.length > 1 ? '<button class="btn sm" data-a="halt">Стоп</button>' : order(G,{t:'stop',a:a.id},'Стоп')}<button class="btn sm" data-a="full">Подробнее</button></div>`);
    }
    if(G.sel.fleet || G.sel.scout!=null) {
      atk.reset(); G.view.worker=null;
      const title=n=>patch(head,'<button class="ib x" data-a="close" aria-label="Закрыть">×</button><h2>'+n+'</h2>');
      if(G.sel.fleet) {
        const ships=G.st.fleet.filter(f=>f.o===G.pid && !f.cargo && G.sel.fleet.includes(f.id));
        if(!ships.length) return close();
        G.sel.fleet=ships.map(f=>f.id);
        title('Флот · '+ships.length);
        return patch(body,flotilla(G,ships));
      }
      const x=scoutsOf(G.st,G.pid).find(x=>x.id===G.sel.scout);
      if(!x) return close();
      const dest=x.path.at(-1)??(x.to>=0?x.to:x.p);
      G.sel.p=x.p; G.sel.goal=x.goal==null?null:dest*TPP+x.goal;
      title('Разведчик №'+x.id);
      return patch(body,'<p>'+JOBS[x.job]+(x.goal!=null?' · клетка '+(x.goal+1):'')+'</p><p>'+tt('ПКМ по клетке','Касание клетки')+' отправит разведчика. По прибытии он останется на месте.</p><button class="btn main" data-a="guide">Указать клетку</button> '+order(G,{t:'scout',act:'explore',id:x.id},'Авторазведка')+' '+order(G,{t:'scout',act:'recall',id:x.id},'Домой'));
    }
    if (!v || !G.world.land[p]) return close();
    const seen = v.seen & (1<<G.team()), vis = v.vis & (1<<G.team()), own = v.o === G.pid;
    if (a && !vis && a.o !== G.pid) return close();
    const bsel = own && !a && G.sel.s > 0 ? v.b.find(x => x.s === G.sel.s) : null;
    if (bsel) { atk.reset(); G.view.worker = null;
      patch(head,`<button class="ib x" data-a="close" aria-label="Закрыть">${icon('close',{size:16})}</button><h2>${BI[bsel.k]} ${esc(D.BLD[bsel.k].n)}</h2><div class="why">${esc(provName(G.world,p))} · уровень ${bsel.lv} <button class="btn sm ghost" data-a="toland">К земле</button></div>`);
      return patch(body, (bsel.k==='yard'?dock(G,p,bsel):'')+build(p,v)); }
    // Своя клетка без здания: что это и что сюда поставить. Центр открывает всю землю.
    const plot = own && !a && G.sel.s > 0;
    if (plot) { atk.reset(); G.view.worker = null; const c = cellInfo(G.world,p,G.sel.s);
      patch(head,`<button class="ib x" data-a="close" aria-label="Закрыть">${icon('close',{size:16})}</button><h2>${esc(c.name)}</h2><div class="why">${esc(provName(G.world,p))} · участков занято ${used(v)} из ${plots(G.st,p)}</div><button class="btn sm wide" data-a="toland">Вся земля «${esc(provName(G.world,p))}» →</button>`);
      return patch(body, cellBuild(G,p,G.sel.s,ui.more)); }
    const region = seen && climate(G.world, G.st, p);
    const title = G.view.group.length>1 ? 'Отряды · '+G.view.group.length : a ? (a.colony?'Поселенцы · ':'Войско · ')+ Math.round(count(a.u)) : provName(G.world,p);
    patch(head,`<button class="ib x" data-a="close" aria-label="Закрыть">${icon('close',{size:16})}</button><h2>${esc(title)}</h2>
      <div class="why">${a ? ptag(G.st,a.o) : !seen ? 'Неизведанная земля' : (isCap(G.st,p)?'Столица · ':'')+(isHut(G.st,p) ? 'Шалаш' : LANDMARKS[v.kind] || D.SETTLE[v.lv].n)+(v.lv && v.o===G.pid?' · Зона до '+districtSize(G.st,p)+' кл.':'')+' · '+ptag(G.st,v.o)}</div>
      ${region ? `<div class="why">${region.freeze?'Ледниковый период · ':''}${region.zone} · ${region.name} · ${region.temp} °C · ${region.weather}
      ${G.world.coast[p]?'<br>'+(tide(G.st).low?'Отлив · открыты отмели':'Прилив')+' · '+secs(tide(G.st).seconds):''}
      ${G.world.nb[p].some(q=>closed(G.st,p,q))?'<br>Лавина · часть проходов закрыта':''}
      ${v.signal>G.st.time && own?'<br>Горит сигнальный костёр':''}
      ${v.watch>G.st.time && own?'<br>Усилен дозор':''}<br>Время перехода для своих войск по бездорожью +${Math.round(100*(delay(region,G.me,false)-1))}% · по дороге +${Math.round(100*(delay(region,G.me,true)-1))}%</div>` : ''}
      ${own && !a ? `<div class="town-stats"><span>${icon('pop',{size:16})} ${num(v.pop)} из ${popCap(G.st,p)}</span><span>${icon('mood',{size:16})} ${num(v.mood)}%</span><span>${icon('defend',{size:16})} ${Math.round(v.gar)}</span><button class="btn sm main" data-a="buildbar">${icon('build',{size:16})} Строить · B</button></div>
      <div class="tabrow">${Object.entries({town:'Город',people:'Люди',army:'Войска',...(G.world.ports[p].length?{fleet:'Флот'}:{}),...(crossingsAt(G.world,p).length ? {river:'Река'} : {})}).map(([k,n])=>`<button class="${tab===k?'on':''}" data-a="tab" data-k="${k}">${n}</button>`).join('')}</div>` : ''}`);
    if (tab!=='people' || !own || a) G.view.worker=null;
    else if (G.view.worker?.p!==p || G.view.worker.id>=Math.floor(v.pop*.85)) G.view.worker={p,id:0};
    if (a) { atk.reset(); return patch(body,G.view.group.length>1 ? armyGroup() : army(a)); }
    const target = G.army(G.sel.target);
    if (orders.visibleEnemy(G.st,G.pid,target)) {
      atk.reset();
      const units=G.st.armies.filter(x=>x.o===G.pid && !x.bt && !x.sea);
      const cmd=ids=>({t:'chase',target:target.id,ids});
      const ready=units.filter(x=>G.can(cmd([x.id])).ok).slice(0,32);
      patch(head,`<button class="ib x" data-a="close">×</button><h2>Перехват · отряд №${target.id}</h2>${target.o<0?'Дикари':ptag(G.st,target.o)} · ${Math.round(count(target.u))} бойцов`);
      return patch(body,`<p>Преследовать, пока виден. Если скроется — идти до последней известной позиции.</p>`+
        (ready.length ? order(G,cmd(ready.map(x=>x.id)),'Отправить все доступные · '+Math.round(ready.reduce((n,x)=>n+count(x.u),0)),'btn main big')+
          sec('Или выбрать один отряд')+ready.map(x=>order(G,cmd([x.id]),unitIcon(x.u)+' '+esc(provName(G.world,x.p))+' · '+Math.round(count(x.u))+' →','it')).join('') :
          '<p>Нет свободных отрядов с путём по суше.</p>')+
        '<button class="btn" data-a="visit" data-p="'+p+'">К земле</button>');
    }
    if (own) atk.reset(); else atk.render(p);
    let html = vis ? battle(p,v) : '';
    if(seen && G.world.isle?.[p]) html+=islandPanel(G,p,v);
    if (own) {
      if (v.q.length) html += `<button class="it qline" data-a="buildbar">${icon('time',{size:16})} Строится: ${esc(queueName(v.q[0]))} · ${secs(v.q[0].t)}${v.q.length>1?' · ещё '+(v.q.length-1):''}</button>`;
      if (v.wall) html += `<div class="why">${D.WALL[v.wall].n} · ${Math.ceil(v.whp)} / ${D.WALL[v.wall].hp}</div>`;
      html += tab === 'fleet' ? navy(G,p,v) : tab === 'people' ? people(G,p,v) : tab === 'river' ? banks(p) : tab === 'town' ? town(p,v) : troops(p,v);
    } else if (seen) {
      if (vis && !G.view.target) html += `<p>Гарнизон · ${Math.round(v.gar)}${v.wall ? '<br>'+D.WALL[v.wall].n : ''}</p>`;
      if (v.o < 0) {
        if (v.claim) html += v.claim.mine?.t>0 ? 'Горные работы · '+secs(v.claim.mine.t)+'<br>Добыча '+cost(v.claim.mine.yieldOre)+'<br>До основания хутора '+secs(v.claim.t+v.claim.mine.t) : 'Поселенцы прибудут через '+secs(v.claim.t);
        else if (v.kind==='tribe') html += order(G,{t:'convert',p},'Обратить племя без боя · '+cost({faith:Math.ceil(30+v.gar*5+G.me.provs*2)},G.me),'btn','Вера вместо войны: племя станет твоей землёй');
        else if (v.gar<1) {
          const mine=miningPlan(G.world,v,p);
          if(mine) html+='<p>Горные работы · '+secs(mine.t)+'</p>Добыча '+cost(mine.yieldOre)+'<p>Затем хутор и '+D.BLD[mine.k].n.toLowerCase()+'</p>';
          if(G.world.isle[p] && !G.world.nb[p].some(q=>G.st.prov[q].o===G.pid) && !G.st.armies.some(a=>a.o===G.pid && a.landed===p && a.p===p && a.to<0)) html+=overseas(G,p);
          else html=hero(G,{t:'settle',p},icon('build',{size:26}),mine?'Начать горные работы':'Основать хутор','Земля станет твоей через '+secs(settleTime(G.st)+(mine?.t||0))+'. Участков '+D.SETTLE[1].plots+', домов на '+D.SETTLE[1].cap+' жителей',cost(settleCost(G.me),G.me))+html;
        }
              } else html += '<button class="btn" data-a="sheet" data-s="dip">Переговоры</button>';
      if (G.sel.s >= 0) html += cellNote(G,p,G.sel.s);
    } else html += '<p>Земля ещё не исследована.</p>';
    if(!own && !(seen && G.world.isle[p])) {
      const scouts=scoutsOf(G.st,G.pid);
      const actions=scouts.length ? scouts.map(x=>order(G,{t:'scout',act:'go',id:x.id,p},
        x.job==='go' && (x.path.at(-1)??x.to)===p ? 'Разведчик №'+x.id+' уже в пути' : 'Послать разведчика №'+x.id+' сюда','btn')).join('') :
        order(G,{t:'scout',act:'dispatch',p},'Нанять и разведать · '+cost(SCOUT.cost,G.me),'btn main');
      html = actions+html;
    }
    html += `<div class="row extras"><button class="btn sm ghost" data-a="visit" data-p="${p}">Приблизить</button>
    ${G.st.players.some(x=>x.id!==G.pid && G.isAlly(x.id)) ? ['help','need','go'].map((k,i)=>order(G,{t:'ping',p,k},['Подмога','Припасы','Сюда'][i])).join('') : ''}</div>`;
    patch(body,html);
    const face = body.querySelector('[data-portrait]');
    if (face) (portrait ??= createPortrait()).show(face);
  }
  bind(G,box,(a,d,e) => {
    if (a === 'close') return close();
    if (a === 'tab') { tab=d.k; body.scrollTop=0; }
    if (a === 'staff') {
      const rows = workersOf(G.st,G.sel.p);
      selectWorker(G.sel.p, (rows.find(x=>x.s===+d.s)||rows.find(x=>!x.k))?.id??0);
    }
    if (a === 'person') selectWorker(G.sel.p,+d.id);
    if (a === 'locate' && G.view.worker) {
      const {p,id} = G.view.worker;
      const pos=G.R.workerPos?.(p,id);
      if(pos) G.R.cam.set({x:pos.x,z:pos.z,d:5});
      else {
        G.focus(p,12);
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          if (G.view.worker?.id!==id || G.view.worker.p!==p) return;
          const target=G.R.workerPos?.(p,id);
          if (target) G.R.cam.set({x:target.x,z:target.z,d:5});
        }));
      }
    }
    if (a === 'full') { full = G.sel.army; body.scrollTop = 0; }
    if (a === 'group') group=d.k;
    if (a === 'tile' && ui.reloc >= 0 && G.sel.s === ui.reloc) { if (G.send({t:'relocate',p:G.sel.p,s:ui.reloc,to:+d.s})) ui.reloc = -1; G.dirty(); return; }
    if (a === 'tile') { body.scrollTop=0; G.sel.s=+d.s; ui.swap = ui.reloc = -1; }
    if (a === 'cellmore') ui.more = !ui.more;
    if (a === 'toland') { G.sel.s = -1; body.scrollTop = 0; ui.swap = ui.reloc = -1; }
    if (a === 'buildbar') G.build.open(true);
    if (a === 'swap') { ui.swap = ui.swap === G.sel.s ? -1 : G.sel.s; ui.reloc = -1; }
    if (a === 'reloc') { ui.reloc = ui.reloc === G.sel.s ? -1 : G.sel.s; ui.swap = -1; }
    if (a === 'plan') G.sel.s=G.sel.s<0?0:-1;
    if (a === 'army' && e.shiftKey) return G.input.toggleArmy(+d.id);
    if (a === 'army') G.select({army:+d.id,p:G.army(+d.id)?.p??G.sel.p});
    if (a==='halt') sendGroup(G,G.view.group,'stop');
    if (a === 'march') G.setMode({ march:G.sel.army });
    if(a==='vessel') {
      const f=G.st.fleet.find(x=>x.id===+d.id);
      if(f) {
        G.select({fleet:e.shiftKey?[...new Set([...(G.sel.fleet||[]),f.id])]:[f.id]});
        G.R.cam.set({x:wx(G.world.tq[f.tile],G.world.tr[f.tile]),z:wz(G.world.tr[f.tile]),d:20});
      }
    }
    if(a==='naval') G.setMode({naval:d.k});
    if(a==='guide') G.setMode({guide:G.sel.scout});
    if (a === 'sail') G.setMode({ sail:G.sel.army,own:!!d.own });
    if (a === 'ask') ui.ask = d.k;
    if (a === 'askno' || a === 'order') ui.ask = '';
    if (a === 'demol') demolAsk = +d.s;
    if (a === 'demolno') demolAsk = -1;
    if (a === 'demolok') { demolAsk = -1; G.send({t:'demol',p:G.sel.p,s:+d.s}); }
    G.dirty();
  });
  body.addEventListener('pointerover',e=>{
    G.view.bridgeKey = e.target.closest("[data-cross]")?.dataset.cross;
    const cmd = JSON.parse(e.target.closest('[data-c]')?.dataset.c || 'null');
    G.view.buildGhost = cmd?.t==='build' && cmd.s>=0 ? {...cmd,ok:G.can(cmd).ok} : null;
  });
  body.addEventListener('input', e => {
    const t = e.target; if (!t.dataset.muster) return;
    ui.muster = +t.value; const v = G.st.prov[G.sel.p], m = body.querySelector('[data-mn]');
    if (m && v) m.textContent = 'Поднять ' + ui.muster + ' · останется работников ' + Math.max(0, Math.floor(v.pop) - ui.muster);
    G.dirty();
  });
  body.addEventListener('pointerleave',()=>{ G.view.buildGhost=null; G.view.bridgeKey=null; });
  function groupFor(k) {
    G.sel.s = -1; G.build.pick(k); return;
    group = Object.keys(GROUPS).find(key=>GROUPS[key].includes(k)) || 'Еда';
    body.scrollTop = 0;
  }
  function openTab(k) { tab = k; body.scrollTop = 0; G.dirty(); }
  return { destroy:()=>portrait?.dispose(), render,open,close,groupFor,selectWorker,openTab,get mini(){return box.classList.contains('mini');},get visible(){return !box.hidden;} };
}
