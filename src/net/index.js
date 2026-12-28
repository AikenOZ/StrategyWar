// Сеть «Пантеона». Правил игры не знает: всё через адаптер game = {create, step, hash, serialize, deserialize, ai}.
import { createSession as create } from './session.js';
import { peerTransport, iceServers, saveIceServers, loadPeerJS } from './peer.js';
import { wsTransport } from './ws.js';
import { roomId, isRoom } from './proto.js';
export { createLoopHub } from './loop.js';
export * as saves from './saves.js';
export { peerTransport, wsTransport, iceServers, saveIceServers, loadPeerJS, roomId, isRoom };

const UID_KEY = 'pantheon.uid';
/** Постоянный id игрока (localStorage) — по нему хост возвращает место. */
export function getUid(storage = globalThis.localStorage) {
  let u = null; try { u = storage?.getItem(UID_KEY); } catch {}
  if (!u || !/^[a-z0-9-]{16,64}$/.test(u)) {
    u = (globalThis.crypto?.randomUUID?.() || roomId().slice(9) + roomId().slice(9) + Date.now().toString(36)).toLowerCase();
    try { storage?.setItem(UID_KEY, u); } catch {}
  }
  return u;
}

/** Транспорт по ссылке: ?relay=wss://… — свой relay, иначе PeerJS. */
export function pickTransport(search = globalThis.location?.search || '') {
  const relay = new URLSearchParams(search).get('relay');
  return relay ? wsTransport(relay) : peerTransport({ iceServers: iceServers(search) });
}
/** Комната из ссылки (#pantheon-xxxxxxxx или ?room=…). */
export function roomFromUrl(loc = globalThis.location) {
  const h = (loc?.hash || '').replace(/^#/, ''), q = new URLSearchParams(loc?.search || '').get('room');
  return isRoom(h) ? h : isRoom(q) ? q : null;
}
/** Ссылка-приглашение: та же страница, комната в #, relay/turn сохраняются. */
export function inviteLink(room, loc = globalThis.location) {
  const u = new URL(loc.href); u.hash = room; for (const k of [...u.searchParams.keys()]) if (k !== 'relay' && k !== 'turn') u.searchParams.delete(k); return u.href;
}

/** createSession({role, room, me:{name,uid}, transport, game, build}) — transport по умолчанию из ссылки. */
export function createSession(o) {
  const me = { name: o.me?.name || 'Игрок', uid: o.me?.uid || getUid() };
  const transport = o.role === 'solo' ? null : (o.transport || pickTransport());
  return create({ ...o, me, transport });
}
