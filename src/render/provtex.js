// Текстура «провинция -> цвет владельца + туман», и подмешивание её в материалы.
import * as THREE from 'three';

export function makeProvTex(nP) {
  const W = 64, H = Math.ceil(nP / W), data = new Uint8Array(W * H * 4);
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const uni = { uProv: { value: tex }, uTint: { value: 0.25 }, uTime: { value: 0 }, uReveal: { value: 0 }, uMap: { value: 0 }, uFlat: { value: 0 } };
  uni.uCover = { value: new THREE.DataTexture(new Uint8Array(W*H), W, H, THREE.RedFormat) };
  uni.uCover.value.needsUpdate = true;
  return { tex, data, W, uni };
}

/** Встраивает выборку по aPid: tint по владельцу, туман: a=0 не видел, 128 видел, 255 вижу. g-канал data хранит ещё подсветку. */
export function patchMat(mat, uni, { water = false } = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPid; uniform sampler2D uProv; uniform sampler2D uCover; varying float vCover; uniform float uReveal; uniform float uFlat; varying vec4 vProv; varying vec3 vWp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{ int id = int(aPid + 0.5); vCover = id < 0 ? 0.0 : texelFetch(uCover, ivec2(id % 64, id / 64), 0).r; vProv = id < 0 ? vec4(0.0) : texelFetch(uProv, ivec2(id % 64, id / 64), 0); }
if (max(vProv.a, uReveal) < 0.25) transformed.y = 0.55 + transformed.y * 0.03;
transformed.y = mix(transformed.y, ${water ? '0.015' : '0.0'}, uFlat);`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vCover; uniform float uTint; uniform float uTime; uniform float uReveal; uniform float uMap; varying vec4 vProv; varying vec3 vWp;
float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${water ? `if(vCover>.95) {
  float frost=nz(vWp.xz*4.0);
  float crack=1.0-smoothstep(.0,.032,abs(nz(vWp.xz*1.6)-.5));
  diffuseColor.rgb=mix(vec3(.30,.60,.77),vec3(.76,.93,1.),.3+.38*frost+.28*crack);
  diffuseColor.a=1.;
} else { float w1 = nz(vWp.xz*0.9 + vec2(uTime*0.35, uTime*0.2)), w2 = nz(vWp.xz*2.3 - vec2(uTime*0.25, -uTime*0.3));
  float sp = smoothstep(0.78, 0.95, w1*0.6 + w2*0.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85,0.95,1.0), sp*0.45) * (0.92 + 0.12*w1); }` : ''}
${water ? '' : `if (vCover > .8) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.79,.88,.97), .68);
else if (vCover > .1) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16,.095,.044), vCover);`}
{ float own = step(0.01, vProv.r + vProv.g + vProv.b) * step(0.5, fract(vProv.a * 255.0 / 2.0) * 2.0);
  vec3 oc = vProv.rgb; float g0 = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(g0) * vec3(1.08, 1.02, 0.9), uMap * 0.5 * (1.0 - own));
  diffuseColor.rgb = mix(diffuseColor.rgb, oc * (0.75 + 0.35 * g0), own * uTint);
  float f = floor(vProv.a * 255.0 / 2.0 + 0.01) * 2.0 / 254.0; // 0 / 0.5 / 1 (старший бит)
  f = max(f, uReveal);
  float gray = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
  vec3 seen = mix(vec3(gray), diffuseColor.rgb, 0.45 + 0.35 * uMap) * (0.62 + 0.18 * uMap);
  if (f < 0.25) {
    float cl = nz(vWp.xz * 0.07 + uTime * 0.015) * 0.6 + nz(vWp.xz * 0.23 - uTime * 0.025) * 0.3 + nz(vWp.xz * 0.9) * 0.1;
    cl = smoothstep(0.25, 0.85, cl);
    diffuseColor.rgb = mix(vec3(0.26, 0.33, 0.40), vec3(0.60, 0.67, 0.75), cl);
  } else if (f < 0.75) diffuseColor.rgb = seen; }`);
  };
  mat.customProgramCacheKey = () => water ? 'provW' : 'provL';
  return mat;
}

/** Записать в текстуру: цвет владельца (или 0), fog 0/1/2, own-флаг. */
export function writeProv(pt, p, rgb, fog, own) {
  const i = p * 4, d = pt.data;
  d[i] = rgb ? rgb[0] : 0; d[i + 1] = rgb ? rgb[1] : 0; d[i + 2] = rgb ? rgb[2] : 0;
  d[i + 3] = (fog === 2 ? 254 : fog === 1 ? 128 : 0) | (own ? 1 : 0);
}
