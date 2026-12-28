// Верхняя полоса (ресурсы, «что мешает», время), союзник, цели, нижняя полоса (армии, силы, мини-карта).
import { tide, weatherAt } from '../sim/weather.js';
import { LIMIT } from '../sim/victory.js';
import { sharedVictory, treatyAction } from './treaty.js';
import { floodForecast } from '../sim/river.js';
import * as D from '../sim/data.js';
import { powerCost, powerCd, count } from '../sim/rules.js';
import { provName } from '../sim/worldgen.js';
import { el, esc, patch, delegate } from './dom.js';
import { RI, SIGN, PI, num, rate, clock, secs } from './fmt.js';
import { sound } from './sound.js';
import { icon } from './icons.js';
import { unitIcon } from './attack.js';
import { gatherAll, gatherTick } from './groups.js';
import * as orders from '../sim/orders.js';
import { plural } from './fmt.js';

export const PKEYS = Object.keys(D.POWERS);
const MAIN = ['gold', 'food', 'wood', 'stone', 'faith', 'know'];

export function createHud(G) {
  const top = el('div#top'), res = el('div.res'), needs = el('div.needs'), clk = el('div.clock');
  const totals = el('div.realm-totals.plate',{title:'Войска с гарнизонами · жители'});
  top.append(res, totals, needs, clk);
  const ally = el('div#ally'), goal = el('div#goal.plate');
  const bot = el('div#bot'), task = el('div.task'), selq = el('div.selq'), pw = el('div.powers'), mm = el('div.mm'), mmc = el('canvas', { width: 220, height: 142, 'aria-label': 'Мини-карта' });
  const dock = el('nav.dock',{'aria-label':'Управление державой'});
  pw.hidden = true;
  mm.append(mmc); bot.append(task, selq, pw, dock, mm);
  const pop = el('div.pop.plate', { hidden: true, role: 'dialog' });
  G.root.append(top, ally, goal, bot, pop);
  let popFor = '', mmT = 0;

  function openPop(key, anchor, html) {
    if (popFor === key && !pop.hidden) { closePop(); return; }
    popFor = key; pop.hidden = false; pop._h = null; patch(pop, html); const r = anchor.getBoundingClientRect();
    const o = G.root.getBoundingClientRect(); pop.style.left = Math.max(4, Math.min(o.width - pop.offsetWidth - 4, r.left - o.left)) + 'px'; pop.style.top = (r.bottom + 4) + 'px'; pop.style.bottom = '';
    if (r.top > innerHeight / 2) { pop.style.top = ''; pop.style.bottom = (innerHeight - r.top + 4) + 'px'; }
  }
  function closePop() { pop.hidden = true; popFor = ''; }
  const outside = e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-pop]')) closePop(); };
  addEventListener('pointerdown', outside, true);

  function resHtml(pl) {
    return MAIN.map(r => {
      const v = pl.res[r], rt = pl.rate[r] || 0;
      const low = (r==='food'||r==='gold') && v<30 && rt<0;
      return `<button class="r${low?' low':''}" data-a="res" data-pop="1" title="${D.RN[r]} · ${Math.floor(v)} · ${rate(rt)}/с" aria-label="${D.RN[r]} ${num(v)}"><i class="art ${r}"></i><b>${num(v)}</b></button>`;
    }).join('') + '<button class="r" data-a="more" data-pop="1" aria-label="Все ресурсы" title="Все ресурсы и доходы">▾</button>';
  }
  function forecast(st) {
    const f = weatherAt(st, G.world, G.me.cap), w = floodForecast(st);
    const peace = st.time < st.opts.peace && !st.opts.earlyWar ? '<p>Мирное время · '+secs(st.opts.peace-st.time)+'</p>' : '';
    return (f ? `<h3>${f.name} · год ${f.year}</h3><p>Столица · ${f.zone} · ${f.temp} °C · ${f.weather}</p><p class="gold">${f.effect}</p>
      <p>Через ${secs(f.seconds)} · ${f.next}</p><p>До смены четверти года · ${secs(f.remaining)}</p><p>${f.freeze?'Малый ледниковый период · на снегу урожай ×0,75<br>':''}${tide(st).low?'Отлив · прибрежные проходы открыты':'Прилив · отмели затоплены'} · ${secs(tide(st).seconds)}</p><p>Осадки местные. Расход дров и пошив одежды — во вкладке «Город».</p>` : '<h3>Время партии</h3>') +
      (w ? `<p class="${w.active||w.warning?'warn':''}">${w.active?'Спад воды':'Паводок'} через ${secs(w.seconds)}</p>` : '') +
      peace + '<button data-a="sheetp" data-s="goals" class="btn sm">Цели партии</button>';
  }
  function render() {
    const st = G.st, pl = G.me; if (!st || !pl) return;
    patch(res, resHtml(pl));
    totals.hidden=G.R.cam.state.d<38;
    if(!totals.hidden) {
      let men=0, pop=0;
      for(const v of st.prov) if(v.o===G.pid) { men+=v.gar; pop+=v.pop; }
      for(const a of st.armies) if(a.o===G.pid) men+=count(a.u);
      patch(totals,icon('attack',{size:17})+Math.round(men)+icon('pop',{size:17})+Math.floor(pop));
    }
    const nd = (pl.need || []).slice(0, 1);
    patch(needs, nd.map((n, i) => `<button class="chip${n.hot ? ' hot' : ''}" data-a="need" data-i="${i}" data-pop="1" title="${esc(n.why || '')}">${esc(n.txt)}</button>`).join(''));
    const f = weatherAt(st, G.world, pl.cap), flood = floodForecast(st);
    const wet = flood?.active || flood?.warning;
    const sky = !f || /Ясно/.test(f.weather) ? '<i class="art sun"></i>' :
      '<i class="sky">'+icon(wet?'flood':f.snow?'snow':/Гроза/.test(f.weather)?'storm':/Ливень|Дождь/.test(f.weather)?'rain':'cloud',{size:30})+'</i>';
    patch(clk, `<button class="forecast${wet?' warn':''}" data-a="forecast" data-pop="1" title="Прогноз, паводки и мирное время">${sky}<span>${f ? f.temp+' °C · '+(flood?.active?'Паводок':f.weather.split(' · ')[0]) : 'Время партии'}<br>${clock(st.time)}</span></button>
      <button class="ib${st.paused ? ' on' : ''}" data-a="pause" title="Пауза для всех · P" aria-label="${st.paused ? 'Продолжить' : 'Пауза'}">${icon(st.paused ? 'play' : 'pause',{size:18})}</button>
      <button class="ib" data-a="speed" title="Скорость игры" aria-label="Скорость ×${String(st.speed).replace('.', ',')}">×${String(st.speed).replace('.', ',')}</button>
      <button class="ib" data-a="menu" title="Меню · Esc" aria-label="Меню">${icon('menu',{size:18})}</button>`);
    if (popFor==='forecast') patch(pop,forecast(st));
    const actions = [['build','Строить','B'],['list','Земли','L'],['econ','Казна','E'],['tech','Наука','T'],['dip','Союзы','Y'],['court','Двор','K'],['war','Война','F'],['scout','Разведка','R'],['powers','Силы','1–8']];
    patch(dock,actions.map(([id,label,key])=>{
      const on = id==='powers' ? !pw.hidden : id==='war' ? G.war.open : id==='build' ? G.build.visible : G.sheet===id;
      const offer = id==='dip' && st.offers.some(o=>o.to===G.pid) || id==='court' && (st.heroes||[]).some(h=>h.o===G.pid && (h.held>=0 || h.loyal<25));
      const art = id==='war' || id==='scout' || id==='build' || id==='court' ? '<i class="art svg">'+icon(id,{size:30})+'</i>' : '<i class="art '+(id==='powers'?'shield':id)+'"></i>';
      return `<button data-a="${id==='powers'?'powers':id==='war'?'war':id==='build'?'build':'sheet'}" data-s="${id}" aria-pressed="${on}" title="${label} · ${key}" aria-label="${label}">${art}<span class="dl">${label}</span>${offer?'<i class="dot" aria-label="есть предложение"></i>':''}</button>`;
    }).join(''));
    // союзники
    const mates = st.players.filter(p => p.id !== G.pid && p.team === pl.team && p.alive);
    patch(ally, mates.map(p => { const s = G.session.lobby?.slots?.find(x => x.pid === p.id), off = p.kind === 'human' && s && !s.connected;
      return `<div class="al plate" style="--c:${esc(p.color)}"><span class="nm" style="color:${esc(p.color)}">${SIGN[p.id % SIGN.length]} ${esc(p.name)}</span>${off ? '<span class="off">не в сети</span>' : ''}
      ${['gold', 'food', 'wood', 'stone', 'iron'].map(r => `<span title="${D.RN[r]}">${RI[r]} ${num(p.res[r])}</span>`).join(' ')}<button class="btn sm" data-a="give" data-to="${p.id}" data-pop="1">Дать</button></div>`; }).join(''));
    // цели
    const rivals = st.players.filter(p => p.alive && p.team !== pl.team);
    const target = rivals.find(p => p.pressure?.by === pl.id);
    const danger = pl.alive && pl.pressure;
    const decision = sharedVictory(G);
    patch(goal, '<button aria-label="Цели партии" style="background:none;border:0;padding:0;display:grid" data-a="sheet" data-s="goals">' +
      (decision ? 'Цели партии' : `<span>⚔ Держав соперников · <b>${rivals.length}</b></span>`) +
      (danger ? `<span class="warn">До нашей капитуляции · ${secs(LIMIT-danger.t)}</span>` :
       target ? `<span class="gold">${esc(target.name)} сдастся через ${secs(LIMIT-target.pressure.t)}</span>` :
       pl.embargo != null ? '<span>Эмбарго · −2 золота/с</span>' : '') + '</button>' + decision);
    goal.style.top = mates.length ? `calc(var(--top-h) + .6rem + ${ally.offsetHeight}px)` : '';
    // армии: крупные отряды плашками, мелочь и остальное в полном списке
    gatherTick(G);
    const my = st.armies.filter(a => a.o === G.pid);
    selq.hidden = !my.length;
    const order = my.slice().sort((a, b) => (b.bt ? 1 : 0) - (a.bt ? 1 : 0) || count(b.u) - count(a.u) || a.id - b.id);
    const big = order.filter((a, i) => i < SHOW && (a.bt || count(a.u) >= 5 || my.length <= SHOW));
    const rest = my.length - big.length;
    patch(selq, `<div class="armies">${big.map(chip).join('')}${my.length > 1 ? `<button class="ab army-list" data-a="armies" data-pop="1" title="Все войска и общий сбор">${icon('list', { size: 18 })}<span>${rest > 0 ? 'ещё ' + rest : 'все'}</span></button>` : ''}</div>`);
    if (popFor === 'armies') patch(pop, armiesHtml());
    // силы
    const now = st.time, combo = st.casts?.filter(c => now - c.t <= D.COMBO.win && !c.used && c.pid !== G.pid && G.mate(c.pid)) || [];
    patch(pw, PKEYS.map((k, i) => { const P = D.POWERS[k], c = powerCost(pl, k), left = Math.max(0, (pl.cd[k] || 0) - now), lock = P.era > pl.era, poor = pl.res.faith < c;
      const cb = combo.find(x => x.k !== k), why = lock ? `Нужна эпоха: ${D.ERAS[P.era].n}` : left > 0 ? `Перезарядка ${Math.ceil(left)} с` : poor ? `Нужно ${c} веры, есть ${Math.floor(pl.res.faith)}` : '';
      return `<button class="pw${G.mode?.power === k ? ' on' : ''}${cb && !lock && !left ? ' combo' : ''}" data-a="power" data-k="${k}" ${lock ? 'disabled' : ''} data-left="${cb ? Math.ceil(D.COMBO.win - (now - cb.t)) : ''}" title="${esc(P.n)} (${i + 1}): ${esc(P.d)}. Цена ${c} веры, перезарядка ${Math.round(powerCd(pl, k))} с.${why ? ' ' + why + '.' : ''}${cb ? ' Союзник применил силу — усиль её ×' + D.COMBO.k + '!' : ''}">
        <span class="k">${i + 1}</span><span class="gl">${PI[k]}</span><span class="nmw">${esc(P.n)}</span>${left > 0 ? `<span class="cd" style="transform:scaleY(${(left / powerCd(pl, k)).toFixed(3)})"></span>` : ''}</button>`; }).join(''));
    const t = performance.now(); if (t - mmT > 900) { mmT = t; drawMini(); } else drawView();
    if (!pop.hidden && popFor.startsWith('more')) patch(pop, moreHtml(pl));
  }
  const SHOW = 5;
  const stateOf = a => a.bt ? ['attack', 'в бою'] : a.plan ? ['gather', 'сбор'] : a.to >= 0 || a.path.length ? ['move', 'в пути'] : orders.stanceOf ? [{ attack: 'attack', defend: 'defend', hold: 'hold' }[orders.stanceOf(a)], orders.STANCES[orders.stanceOf(a)].toLowerCase()] : ['hold', 'стоит'];
  function chip(a) {
    const [ic, txt] = stateOf(a), sel = G.view.sel.army === a.id || G.view.group.includes(a.id);
    return `<button class="ab${sel ? ' sel' : ''}${a.bt ? ' fight' : ''}" data-a="army" data-id="${a.id}" title="${esc(provName(G.world, a.p))}: ${txt}" aria-label="Отряд ${Math.round(count(a.u))}, ${txt}">
      ${unitIcon(a.u, 20)}<b>${Math.round(count(a.u))}</b><span class="st ${ic}">${icon(ic, { size: 14 })}</span>${a.sup < .5 ? icon('warn', { size: 14, cls: 'bad', title: 'Нет снабжения' }) : ''}</button>`;
  }
  function gatherTo() { const p = G.sel.p, v = G.st.prov[p]; return p >= 0 && v && v.o >= 0 && G.isAlly(v.o) ? p : G.me.cap; }
  function armiesHtml() {
    const st = G.st, my = st.armies.filter(a => a.o === G.pid).sort((a, b) => count(b.u) - count(a.u) || a.id - b.id), p = gatherTo();
    const total = my.reduce((n, a) => n + Math.round(count(a.u)), 0);
    return `<h3>Войска · ${plural(my.length, 'отряд', 'отряда', 'отрядов')}, ${plural(total, 'боец', 'бойца', 'бойцов')}</h3>
      <div class="fix"><button class="btn main sm" data-a="gather">${icon('gather', { size: 16 })} Собрать всех: ${esc(provName(G.world, p))}</button><button class="btn sm" data-a="selall">Выбрать всех</button></div>
      <p class="why">Сбор идёт в выбранную свою землю, иначе в столицу. Пришедшие отряды объединятся.</p>
      <ul class="alist scroll">${my.map(a => { const [ic, txt] = stateOf(a); return `<li><button class="it" data-a="army" data-id="${a.id}"><i class="ico">${unitIcon(a.u)}</i><span class="g"><b>${Math.round(count(a.u))} · ${esc(provName(G.world, a.p))}</b><span>${icon(ic, { size: 14 })} ${txt}</span></span></button></li>`; }).join('')}</ul>`;
  }
  const moreHtml = pl => `<h3>Запасы</h3><div class="kv">${D.RES.map(r => `<dt>${RI[r]} ${D.RN[r]}</dt><dd>${Math.floor(pl.res[r])} <span class="${(pl.rate[r] || 0) < 0 ? 'neg' : 'pos'}">${rate(pl.rate[r])}/с</span></dd>`).join('')}
    <dt>Склад</dt><dd>до ${num(pl.store)} каждого (кроме золота, веры, знаний)</dd><dt>Жители</dt><dd>${Math.floor(pl.pop || 0)}, войско ${Math.floor(pl.sol || 0)}</dd></div><div class="fix"><button class="btn sm" data-a="sheetp" data-s="econ">Казна</button></div>`;

  // мини-карта
  let mmImg = null;
  function drawMini() {
    const st = G.st, w = G.world, c = mmc, x = c.getContext('2d'), W = c.width, H = c.height, bit = 1 << G.team();
    x.fillStyle = '#1f3c48'; x.fillRect(0, 0, W, H);
    const sx = W / (2 * w.HW), sz = H / (2 * w.HH), rx = Math.max(2, 11 * sx), rz = Math.max(2, 10 * sz);
    for (let p = 0; p < w.nP; p++) { const v = st.prov[p], pr = w.prov[p]; if (!w.land[p]) continue; const seen = v.seen & bit;
      x.fillStyle = !seen ? '#42504c' : v.o >= 0 ? st.players[v.o].color : '#ac9e83';
      x.globalAlpha = seen && !(v.vis & bit) ? .55 : 1; x.fillRect((pr.x + w.HW) * sx - rx / 2, (pr.z + w.HH) * sz - rz / 2, rx, rz); }
    x.globalAlpha = 1;
    function dot(p, color, size) {
      const pr = w.prov[p];
      x.fillStyle=color; x.beginPath();
      x.arc((pr.x+w.HW)*sx,(pr.z+w.HH)*sz,size,0,Math.PI*2);
      x.strokeStyle='#132325'; x.stroke(); x.fill();
    }
    for (const p of st.shrine?.list || []) dot(p,'#ffce56',2.4);
    for (const p of G.me.pressure?.ports || []) dot(p,'#ff8852',4);
    for (const pl of st.players) if (pl.alive && (st.prov[pl.cap].seen & bit)) {
      dot(pl.cap,pl.id===G.pid?'#ffffff':pl.color,4);
      dot(pl.cap,pl.color,2.4);
    }
    for (const b of st.battles) if (st.prov[b.p].vis & bit) dot(b.p,'#fa6744',3);
    x.globalAlpha = 1; mmImg = x.getImageData(0, 0, W, H); drawView();
  }
  function drawView() {
    if (!mmImg) return; const c = mmc, x = c.getContext('2d'), w = G.world, s = G.R.cam.state; x.putImageData(mmImg, 0, 0);
    const sx = c.width / (2 * w.HW), sz = c.height / (2 * w.HH), hw = s.d * .75, hh = s.d * .5;
    x.strokeStyle = '#ECE3CF'; x.lineWidth = 1.5; x.strokeRect((s.x - hw + w.HW) * sx, (s.z - hh + w.HH) * sz, hw * 2 * sx, hh * 2 * sz);
  }
  let mmDrag = false; const mmGo = e => { const r = mmc.getBoundingClientRect(), w = G.world; G.R.cam.set({ x: ((e.clientX - r.left) / r.width * 2 - 1) * w.HW, z: ((e.clientY - r.top) / r.height * 2 - 1) * w.HH }); };
  mmc.addEventListener('pointerdown', e => { mmDrag = true; mmc.setPointerCapture(e.pointerId); mmGo(e); });
  mmc.addEventListener('pointermove', e => { if (mmDrag) mmGo(e); }); mmc.addEventListener('lostpointercapture', () => { mmDrag = false; });
  mmc.title = 'Золото — святыни, оранжевый — блокада наших портов, красный — бои. Нажми для перемещения';

  const onAct = (a, d, e, t) => {
    const st = G.st, pl = G.me; if (!st || !pl) return;
    if (a==='forecast') return openPop('forecast', t, forecast(st));
    if (a==='powers') { pw.hidden = !pw.hidden; G.dirty(); return; }
    if (a==='build') { pw.hidden = true; return G.build.open(); }
    if (a==='war') { pw.hidden = true; return G.war.toggle(); }
    if (a==='armies') return openPop('armies', t, armiesHtml());
    if (a==='gather') { const p = gatherTo(); const r = gatherAll(G, p); closePop(); G.focus(p, 45); G.feed.toast(r.sent ? 'Отряды идут в ' + provName(G.world, p) + ': ' + r.sent : r.reason || 'Все уже здесь'); return; }
    if (a==='selall') { const ids = st.armies.filter(x => x.o === G.pid).map(x => x.id); closePop(); G.input.selectArmies(ids); return; }
    pw.hidden = true;
    if (a === 'res') return openPop('more',t,moreHtml(pl));
    if (a === 'more') return openPop('more', t, moreHtml(pl));
    if (a === 'need') { const n = pl.need[+d.i]; if (!n) return; return openPop('need' + d.i, t, `<h3>${n.hot ? '<span class="warn">!</span> ' : ''}${esc(n.txt)}</h3><p class="why">${esc(n.why || '')}</p><div class="fix">${n.fix ? `<button class="btn main sm" data-a="fix" data-k="${esc(n.fix)}">${{ econ: 'Открыть казну', list: 'Список провинций' }[n.fix] || 'Решить'}</button>${['farm', 'mine', 'lumber', 'store'].includes(n.fix) ? `<button class="btn sm" data-a="fixs" data-k="${esc(n.fix)}">Показать</button>` : ''}` : ''}</div>`); }
    if (a === 'fix' || a === 'fixs') { closePop(); return G.fix(d.k, a === 'fixs'); }
    if (a === 'pause') return G.send({ t: 'pause', v: !st.paused });
    if (a === 'speed') { const L = [.5, 1, 2, 4]; return G.send({ t: 'speed', v: L[(L.indexOf(st.speed) + 1) % 4] }); }
    if (a === 'sheet') return G.openSheet(d.s);
    if (a === 'sheetp') { closePop(); return G.openSheet(d.s); }
    if (a === 'menu') return G.menu.toggle();
    if (a === 'army' && e.shiftKey) return G.input.toggleArmy(+d.id);
    if (a === 'army') { const ar = G.army(+d.id); if (!ar) return; if (G.view.sel.army === ar.id) G.focus(ar.p, 45); G.select({ army: ar.id, p: ar.p }); sound.play('click'); return; }
    if (a === 'power') { G.setMode(G.mode?.power === d.k ? null : { power: d.k }); sound.play('click'); return; }
    if (a === 'give') { const to = +d.to, p = st.players[to]; return openPop('give' + to, t, `<h3>Дать: ${esc(p.name)}</h3><p class="why">Союзнику — без пошлины.</p><div class="list">${['gold', 'food', 'wood', 'stone', 'iron', 'weap', 'faith', 'know'].map(r => `<div class="row"><span style="width:7rem">${RI[r]} ${D.RN[r]}</span>${[.25, .5, 1].map(k => `<button class="btn sm" data-a="gv" data-to="${to}" data-r="${r}" data-k="${k}" ${pl.res[r] < 1 ? 'disabled' : ''}>${k * 100}%</button>`).join('')}<span class="why">${num(pl.res[r])}</span></div>`).join('')}</div>`); }
    if (a === 'gv') { const n = Math.floor(pl.res[d.r] * +d.k); if (n > 0) G.send({ t: 'give', to: +d.to, r: d.r, n }); closePop(); return; }
  };
  for (const n of [top, ally, bot, pop]) delegate(n, 'click', onAct);
  delegate(goal,'click',(a,d)=>a==='sheet' ? G.openSheet('goals') : treatyAction(G,a,d));
  return { destroy: () => removeEventListener('pointerdown', outside, true), render, closePop, taskBox: task, get popOpen() { return !pop.hidden; } };
}
