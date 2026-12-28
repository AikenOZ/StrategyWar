// Транспорт через свой WebSocket-relay (server/relay.mjs). Тот же интерфейс, что у PeerJS-транспорта.
// Выбирается ссылкой ?relay=wss://адрес
import { Link, pumpBulk, withTimeout, TIMEOUT_MSG } from './link.js';

export function wsTransport(url, { WS = globalThis.WebSocket } = {}) {
  if (!/^wss?:\/\//.test(url || '')) throw new Error('relay: нужен адрес ws:// или wss://');
  const open = (room, role) => new Promise((res, rej) => {
    const u = new URL(url); u.searchParams.set('room', room); u.searchParams.set('role', role);
    const ws = new WS(u.href); ws.binaryType = 'arraybuffer';
    ws.onerror = () => rej(new Error(role === 'guest' ? 'Игра не найдена на relay-сервере или он недоступен.' : 'Relay-сервер недоступен или комната занята.'));
    ws.onclose = () => rej(new Error('Relay закрыл соединение.'));
    if (role === 'host') ws.onopen = () => res(ws);
    else ws.onmessage = e => { if (typeof e.data === 'string' && e.data.includes('"ready"')) res(ws); };
  });
  const buffered = ws => ws.bufferedAmount || 0;
  const cat = (head, c) => { const b = new Uint8Array(head.length + c.length); b.set(head); b.set(c, head.length); return b; };

  return {
    kind: 'ws',
    async host(room, { onLink }) {
      const ws = await withTimeout(open(room, 'host'), 10000, TIMEOUT_MSG), links = new Map();
      const head = (id, ch) => { const h = new Uint8Array(5); new DataView(h.buffer).setUint32(0, id); h[4] = ch; return h; };
      ws.onmessage = e => {
        if (typeof e.data === 'string') {
          let j; try { j = JSON.parse(e.data); } catch { return; }
          if (j.t === 'join' && Number.isInteger(j.id)) {
            const l = new Link('ws' + j.id), id = j.id; links.set(id, l);
            l.send = cs => { for (const c of cs) if (l.open && ws.readyState === 1) ws.send(cat(head(id, 0), c)); };
            l.sendBulk = cs => pumpBulk(cs.map(c => cat(head(id, 1), c)), c => ws.send(c), () => buffered(ws), () => l.open && ws.readyState === 1);
            l.close = () => { if (!l.open) return; links.delete(id); if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'kick', id })); l._closed('closed'); };
            onLink(l);
          } else if (j.t === 'leave') { const l = links.get(j.id); links.delete(j.id); l?._closed('left'); }
          return;
        }
        const b = new Uint8Array(e.data); if (b.length < 6) return;
        const l = links.get(new DataView(e.data).getUint32(0)); if (l) l._chunk(b.subarray(5), b[4] === 1);
      };
      ws.onclose = () => { for (const l of links.values()) l._closed('relay closed'); links.clear(); };
      return { room, close() { ws.close(); } };
    },
    async join(room) {
      const ws = await withTimeout(open(room, 'guest'), 10000, TIMEOUT_MSG), l = new Link('ws-host');
      ws.onmessage = e => { if (typeof e.data === 'string') return; const b = new Uint8Array(e.data); if (b.length > 1) l._chunk(b.subarray(1), b[0] === 1); };
      ws.onclose = () => l._closed('relay closed'); ws.onerror = () => {};
      l.send = cs => { for (const c of cs) if (ws.readyState === 1) ws.send(cat([0], c)); };
      l.sendBulk = cs => pumpBulk(cs.map(c => cat([1], c)), c => ws.send(c), () => buffered(ws), () => ws.readyState === 1);
      l.close = () => { ws.close(); l._closed('closed'); };
      return l;
    },
  };
}
