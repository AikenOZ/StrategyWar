import { TPP } from '../sim/hex.js';
import { el, esc, patch } from './dom.js';
import { PKEYS } from './hud.js';
import { POWERS, BLD } from '../sim/data.js';
import { provName } from '../sim/worldgen.js';
import { odds, pathOf, supplyAt, hostileTo } from './odds.js';
import { ptag, secs } from './fmt.js';
import { isPhone, tt } from './device.js';
import { createGroups, planMarch, sendGroup } from './groups.js';

const SWORD = 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24"><path d="M3 2l5.4.6L21 15.2 15.2 21 2.6 8.4z" fill="#efc36e" stroke="#101b29" stroke-width="1.2"/><path d="M14.4 21.6l7.2-7.2 1.4 1.4-2.4 2.4 1.8 1.8-2.8 2.8-1.8-1.8-2.4 2.4z" fill="#efc36e" stroke="#101b29" stroke-width="1.2"/></svg>')+'") 3 3, crosshair';

export function createInput(G) {
  const { canvas, root, R, view } = G, cam = R.cam;
  const tip = el('div#tip.plate', { hidden:true }), bar = el('button.mode.plate', { hidden:true });
  const plate = el('div#plate.plate', { hidden:true });
  const groups = createGroups(G);
  const box = el('div', { hidden:true, style:'position:fixed;pointer-events:none;z-index:3;border:1px solid var(--gold);background:rgba(236,194,93,.16);box-shadow:0 0 0 1px #17180577' });
  root.append(tip, bar, plate, box);
  const keys = new Set(), pointers = new Map(), controller = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, {signal:controller.signal, passive:false});
  let cursor, press, hold, pending, preview, drag, moved = false;
  const selected = () => G.army(G.sel.army);
  function reset() {
    clearTimeout(hold); pointers.clear(); keys.clear(); press = cursor = null; cam.hold(false); pinched = false;
    drag = null; box.hidden = true;
    view.hover = preview = null; tip.hidden = plate.hidden = true; G.showPath();
  }
  function modeBar() {
    bar.hidden = !G.mode || !!G.mode.build;
    bar.textContent = !G.mode ? '' : G.mode.build ? 'Стройка: ' + BLD[G.mode.build].n + ' · '+tt('щёлкни клетку','коснись клетки')+' своей земли   ×' : (G.mode.power ? POWERS[G.mode.power].n : 'Поход') + ' · Выбери цель на карте   ×';
    if(G.mode?.sail) bar.textContent='Высадка · выбери другой берег · '+(G.mode.own?'свои транспорты':'платный рейс')+' ×';
    if(G.mode?.guide) bar.textContent='Разведка · укажи клетку суши ×';
    if(G.mode?.naval) bar.textContent=({move:'Укажи воду или туман',patrol:'Укажи второй конец патруля',attack:'Укажи вражеский корабль или десант'})[G.mode.naval]+' ×';
    canvas.style.cursor = G.mode ? 'crosshair' : '';
    plate.hidden = true;
  }
  on(bar, 'click', () => G.setMode(null));
  function place(node, x, y) {
    node.hidden = false;
    const o = root.getBoundingClientRect(), W = o.width - node.offsetWidth - 5, H = o.height - node.offsetHeight - 5; x -= o.left; y -= o.top;
    // Под пальцем не видно: кнопки ставим над точкой касания, если там есть место.
    const up = isPhone() && y - node.offsetHeight - 26 > 44;
    node.style.left = Math.max(4, Math.min(W, isPhone() ? x - node.offsetWidth / 2 : x + 14)) + 'px';
    node.style.top = Math.max(4, Math.min(H, up ? y - node.offsetHeight - 26 : y + (isPhone() ? 30 : 16))) + 'px';
  }
  /** Кнопки у точки на карте: [[подпись, действие]…], сверху пояснение. */
  function ask(e, html, acts) {
    const no = el('button.ib',{text:'×','aria-label':'Закрыть'}); no.onclick = () => plate.hidden = true;
    plate.replaceChildren(...(html ? [el('div.pi',{html})] : []), ...acts.map(([label,fn],i) => {
      const b = el('button.btn.sm'+(i ? '' : '.main'),{text:label}); b.onclick = () => { plate.hidden = true; fn(); }; return b;
    }), no);
    place(plate,e.clientX,e.clientY);
  }
  const confirmAt = (e, label, action, more = []) => ask(e, '', [[label,action],...more]);
  function march(a, p, e, touch, s = -1) {
    const ids = groups.current(), v = G.st.prov[p], to = v.o;
    function go(war = null) {
      if (G.st.prov[p].o !== to || war && G.isAlly(to)) return G.feed.toast('Обстановка изменилась. Выбери цель заново');
      const declareWar = war && !G.isWar(to);
      if (!declareWar && ids.length === 1) {
        if (G.send({t:'move', a:ids[0], p, q:e.shiftKey})) G.setMode(null);
        return;
      }
      const { orders, reason } = planMarch(G, ids, p, e.shiftKey, declareWar ? to : null);
      if (!orders.length) return G.feed.toast(reason || 'Нет доступных армий', {bad:true});
      if (declareWar && !G.send(war)) return;
      if (ids.length===1) G.session.send(orders[0]);
      else sendGroup(G,orders.map(c=>c.a),'move',{p,q:!!e.shiftKey});
      if (reason) G.feed.toast('В поход идут ' + orders.length + ' из ' + ids.length + ' · ' + reason);
      G.setMode(null);
    }
    if (to >= 0 && !G.isAlly(to) && !G.isWar(to)) {
      if (!(v.seen & (1 << G.team()))) return G.feed.toast('Сначала разведай эти земли');
      const war = { t:'dip', act:'war', to }, reason = G.can(war).err;
      if (reason) return G.feed.toast(reason, {bad:true});
      return confirmAt(e, 'Объявить войну · ' + G.st.players[to].name + ' и идти', () => go(war));
    }
    if (!touch) return go();
    const r = pathOf(G.world,G.st,a,p), foe = (v.vis & (1<<G.team())) && hostileTo(G.st,G.pid,p), look = ['Осмотреть',()=>G.select({p,s})];
    const info = '<b>'+esc(provName(G.world,p))+'</b>'+(r ? ' · путь '+secs(r.t) : ' · путь закрыт')+(foe && r && ids.length===1 ? '<br>'+odds(G.st,a,p,G.world,r.path.at(-2)??a.p).txt : '');
    if (!r && ids.length===1) return ask(e,info,[look]);
    const more = [look]; if (ids.length===1 && !a.bt && (a.to>=0 || a.path.length)) more.unshift(['+ точка пути',()=>{ e={shiftKey:true}; go(); }]);
    ask(e,info,[[a.bt ? 'Отступить' : foe ? 'Напасть' : 'Идти',()=>go()],...more]);
  }
  function click(e, long = false) {
    const hit = R.pick(e.clientX,e.clientY), a = selected();
    if (!hit) return;
    const p = hit.p, land = G.world.land[p], touch = e.pointerType === 'touch';
    if (e.button === 2 && G.mode) return G.setMode(null);
    if (G.mode?.build && G.build.click(hit, e)) return;
    if (touch && !G.mode && !long && hit.army==null) {
      const look = ['Осмотреть',()=>land ? G.select({p,s:cam.level()!=='map'?hit.s:-1}) : G.panel.close()];
      if (G.sel.scout && hit.scout==null && land) return ask(e,'',[['Разведать здесь',()=>G.send({t:'scout',act:'go',id:G.sel.scout,p,s:hit.s})],look]);
      if (G.sel.fleet) {
        const target=hit.ship, foe=target!=null && G.st.fleet.find(x=>x.id===target)?.o!==G.pid;
        if (foe || target==null && !land) return ask(e,'',[[foe?'Атаковать':'Плыть сюда',()=>G.send({t:'naval',ids:G.sel.fleet,act:foe?'attack':'move',target:foe?target:null,tile:p*TPP+hit.s})],look]);
      }
    }
    if (G.mode?.sail) {
      if (G.send({t:'sail',a:G.mode.sail,p,own:G.mode.own})) G.setMode(null);
      return;
    }
    if(G.mode?.guide || (G.sel.scout && e.button===2)) {
      if(G.send({t:'scout',act:'go',id:G.sel.scout,p,s:hit.s})) G.setMode(null);
      return;
    }
    if(G.mode?.naval || (G.sel.fleet && e.button===2)) {
      const target=hit.ship??(G.army(hit.army)?.sea?hit.army:null);
      const act=G.mode?.naval || (target!=null && !G.sel.fleet.includes(target)?'attack':'move');
      if(G.send({t:'naval',ids:G.sel.fleet,act,target,tile:p*TPP+hit.s})) G.setMode(null);
      return;
    }
    if(!G.mode && e.button===0 && hit.ship!=null) {
      const f=G.st.fleet.find(x=>x.id===hit.ship);
      if(f?.o!==G.pid) return G.feed.toast('Выбери свои корабли и '+tt('нажми ПКМ по цели','коснись цели'));
      const ids=new Set(e.shiftKey?G.sel.fleet:[]);
      if(ids.has(f.id)) ids.delete(f.id); else ids.add(f.id);
      return ids.size?G.select({fleet:[...ids]}):G.panel.close();
    }
    if (long && !G.mode && G.army(hit.army)?.o===G.pid) { navigator.vibrate?.(15); return groups.toggle(hit.army); }
    if ((e.altKey || long) && land) return G.send({ t:'ping', p, k:'go' });
    if (G.mode?.power) {
      if (G.send({ t:'power', k:G.mode.power, p })) G.setMode(null);
      return;
    }
    if (e.button === 0 && e.shiftKey && hit.army != null && !G.mode) return groups.toggle(hit.army);
    const enemy = G.army(hit.army);
    if (a?.o===G.pid && enemy && !enemy.sea && (enemy.o<0 || G.isWar(enemy.o)) && (e.button===2 || G.mode?.march || touch)) {
      if (touch && !G.mode) return ask(e,'<b>Вражеский отряд</b>',[['Перехватить',()=>G.send({t:'chase',ids:groups.current(),target:enemy.id})],['Осмотреть',()=>G.select({p:enemy.to>=0?enemy.to:enemy.p,target:enemy.id})]]);
      if (G.send({t:'chase',ids:groups.current(),target:enemy.id})) G.setMode(null);
      return;
    }
    if (a?.o === G.pid && land && (e.button === 2 || G.mode?.march || (touch && a.p !== p && hit.army == null)))
      return march(a,p,e,touch && !G.mode,cam.level()!=='map'?hit.s:-1);
    if (e.button !== 0) return;
    if (hit.scout!=null) {
      const sc=G.st.scouts?.find(x=>x.id===hit.scout);
      if (sc?.o===G.pid) return G.select({p:sc.p,scout:sc.id});
    }
    const person = R.workerAt?.(e.clientX,e.clientY);
    if (!enemy && person && G.st.prov[person.p]?.o===G.pid) return G.panel.selectWorker(person.p,person.id);
    const target = G.army(hit.army);
    // Чужое войско: сразу план нападения на землю, где оно стоит.
    if (target && target.o !== G.pid && !G.isAlly(target.o)) { G.select({ p:target.to >= 0 ? target.to : target.p, target:target.id }); }
    else if (target && (G.sel.army !== target.id || view.group?.length)) G.select({ army:target.id, p:target.p });
    else if (land) {
      const v = G.st.prov[p];
      const specific = cam.level()!=='map' && hit.s >= 0;
      G.select({ p, s:specific ? hit.s : -1 });
    }
    else G.panel.close();
  }
  let glide = null, vel = null, pinched = false;
  const span = () => { const [a,b] = pointers.values(); return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)); };
  on(canvas,'contextmenu', e => e.preventDefault());
  // Долгое касание кнопки: отряд добавляется к группе, у остальных показываем подсказку вместо нажатия.
  let uiHold, eat = 0, from;
  on(root,'pointerdown', e => {
    clearTimeout(uiHold); if (e.pointerType!=='touch') return;
    const t = e.target.closest('[data-a=army],[title]'); if (!t) return; from = e;
    uiHold = setTimeout(() => {
      eat = performance.now(); navigator.vibrate?.(15);
      if (t.dataset.a==='army') groups.toggle(+t.dataset.id); else if (t.title) G.feed.toast(t.title);
    },500);
  });
  on(root,'pointermove', e => { if (from && Math.hypot(e.clientX-from.clientX,e.clientY-from.clientY)>8) clearTimeout(uiHold); });
  for (const t of ['pointerup','pointercancel']) on(root,t,() => { clearTimeout(uiHold); if (eat) eat = performance.now(); });
  root.addEventListener('click', e => { if (eat && performance.now()-eat<400) { e.preventDefault(); e.stopPropagation(); } eat = 0; }, {signal:controller.signal,capture:true});
  on(root,'contextmenu', e => { if (from && !e.target.matches('input')) e.preventDefault(); });
  on(canvas,'wheel', e => {
    e.preventDefault(); cam.zoomAt(e.clientX,e.clientY,Math.exp(Math.max(-.55,Math.min(.55,e.deltaY*(e.deltaMode ? .035 : .0016)))));
    plate.hidden = true; moved = true;
  });
  on(canvas,'pointerdown', e => {
    clearTimeout(hold); tip.hidden = plate.hidden = true; glide = vel = null;
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType==='touch') cam.hold(true);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    press = pointers.size === 1 ? e : null;
    if (!press) { drag = null; box.hidden = true; }
    if (press && e.pointerType === 'mouse' && e.button === 0 && !G.mode && !e.altKey) {
      const hit = R.pick(e.clientX,e.clientY);
      if (hit && hit.army == null && !R.workerAt?.(e.clientX,e.clientY) &&
          (!G.world.land[hit.p] || cam.level() !== 'street' || hit.s > 0 && !G.st.prov[hit.p].b.some(b => b.s === hit.s))) drag = e;
    }
    if (press && e.pointerType === 'touch') hold = setTimeout(() => { if (press) click(e,true); press = null; },550);
  });
  on(canvas,'pointermove', e => {
    const prev = pointers.get(e.pointerId), x=e.clientX, y=e.clientY;
    if (!prev) { cursor=e; moved=true; return; }
    const finger = e.pointerType==='touch';
    if (press && Math.hypot(x-press.clientX,y-press.clientY)<(finger?10:5)) return;
    clearTimeout(hold); if (press && finger) { pointers.set(e.pointerId,{x,y}); press = null; return; }
    press = cursor = null; view.hover = null; G.showPath();
    const mid = () => { const [a,b] = pointers.values(); return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}; };
    const before = pointers.size===2 && span(), m0 = before && mid();
    pointers.set(e.pointerId,{x,y});
    if (drag) {
      box.hidden = false;
      box.style.left = Math.min(x, drag.clientX) + 'px';
      box.style.top = Math.min(y, drag.clientY) + 'px';
      box.style.width = Math.abs(x - drag.clientX) + 'px';
      box.style.height = Math.abs(y - drag.clientY) + 'px';
    } else if (before) {
      const m1 = mid(); pinched = true; vel = null; cam.pinch(m0.x,m0.y,m1.x,m1.y,before/span());
    } else if (e.buttons & 4) cam.rotate((prev.x-x)*.008);
    else if (finger && pinched) {
      // Один палец уже убран, второй ещё скользит: карту не трогаем.
    } else if (finger && pointers.size===1) {
      cam.grab(prev.x,prev.y,x,y);
      const t = performance.now(), dt = Math.max(1,t-(vel?.t??t-16)), k = .4; vel = {t,x:(vel?.x||0)*(1-k)+(prev.x-x)/dt*k,y:(vel?.y||0)*(1-k)+(prev.y-y)/dt*k};
    } else cam.pan(prev.x-x,prev.y-y);
  });
  on(canvas,'pointerup', e => {
    clearTimeout(hold); pointers.delete(e.pointerId); if (!pointers.size) { cam.hold(false); pinched = false; }
    if (drag && !box.hidden) groups.box(drag,e);
    else if (press?.pointerId === e.pointerId) click(e);
    press=drag=null; box.hidden=true;
    if (vel && !pointers.size && performance.now()-vel.t<60 && Math.hypot(vel.x,vel.y)>.25) glide = vel; vel = null;
  });
  on(canvas,'pointercancel', reset);
  on(canvas,'pointerleave', () => { cursor=null; tip.hidden=true; view.hover=preview=null; G.showPath(); });
  on(window,'blur',reset);
  on(window,'keyup', e => keys.delete(e.code));
  on(window,'keydown', e => {
    if (e.code==='Escape' && G.session.role==='solo' && !document.querySelector('#front .lobby:not([hidden])')) {
      e.preventDefault();
      if (!e.repeat) { reset(); plate.hidden=true; G.menu.toggle(); }
      return;
    }
    if (e.metaKey || e.target.matches?.('input,textarea,select') || e.target.isContentEditable || !document.querySelector('#front .lobby')?.hidden) return;
    const k=e.code;
    const n = k.match(/^(?:Digit|Numpad)([1-9])$/)?.[1];
    if (n && (e.ctrlKey || e.shiftKey || e.altKey) && !G.menu.visible && !G.feed.chatOpen && !G.sheet) {
      e.preventDefault();
      if (!e.repeat) groups.shortcut(n, e.altKey);
      return;
    }
    if (e.ctrlKey || e.altKey) return;
    if (k==='Escape') {
      e.preventDefault();
      if (drag) reset();
      else if (G.menu.visible) G.menu.toggle(false);
      else if (!plate.hidden) plate.hidden=true;
      else if (G.hud.popOpen) G.hud.closePop();
      else if (G.mode) G.setMode(null);
      else if (G.sheet) G.openSheet('');
      else if (G.panel.visible) G.panel.close();
      else G.menu.toggle(true);
      return;
    }
    if (G.menu.visible) return;
    if (['Tab','Space','Home','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    const sheet = { KeyT:'tech', KeyE:'econ', KeyY:'dip', KeyL:'list', KeyG:'goals', KeyR:'scout', KeyK:'court' }[k];
    const stance = { KeyZ:'attack', KeyX:'defend', KeyC:'hold' }[k];
    const power = PKEYS[Number(k.match(/^Digit([1-8])$/)?.[1])-1];
    if (sheet) G.openSheet(sheet);
    else if (k==='KeyF') G.war.toggle();
    else if (k==='KeyB') G.build.open();
    else if (stance) { const ids = groups.current(); if (ids.length) G.send({t:'stance',ids:ids.slice(0,32),v:stance}); }
    else if (power) G.setMode(G.mode?.power===power ? null : {power});
    else if (k==='KeyP') G.send({t:'pause',v:!G.st.paused});
    else if (k==='Enter') G.feed.openChat();
    else if (k==='KeyJ') G.feed.toggle();
    else if (k==='Space' || k==='Home') {
      const p=k==='Space' && G.feed.lastP>=0 ? G.feed.lastP : G.me.cap;
      G.focus(p,34); G.select({p});
    } else if (k==='Tab') {
      const free=G.st.armies.filter(a=>a.o===G.pid && !a.bt && a.to<0 && !a.path.length);
      const a=free[(free.indexOf(selected())+1)%free.length];
      if (a) { G.select({army:a.id,p:a.p}); G.focus(a.p,42); }
      else G.feed.toast('Свободных армий нет');
    }
  });
  function hover() {
    const hit = view.hover, a=selected();
    if (!cursor || !hit || !G.world.land[hit.p] || G.menu.visible || pointers.size) { tip.hidden=true; if (!pointers.size) canvas.style.cursor = G.mode ? 'crosshair' : ''; return; }
    if (G.mode?.build) { const h = R.pick(cursor.clientX,cursor.clientY); patch(tip,G.build.hover(h && h.p>=0 ? h : null)); canvas.style.cursor='crosshair'; place(tip,cursor.clientX,cursor.clientY); return; }
    const p=hit.p, v=G.st.prov[p], bit=1<<G.team(); let sword=false;
    let html = v.seen & bit ? '<b>'+esc(provName(G.world,p))+'</b> · '+ptag(G.st,v.o) : 'Неизведанная земля';
    const foe=G.army(hit.army);
    if(G.mode?.sail) html+='<br>'+esc(G.can({t:'sail',a:G.mode.sail,p}).err || 'Высадиться здесь');
    else if (G.mode?.power) html+='<br>'+esc(G.can({t:'power',p,k:G.mode.power}).err || POWERS[G.mode.power].d);
    else if(foe && !foe.sea && (foe.o<0 || G.isWar(foe.o))) {
      html='<b>Вражеский отряд №'+foe.id+'</b><br>'+(a?.o===G.pid?'ПКМ — перехватить':'Щёлкни, чтобы отправить войска');
      sword=true;
    }
    else if (a?.o===G.pid && p!==a.p) {
      const key=[a.id,p,cursor.shiftKey,Math.floor(G.st.time),a.to].join('/');
      if (preview?.key!==key) preview={key, route:pathOf(G.world,G.st,a,p,cursor.shiftKey)};
      const r=preview.route;
      if (r) {
        view.path=[...(a.to>=0?[a.to]:[]),...(cursor.shiftKey?a.path:[]),...r.path];
        const group = view.group?.length > 1;
        html+='<br>'+(group?'Путь ведущего':'Путь')+' · '+secs(r.t)+(supplyAt(G.world,G.st,G.pid,p)>0?' · вне снабжения':' · снабжение есть');
        if (!group && (v.vis&bit) && hostileTo(G.st,G.pid,p)) html+='<br>'+odds(G.st,a,p,G.world,view.path.at(-2)??a.p).txt;
        if ((v.vis&bit) && hostileTo(G.st,G.pid,p)) { html+='<br><b>ПКМ — напасть</b>'; sword=true; }
      } else html+='<br>Путь закрыт';
    }
    canvas.style.cursor = G.mode ? 'crosshair' : sword ? SWORD : '';
    patch(tip,html); place(tip,cursor.clientX,cursor.clientY);
  }
  function frame(dt) {
    if (G.menu.visible || G.feed.chatOpen) { keys.clear(); tip.hidden=true; return; }
    const held=(a,b)=>Number(keys.has(a)||keys.has(b));
    const dx=held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'), dy=held('KeyS','ArrowDown')-held('KeyW','ArrowUp');
    if (dx||dy) { const k=420*Math.min(dt,.1); cam.pan(dx*k,dy*k); moved=true; }
    if (glide) { const ms=Math.min(dt,.05)*1000, k=Math.exp(-ms/170); cam.pan(glide.x*ms*.55,glide.y*ms*.55); glide.x*=k; glide.y*=k; if (Math.hypot(glide.x,glide.y)<.03) glide=null; }
    const pos = cam.state;
    if (cursor && !pointers.size && (moved || !pending || Math.abs(pending.d-pos.d)+Math.abs(pending.x-pos.x)+Math.abs(pending.z-pos.z)>.02)) {
      moved=false; pending={...pos}; G.showPath();
      const h=R.pick(cursor.clientX,cursor.clientY);
      view.hover=h && h.p>=0 ? {p:h.p,s:cam.level()==='street'?h.s:-1} : null;
      hover();
    }
  }
  function render() {
    if (G.mode?.march && G.mode.march !== selected()?.id) G.setMode(null);
    hover();
  }
  return {modeBar,ask,frame,render,toggleArmy:groups.toggle,selectArmies:ids=>groups.select(ids,true),destroy(){ reset(); controller.abort(); }};
}
