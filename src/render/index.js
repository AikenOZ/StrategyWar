import { makeFrontier } from './frontier.js';
import { makeWeather } from './weather.js';
import { districtSize } from '../sim/district.js';
// Рендер «Пантеона»: единый гекс-мир от политической карты до улиц. Только читает world/state.
import * as THREE from 'three';
import { heights, TPP, KIND_N } from './util.js';
import { makeProvTex, writeProv } from './provtex.js';
import { buildTerrain } from './terrain.js';
import { Bridges } from './bridges.js';
import { isHut } from '../sim/campaign.js';
import { makeCam } from './camera.js';
import { makeModels } from './models.js';
import { provEdges } from './edges.js';
import { Near } from './near.js';
import { Armies } from './armies.js';
import { FX } from './fx.js';
import { Labels, esc } from './labels.js';
import { Overlays } from './overlays.js';
import { tileAt, key } from '../sim/hex.js';
import { clearRadius } from '../sim/passes.js';
import { provName } from '../sim/worldgen.js';

const SIGN = ['●', '▲', '◆', '■', '✚', '✱', '⬟', '⬢', '✧', '☀'];
const lerp = (a, b, k) => a + (b - a) * k;
/** Численность для меток: только целое, меньше 1 — 1, тысячи коротко. */
export const fmtN = n => { n = +n || 0; if (n <= 0) return '0'; if (n < 1) return '1'; if (n < 1000) return String(Math.round(n)); const k = n / 1000; return (k < 10 ? k.toFixed(1).replace('.0', '').replace('.', ',') : Math.round(k)) + ' тыс'; };

