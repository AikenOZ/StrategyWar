// Низкополигональные модели, собранные из примитивов, с цветами в вершинах (одна геометрия = один инстанс-меш).
import * as THREE from 'three';

const C = new THREE.Color();
/** part(geo, color, [x,y,z], [sx,sy,sz], rotY) */
function part(g, col, pos = [0, 0, 0], sc = [1, 1, 1], ry = 0) {
  g = g.index ? g.toNonIndexed() : g.clone();
  g.scale(...sc); if (ry) g.rotateY(ry); g.translate(...pos);
  const n = g.attributes.position.count, c = new Float32Array(n * 3); C.set(col);
  for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g;
}
export function merge(parts) {
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), Cc = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { P.set(g.attributes.position.array, o * 3); Cc.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  g.computeVertexNormals(); return g;
}
const box = new THREE.BoxGeometry(1, 1, 1), cyl6 = new THREE.CylinderGeometry(1, 1, 1, 6), cone4 = new THREE.ConeGeometry(1, 1, 4), cone6 = new THREE.ConeGeometry(1, 1, 6),
  cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8), ico = new THREE.IcosahedronGeometry(1, 0), oct = new THREE.OctahedronGeometry(1, 0);
// крыша-«домик» (треугольная призма)
const cylZ = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2), boxT = new THREE.BoxGeometry(1, 1, 1).rotateZ(-0.4);
const prism = (() => { const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 0.5); s.lineTo(-0.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); return g; })();

const WALL = 0xe9dcc0, WOOD = 0x9a6b42, ROOF = 0xb8553a, ROOF2 = 0x7d4a33, STONE = 0xa9a294, DARK = 0x5a4a3c;
const SLATE = 0x315563, BRASS = 0xd7a13a, IRON = 0x413731, OAK = 0x67452e, WARM = 0xffc15c;
const house = (x, z, s = 1, roof = ROOF, ry = 0, wall = WALL) => [
  part(box, wall, [x, 0.22 * s, z], [0.5 * s, 0.44 * s, 0.4 * s], ry), part(prism, roof, [x, 0.44 * s, z], [0.6 * s, 0.6 * s, 0.48 * s], ry + Math.PI / 2)];

