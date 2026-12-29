// Игровой интерфейс: общий контекст G, цикл отрисовки, выбор, команды, горячие клавиши.
import * as D from '../sim/data.js';
import { check } from '../sim/index.js';
import { bestSite, used, plots, ally, war } from '../sim/rules.js';
import { el } from './dom.js';
import { sound } from './sound.js';
import { musicTrack } from './music.js';
import { createHud } from './hud.js';
import { createPanel } from './panel.js';
import { createSheets } from './sheets.js';
import { createFeed } from './feed.js';
import { createInput } from './input.js';
import { createMenu } from './menu.js';
import { createTasks } from './tasks.js';
import { createHints } from './hints.js';
import { createWar } from './war.js';
import { createBuild } from './build.js';
import { isPhone, portrait } from './device.js';

const PREF = 'pantheon.ui';
export function loadPrefs() { try { return { scale: 1, quality: isPhone() ? 1 : 2, tasks: true, hints: true, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch { return { scale: 1, quality: isPhone() ? 1 : 2, tasks: true, hints: true }; } }
export function savePrefs(p) { try { localStorage.setItem(PREF, JSON.stringify(p)); } catch {} }

export function createGameUI({ root, canvas, world, session, renderer: R, app }) {
  const prefs = loadPrefs();
  document.documentElement.style.setProperty('--k', prefs.scale);
  R.setQuality(prefs.quality);
  root.innerHTML = ''; root.hidden = false;
  const view = { group: [], pid: session.pid, team: 0, sel: { p: -1, s: -1, army: null }, hover: null, path: null, targets: [], buildGhost: null };
  const G = {
    world, session, R, view, prefs, app, root, canvas,
    get st() { return session.state; }, get pid() { return session.pid; }, get me() { return session.state?.players[session.pid]; },
    sel: view.sel, sheet: '', mode: null, dirtyAt: 0,
    savePrefs: () => savePrefs(prefs),
    dirty() { G.dirtyAt = 1; },
    /** На телефоне открыто что-то одно: иначе окна перекрывают друг друга и карту. */
    solo(name) {
      if (!isPhone()) return;
      if (name !== 'build' && G.build?.visible) G.build.open(false);
      if (name !== 'war' && G.war?.open) G.war.toggle(false);
      if (name !== 'sheet' && G.sheet) G.openSheet('');
      if (name !== 'panel' && name !== 'sheet' && G.panel.visible) G.panel.close();
    },
    /** Проверить команду и отправить. Ошибка — тостом с причиной. */
    send(cmd, quiet) {
      const st = G.st; if (!st) return false; const r = check(world, st, G.pid, cmd);
      if (!r.ok) { if (!quiet) { G.feed.toast(r.err, { bad: true }); sound.play('bad'); } return false; }
      session.send(cmd); if (!quiet) sound.play(cmd.t === 'build' || cmd.t === 'upg' || cmd.t === 'lvup' || cmd.t === 'wall' || cmd.t === 'road' ? 'build' : cmd.t === 'power' ? 'power' : 'click');
      G.dirty(); return true;
    },
    can(cmd) { const st = G.st; return st ? check(world, st, G.pid, cmd) : { ok: false, err: '' }; },
    select(o) { G.solo('panel'); view.group = []; G.setMode(null); Object.assign(view.sel, { p: -1, s: -1, army: null, target:null, resource:null, scout:null, fleet:null, goal:null }, o); if (view.sel.army == null) view.path = null; else G.showPath(); G.panel.open(); G.dirty(); },
    showPath() { const a = G.army(view.sel.army); view.path = a && !a.sea && (a.to >= 0 || a.path.length) ? [...(a.to >= 0 ? [a.to] : []), ...a.path] : null; },
    army: id => id == null ? null : G.st?.armies.find(a => a.id === id) || null,
    focus(p, d) { if (p >= 0) { const half = isPhone() && G.panel.visible && !G.panel.mini; R.cam.focus(p, d || Math.min(R.cam.state.d, 70), true, half ? canvas.clientWidth * .24 : 0); } },
    openSheet(name, tab) { G.sheet = G.sheet === name && !tab ? '' : name; if (G.sheet) G.solo('sheet'); if (tab) G.sheets.tab = tab; G.sheets.render(true); G.dirty(); },
    setMode(m) { G.mode = m; view.targets = []; if (!m?.build) view.buildSites = view.buildGhost = null; G.input.modeBar(); G.dirty(); },
    team: () => G.me?.team ?? 0,
    mate: i => i >= 0 && G.st.players[i] && G.st.players[i].team === G.team(),
    isAlly: i => i >= 0 && ally(G.st, G.pid, i), isWar: i => war(G.st, G.pid, i),
    /** Лучшее место для здания среди своих провинций. */
    bestFor(k) {
      const st = G.st; let b = null;
      for (let p = 0; p < world.nP; p++) { const v = st.prov[p]; if (v.o !== G.pid || !v.lv || used(v) >= plots(st, p)) continue; const s = bestSite(world, v, p, k, st); if (s && (!b || s.m > b.m)) b = { p, s: s.s, m: s.m }; }
      return b;
    },
    /** «Что мешает» → решение одной кнопкой. */
    fix(k, show) {
      const st = G.st;
      if (k === 'econ') return G.openSheet('econ', 'econ');
      if (k === 'list') return G.openSheet('list');
      const kind = { farm: 'farm', mine: 'mine', lumber: 'lumber', store: 'storehouse' }[k]; if (!kind) return;
      const b = kind === 'farm' ? (G.bestFor('farm') || G.bestFor('fish') && { ...G.bestFor('fish'), k: 'fish' } || G.bestFor('hunt') && { ...G.bestFor('hunt'), k: 'hunt' }) : G.bestFor(kind);
      if (!b) { G.feed.toast('Нет свободного места: улучши поселение или засели новую землю', { bad: true }); return; }
      G.select({ p: b.p, s: b.s }); G.panel.groupFor(b.k || kind); G.focus(b.p, 40);
      if (!show) G.send({ t: 'build', p: b.p, s: b.s, k: b.k || kind });
    },
    exit() { app.exit(); },
  };
  G.feed = createFeed(G); G.hud = createHud(G); G.panel = createPanel(G); G.sheets = createSheets(G); G.input = createInput(G); G.menu = createMenu(G); G.war = createWar(G); G.build = createBuild(G); G.tasks = createTasks(G); G.hints = createHints(G);

  const st0 = session.state; view.pid = session.pid; view.team = st0.players[session.pid]?.team ?? 0;
  R.update(st0, view); const me = G.me; if (me) { R.cam.focus(me.cap, 34, false); }
  const offs = [session.on('tick', () => { const st = session.state; view.pid = session.pid; view.team = G.team(); R.update(st, view); G.feed.events(st.events); if (st.over && !G.overShown) { G.overShown = true; G.menu.over(); } }),
    session.on('resync', () => { R.update(G.st, view); G.dirty(); })];

  let raf = 0, last = performance.now(), lastUi = 0, alive = true;
  function refresh(now) {
    lastUi = now; G.dirtyAt = 0; const st = session.state; if (!st) return;
    if (view.group.length) {
      const ids = view.group.filter(id=>G.army(id)?.o===G.pid);
      view.sel.army = ids[0] ?? null;
      view.group = ids.length > 1 ? ids : [];
      if (!ids.length) G.panel.close();
    }
    if (view.sel.army != null && !G.army(view.sel.army)) { view.sel.army = null; view.path = null; }
    else if (view.sel.army != null) { view.sel.p = G.army(view.sel.army).p; G.showPath(); }
    G.hud.render(); G.panel.render(); G.war.render(); G.build.render(); G.sheets.render(); G.feed.render(); G.tasks.render(); G.input.render(); G.hints.tick();
  }
  function loop(now) {
    if (!alive) return; raf = requestAnimationFrame(loop);
    const dt = (now - last) / 1000; last = now;
    try { G.input.frame(dt); R.frame(dt, session.alpha(), session.role==='solo' && G.menu.visible); G.feed.marks(); } catch (e) { console.error(e); }
    if (now - lastUi > 250 || G.dirtyAt) { try { refresh(now); } catch (e) { console.error(e); } }
  }
  raf = requestAnimationFrame(loop);
  // Телефон держат вертикально: видна просьба повернуть, одиночная партия ждёт.
  let turned = false;
  const onResize = () => { R.resize(); if (portrait() !== turned) { turned = portrait(); if (session.role === 'solo') session.menuPause?.(turned || G.menu.visible); } };
  addEventListener('resize', onResize); onResize();

  G.destroy = () => { alive = false; cancelAnimationFrame(raf); removeEventListener('resize', onResize); offs.forEach(f => f()); G.input.destroy(); G.hud.destroy(); G.panel.destroy(); root.innerHTML = ''; root.hidden = true; };
  musicTrack('game');
  return G;
}