export function createRenderer(canvas, world) {
  const w = world, Y = heights(w);
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  ren.outputColorSpace = THREE.SRGBColorSpace; ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFShadowMap; ren.info.autoReset = false;
  const scene = new THREE.Scene(), SKY = new THREE.Color(0x9fc3c9), MAPBG = new THREE.Color(0x1f3c48);
  scene.background = SKY.clone(); scene.fog = new THREE.Fog(SKY.clone(), 100, 400);
  const hemi = new THREE.HemisphereLight(0xfff1d6, 0x76805c, 0.95), sun = new THREE.DirectionalLight(0xffe2b0, 2.9);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03; scene.add(hemi, sun, sun.target);
  const pt = makeProvTex(w.nP), cam = makeCam(w, canvas), models = makeModels(), edges = provEdges(w);
  const ter = buildTerrain(w, Y, pt.uni); scene.add(ter.group);
  const frontierFrame = makeFrontier(scene,w,Y);
  const weatherFrame = makeWeather(scene, w, Y, pt);
  const bridges = new Bridges(w, Y, scene);
  const gy = (x, z) => { const [q, r] = tileAt(x, z), a = w.tileId.get(key(q, r)); return a === undefined ? 0 : Math.max(Y[a], w.t[a] <= 1 ? -0.06 : -9); };
  cam.groundAt = gy;
  const near = new Near(w, Y, models, edges, scene), armies = new Armies(w, Y, models, scene, gy, edges), fx = new FX(w, Y, scene, gy, edges), ov = new Overlays(w, Y, models, edges, scene, gy);
  const labels = new Labels(canvas);
  let state = null, view = {}, quality = 2, time = 0, fps = 60;
  const dug=new Uint8Array(w.nP);
  const ownKey = new Int32Array(w.nP).fill(-9), sig = new Float64Array(w.nP), fogA = new Uint8Array(w.nP).fill(2);
  let warm = false, prevSh = false, viewKey = '', ownersDirty = true, colCache = [], wideB = false, frames = 0, fpsT = 0, alpha = 0;
  const NEUTRAL = new THREE.Color(0x9a9282);
  const colOf = o => o >= 0 ? (colCache[o] || NEUTRAL) : new THREE.Color(0x6a5a50);
  const fog = p => fogA[p];
  const sigOf = v => { let h = (v.lv | 0) * 7 + (v.wall | 0) * 131 + (v.road | 0) * 977 + (v.o + 2) * 3001 + Math.round((v.pop || 0) / 4) * 13 + (v.claim ? 51 : 0) + (v.kind ? v.kind.length * 17 : 0);
    if(v.forts) h+=(v.forts.stakes||0)*13+(v.forts.moat||0)*43;
    if (v.wall) h += Math.round((v.whp || 0) / 50) * 7919;
    if (near.at.lvl === 'street') {
      h += Math.floor(v.pop*.85 || 0)*101 + (v.role?.charCodeAt(0) || 0);
      if (v.assignments) for (const [id,s] of Object.entries(v.assignments.sites)) h = (h*53 + (+id+1)*47 + s) % 1e12;
    }
    for (const b of v.b || []) {
      const idle = (b.k === 'mill' || b.k === 'bakery') && (b.w === 0 || b.st?.startsWith('Нет сырья'));
      if (near.at.lvl === 'street') h += (b.w||0)*67 + (b.cutting ? b.cutting.tile*4+b.cutting.tree+1 : 0);
      h = (h * 31 + (b.s | 0) * 41 + (b.lv | 0) * 7 + (b.off ? 3 : 0) + (idle ? 19 : 0) + (b.k ? b.k.charCodeAt(0) * 5 + b.k.length : 0)) % 1e12;
    }
    for (const q of v.q || []) h = (h * 17 + (q.s | 0) * 3 + (q.k?.length || 0) + Math.round(q.T ? q.t / q.T * 5 : 0)) % 1e12; return h; };

  function update(st, vw) {
    state = st || null; view = vw || {};
    if (near.forestRev !== state?.forestRev) { near.forestRev = state?.forestRev; near.dirty = true; }
    const team = view.team ?? (state?.players?.[view.pid]?.team) ?? 0, bit = 1 << team, rev = !!view.reveal;
    // цвета игроков
    if (state?.players) state.players.forEach((p, i) => { const c = colCache[i] || (colCache[i] = new THREE.Color()); if (c._s !== p.color) { c.set(p.color || '#888'); c._s = p.color; ownersDirty = true; } });
    let texDirty = false; const ac = near.at, R2 = (ac.R + 8) ** 2, btP = new Map((state?.battles || []).map(b => [b.p, (b.phase === 'siege' ? 1 : 2) + Math.round((b.fill || 0) * 4) * 3 + ((b.weak ?? -1)+1)*16])), revealed = [];
    for (let p = 0; p < w.nP; p++) {
      const v = state?.prov?.[p]; const f = !v || rev ? 2 : (v.vis & bit) ? 2 : (v.seen & bit) ? 1 : 0, o = f && v ? (v.o ?? -1) : -1;
      const clear=f && v?clearRadius(state,p):0;
      if(dug[p]!==clear) { dug[p]=clear; ter.excavate(p,clear,v); near.dirty=true; }
      const k = f * 100 + o + 1;
      if (k !== ownKey[p]) { ownKey[p] = k; fogA[p] = f; const c = o >= 0 ? colOf(o) : null;
        writeProv(pt, p, c ? [c.r * 255 | 0, c.g * 255 | 0, c.b * 255 | 0] : null, f, o >= 0); texDirty = true; ownersDirty = true;
        const pr = w.prov[p]; if ((pr.x - ac.x) ** 2 + (pr.z - ac.z) ** 2 < R2) near.dirty = true; }
      if (f && v && ac.lvl !== 'map') {
        const pr = w.prov[p]; if ((pr.x - ac.x) ** 2 + (pr.z - ac.z) ** 2 >= R2) continue;
        const s = sigOf(v) + districtSize(state,p)*257 + (state.players?.[o]?.cap === p ? 1e12 : 0) + (isHut(state, p) ? 2e12 : 0) + (btP.get(p) || 0) * 4e12 + (v.feast > 0 ? 7e13 : 0) + (v.alarm > 0 ? 9e13 : 0);
        if (s !== sig[p]) { sig[p] = s; if(clear) ter.excavate(p,clear,v); near.dirty = true; }
      }
    }
    if (texDirty) pt.tex.needsUpdate = true;
    bridges.update(state, fog);
    if (state) armies.onTick(state);
    for (const e of state?.events || []) { if (e.e === 'taken' && e.pid >= 0) fx.effect({ ...e, color: colOf(e.pid).getHex() }); else fx.effect(e); }
    fx.fields(state?.fields);
    viewChanged();
  }

  function viewChanged() { const lv = cam.level(), vk = JSON.stringify([view.sel, view.hover, view.path, view.targets, view.buildGhost, view.buildSites?.key, lv]);
    if (vk !== viewKey) { viewKey = vk; ov.view(state, view, fog, lv); } }
  function frame(dt, tickAlpha = 0, frozen = false) {
    dt = frozen ? 0 : Math.min(0.1, dt || 0.016); time += dt; alpha = tickAlpha; pt.uni.uTime.value = time;
    cam.tick(dt); fx.tick(dt, cam.camera);
    const d = cam.state.d, lvl = cam.level(), mapK = Math.min(1, Math.max(0, (d - 70) / 60));
    pt.uni.uTint.value = lerp(0.16 + Math.min(1, d / 90) * 0.18, 0.82, mapK); pt.uni.uReveal.value = 0; pt.uni.uMap.value = mapK;
    scene.background.copy(SKY).lerp(MAPBG, mapK); scene.fog.color.copy(scene.background); scene.fog.near = d * 1.4; scene.fog.far = d * 3.6 + 40;
    ter.setDistance(d);
    frontierFrame(state,fog);
    weatherFrame(state, fog, cam.state, time);
    bridges.frame(cam.state, time, view.bridgeKey, pt.uni.uFlat.value);
    for (const mesh of [ov.faint, ov.owner, ov.sel]) {
      const k = pt.uni.uFlat.value;
      if (mesh.scale.y === 1 - k) continue;
      mesh.scale.y = 1 - k;
      mesh.position.y = k * (mesh === ov.sel ? .065 : .04);
      mesh.updateMatrix();
    }
    const wide = lvl === 'map'; if (wide !== wideB) { wideB = wide; ownersDirty = true; }
    viewChanged();
    if (ownersDirty) { ownersDirty = false; ov.owners(state, fog, colOf, wide); }
    ov.faint.material.opacity = lvl === 'street' ? 0.6 : 1;
    // ближний план
    const R = Math.min(140, d * (lvl === 'street' ? 1.5 : 1.25) + 6);
    if (near.check(cam.state.x, cam.state.z, R, lvl)) near.rebuild(state, fog, cam.state.x, cam.state.z, R, lvl);
    near.animate(time, lvl === 'street', view.worker);
    // армии
    const team = view.team ?? (state?.players?.[view.pid]?.team) ?? 0, bit = 1 << team;
    const vis = (p, to, o) => view.reveal || !state?.prov?.[p] || (state.players?.[o]?.team === team) || ((state.prov[p].vis & bit) !== 0) || (to >= 0 && (state.prov[to]?.vis & bit));
    frus.setFromProjectionMatrix(PV.multiplyMatrices(cam.camera.projectionMatrix, cam.camera.matrixWorldInverse));
    armies.frame(state, view, alpha, time, lvl, colOf, vis, d, frus);
    ov.selRing(armies.pos, view, time, d, view.worker && workerPos(view.worker.p,view.worker.id)); ov.landmarks(state, fog, time, d);
    ov.sel.material.opacity = 0.75 + 0.25 * Math.sin(time * 4);
    // солнце и тени — только вблизи
    const sh = quality >= 1 && lvl !== 'map' && d < 60; sun.castShadow = quality >= 1; ren.shadowMap.autoUpdate = sh;
    const S = Math.min(45, d * 0.9 + 6); sun.position.set(cam.state.x + 30, 50, cam.state.z + 18); sun.target.position.set(cam.state.x, 0, cam.state.z);
    const sc = sun.shadow.camera; if (sc.right !== S) { sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.far = 140; sc.updateProjectionMatrix(); }
    if (!sh && prevSh) ren.shadowMap.needsUpdate = true; prevSh = sh;
    ren.info.reset(); ren.render(scene, cam.camera);
    // самый первый проход выходил белым (причина в three не выяснена), поэтому на экран отдаём второй
    if (!warm) { warm = true; ren.shadowMap.needsUpdate = true; ren.render(scene, cam.camera); }
    if (labels.root.hidden !== !!view.cinematic) labels.root.hidden = !!view.cinematic;
    if (!view.cinematic) drawLabels(lvl, d);
    frames++; fpsT += dt; if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  }

  const V3 = new THREE.Vector3(), frus = new THREE.Frustum(), PV = new THREE.Matrix4();
  const viewport = new THREE.Vector2();
  function scr(x, y, z) { V3.set(x, y, z).project(cam.camera); return { x: (V3.x + 1) / 2 * viewport.x, y: (1 - V3.y) / 2 * viewport.y, visible: V3.z < 1 && Math.abs(V3.x) < 1.05 && Math.abs(V3.y) < 1.05 }; }
  const ICON = {
    attack: '<svg viewBox="0 0 12 12"><path d="M10.5 1 6 5.5 5 4.5 4 5.5l1 1-3 3 1 1 3-3 1 1 1-1-1-1L11.5 2V1z"/></svg>',
    defend: '<svg viewBox="0 0 12 12"><path d="M6 1 2 2.5V6c0 2.4 1.7 4.2 4 5 2.3-.8 4-2.6 4-5V2.5z"/></svg>',
    hold: '<svg viewBox="0 0 12 12"><path d="M6 1a1.3 1.3 0 0 0-.6 2.5V5H4v1h1.4v4A3.5 3.5 0 0 1 2.6 7.6L3.5 7 1.5 6v2.2l.7-.4A4.6 4.6 0 0 0 6 11a4.6 4.6 0 0 0 3.8-3.2l.7.4V6l-2 1 .9.6A3.5 3.5 0 0 1 6.6 10V6H8V5H6.6V3.5A1.3 1.3 0 0 0 6 1z"/></svg>'
  };
  const signOf = o => o >= 0 ? SIGN[o % SIGN.length] : '☠', colorOf = o => o >= 0 ? (state?.players?.[o]?.color || '#9a8a7a') : '#b8a890';
  function drawLabels(lvl, d) {
    labels.begin(); const pl = state?.players || [], map = lvl === 'map', team = view.team ?? pl[view.pid]?.team ?? 0;
    const local=new Map();
    if(d>=38) for(const a of state?.armies || []) if(a.o===view.pid && a.to<0)
      local.set(a.p,(local.get(a.p)||0)+Object.values(a.u).reduce((n,x)=>n+x,0));
    const stats=p=>{
      const v=state?.prov?.[p];
      if(d<38 || !v || v.o!==view.pid || v.o<0) return '';
      return `<small class="town-count" title="Бойцы с гарнизоном · жители">⚔ ${Math.round((local.get(p)||0)+v.gar)}　♟ ${Math.floor(v.pop)}</small>`;
    };
    const k = Math.max(0.7, Math.min(1.25, 60 / d + 0.6)), mine = o => o >= 0 && pl[o]?.team === team;
    // столицы и названия
    if (map) for (let p=0;p<w.nP;p++) {
      if(state?.prov?.[p]?.o!==view.pid || pl[view.pid]?.cap===p || !fog(p)) continue;
      const pr=w.prov[p], s=scr(pr.x,Y[p*TPP]+.5,pr.z);
      if(s.visible) labels.add('pn-prov',stats(p),s.x,s.y,.92,'',1,35,null,{h:24,len:13});
    }
    if (map) for (const p of pl) { if (!p.alive || !(p.cap >= 0) || !fog(p.cap)) continue; const pr = w.prov[p.cap], s = scr(pr.x, Y[p.cap * TPP] + 0.5, pr.z); if (!s.visible) continue;
      labels.add('pn-cap', esc(provName(w,p.cap))+(stats(p.cap)||`<small style="color:${esc(p.color)}">${SIGN[p.id % SIGN.length]} ${esc(p.name)}</small>`), s.x, s.y, Math.min(1.2, 0.75 + 300 / d / 10), '', 1, 50); }
    else { const R2 = (d * 1.1) ** 2; let n = 0;
      for (let p = 0; p < w.nP && n < 60; p++) { const pr = w.prov[p]; if (!w.land[p] || (pr.x - cam.state.x) ** 2 + (pr.z - cam.state.z) ** 2 > R2 || !fog(p)) continue;
        const v = state?.prov?.[p], isCap = pl[v?.o]?.cap === p;
        const s = scr(pr.x, Y[p * TPP] + (isCap ? 2.95 : lvl === 'street' ? 2.2 : 1.8), pr.z); if (!s.visible) continue; n++;
        const island=state?.relic?.p===p && state.relic.owner<0 ? 'Древние раскопки' : v?.cache ? 'Тайник' : '';
        const info=stats(p) || (island ? '<small style="color:#ffdc81">'+island+'</small>' : '');
        labels.add(isCap ? 'pn-cap' : 'pn-prov', esc(provName(w, p)) + (info || (v?.kind && v.o < 0 ? `<small>${KIND_N[v.kind] || ''}</small>` : '')), s.x, s.y, k * (isCap ? 0.75 : 1), '', 1, info ? 55 : isCap ? 30 : 10, null, { h: info ? 40 : v?.kind && v.o < 0 ? 28 : 18 }); } }
    // цели войны и выбранная цель
    const tg = [...(view.warTargets || [])]; if (view.target >= 0) tg.push({ p: view.target, cls: 'neg', main: true });
    for (const t of tg) { const p = typeof t === 'object' ? t.p : t, pr = w.prov[p]; if (!pr) continue; const s = scr(pr.x, Y[p * TPP] + (map ? 0.6 : 1.4), pr.z); if (!s.visible) continue;
      const neg = t.cls === 'neg', col = t.main ? '#ff6a4a' : neg ? '#e0553a' : t.cls === 'pos' ? '#7fd48a' : '#e8c060';
      labels.add('pn-tgt', neg ? '⚔<small>⚠</small>' : '⚔', s.x, s.y - (map ? 10 : 0), t.main ? 1.3 : 1, col, 1, t.main ? 95 : 70); }
    // войска: одна плашка на сторону, бой — «A ⟷ D»
    for (const g of armies.groups) { const s = scr(g.x, g.y, g.z); if (!s.visible) continue;
      if (g.kind === 'battle') {
        const [oa, od] = g.o, bar = g.siege != null ? `<span class="sg${g.siege <= 0 ? ' br' : ''}"><i style="width:${Math.round((1 - g.siege) * 100)}%"></i></span>` : '';
        labels.add('pn-army fight', `<b style="color:${esc(colorOf(oa))}">${signOf(oa)}</b>${fmtN(g.n[0])}<span class="vs">⟷</span>${fmtN(g.n[1])}<b style="color:${esc(colorOf(od))}">${signOf(od)}</b>${bar}`,
          s.x, s.y, map ? 1.05 : 1, '#C8432B', 1, 100, g.ids, { stack: true, len: 14 });
        continue; }
      const own = g.o === view.pid, fr = mine(g.o), icon = own || fr ? (ICON[g.stance] || '') : '';
      labels.add('pn-army' + (g.o < 0 ? ' wild' : fr ? '' : ' enemy'), `${icon}<b>${signOf(g.o)}</b>${fmtN(g.n)}${g.ids.some(id=>state.heroes?.some(h=>h.army===id))?'<i class="pn-hero" title="Во главе полководец">★</i>':''}`, s.x + (map ? 30 : 0), s.y - (map ? 16 : 0), map ? 1.05 : 1, colorOf(g.o), 1, own ? 85 : fr ? 75 : 65, g.ids, { stack: true, len: fmtN(g.n).length + (icon ? 4 : 2) }); }
    for(const {f,x,y,z} of armies.ships) {
      const s=scr(x,y*1.9,z); if(!s.visible) continue;
      labels.add('pn-army'+(mine(f.o)?'':' enemy'),(f.fire!=null?'⚔ ':f.kind==='transport'?'⚓ ':'⛵ ')+f.hp,s.x,s.y,1,colorOf(f.o),1,85,['f'+f.id],{stack:true,len:6});
    }
    for (const sc of armies.scouts) { const s = scr(sc.x, sc.y, sc.z); if (!s.visible) continue;
      labels.add('pn-scout', '⌕', s.x, s.y, map ? 1 : .9, colorOf(sc.o), 1, sc.mine ? 45 : 40, ['s'+sc.s.id], { len: 1, h: 20 }); }
    labels.end();
  }

  function unitPoints() {
    const r=canvas.getBoundingClientRect(),points=[];
    for(const it of [...armies.ships,...armies.scouts]) {
      const unit=it.f||it.s;
      if(unit.o!==view.pid) continue;
      const pt=scr(it.x,it.y*.5,it.z);
      if(pt.visible) points.push({x:pt.x+r.left,y:pt.y+r.top,id:unit.id,p:unit.p,ship:!!it.f});
    }
    return points;
  }
  function armyPoints() {
    const r = canvas.getBoundingClientRect(), points = [];
    for (const {a,x,y,z} of armies.list) {
      if (a.o !== view.pid) continue;
      const point = scr(x,y-.6,z);
      if (point.visible) points.push({id:a.id,x:point.x+r.left,y:point.y+r.top});
    }
    return points;
  }
  function workerPos(p,id) {
    const a = near.people.find(it=>it.p===p && it.id===id && it.visible);
    return a ? {x:a.x,y:a.y,z:a.z} : null;
  }
  function workerAt(cx,cy) {
    if (cam.level() !== 'street') return null;
    const r = canvas.getBoundingClientRect();
    let best = 1, hit = null;
    for (const a of near.people) {
      if (!a.visible || state.prov[a.p].o !== view.pid) continue;
      const mid = scr(a.x,a.y+.19,a.z);
      if (!mid.visible) continue;
      const top = scr(a.x,a.y+.39,a.z);
      const height = Math.max(11,Math.abs(top.y-mid.y));
      const d = ((cx-r.left-mid.x)/Math.max(8,height*.54))**2 + ((cy-r.top-mid.y)/height)**2;
      if (d < best) { best = d; hit = { p:a.p, id:a.id }; }
    }
    return hit;
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(cx, cy) {
    const r = canvas.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, cam.camera);
    let army = null, best = near.finger ? 38 : 28; const lx = cx - r.left, ly = cy - r.top, ids = labels.at(lx, ly);
    if (ids?.length) { const st = state; army = ids.find(id => st?.armies?.find(a => a.id === id)?.o === view.pid) ?? ids[0]; }
    else for (const it of armies.list) for (const hy of [it.y, (it.y + armies.pos.get(it.a.id)?.y) / 2]) { const s = scr(it.x, hy, it.z); const dd = Math.hypot(s.x - lx, s.y - ly); if (dd < best) { best = dd; army = it.a.id; } }
    // Рассыпанный по постам отряд выбирается касанием любого караула.
    if (!ids?.length && army == null) { best = near.finger ? 24 : 16; for (const it of armies.spots) { if (it.a.o !== view.pid) continue; const s = scr(it.x, it.y, it.z), dd = Math.hypot(s.x - lx, s.y - ly); if (s.visible && dd < best) { best = dd; army = it.a.id; } } if (army == null) best = near.finger ? 38 : 28; }
    let scout=null,ship=null;
    if(typeof army==='string') { if(army[0]==='f') ship=+army.slice(1); else scout=+army.slice(1); army=null; }
    if(!ids?.length) for(const list of [armies.scouts,armies.ships]) for(const it of list) {
      for(const h of [it.y,it.y*.5,.1]) {
        const pt=scr(it.x,h,it.z),d=Math.hypot(pt.x-lx,pt.y-ly);
        if(pt.visible && d<best) { best=d; ship=it.f?.id; scout=it.s?.id; army=null; }
      }
    }
    const hit = pt.uni.uFlat.value === 1 ? null : ray.intersectObjects(ter.chunks, false)[0]; let pt0 = hit?.point;
    if (!pt0) { const g = cam.ground(cx, cy); if (!g) return army != null ? { p: -1, s: -1, army } : null; pt0 = g; }
    const [q, rr] = tileAt(pt0.x, pt0.z), a = w.tileId.get(key(q, rr));
    if (a === undefined) return army != null ? { p: -1, s: -1, army } : null;
    return { p: Math.floor(a / TPP), s: a % TPP, army, scout, ship };
  }
  function project(p) { const pr = w.prov[p]; if (!pr) return { x: 0, y: 0, visible: false }; return scr(pr.x, Y[p * TPP] + 0.5, pr.z); }
  function setQuality(q) { quality = q | 0; near.scale = [0.6, 0.85, 1][quality]; near.dirty = true; ren.shadowMap.enabled = quality >= 1; sun.castShadow = quality >= 1; resize(); }
  function resize() { const r = canvas.getBoundingClientRect(), pr = Math.min(Math.max([1, 1.25, 1.5][quality], Math.min(2.5, Math.sqrt([5e5, 1.1e6, 1.9e6][quality] / Math.max(1, r.width * r.height)))), window.devicePixelRatio || 1);
    viewport.set(r.width, r.height);
    ren.setPixelRatio(pr); ren.setSize(Math.max(1, r.width), Math.max(1, r.height), false); cam.camera.aspect = r.width / Math.max(1, r.height); cam.camera.updateProjectionMatrix(); }
  function stats() { const i = ren.info; return { calls: i.render.calls, tris: i.render.triangles, fps: Math.round(fps), terrainTris: ter.tris, nearTris: near.tris(), level: cam.level(), dist: Math.round(cam.state.d), geoms: i.memory.geometries }; }
  function dispose() { labels.dispose(); scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); }); pt.tex.dispose(); pt.uni.uCover.value.dispose(); ren.dispose(); }
  near.finger = matchMedia?.('(pointer:coarse)').matches;
  resize();
  const api = { update, frame, pick, unitPoints, armyPoints, workerAt, workerPos, cam, project, effect: e => fx.effect(e?.e === 'taken' && e.pid >= 0 ? { ...e, color: colOf(e.pid).getHex() } : e), setQuality, resize, dispose, stats, renderer: ren, scene, get state() { return state; }, get view() { return view; }, _dbg: { armies, near, ov, fx, labels } };
  globalThis.__pnR = api; // для отладки и замеров
  return api;
}