export function makeModels() {
  const M = {};
  M.tree = merge([part(cyl6, 0x6b4a2e, [0, 0.15, 0], [0.05, 0.3, 0.05]), part(ico, 0x4f8f3a, [0, 0.45, 0], [0.24, 0.28, 0.24]), part(ico, 0x5fa044, [0.06, 0.62, 0.02], [0.15, 0.16, 0.15])]);
  M.pine = merge([part(cyl6, 0x6b4a2e, [0, 0.1, 0], [0.04, 0.2, 0.04]), part(cone6, 0x2f6b3e, [0, 0.38, 0], [0.22, 0.42, 0.22]), part(cone6, 0x3a7c48, [0, 0.62, 0], [0.15, 0.32, 0.15])]);
  M.rock = merge([part(oct, 0x8d877c, [0, 0.08, 0], [0.22, 0.16, 0.18]), part(oct, 0x9e978a, [0.17, 0.05, 0.08], [0.12, 0.1, 0.1])]);
  M.bush = merge([part(ico, 0x6f9a3a, [0, 0.06, 0], [0.12, 0.09, 0.12])]);
  M.crop = merge([part(box, 0xd8b850, [0, 0.03, 0], [0.42, 0.06, 0.16])]);
  M.cactus = merge([part(cyl6, 0x6f9440, [0, 0.18, 0], [0.05, 0.36, 0.05])]);
  M.reed = merge([part(cone4, 0x7c8c4a, [0, 0.1, 0], [0.05, 0.22, 0.05])]);
  M.house = merge(house(0, 0));
  M.house2 = merge([...house(0, 0, 1.15, ROOF2), part(box, WALL, [0, 0.55, 0], [0.45, 0.22, 0.36])]);
  M.cottage = merge([...house(0, 0, 1, 0xb35e3c),
    part(box, OAK, [0, .41, 0], [.53, .045, .44]), part(box, DARK, [-.1, .12, .21], [.12, .24, .025]),
    part(box, IRON, [.12, .23, .21], [.11, .13, .02]), part(box, WARM, [.12, .23, .226], [.075, .09, .015]),
    part(box, STONE, [.16, .6, -.08], [.075, .33, .075])]);
  M.towerHouse = merge([part(cyl8, STONE, [0, 0.5, 0], [0.22, 1, 0.22]), part(cone6, ROOF, [0, 1.18, 0], [0.28, 0.36, 0.28])]);
  M.keep = keep();
  M.pennant = merge([part(box, 0xffffff, [.16, -.09, 0], [.32, .18, .018]),
    ...[-1, 1].map(side => part(box, 0xffffff, [.37, -.09 + side * .054, .024], [.145, .063, .018], -.32))]);
  // Отдельный вал вращается вокруг местной оси Z, все лопасти — один инстанс.
  M.sails = merge([part(cylZ, BRASS, [0, 0, 0], [.071, .071, .095]),
    ...[0, 1, 2, 3].flatMap(i => [
      part(box, OAK, [0, .35, 0], [.038, .71, .04]),
      part(box, 0xffe6b3, [.092, .45, -.014], [.158, .49, .022]),
      part(box, 0xbb6934, [.092, .65, .006], [.158, .05, .02]),
      part(box, WOOD, [.088, .38, .006], [.172, .017, .016])
    ].map(g => g.rotateZ(i * Math.PI / 2)))]);
  M.smoke = merge([part(ico, 0xede8d9)]);
  M.stump = merge([part(cyl6,OAK,[0,.059,0],[.078,.118,.078]),
    part(cyl6,0xf8ca88,[0,.122,0],[.070,.01,.070]),part(cyl6,0xbe8859,[0,.129,0],[.032,.005,.032]),
    part(box,OAK,[0,.024,0],[.23,.048,.06],.48)]);
  M.hut = merge([
    part(cyl8,0x956439,[0,.15,0],[.39,.3,.39]),
    ...[0,1,2].map(i=>part(cone6,[0xba803d,0xd89642,0xe9b755][i],[0,.53+i*.103,0],[.55-i*.132,.69-i*.15,.55-i*.132])),
    part(box,0x39231a,[0,.15,.385],[.19,.3,.035]),
    ...[-1,1].map(i=>part(box,OAK,[.113*i,.17,.41],[.042,.34,.045])),
    part(box,OAK,[0,.33,.414],[.29,.044,.05]),part(cyl6,OAK,[0,.94,0],[.035,.2,.035]),
    part(cyl6,0x7c513a,[.44,.08,.37],[.12,.16,.12]),part(cyl6,BRASS,[.44,.16,.37],[.122,.024,.122])
  ]);
  Object.assign(M, villagers());
  M.sheep = merge([part(box, 0xf1ece0, [0, 0.06, 0], [0.12, 0.08, 0.07]), part(box, 0x3d3530, [0.07, 0.07, 0], [0.04, 0.04, 0.04])]);
  // стены: сегмент на ребро клетки (длина 1), башня в углу
  M.wall1 = merge([...[-0.4, -0.2, 0, 0.2, 0.4].flatMap(x => [
    part(box, WOOD, [x, 0.22, 0], [0.18, 0.44, 0.12]),
    part(cone4, 0xc89255, [x, .515, 0], [.125, .15, .086], Math.PI / 4)]),
    ...[.12, .35].map(y => part(box, OAK, [0, y, 0], [1.01, .05, .15]))]);
  M.wall2 = merge([part(box, STONE, [0, 0.25, 0], [1.02, 0.5, 0.16]), ...[-0.38, -0.13, 0.13, 0.38].map(x => part(box, STONE, [x, 0.55, 0], [0.12, 0.1, 0.16]))]);
  M.wall3 = merge([part(box, 0x938b7d, [0, 0.38, 0], [1.02, 0.76, 0.26]), ...[-0.4, -0.13, 0.13, 0.4].map(x => part(box, 0x938b7d, [x, 0.82, 0], [0.13, 0.12, 0.26]))]);
  M.wallBroken = merge([part(box, STONE, [-0.3, 0.15, 0], [0.4, 0.3, 0.16]), part(oct, 0x8a8275, [0.2, 0.05, 0.05], [0.14, 0.08, 0.1]), part(oct, 0x8a8275, [0.38, 0.04, -0.05], [0.1, 0.06, 0.08])]);
  // Башни стен открыты сверху: на площадке стоят часовые.
  M.tower = merge([part(cyl8, STONE, [0, .47, 0], [.21, .94, .21]), part(cyl8, 0xc4b597, [0, .9, 0], [.26, .1, .26]), part(cyl8, OAK, [0, .99, 0], [.27, .1, .27]),
    ...[0, 1, 2, 3, 4, 5].map(i => part(box, WALL, [Math.sin(i * 1.047) * .25, 1.09, Math.cos(i * 1.047) * .25], [.11, .13, .06], i * 1.047))]);
  M.tower1 = merge([...[-.15, .15].flatMap(x => [-.15, .15].map(z => part(box, OAK, [x, .36, z], [.05, .72, .05]))),
    part(box, WOOD, [0, .71, 0], [.46, .06, .46]), part(box, OAK, [0, .3, .15], [.3, .04, .03]), part(box, OAK, [0, .3, -.15], [.3, .04, .03]),
    ...[[0, .2, .44, .04], [0, -.2, .44, .04], [.2, 0, .04, .44], [-.2, 0, .04, .44]].map(([x, z, a, b]) => part(box, 0xc89255, [x, .82, z], [a, .05, b]))]);
  const gate = open => merge([
    ...[-.36, .36].flatMap(x => turret(x, 0, .94, SLATE)),
    part(box, WALL, [0, .66, 0], [.6, .24, .26]),
    ...(open ? [part(box, 0x2a201a, [0, .27, -.02], [.44, .54, .04]), ...[-1, 1].map(d => part(box, OAK, [d * .2, .27, .14], [.04, .52, .22]))]
      : [part(box, OAK, [0, .27, 0], [.44, .54, .08]), ...[.12, .39].map(y => part(box, IRON, [0, y, 0], [.42, .04, .11])), part(box, IRON, [0, .27, .05], [.02, .5, .02])]),
    part(box, WOOD, [0, .045, 0], [.47, .07, .81]), part(box, STONE, [0, .82, 0], [.54, .075, .32]),
    ...[-.16, 0, .16].map(x => part(box, WALL, [x, .9, 0], [.082, .11, .3]))]);
  M.gate = gate(false); M.gateOpen = gate(true);
  // частокол с воротами: створки из кольев
  M.gate1 = merge([...[-.4, .4].flatMap(x => [part(box, WOOD, [x, .3, 0], [.16, .6, .14]), part(cone4, 0xc89255, [x, .66, 0], [.12, .14, .1], Math.PI / 4)]),
    part(box, OAK, [0, .62, 0], [.7, .07, .12]), ...[-.13, .13].map(x => part(box, WOOD, [x, .25, 0], [.24, .5, .06])), part(box, OAK, [0, .3, .04], [.5, .05, .03])]);
  M.gate1Open = merge([...[-.4, .4].flatMap(x => [part(box, WOOD, [x, .3, 0], [.16, .6, .14]), part(cone4, 0xc89255, [x, .66, 0], [.12, .14, .1], Math.PI / 4)]),
    part(box, OAK, [0, .62, 0], [.7, .07, .12]), ...[-1, 1].map(d => part(box, WOOD, [d * .25, .25, .14], [.05, .5, .24]))]);
  M.wallCrack = merge([part(box, STONE, [-.3, .2, 0], [.42, .4, .16]), part(box, STONE, [.33, .17, 0], [.36, .34, .16]), part(oct, 0x8a8275, [.05, .07, .1], [.16, .09, .12]), part(oct, 0x7a7265, [-.1, .05, -.1], [.12, .07, .1])]);
  M.palisadeBroken = merge([...[-.4, -.25, .3, .42].map((x, i) => part(box, WOOD, [x, .14 + (i % 2) * .05, 0], [.15, .28 + (i % 2) * .1, .12], i * .3)),
    ...[[-.05, .15], [.12, -.1]].map(([x, z], i) => part(box, WOOD, [x, .04, z], [.5, .07, .1], .6 + i))]);
  M.spikes=merge([part(box,WOOD,[0,.1,0],[1,.09,.08]),
    ...[-.41,-.205,0,.205,.41].flatMap(x=>[part(cyl6,0x714124,[x,.16,0],[.055,.32,.055]),part(cone4,0xffcf82,[x,.41,0],[.075,.2,.075])])]);
  M.channel = merge([part(box, 0x376d73, [0, .018, 0], [1.11, .03, .255]),
    part(box, 0x5db9bc, [0, .036, 0], [1.04, .01, .185]),
    ...[-.139, .139].map(z => part(box, 0x826953, [0, .03, z], [1.08, .055, .045]))]);
  M.road = merge([part(box, 0x9a7b52, [0, 0.008, 0], [1, 0.016, 0.26]), part(box, 0xb0936a, [0, 0.014, 0], [1, 0.006, 0.12])]);
  M.scaffold = merge([...[[-.3, -.3], [.3, -.3], [-.3, .3], [.3, .3]].map(([x, z]) => part(cyl6, 0xc89a5a, [x, 0.35, z], [0.03, 0.7, 0.03])),
    part(box, 0xc89a5a, [0, 0.4, 0], [0.66, 0.03, 0.66]), part(box, 0xd9c6a3, [0, 0.12, 0], [0.5, 0.24, 0.5]), part(box, 0xc89a5a, [0, 0.7, 0], [0.66, 0.03, 0.04])]);
  // армия: фигурка-воин с древком; знамя отдельно (цвет игрока через instanceColor)
  M.soldier = merge([part(cyl6, 0xf0ece4, [0, 0.11, 0], [0.065, 0.22, 0.065]), part(ico, 0xe2c29a, [0, 0.26, 0], [0.05, 0.05, 0.05]), part(cone6, 0x6f6a63, [0, 0.32, 0], [0.055, 0.06, 0.055]),
    part(cyl6, 0x6b4a2e, [0.07, 0.2, 0], [0.01, 0.42, 0.01]), part(cone4, 0xc8c8c8, [0.07, 0.44, 0], [0.02, 0.06, 0.02])]);
  M.flag = merge([part(cyl6, 0x5a3e28, [0, 0.55, 0], [0.025, 1.1, 0.025]), part(box, 0xffffff, [0.2, 0.92, 0], [0.38, 0.26, 0.02])]);
  M.horse = merge([part(box, 0x7a5434, [0, 0.14, 0], [0.24, 0.1, 0.08]), part(box, 0x7a5434, [0.13, 0.22, 0], [0.06, 0.12, 0.05]), ...[-0.08, 0.08].map(x => part(box, 0x5a3e28, [x, 0.05, 0], [0.03, 0.1, 0.07])), part(cyl6, 0xf0ece4, [0, 0.27, 0], [0.04, 0.16, 0.04])]);
  // объекты
  M.tribe = merge([...[0, 1, 2].map(i => { const a = i * 2.1; return part(cone6, 0xb89466, [Math.cos(a) * 0.45, 0.3, Math.sin(a) * 0.45], [0.28, 0.6, 0.28]); }), part(ico, 0xe8862e, [0, 0.08, 0], [0.1, 0.08, 0.1])]);
  M.ruin = merge([part(box, 0xb5ac98, [-0.3, 0.3, 0], [0.16, 0.6, 0.16]), part(box, 0xb5ac98, [0.3, 0.2, 0.1], [0.16, 0.4, 0.16]), part(box, 0xa59c88, [0, 0.66, 0], [0.8, 0.12, 0.18]), part(oct, 0x9a917f, [0.1, 0.06, 0.4], [0.2, 0.1, 0.15])]);
  M.lair = merge([part(oct, 0x4a4440, [0, 0.35, 0], [0.7, 0.5, 0.6]), part(box, 0x1a1410, [0, 0.2, 0.45], [0.3, 0.3, 0.2]), ...[[-.5, .2], [.5, .1], [.1, -.5]].map(([x, z]) => part(cone4, 0xd8d0c0, [x, 0.15, z], [0.05, 0.3, 0.05]))]);
  M.shrine = merge([part(cyl6, 0xd8cfb8, [0, 0.1, 0], [0.9, 0.2, 0.9]), ...[0, 1, 2, 3, 4, 5].map(i => { const a = i * Math.PI / 3; return part(box, 0xe9e2cc, [Math.cos(a) * 0.7, 0.75, Math.sin(a) * 0.7], [0.12, 1.3, 0.12]); }),
    part(cyl6, 0xe9e2cc, [0, 1.45, 0], [0.85, 0.12, 0.85]), part(oct, 0x9fe8ff, [0, 2.3, 0], [0.32, 0.6, 0.32])]);
  M.wonder = merge([part(box, 0xe6d6a8, [0, 0.3, 0], [2.2, 0.6, 2.2]), part(box, 0xdcc994, [0, 0.85, 0], [1.6, 0.5, 1.6]), part(box, 0xd2bc80, [0, 1.3, 0], [1.1, 0.4, 1.1]), part(cone4, 0xf2c94c, [0, 2.0, 0], [0.7, 1.0, 0.7], Math.PI / 4)]);
  M.ring = new THREE.RingGeometry(0.85, 1, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6);
  M.marker = merge([part(oct, 0xffffff, [0, 0.25, 0], [0.12, 0.2, 0.12])]);
  Object.assign(M, buildingModels());
  return M;
}

