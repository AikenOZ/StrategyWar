// Модели войск по родам: тело, ноги и рука с оружием отдельно (для анимации вблизи) и цельная фигура для среднего плана.
// Высота фигуры — одна единица, лицом к +z. Части с aTeam = 1 окрашиваются цветом игрока через instanceColor.
import * as THREE from 'three';
import { merge } from './models.js';

const C = new THREE.Color();
const box = new THREE.BoxGeometry(1, 1, 1), cyl6 = new THREE.CylinderGeometry(1, 1, 1, 6), cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8),
  cone6 = new THREE.ConeGeometry(1, 1, 6), cone4 = new THREE.ConeGeometry(1, 1, 4), ico = new THREE.IcosahedronGeometry(1, 0), oct = new THREE.OctahedronGeometry(1, 0);
const cylZ = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2);

/** Деталь с цветом и признаком командного цвета. rx — наклон вокруг X. */
function pt(g, col, pos = [0, 0, 0], sc = [1, 1, 1], team = 0, rx = 0, rz = 0) {
  g = g.index ? g.toNonIndexed() : g.clone();
  g.scale(...sc); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(...pos);
  const n = g.attributes.position.count, c = new Float32Array(n * 3), t = new Float32Array(n); C.set(col);
  for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; t[i] = team; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aTeam', new THREE.BufferAttribute(t, 1)); g.deleteAttribute('uv'); return g;
}
/** Слияние с переносом aTeam. */
function mergeT(parts) {
  const g = merge(parts); let n = 0; for (const p of parts) n += p.attributes.position.count;
  const t = new Float32Array(n); let o = 0; for (const p of parts) { const a = p.attributes.aTeam; if (a) t.set(a.array, o); o += p.attributes.position.count; }
  g.setAttribute('aTeam', new THREE.BufferAttribute(t, 1)); return g;
}
/** Перенос и поворот готовых частей (для цельной фигуры). */
const moved = (parts, x, y, z, rx = 0) => parts.map(g => { g = g.clone(); if (rx) g.rotateX(rx); g.translate(x, y, z); return g; });

const SKIN = 0xe9b07a, LEATHER = 0x5a3a26, STEEL = 0xb8c6cc, DSTEEL = 0x6c7a82, WOOD = 0x8a5a32, CLOTH = 0xf2efe6, DARK = 0x2e2622, GOLD = 0xd7a13a;

/** Материал с командной маской: vColor = color * mix(1, instanceColor, aTeam). */
export function teamMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTeam;')
      .replace('#include <color_vertex>', `#include <color_vertex>
#if defined(USE_INSTANCING_COLOR) && defined(USE_COLOR)
vColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, aTeam);
#endif`);
  };
  m.customProgramCacheKey = () => 'teamMask';
  return m;
}

