// Своя рамка поверх любого транспорта: сообщение -> UTF-8 (+gzip) -> куски по 16 КБ.
// Кусок: [0]=версия рамки, [1]=флаги (1 — gzip), [2..5]=id сообщения, [6..7]=номер куска, [8..9]=всего кусков, дальше данные.
export const CHUNK = 16 * 1024, HDR = 10;
export const LIMIT_GUEST = 64 * 1024;          // больше от гостя хост не примет
export const LIMIT_HOST = 64 * 1024 * 1024;    // снимки большой партии
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });

const hasGzip = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
async function pipe(bytes, Stream, max) {
  const s = new Blob([bytes]).stream().pipeThrough(new Stream('gzip'));
  const r = s.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel(); throw new Error('too big'); } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
export const gzip = b => hasGzip() ? pipe(b, CompressionStream, Infinity) : Promise.resolve(null);
export const gunzip = (b, max = LIMIT_HOST) => pipe(b, DecompressionStream, max);

let nextId = 1;
/** Объект -> массив кусков (Uint8Array). zip: сжимать (для снимков). */
export async function encode(obj, zip = false) {
  let body = enc.encode(JSON.stringify(obj)), flags = 0;
  if (zip) { const z = await gzip(body); if (z) { body = z; flags = 1; } }
  return frame(body, flags);
}
export function encodeSync(obj) { return frame(enc.encode(JSON.stringify(obj)), 0); }
function frame(body, flags) {
  const id = nextId = (nextId + 1) >>> 0 || 1, room = CHUNK - HDR, total = Math.max(1, Math.ceil(body.length / room));
  if (total > 65535) throw new Error('message too big');
  const out = [];
  for (let i = 0; i < total; i++) {
    const part = body.subarray(i * room, (i + 1) * room), c = new Uint8Array(HDR + part.length), v = new DataView(c.buffer);
    c[0] = 1; c[1] = flags; v.setUint32(2, id); v.setUint16(6, i); v.setUint16(8, total); c.set(part, HDR); out.push(c);
  }
  return out;
}

/** Сборщик кусков одного соединения. onMsg(obj) или onBad(why). */
export class Assembler {
  constructor(limit, onMsg, onBad) { this.limit = limit; this.onMsg = onMsg; this.onBad = onBad; this.cur = null; this.chain = Promise.resolve(); }
  push(data) {
    let c;
    if (data instanceof Uint8Array) c = data; else if (data instanceof ArrayBuffer) c = new Uint8Array(data);
    else if (ArrayBuffer.isView(data)) c = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    else return this.onBad('not binary');
    if (c.length < HDR || c.length > CHUNK || c[0] !== 1 || c[1] > 1) return this.onBad('bad chunk');
    const v = new DataView(c.buffer, c.byteOffset, c.byteLength), id = v.getUint32(2), i = v.getUint16(6), total = v.getUint16(8);
    if (!total || i >= total || total * (CHUNK - HDR) > this.limit + CHUNK) return this.onBad('bad chunk header');
    // транспорт упорядоченный и надёжный: куски одного сообщения идут подряд
    if (i === 0) this.cur = { id, total, flags: c[1], parts: [], n: 0 };
    else if (!this.cur || this.cur.id !== id || this.cur.parts.length !== i) { this.cur = null; return this.onBad('chunk order'); }
    const m = this.cur; m.parts.push(c.subarray(HDR)); m.n += c.length - HDR;
    if (m.n > this.limit) { this.cur = null; return this.onBad('too big'); }
    if (m.parts.length < total) return;
    this.cur = null;
    const body = new Uint8Array(m.n); let o = 0; for (const p of m.parts) { body.set(p, o); o += p.length; }
    // распаковка асинхронная — держим порядок сообщений цепочкой
    this.chain = this.chain.then(async () => {
      let b = body;
      if (m.flags & 1) { try { b = await gunzip(body, this.limit); } catch { return this.onBad('bad gzip'); } }
      let obj; try { obj = JSON.parse(dec.decode(b)); } catch { return this.onBad('bad json'); }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) || typeof obj.t !== 'string') return this.onBad('bad message');
      this.onMsg(obj);
    });
  }
}

// ——— проверки того, что прислал собеседник ———
export const isInt = (x, lo = 0, hi = 2 ** 31) => Number.isInteger(x) && x >= lo && x <= hi;
export const isStr = (x, max) => typeof x === 'string' && x.length <= max;
export const isColor = x => typeof x === 'string' && /^#[0-9a-fA-F]{6}$/.test(x);
/** Простой JSON без функций, глубиной ≤ depth, без NaN/Infinity. */
export function plain(x, depth = 4) {
  if (x === null || typeof x === 'boolean' || typeof x === 'string') return true;
  if (typeof x === 'number') return Number.isFinite(x);
  if (depth <= 0 || typeof x !== 'object') return false;
  if (Array.isArray(x)) return x.length <= 256 && x.every(v => plain(v, depth - 1));
  const k = Object.keys(x); if (k.length > 32) return false;
  for (const key of k) { if (key === '__proto__' || key.length > 32 || !plain(x[key], depth - 1)) return false; }
  return true;
}
export const cleanText = (s, max) => String(s).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max);

/** Ведро жетонов: rate в секунду, burst максимум. */
export class Bucket {
  constructor(rate, burst, now = () => Date.now()) { this.rate = rate; this.burst = burst; this.tok = burst; this.now = now; this.t = now(); }
  take(n = 1) { const t = this.now(); this.tok = Math.min(this.burst, this.tok + (t - this.t) * this.rate / 1000); this.t = t; if (this.tok < n) return false; this.tok -= n; return true; }
}

const ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';
export function roomId() { let s = 'pantheon-'; const r = new Uint32Array(8); (globalThis.crypto?.getRandomValues?.(r)) || r.forEach((_, i) => r[i] = Math.random() * 2 ** 32); for (const x of r) s += ALPHA[x % ALPHA.length]; return s; }
export const isRoom = x => typeof x === 'string' && /^pantheon-[a-z0-9]{8}$/.test(x);
