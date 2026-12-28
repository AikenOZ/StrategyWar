import { createSession, inviteLink, roomFromUrl, getUid, saves, isRoom } from './net/index.js';
import { matchAdapter, configure, matchSlots, BUILD } from './match.js';
import { createRenderer } from './render/index.js';
import { createLobby } from './ui/lobby.js';
import { createGameUI } from './ui/game.js';
import { musicTrack } from './ui/music.js';
import { preview } from './ui/preview.js';
import { SIZES } from './sim/worldgen.js';
import { initDevice } from './ui/device.js';

initDevice();

const canvas = document.querySelector('#map'), front = document.querySelector('#front'), root = document.querySelector('#ui');
const uid = getUid(), me = c => ({ uid, name: c.name.trim().slice(0, 24) || 'Правитель' });
let session, game, renderer, ui, backdrop, saveData, room = roomFromUrl(), timer;
const defer = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const link = () => inviteLink(session.room);
const meta = () => ({ label: SIZES[session.state.size].n + ' карта · ' + Math.floor(session.state.time / 60) + ' мин · ' + session.state.players.length + ' держав' });
async function save(auto) {
  if (!session?.started) return;
  try {
    if (auto) await saves.autosave(meta(), session.dump());
    else { await saves.put('manual-' + session.gid, meta(), session.dump()); ui?.feed.toast('Партия сохранена'); }
  } catch (e) { ui?.feed.toast('Не удалось сохранить. ' + e.message, { bad: true }); }
}
function stop() {
  clearInterval(timer); ui?.destroy(); renderer?.dispose(); session?.close();
  ui = renderer = session = game = null; root.hidden = true;
}
async function menu(err = '') {
  stop(); history.replaceState(null, '', location.pathname + location.search.replace(/([?&])room=[^&]+/, '$1').replace(/[?&]$/, ''));
  room = null; saveData = null;
  musicTrack('menu');
  lobby.go('menu', { err });
  if (!backdrop) { try { backdrop = preview(canvas); } catch (e) { console.warn(e); } }
  const list = await saves.list().catch(() => []);
  if (lobby.screen === 'menu') lobby.upd({ saves: list });
}
async function copy() {
  try { await navigator.clipboard.writeText(link()); if (ui) ui.feed.toast('Ссылка скопирована'); else lobby.upd({ copied: true }); }
  catch {
    const field = front.querySelector('.link input') || root.querySelector('.link input');
    field?.focus(); field?.select();
    if (ui) ui.feed.toast('Скопируйте выделенную ссылку'); else lobby.upd({ err: 'Скопируйте ссылку вручную.' });
  }
}
function enter(s) {
  if (s !== session) return;
  if (ui) { lobby.hide(); return; }
  try {
    if (s.pid < 0 || !s.state.players[s.pid]) throw Error('Свободных мест нет');
    backdrop?.(); backdrop = null;
    renderer = createRenderer(canvas, game.world);
    ui = createGameUI({ root, canvas, world: game.world, session: s, renderer, app: {
      exit: async () => { if (!s.state.over) await save(true); menu(); },
      save: () => save(false), export: () => saves.exportFile(s.dump()), link, copy
    } });
    lobby.hide();
    if (s.state.over) ui.menu.over();
    timer = setInterval(() => { if (!s.state.over && !s.state.paused) save(true); }, 90000);
  } catch (e) { console.error(e); menu('Не удалось открыть карту. ' + e.message); }
}