const head = (helm) => {
  const face = [pt(cyl8, SKIN, [0, .8, .01], [.13, .21, .12]), pt(box, SKIN, [0, .79, .13], [.035, .04, .04]),
    ...[-1, 1].map(d => pt(box, DARK, [d * .05, .82, .125], [.025, .03, .02]))];
  switch (helm) {
    case 'spear': return [...face, pt(cone6, DSTEEL, [0, .96, 0], [.16, .17, .15]), pt(cyl8, STEEL, [0, .9, 0], [.165, .03, .155]), pt(box, STEEL, [0, .84, .14], [.03, .1, .02])];
    case 'sword': return [...face, pt(cyl8, STEEL, [0, .92, 0], [.15, .14, .145]), pt(ico, STEEL, [0, .98, 0], [.15, .07, .145]), pt(box, 0xc83a2a, [0, 1.06, -.02], [.03, .08, .16], 1)];
    case 'bow': return [...face, pt(cone6, 0x4f6a36, [0, .95, -.02], [.17, .22, .17]), pt(box, 0x4f6a36, [0, .78, -.11], [.2, .2, .06])];
    case 'mage': return [...face, pt(cone6, 0x3b2f6a, [0, 1.06, 0], [.19, .38, .19], 1), pt(cyl8, 0x3b2f6a, [0, .9, 0], [.25, .03, .24]), pt(box, 0xd8d0c0, [0, .72, .1], [.1, .12, .04])];
    case 'mob': return [...face, pt(cyl8, 0xc89a4a, [0, .9, 0], [.2, .025, .19]), pt(cone6, 0xd8aa56, [0, .95, 0], [.14, .1, .13])];
    case 'hunter': return [...face, pt(ico, 0x7a5a3a, [0, .9, -.02], [.17, .14, .16]), pt(cone4, 0x7a5a3a, [0, 1.0, -.06], [.05, .1, .05])];
    case 'rider': return [...face, pt(cyl8, STEEL, [0, .92, 0], [.15, .13, .145]), pt(cone6, STEEL, [0, 1.02, 0], [.12, .12, .12]), pt(box, GOLD, [0, 1.1, 0], [.02, .06, .02])];
  }
  return face;
};
const torso = (k) => {
  const coat = k === 'bow' ? 0x6d7f45 : k === 'mage' ? 0x4a3d80 : k === 'mob' ? 0x8a6a48 : k === 'hunter' ? 0x6a4a30 : DSTEEL;
  const p = [pt(cyl8, coat, [0, .52, 0], [.16, .3, .12]), pt(cyl8, CLOTH, [0, .5, .005], [.165, .26, .125], 1),
    pt(cyl8, LEATHER, [0, .43, 0], [.17, .045, .13]), pt(box, GOLD, [0, .43, .13], [.05, .04, .015])];
  if (k === 'mage') p.push(pt(cone6, 0x3b2f6a, [0, .25, 0], [.2, .5, .17], 1));
  if (k === 'mob') { p.length = 0; p.push(pt(cyl8, 0xb89a70, [0, .52, 0], [.165, .3, .125]), pt(box, 0xffffff, [0, .5, .12], [.1, .22, .02], 1), pt(cyl8, LEATHER, [0, .43, 0], [.17, .035, .13])); }
  if (k === 'hunter') p.push(pt(cone6, 0x9a7a52, [0, .6, -.04], [.22, .36, .17]), pt(ico, 0xd8c8a8, [0, .7, -.05], [.2, .06, .15]), pt(cyl6, LEATHER, [.09, .6, -.13], [.045, .3, .045], 0, .3));
  if (k === 'sword') p.push(pt(cyl8, 0x8b2c22, [-.2, .5, .05], [.14, .025, .14], 1, 0, Math.PI / 2),
    pt(cyl8, STEEL, [-.215, .5, .05], [.035, .03, .035], 0, 0, Math.PI / 2));
  if (k === 'spear') p.push(pt(box, 0x8b6b3a, [-.205, .48, .04], [.03, .3, .2], 1));
  if (k === 'bow') p.push(pt(cyl6, LEATHER, [.09, .6, -.13], [.045, .3, .045], 0, .3), ...[-.02, .02].map(d => pt(box, CLOTH, [.09 + d, .78, -.17], [.012, .06, .012])));
  return [...p, ...head(k)];
};
const legG = () => [pt(box, 0x3d4459, [0, -.16, 0], [.095, .32, .1]), pt(box, LEATHER, [0, -.34, .02], [.11, .1, .16])];
const armG = (k) => {
  const sleeve = k === 'mage' ? 0x4a3d80 : k === 'bow' ? 0x6d7f45 : k === 'mob' ? 0xb89a70 : k === 'hunter' ? 0x6a4a30 : DSTEEL;
  const a = [pt(cyl6, sleeve, [0, -.09, 0], [.06, .2, .06]), pt(ico, SKIN, [0, -.22, .02], [.05, .05, .05])];
  // оружие держится в кисти и направлено вперёд-вверх, когда рука опущена
  if (k === 'spear') a.push(pt(cyl6, WOOD, [0, -.18, .1], [.014, 1.05, .014], 0, Math.PI / 2 - .25).translate(0, .03, .12), pt(cone4, STEEL, [0, -.06, .66], [.03, .1, .03], 0, Math.PI / 2 - .25));
  if (k === 'sword') a.push(pt(box, STEEL, [0, -.24, .2], [.025, .02, .36]), pt(box, GOLD, [0, -.24, .03], [.1, .025, .025]));
  if (k === 'mob') a.push(pt(cyl6, WOOD, [0, -.22, .12], [.014, .8, .014], 0, Math.PI / 2 - .5).translate(0, .05, .05), ...[-.03, 0, .03].map(d => pt(box, DSTEEL, [d, .03, .45], [.008, .008, .12], 0, -.5)));
  if (k === 'hunter' || k === 'bow') a.push(pt(cyl6, WOOD, [0, -.22, .07], [.012, .5, .012]).rotateZ(.0), pt(box, CLOTH, [0, -.22, .04], [.004, .46, .004]));
  if (k === 'mage') a.push(pt(cyl6, 0x5a3e28, [0, -.2, .04], [.015, .75, .015]).translate(0, .2, 0), pt(oct, 0x9fe8ff, [0, .25, .04], [.05, .07, .05]));
  if (k === 'lance') a.push(pt(cyl6, WOOD, [0, -.2, .3], [.015, .9, .015], 0, Math.PI / 2 - .1), pt(box, 0xffffff, [0, -.13, .55], [.005, .07, .12], 1));
  return a;
};
const horseG = () => [
  pt(box, 0x6e4a2e, [0, .55, 0], [.26, .26, .62]), pt(box, 0x6e4a2e, [0, .78, .36], [.14, .3, .14], 0, -.5),
  pt(box, 0x6e4a2e, [0, .9, .48], [.11, .12, .24]), pt(box, DARK, [0, .86, .25], [.04, .22, .12], 0, -.5),
  pt(box, CLOTH, [0, .5, 0], [.29, .2, .5], 1), pt(box, LEATHER, [0, .7, -.02], [.27, .05, .2]), pt(cone4, DARK, [0, .55, -.38], [.04, .25, .04], 0, -2.4),
  ...[-1, 1].map(d => pt(box, DARK, [d * .04, .98, .42], [.02, .06, .03])),
];
const horseLeg = () => [pt(box, 0x5e3e26, [0, -.18, 0], [.07, .36, .08]), pt(box, DARK, [0, -.37, .01], [.08, .05, .09])];

