import { hash2, noise } from './rng.js';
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
function skyAt(st, time, local) {
  const n = Math.floor(time / SEASON), season = local ?? (n + st.opts.season) % 4;
  let slot = Math.floor(time % SEASON / INTERVAL);
  if ((slot === 1 || slot === 3) && hash2(n, season, st.seed) < .5) slot = 4 - slot;
  return skies[season][slot];
}

// Два холодных года раз в десять лет. Первый начинается на 2–4 году (60–180 мин), чтобы его застала обычная партия.
export function iceAge(st, time=st.time) {
  if (!seasonal(st)) return false;
  const year=Math.floor(time/YEAR), start=1+Math.floor(hash2(Math.floor(year/10),80,st.seed)*3);
  return year%10>=start && year%10<start+2;
}
export function tide(st) {
  const phase=st.time%180;
  return { low:seasonal(st) && phase>=120, seconds:Math.ceil((phase>=120?180:120)-phase) };
}

// Широта по оси север–юг. Облачные фронты движутся на восток.
// Влажность берём и за прошлую минуту, чтобы грязь оставалась после дождя.
export function climate(w, st, p, time = st.time) {
  if (!seasonal(st) || !w?.prov[p]) return null;
  const { x, z } = w.prov[p], lat = Math.abs(z) / w.HH;
  const phase = (time / SEASON + st.opts.season + (z > 0 ? 2 : 0)) % 4;
  const pole = lat >= .78, tropic = lat < .3;
  const season = pole ? 3 : tropic ? 1 : Math.floor(phase);
  const zone = pole ? 'Полярный пояс' : lat < .15 ? 'Экватор' : tropic ? 'Тропики' : lat < .62 ? 'Умеренный пояс' : 'Приполярье';
  const summer = Math.max(-1, Math.min(1, (1 - Math.abs(phase - 1.5))*2));
  // В тропиках слабо меняется температура, заметнее меняется влажность.
  const amplitude = Math.min(1, 1.2 - lat, .12 + 13 * Math.max(0, lat - .27));
  const freeze = iceAge(st,time);
  const temp = Math.round(30 - (freeze ? (tropic ? 1 : 8) : 0) - 54 * lat + amplitude * 21 * summer + 4 * (noise(x/30,z/30,st.seed)-.5));
  const threshold = lat < .15 ? .41 : tropic ? .55 - summer*.21 : [.54,.66,.42,.55][season];
  const clouds = t => noise(x/23 - t/65, z/20 + t/230, st.seed + 91);
  const cloud = clouds(time), wet = cloud > threshold, heavy = cloud > threshold + .19;
  const snow = temp <= 0, rain = wet && !snow;
  const mud = !snow && (heavy || clouds(time-30)>threshold || clouds(time-60)>threshold);
  const weather = snow ? (wet ? heavy ? 'Метель' : 'Снегопад' : 'Снег') :
    (rain ? heavy ? 'Ливень' : 'Дождь' : 'Ясно') + (mud ? ' · грязь' : '');
  const name = pole ? 'Вечная зима' : tropic ? (lat < .15 ? 'Круглый год тепло' : summer > 0 ? 'Влажный сезон' : 'Сухой сезон') : names[season];
  return { zone, name, season, temp, freeze, storm:heavy && wet, snow, wet, rain, heavy, mud, weather };
}

export const coverage = pl => Math.min(1, (pl?.coats || 0) / Math.max(1, (pl?.pop || 0) + (pl?.sol || 0)));
export const cold = c => c ? Math.min(1, Math.max(0, (8 - c.temp) / 22)) : 0;
export function delay(c, pl, road) {
  if (!c) return 1;
  const ground = c.snow ? .25 : c.mud ? .32 : 0;
  return 1 + ground * (road ? .3 : 1) + (c.wet ? c.heavy ? .32 : .15 : 0) + cold(c) * .35 * (1 - coverage(pl));
}

export function weatherAt(st, w, p) {
  if (!seasonal(st)) return null;
  const phase = yearPhase(st), season = Math.floor(phase / SEASON);
  const local = climate(w, st, p);
  const { weather, effect } = skyAt(st, st.time, local?.season);
  const change = (Math.floor(st.time / INTERVAL) + 1) * INTERVAL;
  return {
    season, name: names[season], year: 1 + Math.floor(st.time / YEAR), weather,
    ...local, effect, seconds: Math.ceil(change - st.time), next: local ? skyAt(st, change, climate(w,st,p,change)?.season).effect : skyAt(st, change).weather,
    remaining: Math.ceil(SEASON - st.time % SEASON),
  };
}

export function weatherYield(st, building, w, p) {
  if (!seasonal(st)) return 1;
  const c=climate(w,st,p);
  return (1 + (skyAt(st, st.time, c?.season).bonus[building] || 0) / 100) *
    (c?.freeze && c.snow && building==='farm' ? .75 : 1);
}

export function weatherTick(st) {
  if (st.time % INTERVAL) return;
  const forecast = weatherAt(st);
  if (!forecast) return;
  if (iceAge(st)!==iceAge(st,st.time-1)) st.events.push({e:'weather',pr:1,txt:iceAge(st)?'Малый ледниковый период · два года холодов. Урожай на снегу −25%':'Потепление · ледниковый период закончился'});
  const start = forecast.remaining === SEASON;
  st.events.push({ e: 'weather', pr: start ? 1 : 2,
    txt: start ? 'Северное полушарие · ' + forecast.name : 'Обновился прогноз урожая по регионам' });
}
