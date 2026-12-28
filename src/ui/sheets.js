import { campaignInfo, isHut } from '../sim/campaign.js';
import { floodForecast } from '../sim/river.js';
import { LIMIT } from '../sim/victory.js';
import { sharedVictory, betrayButton, treatyAction } from './treaty.js';
import * as D from '../sim/data.js';
import { provName } from '../sim/worldgen.js';
import { relOf, techCost, perfCost, isCap, popCap, used, plots } from '../sim/rules.js';
import { profileOf } from '../ai/profiles.js';
import { miningPlan } from '../sim/mining.js';
import { el, esc, patch } from './dom.js';
import { cost, ptag, RI, num, rate, secs, LVN } from './fmt.js';
import { sec, bar, order, bind, queueName } from './widgets.js';
import { hungerIn } from '../sim/siege.js';
import * as scout from '../sim/scout.js';
import { RESN } from '../sim/worldgen.js';
import { icon } from './icons.js';
import { plural, lackTxt } from './fmt.js';
import { settleCost } from '../sim/rules.js';
import { createCourt } from './court.js';
import { liege } from '../sim/vassals.js';

export const RICON = ['', 'iron', 'gold', 'stone', 'u-horse', 'b-fish', 'b-hunt', 'mana'];

const NAMES = { econ:'Казна', tech:'Наука', dip:'Союзы', list:'Земли', goals:'Цели', scout:'Разведка', court:'Двор' };
const ACTIONS = { peace:'Подписать мир', ally:'Предложить союз', unally:'Расторгнуть союз', war:'Объявить войну', trade:'Торговля', untrade:'Прекратить торговлю', gift:'Дар · '+D.DIP.gift+' ◉', wed:'Сватать наследника', vassal:'Потребовать присяги' };
const PROPOSALS = { peace:'Мир', ally:'Союз', trade:'Торговля', wed:'Брак наследников', vassal:'Требует присяги. Ты станешь вассалом' };
const jump = (p,name) => `<button class="btn sm" data-a="visit" data-p="${p}">${esc(name)}</button>`;

