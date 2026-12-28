// Экран осады и ополчение. Всё необязательное проверяется по наличию экспортов симуляции.
import * as D from '../sim/data.js';
import * as eng from '../sim/engines.js';
import * as home from '../sim/home.js';
import { DEFENCE, hungerIn, TACTICS, CONVOY, convoyRoute } from '../sim/siege.js';
import { ally, count } from '../sim/rules.js';
import { compass, duties, fronts, post, ring } from '../sim/fronts.js';
import { provName } from '../sim/worldgen.js';
import { esc } from './dom.js';
import { cost, secs, plural } from './fmt.js';
import { icon } from './icons.js';
import { bar, order, sec } from './widgets.js';

const EICON = { ladder: 'e-ladder', ram: 'e-ram', catapult: 'u-siege', tower: 'b-watchtower', treb: 'e-treb' };
const STAGES = [['camp', 'Лагерь'], ['wall', 'Стена'], ['yard', 'Двор'], ['keep', 'Донжон']];

/** Укреплённость словами и что понадобится для штурма. */
export function fortWords(v) {
  const r = eng.fortRating ? eng.fortRating(v) : v.wall * 3;
  const name = !v.wall ? 'Без стен' : r <= 2 ? 'Частокол' : r <= 5 ? 'Крепость' : r <= 8 ? 'Сильная крепость' : 'Неприступный замок';
  const need = !v.wall ? '' : v.wall === 1 ? 'Хватит лестниц или тарана' : v.wall === 2 ? 'Нужны катапульты, тараны или осадная башня' : 'Нужны требушеты и осадные башни';
  return { r, name, need };
}

function stageOf(b, v) { if (b.phase === 'keep') return 3; if (b.phase === 'siege') return v.whp > 0 && (v.whp < D.WALL[v.wall].hp || b.eng && Object.keys(b.eng).length) ? 1 : 0; return 2; }

function formation(G,b,v,rows) {
  const team = ally(G.st,G.pid,b.aid) ? 0 : 1;
  const troops = G.st.armies.filter(a => a.bt === b.id && a.o === G.pid);
  let html = sec('Окружение · ' + ring(rows) + ' из 6') +
    '<div class="front-grid">' + [5,0,1,4,3,2].map(i => {
      const r = rows[i], hp = r.hp/D.WALL[v.wall].hp;
      return `<div class="${r.n[0]+r.cordon>=10?'cut':''}"><b>${compass[i]}</b> ${Math.ceil(hp*100)}%
        ${bar(hp,hp<.35)}<span>${Math.round(r.n[0])} ⚔ ${Math.round(r.n[1])}</span></div>`;
    }).join('') + '</div><p class="why">Атака ⚔ оборона без гарнизона. 10 бойцов перекрывают сторону. При трёх запас уходит вдвое быстрее, при шести — втрое с обычной тактикой.</p>';
  if (!troops.length) return html;
  html += '<p class="why">' + (team ? 'Держать стену усиливает защиту участка, но ослабляет стрельбу.' :
    'Разрушать — больше урона стене, меньше гарнизону. Машины бьют туда же. Перекрыть — для кольца хватит пяти, урон снижен.') + '</p>';
  for (const a of troops) {
    const {slot,job,until} = post(G.world,b,a,team);
    const main = D.UK.reduce((x,y) => a.u[x]>=a.u[y]?x:y);
    const button = (i,k,label,on) => order(G,{t:'post',p:b.p,a:a.id,slot:i,job:k},label,on?'on':'');
    html += `<div class="front-unit"><b>${D.UNIT[main].n} · ${Math.round(count(a.u))} · №${a.id}</b>
      ${until>G.st.time ? ' · '+secs(Math.ceil(until-G.st.time)) : ''}
      <div class="seg">${compass.map((n,i)=>button(i,job,n,i===slot)).join('')}</div>
      <div class="seg">${Object.entries(duties[team]).map(([k,n])=>button(slot,k,n,k===job)).join('')}</div></div>`;
  }
  return html;
}