// Фигура высотой в одну единицу. Локальные оси рук и ног проходят через плечо и бедро.
export function villagers() {
  const skin = 0xf3b576, leather = 0x4a2a20, steel = 0xaac2c8;
  const face = [
    part(cyl8,skin,[0,.797,.014],[.141,.238,.132]),
    part(box,skin,[0,.785,.151],[.039,.043,.041]),
    part(box,leather,[0,.747,.138],[.052,.012,.012]),
    ...[-1,1].flatMap(d=>[part(box,0x231a18,[d*.056,.824,.139],[.028,.035,.025]),
      part(box,leather,[d*.056,.858,.138],[.049,.012,.02]),part(ico,skin,[d*.139,.79,0],[.035,.047,.03])]),
    part(cyl8,leather,[0,.897,0],[.157,.086,.149]),part(box,leather,[0,.81,-.11],[.22,.136,.091])
  ];
  const haft = part(cyl6,0x975c2d,[0,0,0],[.024,.58,.024]).rotateX(Math.PI/2).translate(0,-.295,.158);
  return {
    tunic: merge([part(cyl8,0xfff5d9,[0,.523,0],[.16,.328,.118]),
      part(cyl8,leather,[0,.454,0],[.169,.055,.125]),part(box,0xffda68,[0,.454,.13],[.064,.05,.018]),
      part(box,0xffffff,[0,.641,.109],[.084,.082,.035])]),
    straw: merge([...face,part(cyl8,0xd49b40,[0,.921,0],[.241,.033,.231]),
      part(cone6,0xf2bf63,[0,.982,0],[.178,.141,.17])]),
    cap: merge([...face,part(ico,0xbc4929,[0,.949,-.018],[.201,.122,.182]),
      part(cyl8,0x782a1e,[0,.9,0],[.175,.048,.167]),part(ico,0x583327,[0,.711,.069],[.135,.083,.091])]),
    helm: merge([...face,part(ico,0x56667a,[0,.93,0],[.19,.153,.178]),
      part(cyl8,steel,[0,.902,0],[.186,.034,.177]),part(box,BRASS,[0,.97,.159],[.044,.137,.044])]),
    leg: merge([part(box,0x3d4459,[0,-.159,0],[.103,.318,.113]),
      part(box,leather,[0,-.326,.024],[.127,.148,.177])]),
    arm: merge([part(cyl6,0xffe9bc,[0,-.083,0],[.072,.205,.072]),
      part(box,skin,[0,-.225,.018],[.083,.148,.094]),part(ico,skin,[0,-.295,.072],[.062,.063,.082])]),
    axe: merge([haft,part(box,steel,[0,-.34,.391],[.067,.2,.145]),part(box,0xe4edf0,[0,-.447,.391],[.071,.035,.186])]),
    pickaxe: merge([haft,part(oct,steel,[0,-.3,.383],[.074,.287,.084])]),
    hoe: merge([haft,part(box,steel,[0,-.38,.417],[.233,.165,.026])]),
    loaf: merge([part(ico,0xd78b32,[0,-.307,.168],[.111,.085,.209]),part(box,0xffd989,[0,-.232,.167],[.049,.016,.179])]),
    sack: merge([part(ico,0xb88143,[0,-.38,.145],[.13,.158,.135]),part(cone6,0xf4cc79,[0,-.231,.145],[.063,.093,.063])]),
    workerCircle: merge([part(new THREE.RingGeometry(.17,.196,24).rotateX(-Math.PI/2),0x55ff85)])
  };
}

