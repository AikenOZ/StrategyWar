import { hash2 } from './rng.js';
import { BLD } from './data.js';

export const SEASON = 15 * 60, YEAR = 4 * SEASON;
const INTERVAL = SEASON / 5;
const names = ['Весна', 'Лето', 'Осень', 'Зима'];
export const seasonal = st => Number.isInteger(st.opts?.season) && st.opts.season >= 0 && st.opts.season < 4;
export const yearPhase = st => (st.time + st.opts.season * SEASON) % YEAR;

// Проценты к выпуску всех продуктов здания, в том числе зерна и муки.
// Надписи и производство читают одну таблицу.
function sky(weather, bonus) {
  const effect = Object.entries(bonus).map(([k, n]) =>
    BLD[k].n + ' ' + (n < 0 ? '−' : '+') + Math.abs(n) + '%').join(' · ');
  return { weather, bonus, effect };
}
const skies = [
  [
    sky('Оттепель', { farm: 10, fish: 10 }),
    sky('Морось', { farm: 15, lumber: -5 }),
    sky('Ливень', { farm: 20, fish: -15, lumber: -10 }),
    sky('Прояснение', { farm: 15, lumber: 10 }),
    sky('Тёплый ветер', { farm: 10, mill: 15 }),
  ],
  [
    sky('Солнце', { farm: 15, quarry: 10 }),
    sky('Жара', { farm: -10, fish: 15 }),
    sky('Гроза', { farm: 15, lumber: -10 }),
    sky('Засуха', { farm: -20, quarry: 15 }),
    sky('Бриз', { mill: 15, fish: 10 }),
  ],
  [
    sky('Бабье лето', { farm: 25, hunt: 10 }),
    sky('Туман', { farm: 15, hunt: -10 }),
    sky('Ветер', { mill: 20, farm: 15 }),
    sky('Затяжной дождь', { farm: 10, lumber: -15 }),
    sky('Первые заморозки', { farm: -10, hunt: 20 }),
  ],
  [
    sky('Первый снег', { farm: -15, hunt: 20 }),
    sky('Мороз', { farm: -25, fish: -10, hunt: 25 }),
    sky('Метель', { farm: -30, lumber: -15 }),
    sky('Ясный мороз', { farm: -20, lumber: 15 }),
    sky('Капель', { farm: -10, fish: 15 }),
  ],
];

// Меняем местами вторую и четвёртую погоду по зерну карты. Не расходуем
// случайные числа симуляции. Весенний ливень всегда предшествует паводку.
function skyAt(st, time) {
  const n = Math.floor(time / SEASON), season = (n + st.opts.season) % 4;
  let slot = Math.floor(time % SEASON / INTERVAL);
  if ((slot === 1 || slot === 3) && hash2(n, season, st.seed) < .5) slot = 4 - slot;
  return skies[season][slot];
}

export function weatherAt(st) {
  if (!seasonal(st)) return null;
  const phase = yearPhase(st), season = Math.floor(phase / SEASON);
  const { weather, effect } = skyAt(st, st.time);
  const change = (Math.floor(st.time / INTERVAL) + 1) * INTERVAL;
  return {
    season, name: names[season], year: 1 + Math.floor(st.time / YEAR), weather, effect,
    seconds: Math.ceil(change - st.time), next: skyAt(st, change).weather,
    remaining: Math.ceil(SEASON - st.time % SEASON),
  };
}

export function weatherYield(st, building) {
  if (!seasonal(st)) return 1;
  return 1 + (skyAt(st, st.time).bonus[building] || 0) / 100;
}

export function weatherTick(st) {
  if (st.time % INTERVAL) return;
  const forecast = weatherAt(st);
  if (!forecast) return;
  const start = forecast.remaining === SEASON;
  st.events.push({ e: 'weather', pr: start ? 1 : 2,
    txt: forecast.name + ' · ' + forecast.weather + ' · ' + forecast.effect });
}