export function siegeScreen(G, p, v, b) {
  const st = G.st, me = G.pid, att = b.aid === me, def = v.o === me;
  const f = fortWords(v), stage = stageOf(b, v);
  const rows = b.phase === 'siege' && fronts(G.world,st,b);
  const total = i => Math.round(rows.reduce((n,r)=>n+r.n[i],i ? b.mil : 0));
  let html = `<div class="combat siege"><div class="row"><b>${icon('wall', { size: 18 })} Осада · ${secs(b.t)}</b><span class="sp"></span><span>${f.name} · ${f.r}/10</span></div>
    <ol class="stages">${STAGES.map(([k, n], i) => `<li class="${i < stage ? 'done' : i === stage ? 'now' : ''}">${n}</li>`).join('')}</ol>
    <p>Штурмуют ${rows ? total(0) : Math.round(b.na || 0)} · защищают ${rows ? total(1) : Math.round(b.nd || 0)}</p>`;
  if (v.wall && b.phase === 'siege') html += `<div class="row">Стена ${Math.ceil(v.whp)} из ${D.WALL[v.wall].hp}</div>${bar(v.whp / D.WALL[v.wall].hp)}`;
  if (b.fill != null && (v.forts?.moat || v.b.some(x => x.k === 'moat'))) html += `<div class="row">Ров засыпан на ${Math.round(Math.min(1, b.fill) * 100)}%</div>`;
  if (rows) {
    html += `<p class="why">${b.stores ? 'У защитников еды на ' + secs(hungerIn({...b,ring:ring(rows)})) : 'Защитники голодают'}</p>`;
    html += formation(G,b,v,rows);
  }
  if (att && eng.ENGINES && b.phase === 'siege') {
    const used = eng.crewUsed ? eng.crewUsed(b) : 0, crew = Math.round(st.armies.filter(a => a.bt === b.id && a.o === me).reduce((n, a) => n + a.u.siege, 0));
    const auto = b.auto ?? true;
    html += sec('Осадные машины') + `<p class="why">Мастера: заняты ${used} из ${crew}. Мастера — бойцы осадного отряда.</p>
      ${order(G, { t: 'master', p, v: !auto }, icon('auto', { size: 18 }) + (auto ? ' Осадный мастер решает сам' : ' Решаю сам'), 'btn' + (auto ? ' on' : ''), 'Мастер сам заказывает машины и тратит на них ресурсы')}
      ${auto ? '<p class="why">Мастер тратит дерево, камень и золото на машины. Выключи, чтобы заказывать самому.</p>' : ''}`;
    if (b.eng && Object.keys(b.eng).length) html += '<div class="row ready">' + Object.entries(b.eng).map(([k, n]) => `<span class="chip ok">${icon(EICON[k], { size: 16 })} ${esc(eng.ENGINES[k].n)} × ${n}</span>`).join('') + '</div>';
    if (b.eq?.length) html += '<div class="queue">' + b.eq.map(q => `<div class="row">${icon(EICON[q.k], { size: 16 })} ${esc(eng.ENGINES[q.k].n)}<span class="sp"></span>${secs(q.t)}</div>${bar(1 - q.t / q.T)}`).join('') + '</div>';
    html += '<div class="list">' + Object.entries(eng.ENGINES).map(([k, E]) => {
      const have = (b.eng?.[k] || 0) + (b.eq || []).filter(q => q.k === k).length;
      return order(G, { t: 'engine', p, k }, `<i class="ico">${icon(EICON[k], { size: 18 })}</i><div class="g"><b>${esc(E.n)} <small>${have} из ${E.max}</small></b><span>${esc(E.d)}</span><small>${cost(E.cost, G.me)} · ${secs(E.t)}${E.crew ? ' · мастеров ' + E.crew : ''}</small></div>`, 'it');
    }).join('') + '</div>';
    if (b.eng?.treb && eng.AIMS) html += sec('Цель требушетов') + '<div class="seg">' + Object.entries(eng.AIMS).map(([k, A]) => order(G, { t: 'aim', p, v: k }, A.n, (b.aim || 'wall') === k ? 'on' : '', A.d)).join('') + '</div>';
  }
  if (att) for (const [k, d] of Object.entries(TACTICS)) {
    const cd = Math.ceil((b.cd?.[k] || 0) - st.time);
    html += order(G, { t: 'siege', p, k }, `<div class="g"><b>${d.n} ${cd > 0 ? secs(cd) : d.cost ? cost(d.cost, G.me) : ''}</b><span>${d.d}</span></div>`, 'it' + (b.tactic === k ? ' sel' : ''));
  }
  if (def) {
    html += sec('Оборона');
    for (const [k, d] of Object.entries(DEFENCE)) {
      const cd = Math.ceil((b.cd?.[k] || 0) - st.time);
      html += order(G, { t: 'siege', p, k }, `<div class="g"><b>${d.n} ${cd > 0 ? secs(cd) : d.cost ? cost(d.cost, G.me) : ''}</b><span>${d.d}</span></div>`, 'it');
    }
  }
  if (!att && G.isAlly(v.o)) {
    if (b.convoy) html += '<p class="gold">Обоз в пути · ' + secs(b.convoy.eta) + '</p>';
    else { const route = convoyRoute(G.world, st, me, p), cmd = { t: 'convoy', p }, hint = G.can(cmd).err || (provName(G.world, route.from) + ' · в пути ' + secs(route.eta));
      html += order(G, cmd, `<div class="g"><b>Обоз · ${cost(CONVOY.cost, G.me)}</b><span>${esc(hint)}</span></div>`, 'it'); }
  }
  return html + '</div>';
}

/** Ополчение и набат: с самого шалаша, без казарм. */
export function homeGuard(G, p, v, ui) {
  if (!home.musterMax) return '';
  const max = home.musterMax(G.st, p), n = Math.max(1, Math.min(max, ui.muster || Math.ceil(max / 2)));
  const mob = G.st.armies.filter(a => a.o === G.pid && a.p === p && (a.u.mob || 0) + (a.u.hunter || 0) >= .5);
  const alarm = v.alarm > 0;
  let html = `<div class="guard">${order(G, { t: 'alarm', p }, icon('alarm', { size: 22 }) + (alarm ? ' Набат бьёт · ' + secs(v.alarm) : ' Набат'), 'btn danger big', 'Минуту все жители защищают дом, работа почти встаёт')}`;
  html += sec('Ополчение') + '<p class="why">Жители берут вилы без казармы. Копьё стоит 1 дерево, настроение падает.</p>';
  if (max >= 1) html += `<label class="range"><span>Сколько поднять</span><input type="range" min="1" max="${max}" value="${n}" data-f="muster" data-muster="1" aria-label="Сколько жителей поднять"></label>
      <p class="why" data-mn>Поднять ${n} · останется работников ${Math.max(0, Math.floor(v.pop) - n)}</p>
      ${order(G, { t: 'muster', p, n }, icon('muster', { size: 18 }) + ' Поднять ополчение · ' + n, 'btn main')}`;
  else html += '<p class="why">Больше поднять некого: кто-то должен работать.</p>';
  for (const a of mob) html += order(G, { t: 'dismiss', a: a.id }, icon('dismiss', { size: 18 }) + ' Распустить ' + plural(Math.round((a.u.mob || 0) + (a.u.hunter || 0)), 'ополченца', 'ополченцев', 'ополченцев'), 'btn', 'Люди вернутся к работе');
  return html + '</div>';
}
