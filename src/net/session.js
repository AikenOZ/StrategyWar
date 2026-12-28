// Сессия: одна точка входа для одиночной игры, хоста и гостя. Правил игры не знает — работает через адаптер game.
import { createClock } from './clock.js';
import { roomId, isRoom } from './proto.js';
import { defaultLobby, uidHash } from './lobby.js';
import { hostSide, speedOf } from './host.js';
import { guestSide } from './guest.js';

const EVENTS = ['lobby', 'started', 'tick', 'peer', 'lag', 'lost', 'resync', 'error', 'chat'];

export function createSession(o) {
  const { role = 'solo', game, build = 'dev' } = o;
  if (!['solo', 'host', 'guest'].includes(role)) throw new Error('role: solo | host | guest');
  for (const k of ['create', 'step', 'hash', 'serialize', 'deserialize']) if (typeof game?.[k] !== 'function') throw new Error('game.' + k + ' нужен');
  if (role === 'guest' && !isRoom(o.room)) throw new Error('Неверная ссылка на игру');
  if (role !== 'solo' && !o.transport) throw new Error('Нужен transport');
  const ls = new Map(EVENTS.map(e => [e, new Set()]));
  const S = {
    role, game, build: String(build).slice(0, 64), transport: o.transport, me: { name: String(o.me?.name || 'Игрок').slice(0, 24), uid: o.me?.uid },
    frameMs: o.frameMs || 200, retryMs: o.retryMs, clock: o.clock || createClock(), log: o.log,
    lobby: null, mySlot: 0, started: false, state: null, turn: 0, lastFrameAt: 0, gid: '',
    newGid: () => roomId().slice(9) + Date.now().toString(36).slice(-4),
    emit(e, d) { for (const f of ls.get(e) || []) { try { f(d); } catch (err) { console.error(err); } } },
  };
  if (!S.me.uid || typeof S.me.uid !== 'string') throw new Error('me.uid нужен (см. getUid)');
  S.lobby = role === 'guest' ? { room: o.room, cfg: {}, slots: [] } : defaultLobby(S.me, role === 'host' ? (isRoom(o.room) ? o.room : roomId()) : '');
  if (o.slots && role !== 'guest') S.lobby.slots = o.slots;
  let side = role === 'guest' ? guestSide(S) : hostSide(S), closed = false;

  // В одиночной игре вырезаем время в меню из часов ведущего. Обычная
  // пауза остаётся в состоянии партии, временная не попадает в сохранение.
  let menuAt = null, excluded = 0;
  const gameNow = () => (menuAt ?? S.clock.now()) - excluded;
  S.clock.start(now => { if (!closed && menuAt === null) side.onClock(now - excluded); });
  const ready = side.open().catch(e => { if (role !== 'guest') S.emit('error', { code: 'host', msg: e.message }); throw e; });
  ready.catch(() => session.close()); // не соединились — сессия мертва, UI создаёт новую

  const hostOnly = n => { if (S.role === 'guest') throw new Error(n + ': только у хоста'); };
  const session = {
    ready,
    get role() { return S.role; }, get state() { return S.state; }, get turn() { return S.turn; }, get started() { return S.started; },
    get lobby() { return S.lobby; }, get mySlot() { return S.mySlot; }, get room() { return S.lobby.room; },
    get pid() { return S.lobby.slots[S.mySlot]?.pid ?? -1; }, get gid() { return S.gid; },
    /** Доля пути от последнего кадра к следующему, 0..1 — для плавной отрисовки. */
    menuPause(open) {
      if (S.role !== 'solo' || !S.started) return;
      if (open) menuAt ??= S.clock.now();
      else if (menuAt !== null) { excluded += S.clock.now() - menuAt; menuAt = null; }
    },
    alpha() { if (!S.started) return 0; const iv = S.frameMs / speedOf(S.state); return S.state?.paused ? 1 : Math.min(1, Math.max(0, (gameNow() - S.lastFrameAt) / iv)); },
    on(e, f) { if (!ls.has(e)) throw new Error('нет события ' + e); ls.get(e).add(f); return () => ls.get(e).delete(f); },
    off(e, f) { ls.get(e)?.delete(f); },
    send(cmd) { if (cmd && typeof cmd === 'object') side.send(cmd); },
    chat(text) { side.chat(String(text ?? '')); },
    /** Правка места: гость — только своего и только разрешённых полей; хост — любого. */
    edit(patch, slot) { side.edit(patch, slot); },
    setCfg(patch) { hostOnly('setCfg'); side.setCfg(patch); },
    addSlot(kind) { hostOnly('addSlot'); side.addSlot(kind); },
    kick(slot) { hostOnly('kick'); side.kick(slot); },
    start(cfg) { hostOnly('start'); side.start(cfg); },
    loadFrom(str) { hostOnly('loadFrom'); side.loadFrom(str); },
    /** Сохранение целиком (состояние + места + номер кадра) — для saves.put и loadFrom. */
    dump() {
      if (!S.state) return null;
      return JSON.stringify({ pantheon: 1, build: S.build, turn: S.turn, gid: S.gid, cfg: S.lobby.cfg, slots: S.lobby.slots, state: S.game.serialize(S.state) });
    },
    setSpeed(v) { session.send({ t: 'speed', v }); },
    pause(v = true) { session.send({ t: 'pause', v }); },
    /** Хост пропал: гость продолжает партию у себя и становится хостом по новой ссылке. */
    async takeOver() {
      if (S.role !== 'guest' || !S.state || !S.started) throw new Error('Продолжить можно только начатую партию у гостя');
      side.close();
      S.role = 'host'; S.lobby = { ...S.lobby, room: roomId(), slots: S.lobby.slots.map((s, i) => ({ ...s, connected: s.kind === 'ai' || i === S.mySlot })) };
      S.lobby.slots[S.mySlot].u = uidHash(S.me.uid);
      side = hostSide(S); await side.open(); side.resume();
      return S.lobby.room;
    },
    close() { if (closed) return; closed = true; S.clock.stop(); side.close(); },
    _S: S,
  };
  return session;
}
