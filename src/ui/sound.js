// Маленькие синтезированные звуки WebAudio. Никаких файлов. Выключение запоминается.
const KEY = 'pantheon.mute';
let ctx = null, master = null, muted = false, last = {};
try { muted = localStorage.getItem(KEY) === '1'; } catch {}

function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!A) return null;
  ctx = new A(); master = ctx.createGain(); master.gain.value = .35; master.connect(ctx.destination); return ctx;
}
function tone(f, d, { type = 'sine', vol = .4, at = 0, slide = 0, attack = .005 } = {}) {
  const c = ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + d);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + d + .05);
}
function noise(d, { vol = .3, at = 0, freq = 800, q = 1 } = {}) {
  const c = ctx, n = Math.floor(c.sampleRate * d), b = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0);
  for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(c.currentTime + at);
}
const FX = {
  click: () => tone(660, .05, { type: 'triangle', vol: .18 }),
  build: () => { noise(.08, { vol: .35, freq: 300 }); noise(.08, { vol: .3, freq: 260, at: .13 }); tone(220, .15, { type: 'triangle', vol: .15, at: .02 }); },
  battle: () => { noise(.12, { vol: .4, freq: 2400, q: 4 }); tone(1800, .12, { type: 'square', vol: .05, slide: -600 }); noise(.1, { vol: .3, freq: 3000, q: 6, at: .1 }); },
  horn: () => { tone(147, .9, { type: 'sawtooth', vol: .16, attack: .12 }); tone(220, .9, { type: 'sawtooth', vol: .1, attack: .14, at: .02 }); tone(147, .5, { type: 'sine', vol: .2, at: .9, attack: .05 }); },
  chime: () => { [784, 988, 1319].forEach((f, i) => tone(f, .9, { vol: .16, at: i * .09 })); },
  ping: () => { tone(1046, .25, { vol: .25 }); tone(1568, .35, { vol: .15, at: .08 }); },
  bad: () => { tone(196, .3, { type: 'triangle', vol: .2 }); tone(185, .35, { type: 'triangle', vol: .15, at: .12 }); },
  power: () => { tone(330, .6, { vol: .2, slide: 330, attack: .05 }); noise(.5, { vol: .12, freq: 900 }); },
};
export const sound = {
  play(k) { if (muted || !FX[k]) return; const now = performance.now(); if (now - (last[k] || 0) < 120) return; last[k] = now; if (!ac()) return; try { FX[k](); } catch {} },
  get muted() { return muted; },
  setMuted(v) { muted = !!v; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch {} },
  unlock() { if (!muted) ac(); },
};