async function setup(role, cfg, loaded = false) {
  stop();
  lobby.go(role === 'guest' ? 'wait' : 'loading', { connecting: true, txt: role === 'solo' ? 'Готовим земли…' : 'Открываем комнату…' });
  await defer();
  try {
    const player = me(cfg);
    game = matchAdapter();
    const s = session = createSession({ role, build: BUILD, room: role === 'guest' ? room : undefined, me: player, game,
      slots: role === 'guest' ? undefined : matchSlots(player, cfg) });
    s.on('lobby', () => {
      if (s !== session || s.started) return;
      if (role === 'guest') lobby.upd({ session: s, connecting: false });
      if (lobby.screen === 'host') lobby.upd({ session: s });
    });
    s.on('started', () => enter(s));
    s.on('error', e => {
      if (s !== session) return;
      if (e.code.startsWith('refuse')) lobby.go('lost', { msg: e.msg });
      else if (ui) ui.feed.toast(e.msg, { bad: true });
    });
    s.on('lost', data => { if (s === session) lobby.go('lost', { ...data, retry: true }); });
    s.on('lag', e => { if (e.on) ui?.feed.toast((e.name || 'Ведущий') + ' отстаёт'); });
    s.on('peer', e => {
      if (e.type === 'host-gone') ui?.feed.toast('Связь прервалась. Восстанавливаем…');
      if (e.type === 'leave' || e.type === 'back') ui?.feed.toast(e.name + (e.type === 'leave' ? ' вышел' : ' вернулся'));
    });
    await s.ready;
    if (session !== s || role === 'guest') return;
    if (!loaded) configure(s, cfg, player);
    if (role === 'solo') { if (loaded) s.loadFrom(saveData); else s.start(); }
    else {
      room = s.room;
      if (loaded) { s.loadFrom(saveData); if (!s.state.paused) s.pause(); ui?.menu.toggle(true); }
      else lobby.go('host', { session: s, link: link() });
    }
  } catch (e) { menu(e.message); }
}
async function pick(str, label) {
  if (!str) return lobby.upd({ err: 'Сохранение не найдено' });
  try {
    const data = JSON.parse(str);
    if (data.pantheon !== 1 || typeof data.state !== 'string' || !Array.isArray(data.slots) || !data.slots.some(x => x.kind === 'human')) throw Error('Неизвестный формат');
    saveData = str;
    if (data.slots.filter(x => x.kind === 'human').length === 1) return setup('solo', lobby.cfg, true);
    lobby.go('pick', { label });
  } catch (e) { lobby.upd({ err: e.message }); }
}
const lobby = createLobby(front, {
  menu: () => menu(), solo: c => setup('solo', c), friend: c => setup('host', c),
  join: c => setup('guest', c), retry: c => setup('guest', c),
  code: () => {
    const value = front.querySelector('#roomCode').value.trim();
    let url;
    try { url = new URL(value); } catch {}
    const raw = (url ? roomFromUrl(url) || '' : value.replace(/^#/, '')).toLowerCase();
    const id = raw.startsWith('pantheon-') ? raw : 'pantheon-' + raw;
    if (!isRoom(id)) return lobby.upd({ err: 'Введите 8 знаков кода или ссылку приглашения' });
    if (url) {
      const relay = url.searchParams.get('relay'), target = new URL(location.href);
      if (relay && !/^wss?:\/\//.test(relay)) return lobby.upd({err:'Некорректный адрес сервера комнаты'});
      if (relay) target.searchParams.set('relay', relay);
      else target.searchParams.delete('relay');
      history.replaceState(null, '', target);
    }
    room = id; lobby.go('join');
  },
  cfgChanged: c => { if (session?.role === 'host' && !session.started) configure(session, c, me(c)); },
  gdom: (_, d) => session.edit({ domain: d.v }),
  start: async () => {
    const s = session;
    if (!s || s.started) return;
    lobby.go('loading', { txt: 'Создаём мир…' }); await defer();
    try { if (s === session) s.start(); } catch (e) { menu(e.message); }
  },
  copy,
  takeover: async () => {
    try { await session.takeOver(); lobby.hide(); session.pause(true); ui.menu.toggle(true); }
    catch (e) { lobby.upd({ err: e.message }); }
  },
  cont: async (_, d) => { try { const rec = await saves.get(d.slot); await pick(rec?.str, rec?.meta?.label); } catch (e) { lobby.upd({err:e.message}); } },
  import: () => {
    const f = document.createElement('input'); f.type = 'file'; f.accept = '.gz,.json,.pantheon';
    f.onchange = async () => { try { if (f.files.length) await pick(await saves.importFile(f.files[0]), f.files[0].name); } catch (e) { lobby.upd({ err: e.message }); } };
    f.click();
  },
  pickSolo: c => setup('solo', c, true), pickHost: c => setup('host', c, true)
});
if (room) lobby.go('join'); else menu();