export function createSheets(G) {
  const box = el('aside#sheet.plate',{hidden:true}), head=el('div.ph'), body=el('div.pb.scroll');
  box.append(head,body); G.root.append(box);
  let page='', amount=50; const court=createCourt(G);
  function econ() {
    const m=G.me, portion=D.PORTIONS[m.ration], st=G.st;
    const balance=Object.values(m.flow.food || {}).reduce((a,b)=>a+b,0);
    const forecast = st.tick < D.TPS ? 'Идёт подсчёт' : balance < -.001
      ? 'До голода около '+secs(m.res.food/-balance) : 'Еды хватает';
    const sieges = st.battles.filter(b=>b.phase==='siege' && G.isAlly(st.prov[b.p].o));
    const policy=(t,name,list)=>`<div class="policy"><b>${name}</b><div class="row">${list.map((n,v)=>order(G,{t,v},n,'btn sm'+(v===m[t]?' on':''))).join('')}</div></div>`;
    return `<div class="summary"><b>${num(m.pop)} жителей</b><span>Довольство ${m.mood}%</span><span>Войско ${num(m.sol)}</span></div>
      ${policy('ration','Паёк',D.PORTIONS.map(p=>p.n))}${policy('tax','Налоги',D.TAXN)}${policy('draft','Автонабор',D.DRAFTN)}
      <div class="summary"><b class="${balance<0?'neg':'pos'}">${forecast}</b><span>Еда в державе · ${num(m.res.food)} (${rate(balance)}/с)</span></div>
      ${sieges.length ? sec('Крепости в осаде · местные запасы')+sieges.map(b=>`<div class="row">${jump(b.p,provName(G.world,b.p))} До голода · ${secs(hungerIn(b))} ${b.convoy?' · обоз через '+secs(b.convoy.eta):''}</div>`).join('') : ''}
      <p class="why">Рацион · ${Math.round(portion.k*100)}% расхода · ${portion.mood>=0?'+':''}${portion.mood} к довольству · рост ×${portion.growth}. Питаются из ${m.diet||0} источников. Каждый дополнительный даёт +3.</p>
      ${sec('Путь хлеба')}
      <div class="summary">${['grain','flour','food'].map((r,i)=>`<div><small>${['Ферма','Мельница','Пекарня'][i]}</small><br>${D.RN[r]} · ${num(m.res[r])} <small>${rate(m.rate[r])}/с</small></div>`).join('<span class="gold">→</span>')}</div>
      <p class="why">Ферма сразу кормит людей и даёт зерно. Мельница делает муку. Пекарня требует муку и дрова. Таверна расходует часть зерна на эль.</p>
      ${sec('Рынок')}<div class="row">Размер сделки ${[10,50,200].map(n=>`<button class="btn sm ${n===amount?'on':''}" data-a="qty" data-n="${n}">${n}</button>`).join('')}</div>
      <table class="t"><thead><tr><th>Товар</th><th>Запас</th><th>В секунду</th><th>Купить</th><th>Продать</th></tr></thead><tbody>
      ${Object.keys(st.market).map(r=>`<tr><td>${RI[r]} ${D.RN[r]}</td><td>${num(m.res[r])}</td><td class="${m.rate[r]<0?'neg':'pos'}">${rate(m.rate[r])}</td>
      <td>${order(G,{t:'buy',r,n:amount},Math.ceil(st.market[r]*amount)+' ◉')}</td><td>${order(G,{t:'sell',r,n:amount},Math.floor(st.market[r]*amount*(1-D.ECON.spread))+' ◉')}</td></tr>`).join('')}</tbody></table>
      ${sec('Доходы и расходы · за секунду')}<div class="ledger">${D.RES.map(r=>`<div><b>${RI[r]} ${D.RN[r]} · ${num(m.res[r])}</b>${Object.entries(m.flow[r]||{}).map(([k,x])=>`<div class="flow"><span>${esc(k)}</span><span class="${x<0?'neg':'pos'}">${rate(x)}</span></div>`).join('')}</div>`).join('')}</div>`;
  }
  function tech() {
    const m=G.me, e=D.ERAS[m.era+1];
    let html=`<div class="summary"><b>${D.ERAS[m.era].n}</b><span>${m.tech.length} открытий</span><span>${num(m.res.know)} ✎</span></div>`;
    if (e) html+=`<div class="row">${order(G,{t:'era'},'Перейти в эпоху «'+e.n+'»','btn main')}<span>Нужно ${e.need} открытий · ${cost(e.cost,m)}</span></div>`;
    html+='<p class="why">Уже известные соседям открытия обходятся на 30% дешевле. Выбери доступную технологию, чтобы сразу изучить её.</p>';
    for (let n=1;n<D.ERAS.length;n++) {
      html+=sec(D.ERAS[n].s+' · '+D.ERAS[n].n)+'<div class="research">';
      for (const t of D.TECH.filter(x=>x.era===n)) {
        const cmd={t:'tech',id:t.id}, done=m.tech.includes(t.id), miss=t.req.filter(id=>!m.tech.includes(id));
        html+=order(G,cmd,`<div class="why">${D.BRANCH[t.br]} · ${done?'изучено':techCost(G.st,m,t)+' ✎'}</div><b>${t.n}</b><span>${t.d}</span>${miss.length?'<small>Нужно · '+miss.map(id=>D.TB[id].n).join(', ')+'</small>':''}`,
        'tc '+(done?'done':G.can(cmd).ok?'can':n>m.era?'lock':''));
      }
      html+='</div>';
    }
    if (m.era>=D.PERFK.era) html+=sec('Совершенства · +3% за уровень')+Object.entries(D.PERF).map(([k,x])=>order(G,{t:'perf',k},x.n+' '+(m.perf[k]||0)+' · '+cost(perfCost(m,k),m),'it')).join('');
    return html;
  }
  function dip() {
    const st=G.st, me=G.pid, incoming=st.offers.filter(o=>o.to===me && o.till>st.time);
    let html= incoming.map(o=>`<div class="row proposal"><b>${ptag(st,o.from)} · ${PROPOSALS[o.act]}</b><span class="why">${secs(o.till-st.time)}</span><span class="sp"></span>${order(G,{t:'answer',id:o.id,yes:true},'Принять','btn sm main')}${order(G,{t:'answer',id:o.id,yes:false},'Отклонить')}</div>`).join('');
    html+=`<p class="why">Торговый договор даёт обеим сторонам по 0,5 золота в секунду. Во время войны можно ввести эмбарго против одной державы. Её доход от договоров упадёт вдвое. Расход составит 2 золота в секунду. Нужно держать в запасе 100 золота и 100 еды.</p>
      <p class="why">Когда останутся только игроки-союзники, вы сможете единогласно разделить победу или продолжить войну.</p>`;
    for (const pl of st.players) {
      const to=pl.id; if (to===me) continue;
      const r=relOf(st,me,to), profile=pl.kind==='ai'?profileOf(pl):null;
      const acts=r.fixed?[]:r.st==='war'?['peace','vassal']:liege(st,pl)?.id===me||liege(st,G.me)?.id===to?['gift']:[...(G.me.kin==null&&pl.kin==null?['wed']:[]),'gift',r.trade?'untrade':'trade',r.st==='ally'?'unally':r.signed?'ally':'peace','war'];
      const value=Math.round(st.op[to][me]), offers=st.offers.filter(o=>o.from===me && o.to===to);
      html+=`<section class="court" style="--c:${esc(pl.color)}"><div class="row"><b>${ptag(st,to)}</b><span>${profile?profile.style+' · '+LVN[pl.level]:'Игрок'}</span><span class="sp"></span>
        <strong class="${r.st==='war'?'neg':r.st==='ally'?'pos':'gold'}">${!pl.alive?(pl.submittedTo!=null?'Капитуляция':'Держава пала'):r.fixed?'Ваша команда':r.signed?D.DIP.st[r.st]:'Нейтралитет'}</strong></div>
        ${pl.alive?`<div class="why">${D.ERAS[pl.era].n} · Земель ${pl.provs} · Мощь ${pl.power} ${r.trade?'· Торговля':''}${liege(st,pl)?' · Вассал: '+ptag(st,pl.lord):''}${pl.kin===me?' · Родня':''}
        ${r.fixed?'':' · Отношение '+(value>0?'+':'')+value}</div>
        ${profile?'<p>'+profile.desc+'</p>':''}
        <div class="row">${acts.map(act=>order(G,{t:'dip',to,act},offers.some(o=>o.act===act)?'Ждём ответ':ACTIONS[act],act==='war'?'btn sm danger':'btn sm')).join('')}
        ${r.st==='ally'?['food','wood','gold'].map(k=>order(G,{t:'give',to,r:k,n:50},'Дать 50 '+RI[k])).join(''):''}
        ${r.st==='ally' && pl.kind==='human' && G.me.alive ? betrayButton(pl) : ''}
        ${r.st==='war' ? order(G,{t:'embargo',to},G.me.embargo===to?'Снять эмбарго':G.me.embargo!=null?'Перенести эмбарго · −2 ◉/с':'Эмбарго · −2 ◉/с','btn sm'+(G.me.embargo===to?' on':'')) : ''}
        ${pl.embargo===me?'<span class="warn">Эмбарго против нас</span>':''}
        ${st.prov[pl.cap].seen & (1<<G.team()) ? jump(pl.cap,'Столица'):''}</div>`:''}</section>`;
    }
    const pairs = [];
    for (const a of st.players) for (const b of st.players) {
      if (!a.alive || !b.alive || a.id===me || b.id===me || a.id>=b.id) continue;
      const r=relOf(st,a.id,b.id);
      if (r.st==='peace' && !r.trade) continue;
      pairs.push(`<div class="row">${ptag(st,a.id)} · ${ptag(st,b.id)}<span class="sp"></span>${r.st==='peace'?'Торговля':D.DIP.st[r.st]}</div>`);
    }
    return html + (pairs.length?sec('Отношения между соседями')+pairs.join(''):'');
  }
  function list() {
    const st=G.st;
    return `<div class="row">${order(G,{t:'autoall',v:true},'Включить автостройку везде')}${order(G,{t:'autoall',v:false},'Отключить везде')}</div>`+sec('Земли · '+G.me.provs)+
    st.prov.map((v,p)=>v.o===G.pid?`<div class="it"><div class="g"><b>${isCap(st,p)?'♜ ':''}${esc(provName(G.world,p))} · ${isHut(st,p)?'Шалаш':D.SETTLE[v.lv].n}</b>
    <span>Жители ${num(v.pop)}/${popCap(st,p)} · Довольство ${num(v.mood)}% · Участки ${used(v)}/${plots(st,p)} · ${D.ROLES[v.role]}</span><span>${v.q.length?queueName(v.q[0])+' · '+secs(v.q[0].t):'Стройка свободна'}</span></div>
    ${order(G,{t:'auto',p,v:!v.auto},'Авто','btn sm'+(v.auto?' on':''))}${jump(p,'Открыть')}</div>`:'').join('');
  }
  function goals() {
    const st = G.st, me = G.me, info = campaignInfo(st,me), water = floodForecast(st);
    const rivals = st.players.filter(p=>p.alive && !G.mate(p.id));
    const nations = [me, ...st.players.filter(p=>p !== me).sort((a,b)=>Number(b.alive)-Number(a.alive))];
    function status(pl) {
      if (pl.submittedTo != null) return 'Капитуляция перед ' + ptag(st,pl.submittedTo);
      if (!pl.alive) return 'Держава пала';
      if (me === pl) return 'Ваша держава';
      if (G.mate(pl.id)) return 'Ваша команда';
      const r = relOf(st,me.id,pl.id);
      return r.signed || r.st === 'war' ? D.DIP.st[r.st] : 'Нейтралитет';
    }
    function pressure(pl) {
      const x = pl.pressure;
      if (!x || !pl.alive) return '';
      const involved = G.mate(pl.id) || G.mate(x.by);
      const places = (list,label) => list.length ? `<div class="row"><span class="why">${label} · ${list.length}</span>${involved ? list
        .filter(p=>G.mate(pl.id) || (st.prov[p].seen & (1<<G.team())))
        .map(p=>jump(p,provName(G.world,p))).join('') : ''}</div>` : '';
      return `<div class="row">${ptag(st,x.by)} оказывает давление${x.embargo?' · эмбарго':''}</div>
        <b class="${G.mate(pl.id)?'warn':'gold'}">До капитуляции · ${secs(LIMIT-x.t)}</b>${bar(x.t/LIMIT,G.mate(pl.id))}
        ${places(x.ports,'Блокада портов')}${places(x.sieges,'Осада')}
        ${pl === me ? '<p class="why">Пополнить запасы помогут сделки в казне. Нужны 30 еды и 20 золота. Можно также снять давление или заключить мир.</p>' : ''}`;
    }
    const decision = sharedVictory(G);
    return `${decision ? '<div class="row">'+decision+'</div>' : ''}
      <div class="summary"><b>Осталось соперников · ${rivals.length}</b><button class="btn sm" data-a="sheet" data-s="dip">Дипломатия</button><button class="btn sm" data-a="sheet" data-s="econ">Казна</button></div>
      <p>Завоюй соперников или вынуди их капитулировать. Если останутся только игроки-союзники, они смогут единогласно разделить победу.</p>
      ${nations.map(pl=>`<section class="court" style="--c:${esc(pl.color)}">
        <div class="row"><b>${ptag(st,pl.id)}</b><span class="sp"></span><span>${status(pl)}</span></div>
        ${pl.alive ? `<div class="why">Земель · ${pl.provs}${pl.embargo != null ? ' · Эмбарго против ' + ptag(st,pl.embargo) : ''}</div>` : ''}
        ${pressure(pl)}</section>`).join('')}
      ${sec('Завоевание')}<p>Захвати все земли противника. Пока у него остаются владения, двор может переносить столицу.</p>
      ${sec('Экономическая капитуляция')}
      <p>Во время войны заблокируй порт, осади крепость или введи эмбарго в дипломатии. Эмбарго вдвое снижает торговый доход врага и стоит 2 золота в секунду.</p>
      <p>Удерживай давление ${secs(LIMIT)} подряд. У врага должно быть меньше 30 еды или меньше 20 золота. Держи в запасе хотя бы 100 еды и 100 золота.</p>
      ${info ? sec(info.name + (info.next ? ' → '+info.next : '')) + bar(info.progress) +
        `<p>${info.goal}</p><p class="gold">${info.reward}</p>` : ''}
      ${water ? `<p class="why">${water.active?'Спад воды':'Паводок'} через ${secs(water.seconds)}. Высокая вода опасна для войск у брода.</p>` : ''}`;
  }
  function scouts() {
    if (!scout.scoutsOf) return '<p class="why">Разведка пока недоступна.</p>';
    const st=G.st, my=scout.scoutsOf(st,G.pid), lim=scout.scoutLimit(G.me), w=G.world;
    let html = `<div class="summary"><b>${icon('scout',{size:20})} Разведчики: ${my.length} из ${lim}</b>
      ${order(G,{t:'scout',act:'hire'},'Нанять · '+cost(scout.SCOUT.cost,G.me),'btn main')}</div>
      <p class="why">Разведчик сам открывает земли и ищет залежи. В логовах и у врагов может погибнуть.</p>`;
    for (const x of my) {
      const at = x.to >= 0 ? x.to : x.p, job = (scout.JOBS[x.job] || '') + (x.job==='find' && x.r ? ': '+RESN[x.r].toLowerCase() : '');
      html += `<section class="scout"><div class="row"><b>${icon('scout',{size:18})} ${esc(provName(w,at))}</b><span class="gold">${esc(job)}</span><span class="sp"></span>
        <button class="btn sm ghost" data-a="visit" data-p="${at}" data-scout="${x.id}">Показать</button>${order(G,{t:'scout',act:'recall',id:x.id},'Домой','btn sm ghost')}</div>
        <div class="finds-b">${order(G,{t:'scout',act:'explore',id:x.id},icon('flag',{size:18})+' Исследовать окрестности','btn'+(x.job==='explore'?' on':''))}
        ${scout.FINDS.map(r=>order(G,{t:'scout',act:'find',id:x.id,r},icon(RICON[r],{size:18})+' '+RESN[r],'btn'+(x.job==='find'&&x.r===r?' on':''),'Искать: '+RESN[r].toLowerCase())).join('')}</div></section>`;
    }
    if (!my.length) html += '<p class="empty">Пока нет разведчиков. Найми первого: он откроет соседние земли и найдёт железо, золото и коней.</p>';
    const f = scout.finds ? scout.finds(w,st,G.pid) : [];
    html += sec('Найденные залежи · '+f.length);
    html += f.length ? '<ul class="tgt">'+f.slice(0,60).map(x=>{ const v=st.prov[x.p], free=v.o<0 && v.gar<1 && !v.kind && !v.claim;
      return `<li class="it"><i class="ico">${icon(RICON[x.r],{size:18})}</i><span class="g"><b>${RESN[x.r]}${x.n>1?' ×'+x.n:''} · ${esc(provName(w,x.p))}</b>
        <span>${x.dist>=99?'далеко':plural(x.dist,'переход','перехода','переходов')} от столицы · ${v.o===G.pid?'наша земля':v.o>=0?esc(st.players[v.o].name):free?'свободно':'занято дикарями'}</span></span>
        <button class="btn sm ghost" data-a="visit" data-p="${x.p}" data-site="${x.s}" data-resource="${x.r}">Показать</button>${free && x.dist<=3 ? order(G,{t:'settle',p:x.p},miningPlan(G.world,v,x.p)?'Горные работы':'Основать хутор','btn sm') : ''}</li>`; }).join('')+'</ul>' : '<p class="why">Залежей пока не нашли.</p>';
    return html;
  }
  const pages={econ,tech,dip,list,goals,scout:scouts,court:court.html};
  function render() {
    court.renderFate();
    if (document.activeElement?.tagName==='SELECT' && body.contains(document.activeElement)) return;
    box.hidden=!G.sheet; if (box.hidden) {page='';return;}
    if (page!==G.sheet) {page=G.sheet;body.scrollTop=0;}
    patch(head,`<h2>${NAMES[page]}</h2><button class="ib" data-a="close" aria-label="Закрыть">×</button>`);
    patch(body,pages[page]());
  }
  bind(G,box,(a,d)=>{if(a==='close')G.openSheet('');if(a==='qty'){amount=+d.n;G.dirty();}court.act(a,d);treatyAction(G,a,d);});
  body.addEventListener('change',e=>{if(e.target.dataset.f==='spyplace'){const p=+e.target.value;e.target.blur();court.place(p);}});
  return {render,court};
}
