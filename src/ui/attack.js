// План нападения: цель, шансы, какие отряды и сколько бойцов пойдут. Свой узел вне patch(),
// чтобы ползунки и галочки не теряли нажатия при обновлении 4 раза в секунду.
import * as D from '../sim/data.js';
import { might, defence, count, war, ally, isCap } from '../sim/rules.js';
import { declare } from '../sim/diplo.js';
import { check } from '../sim/cmds.js';
import { provName, RESN } from '../sim/worldgen.js';
import * as orders from '../sim/orders.js';
import { pathOf } from './odds.js';
import { TPP } from '../sim/hex.js';
import { el, esc } from './dom.js';
import { secs, plural } from './fmt.js';
import { icon } from './icons.js';
import { fortWords } from './siege.js';

const LAND = { tribe: 'Племя', lair: 'Логово', ruin: 'Руины', shrine: 'Святыня' };
const ODDS = [[2, 'Лёгкая победа', 'pos'], [1.25, 'Перевес на нашей стороне', 'pos'], [.85, 'Равный бой', 'mid'], [.5, 'Опасно: враг сильнее', 'neg'], [0, 'Почти безнадёжно', 'neg']];
export const oddsWord = r => r >= 99 ? ['Сопротивления нет', 'pos'] : ODDS.find(([k]) => r >= k).slice(1);

/** Главный род войск отряда: по нему иконка и подпись. */
export function mainUnit(u) { let b = 'spear', n = -1; for (const k of D.UK) if (u[k] > n) { n = u[k]; b = k; } return b; }
export const unitIcon = (u, size = 18) => icon('u-' + mainUnit(u), { size });

/** Что за цель и можно ли её бить. kind: attack | search | war | none. */
export function targetOf(G, p) {
  const st = G.st, v = st.prov[p], bit = 1 << G.team();
  if (!G.world.land[p] || !(v.seen & bit)) return { kind: 'none' };
  if (v.o >= 0 && G.isAlly(v.o)) return { kind: 'none' };
  const isT = orders.isTarget ? orders.isTarget(st, G.pid, p) : (v.o >= 0 ? war(st, G.pid, v.o) : v.gar >= 1 || v.kind === 'ruin');
  if (v.o >= 0 && !war(st, G.pid, v.o)) return { kind: 'war', o: v.o };
  if (!isT) return { kind: 'none' };
  return { kind: v.o < 0 && v.kind === 'ruin' && v.gar < 1 ? 'search' : 'attack', o: v.o };
}
export function targetName(G, p) {
  const v = G.st.prov[p];
  return (v.o < 0 ? (LAND[v.kind] || 'Дикари') : esc(G.st.players[v.o].name)) + ' · ' + esc(provName(G.world, p));
}
/** Что даст захват. */
export function gainOf(G, p) {
  const w = G.world, v = G.st.prov[p], r = new Set();
  for (let s = 0; s < TPP; s++) { const x = w.res[p * TPP + s]; if (x) r.add(RESN[x].toLowerCase()); }
  const parts = [];
  if (v.kind === 'ruin') parts.push('добыча');
  else if (v.kind === 'lair') parts.push('золото и спокойствие соседей');
  else if (v.kind === 'shrine') parts.push('святыня, вера');
  else parts.push('земля' + (v.pop >= 1 ? ', ' + plural(Math.floor(v.pop), 'житель', 'жителя', 'жителей') : ''));
  if (r.size) parts.push([...r].join(', '));
  return parts.join(' · ');
}

const mightOf = (G, a, n) => { const all = count(a.u); return all < .5 ? 0 : might(G.st.players[a.o], a) * Math.sqrt(Math.min(1, n / all)); };