export function troopModels() {
  const M = {};
  for (const k of ['spear', 'sword', 'bow', 'mage', 'mob', 'hunter']) {
    M['tb_' + k] = mergeT(torso(k)); M['ta_' + k] = mergeT(armG(k));
    const L = legG(), A = armG(k), B = torso(k);
    const legs = k === 'mage' ? [] : [...moved(L, -.07, .4, 0), ...moved(L, .07, .4, .0)];
    M['tf_' + k] = mergeT([...B, ...legs, ...moved(A, .19, .62, 0, k === 'bow' || k === 'hunter' ? -1.2 : -.5), ...moved(armG(''), -.19, .62, 0, -.2)]);
  }
  M.ta_ = mergeT(armG('')); M.tleg = mergeT(legG());
  // всадник: конь с попоной и всадник на седле
  const rider = [...torso('rider').map(g => g.clone().translate(0, .45, -.02)), ...moved(legG(), -.13, .82, .05, -1.2), ...moved(legG(), .13, .82, .05, -1.2)];
  M.tb_horse = mergeT([...horseG(), ...rider]); M.ta_horse = mergeT(armG('lance')); M.hleg = mergeT(horseLeg());
  M.tf_horse = mergeT([...horseG(), ...rider, ...[[-.09, .2], [.09, .2], [-.09, -.22], [.09, -.22]].flatMap(([x, z]) => moved(horseLeg(), x, .44, z)), ...moved(armG('lance'), .19, 1.07, 0, -.3)]);
  // осадная машина (требушет-мангонель): рама и метательный рычаг вокруг оси
  M.tb_siege = mergeT([
    ...[-1, 1].flatMap(d => [pt(box, WOOD, [d * .28, .1, 0], [.07, .07, 1.1]), pt(box, WOOD, [d * .28, .42, -.05], [.06, .72, .06], 0, .35), pt(box, WOOD, [d * .28, .42, .05], [.06, .72, .06], 0, -.35)]),
    ...[-.4, .4].map(z => pt(box, WOOD, [0, .1, z], [.62, .06, .06])),
    ...[[-1, -.38], [1, -.38], [-1, .38], [1, .38]].map(([d, z]) => pt(cylZ.clone().rotateY(Math.PI / 2), 0x4a3424, [d * .33, .1, z], [.13, .13, .04])),
    pt(cylZ.clone().rotateY(Math.PI / 2), DARK, [0, .72, 0], [.04, .04, .66]), pt(box, 0x7a6a5a, [0, .25, .25], [.3, .18, .2], 1)]);
  M.ta_siege = mergeT([pt(box, 0x9a6a3a, [0, 0, -.3], [.07, .07, 1.05]), pt(box, LEATHER, [0, .04, -.82], [.14, .05, .14]), pt(box, 0x6a5a4a, [0, -.12, .25], [.22, .2, .2])]);
  M.tf_siege = mergeT([...(() => { const g = M.tb_siege.clone(); return [g]; })(), ...moved([pt(box, 0x9a6a3a, [0, 0, -.3], [.07, .07, 1.05]), pt(box, 0x6a5a4a, [0, -.12, .25], [.22, .2, .2])], 0, .72, 0, .6)]);
  // снаряды и следы боя
  M.arrow = mergeT([pt(box, 0x3a2a1a, [0, 0, 0], [.012, .012, .32]), pt(cone4, STEEL, [0, 0, .17], [.02, .05, .02], 0, Math.PI / 2)]);
  M.stone = mergeT([pt(ico, 0x8a8478, [0, 0, 0], [1, .9, 1])]);
  M.puff = new THREE.IcosahedronGeometry(1, 0);
  M.banner = mergeT([pt(cyl6, 0x5a3e28, [0, .7, 0], [.02, 1.4, .02]), pt(box, 0xffffff, [0, 1.22, .17], [.015, .3, .32], 1), pt(oct, GOLD, [0, 1.43, 0], [.04, .06, .04]),
    pt(box, 0xffffff, [0, 1.02, .22], [.012, .12, .22], 1)]);
  M.scout = mergeT([...horseG(), ...torso('bow').map(g => g.clone().translate(0, .45, -.02)), pt(box, 0xffffff, [0, .95, -.2], [.26, .42, .05], 1, .25),
    ...[[-.09, .2], [.09, .2], [-.09, -.22], [.09, -.22]].flatMap(([x, z]) => moved(horseLeg(), x, .44, z)), pt(cyl6, GOLD, [.18, 1.35, .12], [.025, .16, .025], 0, 1.2)]);
  M.marker = mergeT([pt(box, 0x5a3e28, [0, .5, 0], [.03, 1, .03]), pt(box, 0xffffff, [.13, .87, 0], [.24, .2, .015], 1)]);
  M.cauldron = mergeT([pt(cyl8, DARK, [0, .1, 0], [.14, .14, .14]), pt(cyl8, 0xff8a2a, [0, .175, 0], [.12, .01, .12]), ...[-1, 1].map(d => pt(box, WOOD, [d * .16, .14, 0], [.03, .28, .03]))]);
  for(const kind of ['galley','frigate']) {
    const heavy=kind==='frigate', width=heavy?.51:.35;
    const parts=[pt(new THREE.CylinderGeometry(1,.6,1,8),heavy?0x432d24:0x904926,[0,.1,0],[width,.44,1.1]),
      pt(cyl8,0xd1a66b,[0,.33,0],[width*.93,.04,1]),
      pt(box,0xd3a344,[0,.3,1],[.12,.15,.68])];
    for(const z of heavy?[-.46,.36]:[0]) {
      parts.push(pt(cyl6,0x56391e,[0,1,z],[.04,1.65,.04]),
        pt(box,0xffffff,[0,1.17,z],[.9,.85,.065],1,.13),
        pt(box,0xffefcf,[0,1.17,z],[.18,.86,.08],0,.13),
        pt(box,0xffd079,[.16,1.78,z],[.32,.16,.03]));
    }
    for(let i=-2;i<=2;i++) parts.push(pt(box,heavy?0x28272a:0xc79555,[0,.35,i*.26],heavy?[1.24,.12,.1]:[1.66,.04,.055]));
    M[kind]=mergeT(parts);
  }
  M.skiff = mergeT([
    pt(new THREE.CylinderGeometry(1,.48,1,8),0x6a3925,[0,.06,0],[.27,.28,.8]),
    pt(cyl8,0xd4a76b,[0,.207,0],[.24,.035,.71]),
    pt(cyl6,WOOD,[0,.79,.08],[.028,1.3,.028]),
    pt(box,0xffffff,[.13,1.38,.08],[.26,.14,.026],1),
    ...Array.from({length:7},(_,i)=>pt(box,i===1?0xffffff:0xffe6b2,[-.052*i,.4+i*.13,.09],[.78-i*.104,.14,.04],i===1?1:0)),
    ...[-.37,-.19].map(z=>pt(box,WOOD,[0,.23,z],[1.08,.04,.05]))
  ]);
  M.transport = mergeT([
    pt(new THREE.CylinderGeometry(1,.56,1,8),0x754629,[0,.08,0],[.44,.37,1]),
    pt(cyl8,0xc79454,[0,.27,0],[.39,.035,.93]),
    pt(cyl6,0x56391e,[0,.94,0],[.036,1.48,.036]),
    pt(box,0xf6e6bb,[0,1.04,.08],[.92,.8,.046],0,.13),
    pt(box,0xffffff,[0,1.04,.08],[.21,.82,.055],1,.13),
    pt(box,0xffffff,[.17,1.61,0],[.37,.15,.035],1),
    pt(box,0x442d19,[0,1.45,.02],[1.08,.04,.05])
  ]);
  return M;
}
