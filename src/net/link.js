// Общая часть транспортов. Транспорт:
//   host(room, {onLink, onStatus}) -> Promise<{room, close()}>     onLink(link) — новый гость
//   join(room, {onStatus})         -> Promise<link>
// link: send(chunks) — основной канал; sendBulk(chunks) -> Promise — канал снимков с учётом буфера;
//       onchunk(data, bulk) и onclose(reason) — назначает сессия; close().
export class Link {
  constructor(id) { this.id = id; this.open = true; this.onchunk = null; this.onclose = null; }
  _chunk(d, bulk) { if (this.open && this.onchunk) this.onchunk(d, bulk); }
  _closed(why) { if (!this.open) return; this.open = false; const f = this.onclose; this.onclose = null; f && f(why); }
}

/** Отправка кусков с ожиданием, пока буфер канала не опустеет ниже low. */
export async function pumpBulk(chunks, send, buffered, isOpen, high = 1 << 20) {
  for (const c of chunks) {
    while (buffered() > high) { if (!isOpen()) throw new Error('closed'); await new Promise(r => setTimeout(r, 20)); }
    if (!isOpen()) throw new Error('closed');
    send(c);
  }
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function withTimeout(p, ms, msg) {
  let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t));
}
export const TIMEOUT_MSG = 'Не удалось соединиться за 10 секунд. Проверьте ссылку и интернет; если не помогает — попросите друга открыть игру заново или включите свой TURN-сервер (?turn=…).';
