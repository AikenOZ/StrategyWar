import { makeWorld, createGame } from '../sim/index.js';
import { createRenderer } from '../render/index.js';
import { bestSite } from '../sim/rules.js';
import { WALL } from '../sim/data.js';

// Сам город служит панорамой в меню. Декорации никогда не попадают в партию.
export function preview(canvas) {
  const seed = 134, world = makeWorld(seed, 0);
  const st = createGame(world, { seed, size: 0, slots: [{ name: 'Стража', kind: 'human', team: 0, color: '#b04d31' }] });
  const p = st.players[0].cap, town = st.prov[p];
  Object.assign(town, { lv: 4, pop: 98, wall: 2, whp: WALL[2].hp, road: 1 });
  for (const k of ['mill','temple','farm','farm','granary','bakery','barracks','market','watchtower','inn']) {
    const cell = bestSite(world, town, p, k);
    if (cell) town.b.push({ k, s: cell.s, lv: 2 });
  }
  for (const q of world.nb[p]) Object.assign(st.prov[q], { o: 0, road: 1, lv: 2, pop: 20, kind: '' });
  const R = createRenderer(canvas, world);
  R.setQuality(1); R.update(st, { pid: 0, team: 0, reveal: true, cinematic: true, sel: {p:-1,s:-1} });
  const pos = world.prov[p], resize = () => R.resize();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf, last = -100, t = 0;
  function paint(now) {
    raf = requestAnimationFrame(paint);
    if (now - last < 42) return;
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (!still) t += dt;
    const yaw = .62 + .25 * Math.sin(t * .055), off = innerWidth > 860 ? 4.7 : 0;
    R.cam.set({ d: 16.8, yaw, x: pos.x - Math.cos(yaw)*off, z: pos.z - Math.sin(yaw)*off });
    R.frame(dt, 1);
  }
  addEventListener('resize', resize); raf = requestAnimationFrame(paint);
  return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); R.dispose(); };
}
