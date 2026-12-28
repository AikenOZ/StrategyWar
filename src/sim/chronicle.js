// Летопись: раз в 20 секунд запоминаем изменения границ и копим главные события для просмотра после партии.
export const CHRON = { step: 20, notes: 400 };
const KEEP = new Set(['war', 'peace', 'ally', 'betray', 'lost', 'fallen', 'capmove', 'submit', 'succession', 'strife', 'vassal', 'era', 'keep', 'breach']);
/** st.chron = {t:[время], d:[[p,o,p,o…]], n:[[время,p,pid,текст]]}; кадр 0 — полный, дальше только перемены. */
const book = st => st.chron ??= { t: [], d: [], n: [], last: st.prov.map(() => -1) };
export function chronicleNotes(st) {
  if (!st.events.length) return; const c = book(st);
  for (const e of st.events) if (KEEP.has(e.e) && e.pr <= 1 && c.n.length < CHRON.notes && !c.n.some(x => x[0] === Math.round(st.time) && x[3] === e.txt)) c.n.push([Math.round(st.time), e.p ?? -1, e.pid ?? -1, e.txt]);
}
export function chronicleTick(st) {
  const c = book(st); if (st.time % CHRON.step && !st.over) return; const d = []; st.prov.forEach((v, p) => { if (v.o !== c.last[p]) { d.push(p, v.o); c.last[p] = v.o; } });
  if (d.length || !c.t.length) { c.t.push(Math.round(st.time)); c.d.push(d); }
}
/** Владельцы всех земель к моменту time. */
export function ownersAt(c, nP, time) { const o = new Array(nP).fill(-1); for (let i = 0; i < c.t.length && c.t[i] <= time; i++) for (let k = 0; k < c.d[i].length; k += 2) o[c.d[i][k]] = c.d[i][k + 1]; return o; }
