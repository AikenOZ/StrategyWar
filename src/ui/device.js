// Телефон и касания. Класс phone на <html> включает раскладку из styles/phone.css, на компьютере его нет.
const web = typeof document !== 'undefined' && typeof matchMedia === 'function';
export const touch = web && matchMedia('(pointer:coarse)').matches;
/** Подсказка под мышь или под палец. */
export const tt = (mouse, finger) => touch ? finger : mouse;
export const isPhone = () => web && document.documentElement.classList.contains('phone');
export const portrait = () => isPhone() && innerHeight > innerWidth;
export const canFull = () => web && !!document.documentElement.requestFullscreen;
/** Полный экран и альбомный поворот. На iPhone браузер этого не разрешает, там работает «На экран Домой». */
export async function goFull(on = !document.fullscreenElement) {
  try {
    if (!on) return await document.exitFullscreen();
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch {}
}
export function initDevice() {
  if (!web) return;
  const html = document.documentElement; html.classList.toggle('touch', touch);
  const size = () => {
    // Открытая клавиатура временно сжимает окно, раскладку из-за неё не меняем.
    if (document.activeElement?.matches?.('input,textarea')) return;
    html.classList.toggle('phone', touch && Math.min(innerWidth, innerHeight) <= 540);
  };
  size(); addEventListener('resize', size); addEventListener('focusout', () => setTimeout(size, 300));
  if (!touch) return;
  const turn = document.createElement('div'); turn.id = 'turn'; turn.setAttribute('role', 'alertdialog');
  turn.innerHTML = '<div class="ph-ic" aria-hidden="true"></div><h2>Поверни телефон боком</h2><p>«Пантеон» играется в горизонтальном положении. Если экран не поворачивается, отключи блокировку поворота.</p>' + (canFull() ? '<button class="btn main">Повернуть и открыть на весь экран</button>' : '');
  turn.querySelector('button')?.addEventListener('click', () => goFull(true)); document.body.append(turn);
  // Safari на iPhone увеличивает страницу щипком поверх кнопок, карта обрабатывает щипок сама.
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
}
