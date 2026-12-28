// Транспорт в памяти для тестов: задержка, разброс, обрыв.
import { Link } from './link.js';

export function createLoopHub({ latency = 0, jitter = 0, rand = Math.random } = {}) {
  const rooms = new Map(); let seq = 0;
  const hub = { rooms, latency, jitter, links: [] };
  // одна сторона пары: доставка по порядку отдельно для основного канала и для снимков
  function side(id) { const l = new Link(id); l.peer = null; l.last = [0, 0]; l.q = [[], []]; return l; }
  // своя очередь на каждое направление и канал: таймеры Node с разной длительностью могут сработать не по порядку
  function deliver(from, data, bulk) {
    if (!from.open) return;
    const k = bulk ? 1 : 0, now = Date.now(), q = from.q[k];
    const at = Math.max(from.last[k], now + hub.latency + rand() * hub.jitter); from.last[k] = at;
    q.push({ at, data: data.slice() });
    if (q.length === 1) pump(from, k);
  }
  function pump(from, k) {
    const q = from.q[k]; if (!q.length) return;
    setTimeout(() => {
      const t = Date.now();
      while (q.length && q[0].at <= t + 1) { const m = q.shift(); if (from.peer.open) from.peer._chunk(m.data, k === 1); }
      pump(from, k);
    }, Math.max(0, q[0].at - Date.now()));
  }
  function pair(server) {
    const a = side('loop' + ++seq), b = side('loop' + seq + 'h'); a.peer = b; b.peer = a;
    for (const l of [a, b]) {
      l.send = cs => { for (const c of cs) deliver(l, c, false); };
      l.sendBulk = async cs => { for (const c of cs) deliver(l, c, true); };
      l.raw = (d, bulk = false) => deliver(l, d, bulk); // для тестов: послать что угодно
      l.close = () => { if (!l.open) return; l._closed('closed'); setTimeout(() => l.peer._closed('remote closed'), hub.latency); };
    }
    hub.links.push(a, b);
    return [a, b];
  }
  hub.cut = link => { link._closed('cut'); link.peer._closed('cut'); };
  hub.down = room => { const r = rooms.get(room); if (!r) return; rooms.delete(room); for (const l of r.links) hub.cut(l); };
  hub.transport = () => ({
    kind: 'loop',
    async host(room, { onLink }) {
      if (rooms.has(room)) throw new Error('Комната уже занята');
      const r = { onLink, links: new Set() }; rooms.set(room, r);
      return { room, close() { if (rooms.get(room) === r) rooms.delete(room); for (const l of r.links) l.close(); } };
    },
    async join(room) {
      await new Promise(res => setTimeout(res, hub.latency));
      const r = rooms.get(room); if (!r) throw new Error('Игра не найдена: хост не в сети или ссылка неверна.');
      const [g, h] = pair(); r.links.add(h); h.onclose = null;
      const prevClosed = h._closed.bind(h); h._closed = why => { r.links.delete(h); prevClosed(why); };
      r.onLink(h); return g;
    },
  });
  return hub;
}
