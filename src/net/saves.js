// Сохранения в IndexedDB (gzip через CompressionStream, без него — как есть), 3 автосохранения по кругу, файл наружу и обратно.
import { gzip, gunzip } from './proto.js';

const DB = 'pantheon', STORE = 'saves', AUTO = ['auto-1', 'auto-2', 'auto-3'];
const enc = new TextEncoder(), dec = new TextDecoder();
let dbp = null;
function db(idb = globalThis.indexedDB) {
  if (!idb) return Promise.reject(new Error('Браузер не даёт сохранять (IndexedDB недоступна).'));
  return dbp ||= new Promise((res, rej) => {
    const r = idb.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'slot' });
    r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error || new Error('IndexedDB')); };
  });
}
async function tx(mode, f) {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction(STORE, mode), st = t.objectStore(STORE), r = f(st); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Сохранение прервано (мало места?)')); });
}
const isGz = b => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;
async function pack(str) { const raw = enc.encode(str), z = await gzip(raw).catch(() => null); return z ? { gz: true, data: z } : { gz: false, data: str }; }
async function unpack(rec) { return rec.gz ? dec.decode(await gunzip(rec.data instanceof Uint8Array ? rec.data : new Uint8Array(rec.data))) : rec.data; }

/** Список: [{slot, meta, at, size}] — новые сверху. */
export async function list() {
  const all = await tx('readonly', st => st.getAll());
  return (all || []).map(r => ({ slot: r.slot, meta: r.meta, at: r.at, size: r.size, auto: AUTO.includes(r.slot) })).sort((a, b) => b.at - a.at);
}
export async function put(slot, meta, str) {
  if (typeof slot !== 'string' || !slot || typeof str !== 'string') throw new Error('put(slot, meta, string)');
  const p = await pack(str), rec = { slot, meta: meta ?? null, at: Date.now(), size: str.length, ...p };
  await tx('readwrite', st => st.put(rec)); return slot;
}
/** -> {slot, meta, at, str} или null */
export async function get(slot) { const r = await tx('readonly', st => st.get(slot)); return r ? { slot: r.slot, meta: r.meta, at: r.at, str: await unpack(r) } : null; }
export async function remove(slot) { await tx('readwrite', st => st.delete(slot)); }
/** Автосохранение: затирает самое старое из трёх. */
export async function autosave(meta, str) {
  const have = new Map((await list()).filter(x => x.auto).map(x => [x.slot, x.at]));
  const slot = AUTO.find(s => !have.has(s)) || AUTO.reduce((a, b) => (have.get(a) <= have.get(b) ? a : b));
  return put(slot, meta, str);
}
/** Скачать файл с партией (gzip, если браузер умеет). */
export async function exportFile(str, name = 'pantheon-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')) {
  const z = await gzip(enc.encode(str)).catch(() => null), blob = new Blob([z || str], { type: z ? 'application/gzip' : 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + (z ? '.pantheon.gz' : '.pantheon.json');
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return a.download;
}
/** File/Blob -> строка сохранения. Не больше 64 МБ после распаковки. */
export async function importFile(file) {
  if (!file || file.size > 32 * 1024 * 1024) throw new Error('Файл слишком большой или пустой.');
  const b = new Uint8Array(await file.arrayBuffer());
  let str; try { str = isGz(b) ? dec.decode(await gunzip(b, 64 * 1024 * 1024)) : new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { throw new Error('Это не файл сохранения «Пантеона».'); }
  try { const j = JSON.parse(str); if (!j || j.pantheon !== 1) throw 0; } catch { throw new Error('Это не файл сохранения «Пантеона».'); }
  return str;
}
export const _reset = () => { dbp = null; };
