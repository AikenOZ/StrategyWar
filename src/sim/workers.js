// Имена и автоматические назначения вычисляются локально. В состояние мира
// попадают только явные распоряжения игрока для конкретного поселения.
import { BLD, JOBS } from './data.js';
import { hash2 } from './rng.js';

const PRIO = { food: ['food', 'prod', 'sci'], prod: ['prod', 'food', 'sci'], sci: ['sci', 'food', 'prod'] };
const NAMES = ['Аглая', 'Борис', 'Веста', 'Глеб', 'Дана', 'Елисей', 'Ждана', 'Захар',
  'Ирина', 'Клим', 'Лада', 'Мирон', 'Нина', 'Олег', 'Полина', 'Роман',
  'Светлана', 'Тихон', 'Ульяна', 'Фёдор', 'Яна', 'Добрыня', 'Злата', 'Лука',
  'Мила', 'Ратибор', 'Вера', 'Святослав', 'Арина', 'Демьян', 'Рада', 'Тимофей'];
const FAMILIES = ['Сокол', 'Зоря', 'Ручей', 'Соловей', 'Ольха', 'Заяц', 'Лебедь', 'Жаворонок',
  'Береста', 'Кремень', 'Дуб', 'Зубр', 'Лис', 'Снегирь', 'Ясень', 'Рябина'];

export const jobsOf = (k, lv) => BLD[k].jobs === 0 || BLD[k].train && k !== 'manatower' ? 0 : JOBS[lv];
const count = v => Math.floor(v.pop * .85);
const AUTO = -1, REST = -2;

/** Заполняет b.w. Список людей нужен только интерфейсу выбранной провинции. */
export function staff(v, rows) {
  const n = count(v);
  let free = n, total = 0;
  for (const b of v.b) {
    b.w = 0;
    if (!b.off) total += jobsOf(b.k, b.lv);
  }
  // При смене владельца или потере рабочих мест возвращаем людей в общий список.
  if (v.assignments && v.assignments.owner !== v.o) delete v.assignments;
  if (v.assignments) {
    const sites = v.assignments.sites;
    for (const [id, s] of Object.entries(sites)) {
      const b = s === REST ? null : v.b.find(x => x.s === s);
      if (+id >= n || s !== REST && (!b || b.off || b.w >= jobsOf(b.k, b.lv))) {
        delete sites[id];
        continue;
      }
      free--;
      if (b) b.w++;
      if (rows) Object.assign(rows[id], { pinned: true, s: b?.s ?? -1, k: b?.k ?? '' });
    }
    if (!Object.keys(sites).length) delete v.assignments;
  }
  let next = 0;
  function fill(b, amount) {
    b.w += amount;
    free -= amount;
    if (rows) for (let i = 0; i < amount; i++) {
      while (rows[next].pinned) next++;
      rows[next].s = b.s;
      rows[next++].k = b.k;
    }
  }
  if (v.role === 'bal' && total > free) {
    // Сперва каждому зданию по одному работнику, затем по второму и т. д.
    for (let slot = 1; free && slot <= JOBS.at(-1); slot++) {
      for (const b of v.b) if (free && !b.off && b.w < slot && slot <= jobsOf(b.k, b.lv)) fill(b, 1);
    }
  } else for (const group of PRIO[v.role] || PRIO.food) {
    for (const b of v.b) if (free && !b.off && BLD[b.k].g === group) {
      fill(b, Math.min(free, jobsOf(b.k, b.lv) - b.w));
    }
  }
  return { free, total };
}

/** Чистый снимок распределения. Не меняет игровое состояние и генератор событий. */
export function workersOf(st, p) {
  const v = st.prov[p];
  if (!v || v.o < 0) return [];
  const offset = Math.floor(hash2(p, 71, st.seed) * NAMES.length * FAMILIES.length);
  const rows = Array.from({ length: count(v) }, (_, id) => {
    // Нечётный шаг обходит все 512 сочетаний без повторов в одном городе.
    const i = offset + id * 83;
    const name = NAMES[i % NAMES.length] + ' ' + FAMILIES[Math.floor(i / NAMES.length) % FAMILIES.length];
    return { id, name, s: -1, k: '', pinned: false };
  });
  const assignments = v.assignments && { owner: v.assignments.owner, sites: { ...v.assignments.sites } };
  staff({ ...v, assignments, b: v.b.map(b => ({ ...b })) }, rows);
  return rows;
}

/** Перед вызовом проверяется владение провинцией. s=-1 — авто, s=-2 — отдых. */
export function workerOrder(v, { id, s }) {
  if (!Number.isInteger(id) || id < 0 || id >= count(v)) return { err: 'Нет такого жителя' };
  if (!Number.isInteger(s) || s < REST) return { err: 'Неверное назначение' };
  const sites = v.assignments?.owner === v.o ? v.assignments.sites : {};
  if (s >= 0) {
    const b = v.b.find(x => x.s === s);
    if (!b || !jobsOf(b.k, b.lv)) return { err: 'Здесь нет рабочих мест' };
    if (b.off) return { err: 'Сначала запусти здание' };
    let taken = 0;
    for (const [i, site] of Object.entries(sites)) if (+i !== id && +i < count(v) && site === s) taken++;
    if (taken >= jobsOf(b.k, b.lv)) return { err: 'Все места закреплены за другими жителями' };
  }
  return { fn: () => {
    if (s === AUTO) delete sites[id];
    else sites[id] = s;
    v.assignments = { owner: v.o, sites };
    staff(v);
  } };
}