/** Здания по видам — у каждого узнаваемый силуэт. */
function buildingModels() {
  const B = {};
  B.farm = merge([...house(-0.25, -0.2, 0.9, 0xc0763c), part(box, 0xd8b850, [0.18, 0.04, 0.2], [0.55, 0.08, 0.4]), part(cyl6, 0xe4c060, [0.35, 0.18, -0.3], [0.12, 0.22, 0.12]), part(cone6, 0xc79a3a, [0.35, 0.36, -0.3], [0.14, 0.14, 0.14])]);
  B.yard = merge([...house(-.28,-.2,.72,0x366078,0,WOOD),
    part(box,WOOD,[.25,.1,.1],[.52,.17,1.35]),part(box,WOOD,[.25,.75,.1],[.06,1.5,.06]),
    part(box,0xf6e6bb,[.25,1.02,.16],[.73,.63,.045]),part(box,0xc34024,[.43,1.44,.1],[.35,.17,.045])]);
  B.fish = merge([...house(0, -0.15, 0.85, 0x7a8f9a, 0, WOOD), part(box, WOOD, [0, 0.05, 0.35], [0.18, 0.04, 0.6]), part(box, 0x6a4d30, [0.2, 0.05, 0.55], [0.3, 0.06, 0.12])]);
  B.hunt = merge([part(cone6, 0x8a6a46, [0, 0.3, 0], [0.32, 0.6, 0.32]), part(box, WOOD, [0.35, 0.2, 0.1], [0.04, 0.4, 0.3]), part(box, 0x9a7a55, [0.36, 0.25, 0.1], [0.03, 0.15, 0.2])]);
  B.lumber = merge([...house(-0.15, 0, 0.9, 0x8f5c34, 0, 0xc59a6a), ...[0, 1, 2].map(i => part(cylZ, 0xa87a4a, [0.35 + (i % 2) * 0.05, 0.06 + i * 0.08, 0], [0.05, 0.05, 0.4]))]);
  B.quarry = merge([part(box, 0xb0a898, [0, 0.12, 0], [0.7, 0.24, 0.6]), part(box, 0x8e877a, [0.15, 0.3, -0.1], [0.3, 0.2, 0.3]), part(cyl6, WOOD, [-0.3, 0.45, 0.2], [0.03, 0.7, 0.03]), part(box, WOOD, [-0.15, 0.78, 0.2], [0.35, 0.03, 0.03])]);
  B.mine = merge([part(oct, 0x7c756a, [0, 0.25, 0], [0.5, 0.4, 0.45]), part(box, 0x1f1a16, [0, 0.14, 0.33], [0.22, 0.25, 0.1]), part(box, WOOD, [0, 0.3, 0.37], [0.3, 0.05, 0.06]), part(box, 0x5c5248, [0.3, 0.06, 0.45], [0.16, 0.1, 0.1])]);
  B.goldmine = merge([part(oct, 0x7c756a, [0, 0.25, 0], [0.5, 0.4, 0.45]), part(box, 0x1f1a16, [0, 0.14, 0.33], [0.22, 0.25, 0.1]), part(oct, 0xf2c94c, [0.3, 0.1, 0.42], [0.1, 0.1, 0.1]), part(oct, 0xf2c94c, [-0.25, 0.08, 0.4], [0.08, 0.08, 0.08])]);
  B.forge = merge([...house(0, 0, 1, 0x5a4a44, 0, 0xb9a890), part(box, 0x5a524a, [0.2, 0.7, 0.1], [0.12, 0.5, 0.12]), part(box, 0xff7a2e, [0.2, 0.96, 0.1], [0.08, 0.04, 0.08])]);
  B.barracks = merge([part(box, 0xc9b48e, [0, 0.2, 0], [0.8, 0.4, 0.45]), part(prism, 0x8a3b2e, [0, 0.4, 0], [0.9, 0.5, 0.55]), part(cyl6, 0x5a3e28, [0.45, 0.5, 0.3], [0.02, 1, 0.02]), part(box, 0xb03a2e, [0.55, 0.85, 0.3], [0.2, 0.14, 0.02])]);
  B.stable = merge([part(box, 0xb08a5a, [0, 0.18, 0], [0.8, 0.36, 0.4]), part(prism, 0x7a5a3a, [0, 0.36, 0], [0.9, 0.45, 0.48]), ...[-0.3, 0, 0.3].map(x => part(box, WOOD, [x, 0.12, 0.38], [0.03, 0.24, 0.03])), part(box, WOOD, [0, 0.2, 0.38], [0.7, 0.03, 0.02])]);
  B.academy = merge([part(box, 0xe6dcc6, [0, 0.25, 0], [0.7, 0.5, 0.55]), part(cyl8, 0xe6dcc6, [0, 0.6, 0], [0.24, 0.2, 0.24]), part(new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0x4a7fb0, [0, 0.7, 0], [0.24, 0.24, 0.24])]);
  B.temple = merge([part(box, 0xeee4cc, [0, 0.06, 0], [0.8, 0.12, 0.6]), ...[-0.3, -0.1, 0.1, 0.3].flatMap(x => [part(cyl8, 0xf2ead6, [x, 0.36, 0.22], [0.04, 0.5, 0.04]), part(cyl8, 0xf2ead6, [x, 0.36, -0.22], [0.04, 0.5, 0.04])]),
    part(prism, 0xd9a93a, [0, 0.62, 0], [0.84, 0.36, 0.64], Math.PI / 2)]);
  B.market = merge([...[[-0.2, -0.15, 0xd0543a], [0.22, -0.1, 0x3a7fb0], [0, 0.22, 0xe0b040]].flatMap(([x, z, c]) => [part(box, WOOD, [x, 0.1, z], [0.25, 0.2, 0.2]), part(prism, c, [x, 0.2, z], [0.3, 0.2, 0.26])])]);
  B.storehouse = merge([part(box, 0xb08458, [0, 0.22, 0], [0.75, 0.44, 0.5]), part(prism, 0x6e5034, [0, 0.44, 0], [0.82, 0.4, 0.56]), part(cyl8, 0x9a7048, [0.45, 0.1, 0.25], [0.08, 0.2, 0.08])]);
  B.manatower = merge([part(cyl6, 0x6a5a8a, [0, 0.6, 0], [0.18, 1.2, 0.18]), part(cone6, 0x4a3a6a, [0, 1.35, 0], [0.24, 0.35, 0.24]), part(oct, 0xa98cff, [0, 1.7, 0], [0.12, 0.2, 0.12])]);
  B.workshop = merge([...house(-0.15, 0, 1, 0x6e5a40, 0, 0xc0a880), part(boxT, WOOD, [0.35, 0.3, 0.1], [0.04, 0.6, 0.04]), part(box, WOOD, [0.3, 0.08, 0.1], [0.3, 0.06, 0.2]), part(cylZ, 0x5a3e28, [0.3, 0.07, 0.22], [0.07, 0.07, 0.03])]);
  Object.assign(B, district());
  return Object.fromEntries(Object.entries(B).map(([k, v]) => ['b_' + k, v]));
}

