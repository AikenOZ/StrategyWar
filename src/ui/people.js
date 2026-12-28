import { BLD } from '../sim/data.js';
import { TPP } from '../sim/hex.js';
import { provName } from '../sim/worldgen.js';
import { workersOf, jobsOf } from '../sim/workers.js';
import { forestTargets } from '../sim/forest.js';
import { esc } from './dom.js';
import { secs } from './fmt.js';
import { order, sec, bar } from './widgets.js';

export function forestPanel(G,p,b) {
  const targets = forestTargets(G.world,G.st,p,b.s);
  const current = b.target || b.cutting;
  const cmd = { t:'woodcut', p, s:b.s };
  const active = x => current && current.tile===x.tile && current.tree===x.tree;
  const progress = targets.find(active)?.progress || 0;
  const groups = new Map();
  for (const item of targets) {
    if (!groups.has(item.tile)) groups.set(item.tile,[]);
    groups.get(item.tile).push(item);
  }
  return sec('Рубка леса') + (targets.length ? `
    <div class="row">${b.target?'По приказу':'Автовыбор'} · ${targets.filter(t=>!t.seconds).length} из ${targets.length} деревьев
    ${b.target?order(G,{...cmd,tile:-1},'Авто'):''}</div>
    ${bar(progress)}
    <p class="why">Выбери следующее дерево для бригады. После рубки лес восстановится за 2 минуты.</p>
    ${[...groups].map(([tile,items])=>`<div class="grove"><small>${esc(provName(G.world,Math.floor(tile/TPP)))} · участок ${tile%TPP}</small>
    <div>${items.map(x=>order(G,{...cmd,tile,tree:x.tree},x.seconds?secs(x.seconds):'♠ '+(x.tree+1),
      'btn sm'+(active(x)?' on':''),active(x)?'Текущая цель':'Рубить здесь')).join('')}</div></div>`).join('')}` :
    '<p>Нет доступных деревьев рядом. Сбор хвороста даёт четверть обычной выработки.</p>');
}

export function people(G,p,v) {
  const rows = workersOf(G.st,p), chosen = rows[G.view.worker?.id];
  const places = v.b.filter(b=>jobsOf(b.k,b.lv)>0);
  const job = x => x.k ? BLD[x.k].n+' · '+x.s : x.pinned?'Отдыхает':'Без задания';
  if (!chosen) return sec('Жители') + '<p>Пока нет работников.</p>';
  const cmd = {t:'worker',p,id:chosen.id};
  const site = places.find(b=>b.s===chosen.s);
  return `<div class="employee"><div class="portrait" data-portrait="${chosen.k}:${chosen.id}"></div><div class="row"><h3>${esc(chosen.name)}</h3><span class="sp"></span><button class="btn sm" data-a="locate">На карте</button></div>
    <p class="gold">${job(chosen)} · ${chosen.pinned?'По приказу':'Авто'}</p>
    <div class="row">${order(G,{...cmd,s:-1},'Автоназначение')}${order(G,{...cmd,s:-2},'Дать отдых')}</div></div>
    ${sec('Назначить работу')}
    ${places.length?places.map(b=>order(G,{...cmd,s:b.s},BLD[b.k].n+' · '+b.s+'<span class="sp"></span>'+b.w+' / '+jobsOf(b.k,b.lv),'it'+(chosen.s===b.s?' on':''))).join(''):'<p>Построй ферму, лесопилку или каменоломню. Работники займут места автоматически.</p>'}
    ${site?'<button class="btn sm" data-a="tile" data-s="'+site.s+'">'+(site.k==='lumber'?'Выбрать дерево':'Открыть постройку')+'</button>':''}
    ${sec('Работники · '+rows.length)}
    <div class="list">${rows.map(x=>`<button class="it${x.id===chosen.id?' on':''}" data-a="person" data-id="${x.id}">${esc(x.name)}<span class="sp"></span><small>${x.pinned?'◆ ':''}${job(x)}</small></button>`).join('')}</div>`;
}
