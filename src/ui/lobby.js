// Меню, лобби хоста, вход по ссылке. Настройки свёрнуты под «Изменить».
import * as D from '../sim/data.js';
import { SIZES } from '../sim/worldgen.js';
import { esc, patch, delegate } from './dom.js';
import { botCount } from '../match.js';
import { PROFILES } from '../ai/profiles.js';
import { LVN } from './fmt.js';
import { sound } from './sound.js';
import { bindMusic, musicControls, musicTrack } from './music.js';

const KEY = 'pantheon.cfg';
const MODES = { free: 'Свободные союзы', coop: 'Все вместе', pairs: 'По парам' };
export const defaults = { season: 0, campaign: 1, name: '', size: 0, mode: 'free', ai: 4, level: 1, domain: 'harvest', speed: 1, peace: 180 };
export function loadCfg() {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
  const cfg = { ...defaults, ...c, ai: botCount(c.ai) };
  delete cfg.islands;
  for (const [k, list] of Object.entries({ season: [0,1,2,3], campaign: [0,1], mode: Object.keys(MODES), size: [0,1,2,3], level: [0,1,2,3], speed: [.5,1,2,4], peace:[0,180,480], domain: Object.keys(D.DOMAINS) }))
    if (!list.includes(cfg[k])) cfg[k] = defaults[k];
  cfg.name = String(cfg.name || '').slice(0,24);
  return cfg;
}
export function saveCfg(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch {} }
const when = t => new Date(t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

export function createLobby(front, act) {
  const root = document.createElement('div'); root.className = 'lobby'; front.appendChild(root);
  const card = document.createElement('div'); card.className = 'card plate'; root.appendChild(card);
  let cfg = loadCfg(), screen = 'menu', data = {}, open = false;
  if (!D.DOMAINS[cfg.domain]) cfg.domain = 'harvest';
  const set = (k, v) => { cfg[k] = v; saveCfg(cfg); act.cfgChanged?.(cfg); render(); };

  function settingsHtml(host) {
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, t]) => `<button data-a="set" data-k="${k}" data-v="${v}" class="${String(cfg[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    return `<details ${open ? 'open' : ''} data-a="det"><summary>Настроить партию · ${SIZES[cfg.size].n} карта · ${LVN[cfg.level]} ИИ</summary>
      <div class="field"><span class="lbl">Старт</span>${seg('campaign', [[1,'С шалаша'],[0,'Готовое царство']])}<span class="why">${cfg.campaign ? 'Одна земля, пять жителей.' : 'Три земли и армия.'} Игра без ограничения времени.</span></div>
      <div class="field"><span class="lbl">Начальный сезон на севере</span>${seg('season', ['Весна','Лето','Осень','Зима'].map((n,i)=>[i,n]))}<span class="why">${['Оттепель ускоряет рост посевов. На восьмой минуте разольются реки.','Солнечное начало для ферм и каменоломен. Береги запасы на случай засухи.','Богатый урожай. Будет 15 минут на подготовку к зиме.','Фермы дают меньше еды. Выгодно охотиться.'][cfg.season]} Сезон длится 15 игровых минут. На юге сезоны противоположны. У экватора всегда тепло, у полюсов лежит снег.</span></div>
      <div class="field"><span class="lbl">География</span><span class="why">Все державы начинают на одном материке. Отправляй корабли исследовать архипелаги. С III эпохи можно основать заморскую колонию.</span></div>
      <div class="field"><span class="lbl">Размер карты</span>${seg('size', SIZES.map((s, i) => [i, s.n]))}<span class="why">${SIZES[cfg.size].nP.toLocaleString('ru-RU')} провинций с морем · ${SIZES[cfg.size].nT.toLocaleString('ru-RU')} клеток</span></div>
      ${host ? `<div class="field"><span class="lbl">Игроки</span>${seg('mode', Object.entries(MODES))}<span class="why">${cfg.mode === 'free' ? 'У каждого своё царство. Можно договариваться, разрывать союзы и воевать.' : cfg.mode === 'pairs' ? 'Первый и третий против второго и четвёртого.' : 'Общая разведка для всех людей. У каждого своя казна.'} В финале союзники могут разделить победу или предать друг друга.</span></div>` : ''}
      <div class="field"><span class="lbl">Независимые правители</span>${seg('ai', [4, 5, 6].map(n => [n, n]))}</div>
      <div class="field"><span class="lbl">Сила ИИ</span>${seg('level', LVN.map((n, i) => [i, n]))}<span class="why">${['Медленнее строят и реже нападают.', 'Развивают земли, заключают союзы и оценивают силы соседей.', 'Быстрее реагируют на угрозы и подбирают состав войск.', 'Собирают крупные армии и раньше начинают наступление.'][cfg.level]} Без стартовых бонусов.</span></div>
      <div class="field"><span class="lbl">До объявления войн</span>${seg('peace', [[0,'Сразу'],[180,'3 минуты'],[480,'8 минут']])}</div>
      <div class="field"><span class="lbl">Твой покровитель</span><div class="dom">${Object.entries(D.DOMAINS).map(([k, d]) => `<button data-a="set" data-k="domain" data-v="${k}" class="${cfg.domain === k ? 'on' : ''}"><b>${esc(d.n)}</b><span>${esc(d.d)}</span></button>`).join('')}</div>
        <span class="why">Покровитель даёт постоянный бонус и вдвое ускоряет две свои силы. Союзникам выгодно брать разных.</span></div>
      <div class="field"><span class="lbl">Скорость</span>${seg('speed', [[.5, '×0,5'], [1, '×1'], [2, '×2'], [4, '×4']])}</div>
    </details>`;
  }
  const nameField = () => `<div class="field"><label for="nm">Как тебя звать</label><input id="nm" data-f="nm" type="text" maxlength="24" autocomplete="nickname" placeholder="Например, Сварог" value="${esc(cfg.name)}"></div>`;
  const errHtml = () => data.err ? `<div class="err" role="alert">${esc(data.err)}</div>` : data.ok ? `<div class="okmsg">${esc(data.ok)}</div>` : '';
  const slotsHtml = (s, lob) => `<ul class="slots">${lob.slots.filter(x => x.kind !== 'closed').map(x => { const i = lob.slots.indexOf(x);
    return `<li style="--c:${esc(x.color || '#9AA6A0')}"><span class="nm">${x.kind === 'open' ? '<span class="muted">свободно</span>' : esc(x.name || 'Игрок')}${i === s.mySlot ? ' (ты)' : ''}</span><span class="why">${x.kind === 'ai' ? PROFILES[i - 4]?.style + ' · ' + LVN[x.level] : x.kind === 'human' ? (x.connected ? 'в комнате' : 'не в сети') : ''}${x.kind !== 'open' ? ', команда ' + (x.team + 1) : ''}</span></li>`; }).join('')}</ul>`;

  function render() {
    let h = '';
    if (screen === 'menu') {
      const sv = data.saves || [];
      h = `<div class="edict"><img src="./assets/icon.svg" width="32" height="32"> Стратегия в реальном времени</div><h1 class="title">Пантеон</h1><p class="lead">Завоюй соперников или вынуди их сдаться осадой, блокадой и эмбарго.</p>
        ${nameField()}
        <div class="acts">
          <button class="btn main" data-a="solo">Играть одному<small>${cfg.campaign ? "С шалаша" : "Царство"} · ${cfg.ai} правител${cfg.ai === 4 ? 'я' : 'ей'} · ${SIZES[cfg.size].n} карта</small></button>
          <button class="btn" data-a="friend">Создать комнату<small>До 4 игроков + ${cfg.ai} ИИ · ${MODES[cfg.mode]}</small></button>
          ${sv.length ? `<button class="btn" data-a="cont" data-slot="${esc(sv[0].slot)}">Продолжить<small>${esc(sv[0].meta?.label || 'последняя партия')}, ${when(sv[0].at)}</small></button>` : ''}
          <button class="btn ghost" data-a="import">Загрузить из файла</button>
        </div>
        ${sv.length > 1 ? `<details><summary>Другие сохранения (${Math.min(7, sv.length - 1)})</summary><div class="saves">${sv.slice(1, 8).map(s => `<button class="btn sm" data-a="cont" data-slot="${esc(s.slot)}">${esc(s.meta?.label || s.slot)}, ${when(s.at)}</button>`).join('')}</div></details>` : ''}
        ${musicControls()}${settingsHtml(true)}${errHtml()}
        <div class="link room-code"><input id="roomCode" data-f="code" maxlength="300" autocomplete="off" placeholder="Код или ссылка друга" aria-label="Код комнаты"><button class="btn sm" data-a="code">Войти</button></div>`;
    } else if (screen === 'host') {
      const s = data.session, lob = s?.lobby, friend = lob?.slots.some((x, i) => i !== s.mySlot && x.kind === 'human' && x.connected);
      h = `<h2>Совет правителей</h2>
        <p class="lead">${data.copied ? 'Ссылка скопирована.' : 'Пригласи до трёх друзей. Вход по коду или ссылке.'}</p>
        <div class="gold">Код комнаты · ${esc(s.room.slice(9))}</div>
        <div class="link"><input readonly value="${esc(data.link || '')}" aria-label="Ссылка для друга"><button class="btn" data-a="copy">Скопировать</button></div>
        ${lob ? slotsHtml(s, lob) : ''}
        ${data.loaded ? '' : settingsHtml(true)}
        <div class="row" style="margin-top:1rem"><button class="btn ghost" data-a="menu">Назад</button><span class="sp"></span>
        <button class="btn main" data-a="start">${friend ? 'Начать' : 'Начать одному'}</button></div>${errHtml()}`;
    } else if (screen === 'join') {
      h = `<h1 class="title">Пантеон</h1><p class="lead">${data.back ? 'Ты возвращаешься в партию.' : 'Друг зовёт тебя в свою партию.'}</p>${nameField()}
        <div class="acts"><button class="btn main" data-a="join">Войти</button>${data.hostSave ? '<button class="btn" data-a="rehost">Я хост — вернуть свою партию</button>' : ''}<button class="btn ghost" data-a="menu">Своя игра</button></div>${errHtml()}`;
    } else if (screen === 'wait') {
      const s = data.session, lob = s?.lobby;
      const opts = lob?.cfg?.opts;
      h = `<h2>${data.connecting ? '<span class="spinner"></span> Подключаемся…' : 'Ты в комнате'}</h2>
        <p class="lead">${data.connecting ? 'Ищем игру друга. Это до 10 секунд.' : 'Ждём начала партии.'}</p>
        ${opts ? `<div class="recipe">${esc(SIZES[lob.cfg.size]?.n)} карта · ${['Весна','Лето','Осень','Зима'][opts.season] || 'Без сезонов'} · ${opts.campaign ? "С шалаша" : "Царство"} · ${esc(MODES[opts.mode])} · ×${esc(opts.speed)}<br>${opts.peace ? 'Мирное время · '+Number(opts.peace)/60+' мин' : 'Войны доступны сразу'}</div>` : ''}
        ${!data.connecting && lob?.slots?.length ? slotsHtml(s, lob) + `<div class="field"><span class="lbl">Твой покровитель</span><div class="dom">${Object.entries(D.DOMAINS).map(([k, d]) => `<button data-a="gdom" data-v="${k}" class="${lob.slots[s.mySlot]?.domain === k ? 'on' : ''}"><b>${esc(d.n)}</b><span>${esc(d.d)}</span></button>`).join('')}</div></div>` : ''}
        <div class="row"><button class="btn ghost" data-a="menu">Выйти</button></div>${errHtml()}`;
    } else if (screen === 'lost') {
      h = `<h2>${esc(data.title || 'Связь потеряна')}</h2><p class="lead">${esc(data.msg || '')}</p>
        <div class="acts">${data.canTakeOver ? '<button class="btn main" data-a="takeover">Продолжить игру у себя<small>Ты станешь хостом, друг войдёт по новой ссылке</small></button>' : ''}
        ${data.retry ? '<button class="btn" data-a="retry">Попробовать снова</button>' : ''}
        <button class="btn ghost" data-a="menu">В главное меню</button></div>${errHtml()}`;
    } else if (screen === 'loading') {
      h = `<h2><span class="spinner"></span> ${esc(data.txt || 'Создаём мир…')}</h2><p class="lead">${esc(data.sub || '')}</p>`;
    } else if (screen === 'pick') {
      h = `<h2>Как продолжить?</h2><p class="lead">${esc(data.label || '')}</p><div class="acts">
        <button class="btn main" data-a="pickSolo">Одному<small>Места друзей подождут их</small></button><button class="btn" data-a="pickHost">С другом<small>Создадим комнату, друг войдёт по ссылке на своё место</small></button>
        <button class="btn ghost" data-a="menu">Назад</button></div>`;
    }
    root.dataset.screen = screen; patch(card, h);
  }
  bindMusic(card);
  musicTrack('menu');
  delegate(card, 'click', (a, d) => {
    sound.unlock(); sound.play('click');
    const name = (card.querySelector('#nm')?.value ?? cfg.name ?? '').trim().slice(0, 24); if (name !== cfg.name) { cfg.name = name; saveCfg(cfg); }
    if (a === 'det') return; if (a === 'set') open = true;
    if (a === 'set') return set(d.k, d.k === 'mode' || d.k === 'domain' ? d.v : +d.v);
    act[a]?.(cfg, d);
  });
  card.addEventListener('toggle', e => { if (e.target.dataset?.a === 'det') open = e.target.open; }, true);
  card.addEventListener('input', e => { if (e.target.id === 'nm') { cfg.name = e.target.value.slice(0, 24); saveCfg(cfg); } });
  card.addEventListener('keydown', e => { if (e.code === 'Enter' && e.target.id === 'roomCode') card.querySelector('[data-a=code]')?.click(); if (e.code === 'Enter' && e.target.id === 'nm') { e.preventDefault(); card.querySelector('.btn.main')?.click(); } });

  return {
    get cfg() { return cfg; },
    go(s, d = {}) { screen = s; data = { ...d }; root.hidden = false; card._h = null; render(); if (s === 'menu' || s === 'join') setTimeout(() => { const n = card.querySelector('#nm'); if (n && !n.value && matchMedia('(pointer:fine)').matches) n.focus(); }, 50); },
    upd(d) { Object.assign(data, d); render(); },
    hide() { root.hidden = true; },
    get screen() { return root.hidden ? '' : screen; },
  };
}
