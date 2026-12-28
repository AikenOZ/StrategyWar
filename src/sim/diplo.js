// Дипломатия: отношения, договоры, послания и раскол команды.
import * as D from './data.js';
import { relOf, ally, war, militia, count } from './rules.js';
import { vision } from './gods.js';
import { clashAfterSplit } from './war.js';
import { partners } from './victory.js';
import { wed, wedCheck } from './dynasty.js';
import { swear, demandCheck } from './vassals.js';
const no = err => ({ err }), ok = fn => ({ fn }), clamp = v => Math.max(-100, Math.min(100, v));
const add = (st, a, b, v) => { st.op[a][b] = clamp(st.op[a][b] + v); };
export function power(st, i) { let m = 5; for (const a of st.armies) if (a.o === i) for (const k of D.UK) m += a.u[k] * Math.sqrt(D.UNIT[k].atk * D.UNIT[k].def) * .2; return m + (st.players[i].pop || 0) * .08 + st.players[i].era * 4; }
const both = (st, a, b, txt, e, pr) => { for (const [x, y] of [[a, b], [b, a]]) st.events.push({ e, pid: x, to: y, pr, txt }); };
export function setRel(st, a, b, s) {
  const r = relOf(st, a, b); if (r.fixed || r.st === s) return; r.st = s; r.since = Math.round(st.time); r.signed = true; if (s === 'war') r.trade = false;
  const n = st.players[a].name + ' и ' + st.players[b].name; both(st, a, b, n + ': ' + { war: 'война', peace: 'мир', ally: 'союз' }[s], s, s === 'war' ? 0 : 1);
}
/** Война распространяется на всю команду нападающего и защитника. */
export function declare(st, a, b) {
  const r = relOf(st, a, b), trea = r.signed && r.st !== 'war', A = st.players.filter(p => p.alive && p.team === st.players[a].team), B = st.players.filter(p => p.alive && p.team === st.players[b].team);
  for (const x of A) for (const y of B) setRel(st, x.id, y.id, 'war'); add(st, b, a, -40); if (st.players[a].kin === b) for (const p of st.players) if (p.id !== a) add(st, p.id, a, -15); if (trea) for (const p of st.players) if (p.id !== a && p.id !== b) add(st, p.id, a, -15);
  st.offers = st.offers.filter(o => !war(st, o.from, o.to) || ['peace', 'vassal'].includes(o.act) && relOf(st, o.from, o.to).since < Math.round(st.time));
}

// Номер слота в лобби остаётся прежним. Выделяем отдельный бит обзора
// только при выходе из общей команды, не затрагивая её остальных участников.
function splitTeam(st,pl) {
  const old=pl.team, used=new Set(st.players.map(p=>p.team));
  let team=0;
  while(used.has(team)) team++;
  pl.initialTeam??=old;
  pl.team=team;
  for(const v of st.prov) if(v.seen&(1<<old)) v.seen|=1<<team;
  for(const other of st.players) if(other.team===old) relOf(st,pl.id,other.id).fixed=false;
}

