// Мелкие помощники DOM. Всё, что пришло от других игроков, проходит через esc() или textContent.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Создать элемент: el('div.plate#id', {attr}, children|text). */
export function el(tag, attrs = {}, kids) {
  const m = tag.match(/^([a-z0-9]+)((?:[.#][\w-]+)*)$/i), e = document.createElement(m[1]);
  for (const part of (m[2] || '').match(/[.#][\w-]+/g) || []) part[0] === '.' ? e.classList.add(part.slice(1)) : (e.id = part.slice(1));
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v);
  }
  if (kids != null) for (const k of [].concat(kids)) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
/**
 * Перерисовать содержимое, только если поменялась разметка. Сохраняет прокрутку и фокус (по data-f),
 * чтобы наведение и ввод не сбивались от обновлений 4 раза в секунду.
 */
// Пока кнопка зажата, её узел не пересоздаём, иначе щелчок теряется.
let pressed = null;
if (typeof addEventListener === 'function') {
  addEventListener('pointerdown', e => { pressed = e; }, true);
  // К моменту click браузер уже выбрал адресата. Обновление из самого
  // обработчика должно проходить сразу, в том числе в меню без игрового цикла.
  for (const t of ['click','pointercancel','blur']) addEventListener(t, () => { pressed = null; }, t!=='blur');
  addEventListener('pointerup', () => {
    const released = pressed;
    setTimeout(() => { if (pressed === released) pressed = null; }, 0);
  }, true);
}
export function patch(node, html) {
  if (!node || node._h === html) return false;
  if (pressed?.target?.isConnected && node.contains(pressed.target)) return false;
  const left = node.scrollLeft, sc = [...node.querySelectorAll('.scroll')].map(x => [x.scrollTop, x.scrollLeft]), top = node.scrollTop;
  const f = document.activeElement && node.contains(document.activeElement) ? document.activeElement.getAttribute('data-f') : null;
  node.innerHTML = html; node._h = html; node.scrollTop = top; node.scrollLeft = left;
  node.querySelectorAll('.scroll').forEach((x, i) => { if (sc[i]) [x.scrollTop, x.scrollLeft] = sc[i]; });
  if (f) node.querySelector(`[data-f="${CSS.escape(f)}"]`)?.focus();
  return true;
}
/** Делегирование: data-a="действие" на кнопке, остальные data-* — параметры. */
export function delegate(root, type, fn) {
  root.addEventListener(type, e => { const t = e.target.closest('[data-a]'); if (t && root.contains(t) && !t.disabled) fn(t.dataset.a, t.dataset, e, t); });
}
export const show = (n, v) => { if (n) n.hidden = !v; };