/** Свободные отряды, которые могут дойти до p, ближние первыми. */
export function candidates(G, p) {
  const out = [];
  for (const a of G.st.armies) {
    if (a.o !== G.pid || a.bt || count(a.u) < .5) continue;
    const r = pathOf(G.world, G.st, a, p, false); if (!r) continue;
    out.push({ a, t: r.t, n: Math.round(count(a.u)) });
  }
  return out.sort((x, y) => x.t - y.t || x.a.id - y.a.id);
}
export function strength(G, p, picks) {
  let mine = 0; for (const { a, n } of picks) if (n > 0) mine += mightOf(G, a, n);
  const def = defence(G.st, p, G.pid), r = def < .5 ? 99 : mine / def;
  return { mine, def, r, k: r >= 99 ? 1 : r * r / (r * r + 1) };
}
/** Быстрая оценка для списка целей: все свободные отряды. */
export function quickOdds(G, p) { return strength(G, p, G.st.armies.filter(a => a.o === G.pid && !a.bt).map(a => ({ a, n: count(a.u) }))); }

/** Сколько бойцов не хватает до перевеса ×1,25. */
function shortage(G, p, st) {
  if (st.r >= 1.25) return 0;
  const one = might(G.me, { u: { ...Object.fromEntries(D.UK.map(k => [k, 0])), spear: .5, sword: .5 }, mor: 1, xp: 0 }) || 1;
  const need = st.def * 1.25;
  return Math.max(1, Math.ceil((need / one) ** 2 - (st.mine / one) ** 2));
}