export function betray(w,st,i,{to},pl) {
  const target=Number.isInteger(to) && st.players[to];
  if(pl.kind!=='human' || !target?.alive || target.kind!=='human' || i===to || !ally(st,i,to))
    return no('Выбери живого союзника среди игроков');
  if(!partners(st).length && st.time<st.opts.peace && !st.opts.earlyWar)
    return no(`Мирное время: ещё ${Math.ceil((st.opts.peace-st.time)/60)} мин`);
  return ok(()=>{
    if(pl.team===target.team) splitTeam(st,pl);
    declare(st,i,to);
    delete st.joint;
    vision(w,st);
    clashAfterSplit(w,st,pl.team,target.team);
    both(st,i,to,pl.name+' разрывает союз с '+target.name,'betray',0);
  });
}
function truce(st, a, b, s) { const A = st.players.filter(p => p.alive && p.team === st.players[a].team), B = st.players.filter(p => p.alive && p.team === st.players[b].team); for (const x of A) for (const y of B) setRel(st, x.id, y.id, s); }
export const OFT = { peace: 'предлагает мир', ally: 'предлагает союз', trade: 'предлагает торговый договор', wed: 'сватает наследников', vassal: 'требует присягнуть на верность' };
export function dipAct(st, i, to, act) {
  const r = relOf(st, i, to), pl = st.players[i], t = st.players[to];
  if (act === 'gift') return pl.res.gold < D.DIP.gift ? no(`Нужно ${D.DIP.gift} золота, есть ${Math.floor(pl.res.gold)}`) : ok(() => { pl.res.gold -= D.DIP.gift; t.res.gold += D.DIP.gift; add(st, to, i, Math.round(14 * (1 - Math.max(0, st.op[to][i]) / 130))); });
  if (r.fixed) return no('Вы в одной команде');
  if (['war', 'unally'].includes(act) && t.lord === i) return no('Это твой вассал. Сначала освободи его');
  if (['war', 'unally'].includes(act) && pl.lord === to) return no('Ты дал присягу. Подними мятеж, когда народ будет готов');
  if (act === 'war') return r.st === 'war' ? no('Уже война') : st.time < st.opts.peace && !st.opts.earlyWar ? no(`Мирное время: ещё ${Math.ceil((st.opts.peace - st.time) / 60)} мин`) : ok(() => declare(st, i, to));
  if (act === 'untrade') return r.trade ? ok(() => { r.trade = false; }) : no('Договора нет');
  if (act === 'unally') return r.st === 'ally' ? ok(() => { setRel(st, i, to, 'peace'); add(st, to, i, -25); }) : no('Союза нет');
  if (!Object.hasOwn(OFT, act)) return no('?'); if (act === 'peace' && r.st !== 'war' && r.signed) return no('Мир уже подписан'); if (act !== 'peace' && act !== 'vassal' && r.st === 'war') return no('Сначала мир'); if (act === 'wed') { const e = wedCheck(st, i, to); if (e) return no(e); } if (act === 'vassal') { const e = demandCheck(st, i, to); if (e) return no(e); } if (act === 'ally' && (r.st === 'ally' || !r.signed)) return no('Сначала подпишите мир'); if (act === 'trade' && r.trade) return no('Уже торгуете');
  if (st.offers.some(o => o.from === i && o.to === to && o.act === act)) return no('Предложение уже отправлено');
  return ok(() => { st.offers.push({ id: st.nextId++, from: i, to, act, till: st.time + 45 }); st.events.push({ e: 'offer', pid: to, to: i, pr: 1, txt: `${pl.name} ${OFT[act]}` }); });
}
export function answer(st, i, id, yes) {
  const o = st.offers.find(x => x.id === id && x.to === i); if (!o || o.till <= st.time || !st.players[o.from].alive || (!['peace', 'vassal'].includes(o.act) && war(st, i, o.from))) return no('Предложение устарело');
  if (yes && (o.act === 'wed' && wedCheck(st, o.from, i) || o.act === 'vassal' && demandCheck(st, o.from, i))) return no('Предложение устарело');
  return ok(() => { st.offers = st.offers.filter(x => x !== o); const r = relOf(st, o.from, i), me = st.players[i];
    if (!yes) { add(st, i, o.from, -2); st.events.push({ e: 'answer', pid: o.from, to: i, pr: 1, txt: `${me.name} отказывает: ${{ peace: 'мир', ally: 'союз', trade: 'торговля', wed: 'брак', vassal: 'присяга' }[o.act]}` }); return; }
    st.offers = st.offers.filter(x => !(x.from === i && x.to === o.from && x.act === o.act));
    if (o.act === 'wed') wed(st, o.from, i); else if (o.act === 'vassal') swear(st, o.from, i);
    else if (o.act === 'peace') { if (r.st === 'war') truce(st, i, o.from, 'peace'); r.signed = true; add(st, i, o.from, 6); add(st, o.from, i, 6); both(st, i, o.from, 'Мир подписан', 'peace', 1); }
    else if (o.act === 'ally') setRel(st, i, o.from, 'ally'); else { r.trade = true; both(st, i, o.from, 'Торговый договор подписан', 'trade', 1); } });
}
/** Раз в 5 секунд: отношения дрейфуют, мирное время кончается. */
export function dipTick(w, st) {
  st.offers = st.offers.filter(o => o.till > st.time && st.players[o.from].alive && st.players[o.to].alive); const n = st.players.length, bord = {};
  for (let p = 0; p < w.nP; p++) { const a = st.prov[p].o; if (a >= 0) for (const q of w.nb[p]) { const b = st.prov[q].o; if (b > a) bord[a + '-' + b] = 1; } }
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { if (a === b) continue; const r = relOf(st, a, b); if (r.fixed) continue; let v = st.op[a][b] * .995; if (bord[Math.min(a, b) + '-' + Math.max(a, b)] && r.st !== 'ally') v -= .25; if (r.st === 'ally') v += .2; if (r.trade) v += .15;
    for (let c = 0; c < n; c++) if (c !== a && c !== b && st.players[c].alive && war(st, a, c) && war(st, b, c)) { v += .25; break; } st.op[a][b] = clamp(Math.round(v * 100) / 100); }
  if (!st.peaceOver && st.time >= st.opts.peace) { st.peaceOver = true; st.events.push({ e: 'peaceover', pr: 0, txt: 'Мирное время закончилось: царства могут объявлять войну' }); }
  for (const p of st.players) { let wr = 0; for (const q of st.players) if (q.id !== p.id && q.alive && relOf(st, p.id, q.id).st === 'war') wr = Math.max(wr, st.time - relOf(st, p.id, q.id).since); p.weary = wr > 480 ? Math.min(15, (wr - 480) / 60) : 0; p.power = Math.round(power(st, p.id)); }
}