function turret(x, z, h, roof) {
  return [part(cyl8, STONE, [x, h * .5, z], [.19, h, .19]),
    part(cyl8, 0xc4b597, [x, h - .11, z], [.22, .09, .22]),
    part(cyl8, DARK, [x, h, z], [.215, .13, .215]),
    part(cone6, roof, [x, h + .27, z], [.273, .47, .273]),
    part(box, IRON, [x, h - .3, z], [.045, .19, .39]),
    part(oct, BRASS, [x, h + .51, z], [.04, .09, .04])];
}

function keep() {
  return merge([
    part(box, STONE, [0, .09, 0], [1.19, .18, 1.1]),
    part(box, 0xd1c4a8, [0, .46, 0], [.99, .68, .94]),
    part(box, WALL, [0, .82, 0], [1.08, .12, 1.02]),
    ...[-.46, .46].flatMap(x => [...turret(x, .41, 1, SLATE), ...turret(x, -.41, 1.21, SLATE)]),
    ...[-.2, 0, .2].flatMap(x => [-.46, .46].map(z => part(box, WALL, [x, .94, z], [.105, .13, .11]))),
    part(box, OAK, [0, .36, .49], [.33, .48, .07]), part(cylZ, OAK, [0, .57, .49], [.165, .165, .07]),
    ...[.27, .47].map(y => part(box, IRON, [0, y, .54], [.32, .04, .035])),
    part(box, 0xb9a991, [0, .085, .7], [.42, .15, .33]),
    part(box, WALL, [0, 1.17, -.08], [.59, .66, .52]),
    ...[-.17, 0, .17].map(x => part(box, 0x45535b, [x, 1.21, -.08], [.081, .235, .538])),
    part(box, BRASS, [0, 1.49, -.08], [.66, .07, .6]),
    part(cone4, SLATE, [0, 1.775, -.08], [.53, .52, .505], Math.PI / 4),
    part(cyl6, OAK, [0, 2.13, -.08], [.018, .61, .018]), part(oct, BRASS, [0, 2.42, -.08], [.052, .08, .052])
  ]);
}