export function createAttack(G) {
  const root = el('section.atk', { hidden: true, 'aria-label': 'План нападения' });
  let plan = null, key = '', note = '', noteT = 0;

  function defaults(p, list) {
    const sel = new Map(); let picked = [];
    for (const c of list) { picked.push({ a: c.a, n: c.n }); sel.set(c.a.id, c.n); if (strength(G, p, picked).r >= 1.3) break; }
    for (const c of list) if (!sel.has(c.a.id)) sel.set(c.a.id, 0);
    return sel;
  }
  function picks(list) { return list.map(c => ({ a: c.a, t: c.t, n: Math.min(c.n, plan.sel.get(c.a.id) || 0), all: c.n })); }

  function build(p, list) {
    const ruin = targetOf(G, p).kind === 'search';
    root.innerHTML = `<div class="atk-h"><span class="atk-t"></span><span class="atk-odds"></span></div>
      <div class="meter"><i></i></div>
      <div class="atk-f"></div>
      <button class="btn main atk-go" type="button" data-x="go"></button>
      <p class="atk-why" aria-live="polite"></p>
      ${list.length ? `<div class="atk-q" role="group" aria-label="Сколько взять"><span>Взять</span>
        <button type="button" class="btn sm" data-q=".25">четверть</button><button type="button" class="btn sm" data-q=".5">половину</button><button type="button" class="btn sm" data-q="1">всех</button></div>
      <ul class="atk-l scroll">${list.map(c => `<li data-id="${c.a.id}">
        <label class="atk-r"><input type="checkbox" data-id="${c.a.id}"><span class="atk-u"></span><span class="atk-n"></span><small class="atk-tt"></small></label>
        <input type="range" min="1" step="1" data-id="${c.a.id}" aria-label="Сколько бойцов взять">
        <small class="atk-s"></small></li>`).join('')}</ul>
      <label class="atk-g"><input type="checkbox" data-x="gather"> Собраться у границы и ударить вместе</label>` : ''}
      <div class="atk-short" hidden><span></span><button type="button" class="btn sm" data-x="fix"></button></div>
      <p class="atk-cap" hidden>${icon('warn', { size: 16 })} Столица останется без войска</p>`;
    root.querySelector('.atk-go').dataset.ruin = ruin ? '1' : '';
  }

  function render(p) {
    const T = p >= 0 ? targetOf(G, p) : { kind: 'none' };
    root.hidden = T.kind === 'none';
    G.view.target = root.hidden ? null : p;
    if (root.hidden) { plan = null; key = ''; return; }
    const list = candidates(G, p);
    if (!plan || plan.p !== p) plan = { p, sel: defaults(p, list), gather: true };
    for (const c of list) if (!plan.sel.has(c.a.id)) plan.sel.set(c.a.id, 0);
    const k = p + ':' + T.kind + ':' + list.map(c => c.a.id).join(',');
    if (k !== key) { key = k; build(p, list); }
    const ps = picks(list), go = ps.filter(x => x.n > 0), s = strength(G, p, ps);
    const [word, cls] = oddsWord(s.r);
    root.querySelector('.atk-t').innerHTML = targetName(G, p);
    const od = root.querySelector('.atk-odds'); od.textContent = go.length ? word : 'Отряды не выбраны'; od.className = 'atk-odds ' + (go.length ? cls : 'mid');
    const m = root.querySelector('.meter'); m.className = 'meter ' + cls; m.firstChild.style.width = Math.round((go.length ? s.k : 0) * 100) + '%';
    const v = G.st.prov[p], foes = G.st.armies.filter(a => a.p === p && a.o !== G.pid && !G.isAlly(a.o)).reduce((n, a) => n + count(a.u), 0);
    const fw = fortWords(v), total = go.reduce((n, x) => n + x.n, 0), tmax = go.reduce((t, x) => Math.max(t, x.t), 0);
    root.querySelector('.atk-f').innerHTML = `<span>${icon('defend', { size: 16 })} Защитники ${Math.round(v.gar + foes)}</span>${v.wall ? '<span>' + icon('wall', { size: 16 }) + ' ' + fw.name + '</span>' : ''}
      <span>${icon('attack', { size: 16 })} Пойдут ${total}</span>${go.length ? `<span>${icon('time', { size: 16 })} ${secs(tmax)}</span>` : ''}${fw.need ? '<small class="atk-need">' + fw.need + '</small>' : ''}`;
    // кнопка и причина
    let label = T.kind === 'search' ? 'Обыскать' : T.kind === 'war' ? 'Объявить войну и напасть' : 'Напасть';
    const cmd = command(p, go), err = !go.length ? (list.length ? 'Отметь хотя бы один отряд' : 'Нет свободных отрядов') : verify(cmd, T);
    const btn = root.querySelector('.atk-go');
    btn.innerHTML = icon(T.kind === 'search' ? 'ruin' : 'attack', { size: 20 }) + ' ' + label;
    btn.setAttribute('aria-disabled', err ? 'true' : 'false'); btn.title = err || '';
    if (T.kind === 'war') btn.classList.add('danger'); else btn.classList.remove('danger');
    const why = root.querySelector('.atk-why');
    const t = performance.now(); why.textContent = note && t - noteT < 4000 ? note : err || (T.kind === 'war' ? 'Сейчас мир. Война испортит отношения с ' + G.st.players[T.o].name : '');
    // отряды
    for (const x of ps) {
      const li = root.querySelector(`li[data-id="${x.a.id}"]`); if (!li) continue;
      const cb = li.querySelector('input[type=checkbox]'), rg = li.querySelector('input[type=range]');
      cb.checked = x.n > 0;
      const moving = x.a.to >= 0;
      rg.max = String(x.all); rg.disabled = moving || x.all <= 1 || !x.n;
      if (document.activeElement !== rg) rg.value = String(x.n || x.all);
      li.querySelector('.atk-u').innerHTML = unitIcon(x.a.u) + ' ' + esc(provName(G.world, x.a.p));
      li.querySelector('.atk-n').textContent = x.n > 0 ? x.n + ' из ' + x.all : String(x.all);
      li.querySelector('.atk-tt').textContent = secs(x.t);
      li.querySelector('.atk-s').textContent = !x.n ? 'не идёт' : moving ? 'в пути, идёт целиком' : x.n >= x.all ? 'идут все' : 'пойдут ' + x.n + ', останутся ' + (x.all - x.n);
      li.classList.toggle('off', !x.n);
    }
    const g = root.querySelector('[data-x=gather]');
    if (g) { g.checked = plan.gather; g.parentNode.hidden = go.length < 2; }
    // нехватка
    const short = root.querySelector('.atk-short'), lack = T.kind === 'search' ? 0 : shortage(G, p, s);
    short.hidden = !lack || !go.length && list.length > 0;
    if (!short.hidden) {
      const school = barracks();
      short.firstChild.textContent = list.length ? 'Не хватает примерно ' + plural(lack, 'бойца', 'бойцов', 'бойцов') : 'Нужно войско: примерно ' + plural(lack, 'боец', 'бойца', 'бойцов');
      const b = short.lastChild; b.textContent = school >= 0 ? 'Набрать' : 'Построить казарму'; b.dataset.p = school;
    }
    // столица
    const cap = G.me.cap, left = G.st.armies.filter(a => a.o === G.pid && a.p === cap && a.to < 0).reduce((n, a) => n + count(a.u) - (go.find(x => x.a === a)?.n || 0), 0);
    root.querySelector('.atk-cap').hidden = !(go.some(x => x.a.p === cap) && left < 1);
  }
  function barracks() {
    let best = -1, bd = 1e9; const cap = G.world.prov[G.me.cap];
    G.st.prov.forEach((v, q) => { if (v.o === G.pid && v.b.some(b => b.k === 'barracks' && !b.off)) { const w = G.world.prov[q], d = Math.hypot(w.x - cap.x, w.z - cap.z); if (d < bd) { bd = d; best = q; } } });
    return best;
  }
  function command(p, go) {
    const ids = go.slice(0, 32).map(x => x.a.id), n = go.slice(0, 32).map(x => x.n);
    const cmd = { t: 'assault', p, ids, gather: plan.gather && ids.length > 1 };
    if (go.slice(0, 32).some(x => x.n < x.all)) cmd.n = n;
    return cmd;
  }
  /** Проверка с учётом объявления войны на копии дипломатии. */
  function verify(cmd, T) {
    let st = G.st;
    if (T.kind === 'war') {
      const w = G.can({ t: 'dip', act: 'war', to: T.o }); if (!w.ok) return w.err;
      st = { ...st, rel: structuredClone(st.rel), op: st.op.map(r => r.slice()), events: [] }; declare(st, G.pid, T.o);
    }
    const r = check(G.world, st, G.pid, cmd); return r.ok ? '' : r.err;
  }
  function launch() {
    if (!plan) return; const p = plan.p, T = targetOf(G, p), list = candidates(G, p), go = picks(list).filter(x => x.n > 0);
    const cmd = command(p, go), err = go.length ? verify(cmd, T) : 'Отметь хотя бы один отряд';
    if (err) { note = err; noteT = performance.now(); root.querySelector('.atk-why')?.classList.add('flash'); setTimeout(() => root.querySelector('.atk-why')?.classList.remove('flash'), 500); return; }
    if (T.kind === 'war' && !G.send({ t: 'dip', act: 'war', to: T.o })) return;
    if (T.kind === 'war') G.session.send(cmd); else if (!G.send(cmd)) return;
    note = cmd.gather ? 'Отряды идут к месту сбора и ударят вместе' : 'Отряды выступили'; noteT = performance.now();
    plan = null; key = ''; G.dirty();
  }
  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t || !plan) return;
    if (t.dataset.x === 'go') return launch();
    if (t.dataset.q) { const q = +t.dataset.q; for (const c of candidates(G, plan.p)) if (plan.sel.get(c.a.id) > 0 || q === 1) plan.sel.set(c.a.id, c.a.to >= 0 ? c.n : Math.max(1, Math.round(c.n * q))); G.dirty(); }
    if (t.dataset.x === 'fix') {
      const q = +t.dataset.p;
      if (q >= 0) { G.select({ p: q }); G.panel.openTab('army'); G.focus(q, 30); }
      else { const b = G.bestFor('barracks'); if (!b) return G.feed.toast('Нет места под казарму: улучши поселение'); G.select({ p: b.p, s: b.s }); G.panel.groupFor('barracks'); G.focus(b.p, 30); }
    }
  });
  root.addEventListener('change', e => {
    const t = e.target; if (!plan) return;
    if (t.dataset.x === 'gather') plan.gather = t.checked;
    else if (t.type === 'checkbox' && t.dataset.id) { const c = candidates(G, plan.p).find(c => c.a.id === +t.dataset.id); if (c) plan.sel.set(c.a.id, t.checked ? c.n : 0); }
    G.dirty();
  });
  root.addEventListener('input', e => {
    const t = e.target; if (!plan || t.type !== 'range') return;
    plan.sel.set(+t.dataset.id, +t.value); render(plan.p);
  });
  root.addEventListener('keydown', e => { if (/^Arrow|^Page|^Home|^End/.test(e.key) && e.target.type === 'range') e.stopPropagation(); });
  return { root, render, reset() { plan = null; key = ''; root.hidden = true; G.view.target = null; } };
}
