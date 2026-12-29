import { el, esc, patch, delegate } from './dom.js';
import { clock } from './fmt.js';
import { sound } from './sound.js';
import { bindMusic, musicControls } from './music.js';
import { SIZES } from '../sim/worldgen.js';
import { touch, canFull, goFull } from './device.js';
import { openChronicle } from './chronicle.js';

export function createMenu(G) {
  const veil = el('div.veil',{hidden:true}), card = el('section.plate.card',{role:'dialog','aria-modal':'true'});
  veil.append(card); G.root.append(veil);
  bindMusic(card);
  const btn = (a, label, cls='') => '<button class="btn '+cls+'" data-a="'+a+'">'+label+'</button>';
  function toggle(open = veil.hidden) {
    if (G.session.role==='solo') G.session.menuPause?.(open);
    veil.hidden = !open; if (!open) return;
    G.hud.closePop(); G.setMode(null);
    const s = G.session, st=G.st, prefs=G.prefs;
    const finish = st.over, won = finish?.winners ? finish.winners.includes(G.pid) : finish?.team === G.team();
    const how = { conquest:'Военное завоевание', economic:'Экономическая победа' };
    const winners = finish && st.players.filter(p=>finish.winners ? finish.winners.includes(p.id) : p.team===finish.team).map(p=>esc(p.name)).join(', ');
    const title = finish ? (won ? 'Победа' : finish.team < 0 ? 'Ничья' : 'Поражение') : s.role==='solo' ? 'Игра на паузе' : 'Совет державы';
    const options = (k,labels) => '<div class="seg">'+labels.map(([v,n])=>'<button data-a="'+k+'" data-v="'+v+'" class="'+(prefs[k]===v?'on':'')+'">'+n+'</button>').join('')+'</div>';
    patch(card,`<h2>${title}</h2>
      ${finish?'<p class="gold">'+[finish.winners?'Совместная победа':how[finish.how],winners].filter(Boolean).join(' · ')+'</p>':''}
      <p class="why">${SIZES[st.size].n} карта · ${clock(st.time)} · ${G.me.provs} провинций · ${G.me.tech.length} открытий</p>
      <div class="menu">${btn('back',finish?'Осмотреть карту':s.role==='solo'&&!st.paused?'Продолжить игру':'К карте','main')}
      ${finish?'':btn('pause',st.paused?'Снять паузу':s.role==='solo'?'К карте на паузе':'Пауза для всех')}
      ${st.chron?.t.length?btn('chron','Летопись партии'):''}
      <div class="acts2">${btn('save','Сохранить')}${btn('export','Скачать файл')}</div>
      ${s.role==='solo'?'':'<div class="link"><input readonly value="'+esc(G.app.link())+'">'+btn('copy','Копировать')+'</div>'}
      ${musicControls()}
      <div class="acts2">${btn('sound',sound.muted?'Включить эффекты':'Выключить эффекты')}${btn('tasks',prefs.tasks?'Скрыть задания':'Показать задания')}${btn('hints',prefs.hints?'Без подсказок':'Подсказки с начала')}</div>
      <span class="why">Качество графики</span>${options('quality',[[0,'Низкое'],[1,'Среднее'],[2,'Высокое']])}
      <span class="why">Масштаб интерфейса</span>${options('scale',[.8,1,1.15,1.3,1.5].map(v=>[v,Math.round(v*100)+'%']))}
      ${touch ? `${canFull()?btn('full',document.fullscreenElement?'Выйти из полного экрана':'Во весь экран'):'<p class="why">Чтобы убрать панели браузера, нажми «Поделиться» и «На экран Домой».</p>'}
      <details><summary>Управление</summary><p>Один палец двигает карту, два пальца меняют масштаб. Касание выбирает землю или отряд.</p><p>Выбери отряд и коснись другой земли: появятся кнопки похода и нападения. Долгое касание своего отряда добавляет его к группе, долгое касание земли ставит метку.</p><p>Долгое касание кнопки покажет подсказку.</p></details>` : `<details><summary>Управление</summary><p>Левая кнопка выбирает землю или армию, правая отдаёт приказ. Shift добавляет точку пути. Tab выбирает свободное войско.</p>
      <p>Зажми левую кнопку и обведи отряды. Shift и щелчок меняют состав. Shift + 1–9 запоминает группу, Alt + 1–9 выбирает её.</p>
      <p>WASD или перетаскивание правой кнопкой двигают карту. Колесо меняет масштаб, зажатая средняя кнопка вращает камеру. Home возвращает к столице.</p>
      <p>T — наука, E — хозяйство, Y — дипломатия, K — двор, L — земли, G — цели, 1–8 — силы, P — пауза. Пробел переносит к событию, J открывает журнал, Enter — чат. Alt и щелчок ставят метку.</p></details>`}
      ${btn('chat','Чат и журнал')}${btn('exit','В главное меню','ghost')}</div>`);
  }
  delegate(card,'click',async (a,d)=>{
    if (a==='back') return toggle(false);
    if (a==='pause') { G.send({t:'pause',v:!G.st.paused}); return toggle(false); }
    if (a==='chron') return openChronicle(G,card,()=>toggle(true));
    if (a==='full') { goFull(); return toggle(false); }
    if (a==='exit') return G.exit();
    if (a==='save' || a==='export' || a==='copy') {
      toggle(false);
      try { await G.app[a](); } catch(e) { G.feed.toast(e.message,{bad:true}); }
      return;
    }
    if (a==='chat') { toggle(false); return G.feed.openChat(); }
    if (a==='tasks') G.prefs.tasks=!G.prefs.tasks;
    if (a==='hints') { G.prefs.hints=!G.prefs.hints; G.prefs.hinted=[]; }
    if (a==='sound') sound.setMuted(!sound.muted);
    if (a==='quality') G.R.setQuality(G.prefs.quality=+d.v);
    if (a==='scale') document.documentElement.style.setProperty('--k', G.prefs.scale=+d.v);
    G.savePrefs(); G.dirty(); toggle(true);
  });
  veil.addEventListener('click',e=>{ if(e.target===veil) toggle(false); });
  return {toggle, over:()=>toggle(true),get visible(){return !veil.hidden;}};
}