function district() {
  const barrel = (x, z) => [part(cyl8, WOOD, [x, .126, z], [.1, .252, .1]),
    ...[.047, .21].map(y => part(cyl8, IRON, [x, y, z], [.105, .024, .105]))];
  const mill = merge([
    part(cyl8, STONE, [0, .11, 0], [.345, .22, .345]),
    part(new THREE.CylinderGeometry(.201, .303, .995, 8), WALL, [0, .68, 0]),
    part(cyl8, OAK, [0, .82, 0], [.262, .049, .262]),
    part(box, OAK, [0, .181, .29], [.139, .36, .105]), part(box, IRON, [0, .595, 0], [.08, .17, .53]),
    part(cyl8, WOOD, [0, 1.155, 0], [.257, .065, .257]), part(cone6, ROOF, [0, 1.327, 0], [.334, .31, .334]),
    part(cylZ, OAK, [0, 1.025, .272], [.054, .054, .28]), ...barrel(-.39, .061)
  ]);
  const bakery = merge([
    ...house(-.135, -.051, 1.36, ROOF), part(box, OAK, [-.14, .286, .219], [.553, .06, .075]),
    part(cyl8, 0xbe6945, [.307, .164, .048], [.246, .329, .246]),
    part(ico, 0xdb8553, [.307, .318, .048], [.26, .21, .26]),
    part(box, IRON, [.307, .179, .282], [.231, .21, .05]), part(box, 0xff9734, [.307, .156, .315], [.156, .11, .031]),
    part(box, ROOF2, [.32, .56, -.03], [.175, .831, .155]), part(box, DARK, [.32, .961, -.03], [.212, .067, .198]),
    part(box, WOOD, [-.138, .127, .368], [.552, .255, .184]),
    ...[-.325, -.144, .037].map(x => part(ico, 0xe5a344, [x, .29, .369], [.083, .056, .076])),
    ...[0, 1, 2, 3, 4].map(i => part(box, i % 2 ? WALL : BRASS, [-.39 + i * .123, .488, .367], [.123, .04, .34]).rotateX(.14).translate(0, .06, -.06))
  ]);
  const inn = merge([
    part(box, 0xc89b69, [0, .201, 0], [.76, .4, .55]), part(box, WALL, [0, .61, 0], [.885, .427, .632]),
    part(prism, SLATE, [0, .81, 0], [.816, .655, 1], Math.PI / 2),
    ...[.414, .806].map(y => part(box, OAK, [0, y, 0], [.925, .058, .676])),
    ...[-.397, -.138, .138, .397].map(x => part(box, OAK, [x, .61, 0], [.047, .41, .655])),
    ...[-.264, 0, .264].map(x => part(box, WARM, [x, .61, 0], [.123, .148, .641])),
    part(box, DARK, [0, .184, .279], [.179, .365, .048]),
    part(box, IRON, [-.339, .565, .495], [.036, .035, .344]),
    part(box, 0x735638, [-.339, .419, .643], [.188, .218, .04]),
    part(box, BRASS, [-.339, .414, .672], [.106, .11, .032]), ...barrel(.357, .44)
  ]);
  const granary = merge([
    ...[-.25, .25].flatMap(x => [
      part(cyl8, STONE, [x, .091, -.035], [.245, .18, .245]), part(cyl8, 0xcc9960, [x, .396, -.035], [.21, .545, .21]),
      ...[.212, .563].map(y => part(cyl8, OAK, [x, y, -.035], [.225, .047, .225])),
      part(cone6, 0xd99239, [x, .79, -.035], [.299, .34, .299]), part(box, DARK, [x, .307, .18], [.105, .203, .055])
    ]),
    ...[-.22, 0, .22].map(x => part(ico, 0xf2cc82, [x, .114, .358], [.134, .143, .105]))
  ]);
  const watchtower = merge([
    part(box, STONE, [0, .118, 0], [.59, .236, .59]),
    ...[-.19, .19].flatMap(x => [-.19, .19].map(z => part(box, OAK, [x, .93, z], [.073, 1.59, .073]))),
    ...[-1, 1].flatMap(dir => [-.19, .19].map(z => part(box, WOOD, [0, 0, 0], [.049, .961, .05]).rotateZ(.406 * dir).translate(0, .706, z))),
    part(box, OAK, [0, 1.202, 0], [.667, .094, .667]), part(box, WOOD, [0, 1.344, 0], [.59, .211, .59]),
    part(box, DARK, [0, 1.462, 0], [.633, .033, .633]), part(oct, WARM, [0, 1.565, 0], [.106, .171, .106]),
    part(cone4, SLATE, [0, 1.912, 0], [.554, .391, .554], Math.PI / 4), part(oct, BRASS, [0, 2.137, 0], [.061, .12, .061])
  ]);
  // Шлюз занимает участок, сам ров проходит вдоль стен.
  const moat = merge([
    part(box, 0x5db9bc, [0, .04, 0], [.52, .08, 1.1]),
    ...[-.31, .31].map(x => part(box, STONE, [x, .24, 0], [.164, .48, .83])),
    part(box, OAK, [0, .27, 0], [.56, .54, .085]), part(box, WOOD, [0, .53, 0], [.81, .091, .173]),
    part(cylZ, BRASS, [0, .613, .11], [.13, .13, .074]), part(cylZ, DARK, [0, .613, .16], [.061, .061, .043])
  ]);
  return { mill, bakery, inn, granary, watchtower, moat };
}
