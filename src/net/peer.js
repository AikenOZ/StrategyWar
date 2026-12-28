// Транспорт через PeerJS (WebRTC). Два канала на гостя: main — команды и кадры, bulk — снимки.
// Обязательно reliable:true и serialization:'raw' (PeerJS не трогает данные, рамку и нарезку делаем сами).
import { Link, pumpBulk, withTimeout, TIMEOUT_MSG } from './link.js';

const DEFAULT_ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];
const ICE_KEY = 'pantheon.ice';

/** Свои ICE/TURN: ?turn=turn:host:3478|логин|пароль (несколько через ;), или localStorage['pantheon.ice'] = JSON массива iceServers. */
export function iceServers(search = globalThis.location?.search || '') {
  const out = [];
  try { const q = new URLSearchParams(search).get('turn'); if (q) for (const s of q.split(';')) { const [urls, username, credential] = s.split('|'); if (/^(stun|turns?):/.test(urls)) out.push(username ? { urls, username, credential } : { urls }); } } catch {}
  try { const j = JSON.parse(globalThis.localStorage?.getItem(ICE_KEY) || 'null'); if (Array.isArray(j)) out.push(...j.filter(x => x && (typeof x.urls === 'string' || Array.isArray(x.urls)))); } catch {}
  return out.length ? [DEFAULT_ICE[0], ...out] : DEFAULT_ICE;
}
export function saveIceServers(list) { globalThis.localStorage?.setItem(ICE_KEY, JSON.stringify(list || [])); }

let loading = null;
export function loadPeerJS(url = new URL('../../vendor/peerjs.min.js', import.meta.url).href) {
  if (globalThis.Peer) return Promise.resolve(globalThis.Peer);
  return loading ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = url; s.async = true;
    s.onload = () => globalThis.Peer ? res(globalThis.Peer) : rej(new Error('PeerJS не загрузился'));
    s.onerror = () => { loading = null; rej(new Error('Не удалось загрузить vendor/peerjs.min.js')); };
    document.head.appendChild(s);
  });
}

const ERR = {
  'peer-unavailable': 'Игра не найдена: хост не в сети или ссылка устарела.',
  'unavailable-id': 'Эта комната ещё занята (старая вкладка хоста?). Закройте её или подождите минуту.',
  'browser-incompatible': 'Браузер не поддерживает WebRTC.',
  network: 'Нет связи с сервером соединения PeerJS. Проверьте интернет.',
  'server-error': 'Сервер соединения PeerJS недоступен. Попробуйте позже или включите свой relay (?relay=wss://…).',
  'socket-error': 'Сервер соединения PeerJS недоступен.', 'socket-closed': 'Сервер соединения PeerJS закрыл связь.',
  webrtc: 'Ошибка WebRTC: соединение не удалось (может помочь свой TURN-сервер, ?turn=…).',
};
const msgOf = e => ERR[e?.type] || e?.message || String(e);

export function peerTransport(opts = {}) {
  const config = { iceServers: opts.iceServers || iceServers() }, CO = { reliable: true, serialization: 'raw' };

  async function makePeer(id, onStatus) {
    const Peer = await loadPeerJS(opts.scriptUrl);
    const peer = new Peer(id, { config, debug: opts.debug ?? 1, ...(opts.peer || {}) });
    let tries = 0;
    // сигнальный сервер отвалился — живые соединения остаются, переподключаемся к нему с тем же id
    peer.on('disconnected', () => setTimeout(() => { // destroy() тоже шлёт disconnected — его пропускаем
      if (peer.destroyed || tries >= 8) return; onStatus?.('signal-lost');
      setTimeout(() => { if (!peer.destroyed && peer.disconnected) { tries++; try { peer.reconnect(); } catch {} } }, Math.min(10000, 1000 * 2 ** tries));
    }, 0));
    peer.on('open', () => { if (tries) onStatus?.('signal-back'); tries = 0; });
    await withTimeout(new Promise((res, rej) => { peer.once('open', res); peer.once('error', e => rej(new Error(msgOf(e)))); }), 10000, TIMEOUT_MSG)
      .catch(e => { peer.destroy(); throw e; });
    return peer;
  }

  function makeLink(main, bulk, onDead) {
    const l = new Link(main.peer + ':' + main.connectionId);
    main.on('data', d => l._chunk(d, false)); bulk.on('data', d => l._chunk(d, true));
    const dead = () => { if (!l.open) return; l._closed('closed'); main.close(); bulk.close(); onDead?.(); };
    main.on('close', dead); bulk.on('close', dead); main.on('error', () => {}); bulk.on('error', () => {});
    l.send = cs => { if (main.open) for (const c of cs) main.send(c); };
    l.sendBulk = cs => pumpBulk(cs, c => bulk.send(c), () => (bulk.dataChannel?.bufferedAmount || 0) + (bulk.bufferSize || 0) * 16384, () => bulk.open && l.open);
    l.close = dead;
    return l;
  }

  return {
    kind: 'peer',
    async host(room, { onLink, onStatus }) {
      const peer = await makePeer(room, onStatus), half = new Map();
      peer.on('error', e => onStatus?.('error:' + (e?.type || 'x')));
      peer.on('connection', conn => {
        if (conn.label !== 'main' && conn.label !== 'bulk') { conn.close(); return; }
        const key = conn.peer, h = half.get(key) || {}; half.set(key, h);
        if (h[conn.label]) h[conn.label].close();
        h[conn.label] = conn;
        // Канал команд может получить hello раньше, чем откроется канал снимков.
        if (conn.label === 'main') {
          h.hello = null; h.first = d => { h.hello = d; };
          conn.once('data', h.first);
        }
        h.timer ??= setTimeout(() => { h.main?.close(); h.bulk?.close(); half.delete(key); }, 10000);
        conn.on('open', () => {
          if (half.get(key) !== h || !h.main?.open || !h.bulk?.open) return;
          clearTimeout(h.timer); half.delete(key);
          h.main.off('data', h.first);
          const link = makeLink(h.main, h.bulk);
          onLink(link);
          if (h.hello) link._chunk(h.hello, false);
        });
      });
      return { room, peer, close() { for (const h of half.values()) clearTimeout(h.timer); half.clear(); peer.destroy(); } };
    },
    async join(room, { onStatus } = {}) {
      const peer = await makePeer(undefined, onStatus);
      try {
        const main = peer.connect(room, { ...CO, label: 'main' }), bulk = peer.connect(room, { ...CO, label: 'bulk' });
        const opened = c => new Promise(res => (c.open ? res() : c.once('open', res)));
        await withTimeout(new Promise((res, rej) => { peer.once('error', e => rej(new Error(msgOf(e)))); Promise.all([opened(main), opened(bulk)]).then(res); }), 10000, TIMEOUT_MSG);
        return makeLink(main, bulk, () => peer.destroy());
      } catch (e) { peer.destroy(); throw e; }
    },
  };
}
