// Один и тот же прямой проход используется при обучении и в игре.
// Последний коэффициент каждой строки — смещение нейрона.
export function infer(net, x, hidden = [], out = []) {
  for (let i = 0; i < net.h.length; i++) {
    const row = net.h[i];
    let a = row[x.length];
    for (let j = 0; j < x.length; j++) a += x[j] * row[j];
    hidden[i] = Math.max(0, a);
  }
  for (let i = 0; i < net.o.length; i++) {
    const row = net.o[i];
    let a = row[hidden.length];
    for (let j = 0; j < hidden.length; j++) a += hidden[j] * row[j];
    out[i] = 1 / (1 + Math.exp(-a));
  }
  return out;
}
