// Камера-«стрела»: цель на земле, дистанция, поворот. Наклон зависит от дистанции.
import * as THREE from 'three';

export function makeCam(w, canvas) {
  const cam = new THREE.PerspectiveCamera(40, 1, 0.3, 4000);
  const maxD = Math.max(w.HW, w.HH) * 2.6, minD = 5;
  const st = { x: 0, z: 0, d: maxD * 0.55, yaw: 0 }, goal = { ...st }; let gy = 0;
  let anim = 0, held = false;
  const clampGoal = () => {
    goal.d = Math.min(maxD, Math.max(minD, goal.d));
    goal.x = Math.min(w.HW, Math.max(-w.HW, goal.x)); goal.z = Math.min(w.HH, Math.max(-w.HH, goal.z));
  };
  const pitchOf = d => { const k = Math.min(1, Math.max(0, (d - minD) / (120 - minD))); return 0.62 + k * 0.62; }; // 35°..71°
  const apply = () => {
    const pt = pitchOf(st.d), h = Math.sin(pt) * st.d, r = Math.cos(pt) * st.d;
    cam.position.set(st.x - Math.sin(st.yaw) * r, h + gy, st.z + Math.cos(st.yaw) * r);
    cam.lookAt(st.x, gy, st.z); cam.near = Math.max(0.3, st.d * 0.03); cam.far = st.d * 6 + 200; cam.updateProjectionMatrix();
  };
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const ground = (cx, cy) => {
    const r = canvas.getBoundingClientRect(); v2.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1);
    ray.setFromCamera(v2, cam); plane.constant = -gy; return ray.ray.intersectPlane(plane, hit) ? hit : null;
  };
  const api = {
    camera: cam, maxD, minD,
    focus(p, dist, animate = true, dx = 0) {
      const pr = w.prov[p]; if (!pr) return; goal.x = pr.x; goal.z = pr.z; if (dist) goal.d = dist; if (dx) { const k = dx * .728 * goal.d / Math.max(1, canvas.clientHeight); goal.x += k * Math.cos(goal.yaw); goal.z += k * Math.sin(goal.yaw); } clampGoal();
      if (!animate) Object.assign(st, goal); anim = animate ? 1 : 0;
    },
    pan(dx, dz) { // в экранных осях (dx вправо, dz вниз), масштаб по дистанции
      const k = goal.d * 0.0016, c = Math.cos(st.yaw), s = Math.sin(st.yaw);
      goal.x += (dx * c - dz * s) * k; goal.z += (dx * s + dz * c) * k; clampGoal(); Object.assign(st, { x: goal.x, z: goal.z });
    },
    /** Точка земли под пальцем едет вместе с пальцем. */
    grab(x0, y0, x1, y1) {
      const a = ground(x0, y0)?.clone(), b = ground(x1, y1), m = st.d * .25;
      if (!a || !b || Math.hypot(a.x - b.x, a.z - b.z) > m) return api.pan(x0 - x1, y0 - y1);
      goal.x += a.x - b.x; goal.z += a.z - b.z; clampGoal(); st.x = goal.x; st.z = goal.z;
    },
    /** Колесо: точка под курсором остаётся на месте. Считаем от цели камеры, иначе сдвиги складываются. */
    zoomAt(cx, cy, f) {
      const now = { ...st }, at = () => { Object.assign(st, goal); apply(); cam.updateMatrixWorld(); return ground(cx, cy)?.clone(); };
      const a = at(); goal.d *= f; clampGoal(); const b = at();
      if (a && b) { goal.x += a.x - b.x; goal.z += a.z - b.z; clampGoal(); }
      Object.assign(st, now); apply(); cam.updateMatrixWorld(); anim = 1;
    },
    /** Два пальца: земля между ними едет и растёт точно вместе с ними, без догоняющего движения. */
    pinch(x0, y0, x1, y1, f) {
      Object.assign(goal, st); const a = ground(x0, y0)?.clone(); goal.d *= f; clampGoal(); st.d = goal.d; apply(); cam.updateMatrixWorld();
      const b = ground(x1, y1); if (a && b) { goal.x += a.x - b.x; goal.z += a.z - b.z; clampGoal(); }
      Object.assign(st, goal); apply(); cam.updateMatrixWorld();
    },
    /** Пока пальцы на экране, высота прицела не меняется: иначе карта всплывает под рукой. */
    hold(on) { held = on; },
    rotate(d) { goal.yaw += d; st.yaw = goal.yaw; },
    level() { return st.d > 95 ? 'map' : st.d > 26 ? 'prov' : 'street'; },
    get() { return { ...goal }; },
    set(o) { Object.assign(goal, o); clampGoal(); Object.assign(st, goal); },
    ground, state: st,
    tick(dt) {
      const k = 1 - Math.exp(-dt * 9);
      st.x += (goal.x - st.x) * k; st.z += (goal.z - st.z) * k; st.yaw += (goal.yaw - st.yaw) * k;
      st.d = Math.exp(Math.log(st.d) + (Math.log(goal.d) - Math.log(st.d)) * k);
      const g = api.groundAt ? Math.max(0, api.groundAt(st.x, st.z)) * Math.max(0, 1 - st.d / 80) : 0; if (!held) gy += (g - gy) * (1 - Math.exp(-dt * 4)); apply();
    },
  };
  apply(); return api;
}
