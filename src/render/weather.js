import * as THREE from 'three';
import { climate, seasonal } from '../sim/weather.js';
import { TPP, tx, tz } from './util.js';

// Две общие геометрии на весь экран. Высота осадков зависит от клетки.
export function makeWeather(scene, w, heights, pt) {
  function pool(snow) {
    const data = new THREE.BufferAttribute(new Float32Array(3600 * (snow ? 3 : 6)), 3);
    data.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry().setAttribute('position',data);
    const common = { transparent: true, depthWrite: false };
    const mesh = snow
      ? new THREE.Points(geo, new THREE.PointsMaterial({ ...common, size: .105, opacity: .9 }))
      : new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ ...common, color: 0xb9dcff, opacity: .55 }));
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { data, geo };
  }
  const rain = pool(false), flakes = pool(true), active = [];
  let last, snapshot;
  return (st, fog, cam, time) => {
    let nr = 0, ns = 0;
    if (st !== snapshot || last !== Math.floor(st?.time)) {
      snapshot = st;
      last = Math.floor(st?.time);
      active.length = 0;
      const cover = pt.uni.uCover.value;
      cover.image.data.fill(0);
      if (st && seasonal(st)) for (let p = 0; p < w.nP; p++) {
        const c = climate(w,st,p);
        cover.image.data[p] = c.temp<=-5 ? 255 : c.snow ? 215 : c.mud ? 120 : c.rain ? 60 : 0;
        if (c.wet) active.push({ p, snow: c.snow, heavy: c.heavy });
      }
      cover.needsUpdate = true;
    }
    if (cam.d < 85) for (const {p,snow,heavy} of active) {
      const pr = w.prov[p];
      if (!fog(p) || (pr.x-cam.x)**2 + (pr.z-cam.z)**2 > (cam.d + 9)**2) continue;
      const n = Math.ceil((heavy ? 90 : 48) * Math.min(1, (20/cam.d)**2));
      for (let i=0; i<n; i++) {
        const a = p*TPP + (i*13+p)%TPP, seed = i*43.13+p*7.73;
        const x = tx(w,a) + .55*Math.sin(seed);
        const z = tz(w,a) + .55*Math.cos(seed*3);
        const y = heights[a] + 6 - (seed + time*(snow ? 1.2 : 10))%6;
        if (snow && ns < flakes.data.count) flakes.data.setXYZ(ns++,x+.35*Math.sin(time+seed),y,z);
        if (!snow && nr < rain.data.count) {
          rain.data.setXYZ(nr++,x,y,z);
          rain.data.setXYZ(nr++,x-.11,y+.52,z);
        }
      }
    }
    rain.geo.setDrawRange(0,nr);
    flakes.geo.setDrawRange(0,ns);
    if (nr) rain.data.needsUpdate = true;
    if (ns) flakes.data.needsUpdate = true;
  };
}
