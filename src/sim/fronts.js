import { WALL } from './data.js';
import { ally, count } from './rules.js';

export const compass = ['С', 'СВ', 'ЮВ', 'Ю', 'ЮЗ', 'СЗ'];
export const duties = [
  { line:'Натиск', sap:'Разрушать', cordon:'Перекрыть' },
  { line:'Стрелять', guard:'Держать стену' }
];
export function direction(i) {
  const angle = i * Math.PI / 3;
  return [Math.sin(angle), -Math.cos(angle)];
}
function approach(w, b, q) {
  const c = w.prov[b.p], f = w.prov[q];
  return f && f !== c ? (6 + Math.round(Math.atan2(f.x-c.x, c.z-f.z)*3/Math.PI)) % 6 : 0;
}
export function post(w, b, a, team) {
  return b.posts?.[a.id] ?? { slot:approach(w,b,team ? b.sides[0] : a.from), job:'line' };
}
export function postOrder(st, pid, { p, a, slot, job }) {
  const b = st.battles.find(x => x.p === p && x.phase === 'siege');
  if (!b || st.prov[p].whp <= 0) return { err:'Осада завершена' };
  const unit = st.armies.find(x => x.id === a && x.bt === b.id && x.o === pid);
  if (!unit) return { err:'Выбери свой отряд в этой осаде' };
  const team = ally(st,pid,b.aid) ? 0 : 1;
  if (!Number.isInteger(slot) || slot < 0 || slot >= 6 || typeof job !== 'string' || !Object.hasOwn(duties[team],job))
    return { err:'Проверь участок и задачу' };
  const last = b.posts?.[a];
  if (last?.until > st.time && last.slot !== slot) return { err:'Отряд меняет позицию' };
  return { fn:() => {
    b.posts ??= {};
    b.posts[a] = { slot, job, until:last?.slot === slot ? last.until : st.time+6 };
  }};
}

// Общая прочность для старых сохранений, ремонта и землетрясений — минимум по стенам.
export function walls(b,v) {
  if (!b.sections) return Array(6).fill(v.whp);
  const min = Math.min(...b.sections);
  if (min === v.whp) return b.sections;
  return b.sections.map(h => Math.min(WALL[v.wall].hp,v.whp+(h-min)));
}
export function fronts(w,st,b) {
  const rows = walls(b,st.prov[b.p]).map(hp => ({hp,n:[0,0],guard:0,cordon:0}));
  for (const a of st.armies) if (a.bt === b.id) {
    const team = ally(st,a.o,b.aid) ? 0 : 1;
    const {slot,job} = post(w,b,a,team), r = rows[slot], n = count(a.u);
    r.n[team] += n;
    if (job === 'guard' || job === 'cordon') r[job] += n;
  }
  return rows;
}
export function ring(rows) {
  return rows.filter(r => r.n[0]+r.cordon >= 10).length;
}
export function strike(b,v,rows,hits) {
  b.sections = rows.map((r,i) => {
    const shield = Math.min(.5,(r.n[1]+2*r.guard)/(60+r.n[0]));
    return Math.max(0,r.hp-hits[i]*(1-shield));
  });
  v.whp = Math.min(...b.sections);
  b.weak = b.sections.indexOf(v.whp);
}
