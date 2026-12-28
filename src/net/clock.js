// Часы хоста. В браузере — отдельный Worker (таймеры фоновой вкладки не душатся до 1 раза в минуту),
// без Worker (Node, старые браузеры) — обычный setInterval. Сессия сама считает, сколько кадров просрочено.
const now = () => (globalThis.performance?.now ? performance.now() : Date.now());
const SRC = 'let t=0;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}';

export function createClock(step = 25) {
  let w = null, iv = 0, fn = null;
  const tick = () => fn && fn(now());
  return {
    now,
    start(f) {
      fn = f;
      if (typeof Worker === 'function' && typeof Blob === 'function' && typeof URL?.createObjectURL === 'function') {
        try {
          const url = URL.createObjectURL(new Blob([SRC], { type: 'text/javascript' }));
          w = new Worker(url); URL.revokeObjectURL(url); w.onmessage = tick; w.postMessage(step); return;
        } catch { w = null; }
      }
      iv = setInterval(tick, step);
    },
    stop() { fn = null; if (w) { w.postMessage(0); w.terminate(); w = null; } clearInterval(iv); iv = 0; },
  };
}
