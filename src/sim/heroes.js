// Полководцы: ведут отряды, растут в боях, попадают в плен, обижаются и переходят к другим.
import * as D from './data.js';
import { count, war, ally } from './rules.js';
import { rand } from './rng.js';

// m — прибавка к силе отряда на первом уровне; каждый уровень добавляет четверть.
export const SKILLS = {
  siege: { n: 'Осадный мастер', d: 'Отряд рушит стены быстрее', m: { siege: .3, atk: .04 } },
  guard: { n: 'Хранитель', d: 'Отряд теряет меньше бойцов', m: { def: .18 } },
  rider: { n: 'Стремительный', d: 'Отряд идёт быстрее', m: { speed: .2, atk: .05 } },
  brute: { n: 'Рубака', d: 'Отряд бьёт сильнее', m: { atk: .16 } },
  father: { n: 'Отец солдатам', d: 'Отряд держит дух и меньше голодает', m: { morale: .35, supply: .4, def: .05 } },
};
export const TEMPERS = {
  loyal: { n: 'верный', drift: .02, need: 40 }, proud: { n: 'гордый', drift: -.03, need: 60 }, greedy: { n: 'жадный', drift: -.02, need: 90 }, calm: { n: 'спокойный', drift: 0, need: 40 },
};
export const HERO = { max: 5, cost: 90, refresh: 240, hurt: 150, gift: 25, turn: 120 };
const SK = Object.keys(SKILLS), TK = Object.keys(TEMPERS);
const FIRST = ['Ратибор', 'Всеслав', 'Мстислав', 'Добрыня', 'Велимир', 'Ярополк', 'Радмила', 'Бронислава', 'Святогор', 'Лютобор', 'Милослава', 'Горислав', 'Зорица', 'Тихомир', 'Людмила', 'Богдан', 'Казимир', 'Станимира', 'Воислав', 'Ждана'];
const SECOND = ['Волк', 'Седой', 'Железная Рука', 'Сокол', 'Рыжий', 'Молот', 'Тихий', 'Медведь', 'Острый', 'Каменный', 'Вьюга', 'Ястреб'];
const at = (st, l) => l[Math.floor(rand(st) * l.length)];
const ev = (st, pid, pr, txt, x = {}) => st.events.push({ e: 'hero', pid, pr, txt, p: st.players[pid]?.cap ?? -1, ...x });

export function newHero(st, o) {
  const used = new Set((st.heroes || []).map(h => h.name)); let name = at(st, FIRST) + ' ' + at(st, SECOND);
  for (let i = 0; i < 8 && used.has(name); i++) name = at(st, FIRST) + ' ' + at(st, SECOND);
  return { id: st.nextId++, o, name, skill: at(st, SK), temper: at(st, TK), lv: 1, xp: 0, loyal: 65, army: 0, held: -1, hurt: 0, foe: -1 };
}
export const heroesOf = (st, pid) => (st.heroes || []).filter(h => h.o === pid);
export const heroOf = (st, a) => { if (!a || !st.heroes) return null; for (const h of st.heroes) if (h.army === a.id && h.o === a.o) return h; return null; };
export const heroLimit = pl => 1 + pl.era;
export const hireCost = (st, pl) => ({ gold: Math.round(HERO.cost * (1 + (heroesOf(st, pl.id).length) * .6)) });
export const giftCost = h => ({ gold: TEMPERS[h.temper].need });
export const ransomCost = h => ({ gold: 80 * h.lv + 60 });
export const xpNeed = h => 60 * h.lv;
/** Прибавка героя отряду: 0.16 значит +16%. */
export function heroK(st, a, k) { const h = heroOf(st, a); return h ? (SKILLS[h.skill].m[k] || 0) * (1 + (h.lv - 1) * .25) : 0; }
export function heroLine(h) { return Object.entries(SKILLS[h.skill].m).map(([k, x]) => ({ siege: 'стены', atk: 'атака', def: 'защита', speed: 'скорость', morale: 'дух', supply: 'снабжение' }[k]) + ' +' + Math.round(x * (1 + (h.lv - 1) * .25) * 100) + '%').join(' · '); }

/** Команда hero {act, id, a}. */
export function heroOrder(w, st, i, c, pl) {
  const err = e => ({ err: e }), pay = (cost, fn) => pl.res.gold < cost.gold ? err(`Нужно ${cost.gold} золота, есть ${Math.floor(pl.res.gold)}`) : { fn() { pl.res.gold -= cost.gold; fn(); } };
  if (c.act === 'hire') {
    const h = (pl.cand || []).find(x => x.id === c.id); if (!h) return err('Этот воин уже ушёл');
    if (heroesOf(st, i).length >= heroLimit(pl)) return err('Двор полон: больше полководцев в следующей эпохе');
    return pay(hireCost(st, pl), () => { pl.cand = pl.cand.filter(x => x !== h); (st.heroes ??= []).push(h); ev(st, i, 1, h.name + ' поступает на службу'); });
  }
  const h = (st.heroes || []).find(x => x.id === c.id); if (!h) return err('Нет такого полководца');
  if (['free', 'turn'].includes(c.act)) {
    if (h.held !== i) return err('Он не у тебя в плену');
    if (c.act === 'free') return { fn() { const o = h.o; h.held = -1; h.hurt = st.time + 30; h.loyal = Math.min(100, h.loyal + 5); st.op[o][i] = Math.min(100, st.op[o][i] + 20); ev(st, o, 1, st.players[i].name + ' отпускает: ' + h.name); } };
    if (st.time - h.since < HERO.turn) return err(`Он ещё не готов слушать: ${Math.ceil(HERO.turn - st.time + h.since)} с`);
    if (h.loyal > 45) return err('Он слишком предан своему правителю');
    if (heroesOf(st, i).length >= heroLimit(pl)) return err('Двор полон');
    return pay(ransomCost(h), () => { const o = h.o; Object.assign(h, { o: i, held: -1, loyal: 55, army: 0, hurt: 0 }); ev(st, o, 1, h.name + ' переходит к врагу'); ev(st, i, 1, h.name + ' присягает тебе'); });
  }
  if (h.o !== i) return err('Это чужой полководец');
  if (c.act === 'ransom') return h.held < 0 ? err('Он на свободе') : pay(ransomCost(h), () => { st.players[h.held].res.gold += ransomCost(h).gold; ev(st, h.held, 1, 'Получен выкуп за: ' + h.name); h.held = -1; h.hurt = st.time + 30; h.loyal = Math.min(100, h.loyal + 20); ev(st, i, 1, h.name + ' выкуплен из плена'); });
  if (h.held >= 0) return err('Он в плену');
  if (c.act === 'gift') return h.loyal >= 95 ? err('Он и так предан') : pay(giftCost(h), () => { h.loyal = Math.min(100, h.loyal + HERO.gift); });
  if (c.act === 'dismiss') return { fn() { st.heroes = st.heroes.filter(x => x !== h); } };
  if (c.act !== 'assign') return err('Неизвестный приказ');
  if (h.hurt > st.time) return err(`Лечится: ещё ${Math.ceil(h.hurt - st.time)} с`);
  const cur = st.armies.find(a => a.id === h.army); if (cur?.bt) return err('Он в бою');
  if (!c.a) return { fn() { h.army = 0; } };
  const a = st.armies.find(x => x.id === c.a && x.o === i); if (!a) return err('Нет такого отряда'); if (a.bt) return err('Отряд в бою');
  return { fn() { const old = heroOf(st, a); if (old) old.army = 0; h.army = a.id; } };
}
/** Отряды слились: полководец переходит в общий. */
export function heroMerge(st, from, into) { const h = heroOf(st, from); if (!h) return; h.army = heroOf(st, into) ? 0 : into.id; }

function fall(st, h) {
  const r = rand(st), foe = h.foe; h.army = 0; h.loyal = Math.max(0, h.loyal - 10);
  if (foe >= 0 && st.players[foe]?.alive && r < .5) { h.held = foe; h.since = st.time; ev(st, h.o, 1, h.name + ' в плену. Можно выкупить'); ev(st, foe, 1, 'Взят в плен: ' + h.name); }
  else if (r < .85) { h.hurt = st.time + HERO.hurt; ev(st, h.o, 1, h.name + ' ранен и вернулся ко двору'); }
  else { st.heroes = st.heroes.filter(x => x !== h); ev(st, h.o, 0, h.name + ' погиб в бою'); }
}
/** Раз в секунду. */
export function heroTick(st) {
  st.heroes ??= [];
  const arm = new Map(), bt = new Map(); for (const a of st.armies) arm.set(a.id, a); for (const b of st.battles) bt.set(b.id, b);
  for (const pl of st.players) {
    if (!pl.alive) { pl.cand = []; continue; }
    if (!pl.cand || st.time >= pl.candT) { pl.cand = [newHero(st, pl.id), newHero(st, pl.id)]; pl.candT = st.time + HERO.refresh; }
  }
  for (const h of st.heroes.slice()) {
    const pl = st.players[h.o]; if (!pl.alive) { st.heroes = st.heroes.filter(x => x !== h); continue; }
    if (h.held >= 0) { if (!st.players[h.held].alive) { h.held = -1; } else h.loyal = Math.max(0, h.loyal - .1); continue; }
    if (h.army) {
      const a = arm.get(h.army);
      if (!a) { fall(st, h); continue; } if (a.o !== h.o) { h.army = 0; continue; }
      const b = bt.get(a.bt);
      if (b) { const mine = b.aid === h.o || b.aid >= 0 && ally(st, b.aid, h.o); h.foe = mine ? b.did : b.aid; h.xp += 1; h.busy = b.id; h.busyP = b.p; h.att = mine; }
      else if (h.busy) { const o = st.prov[h.busyP].o, won = o >= 0 && (o === h.o || ally(st, o, h.o)); delete h.busy; h.xp += won ? 25 : 5; h.loyal = Math.min(100, Math.max(0, h.loyal + (won ? 8 : -6))); }
      if (h.lv < HERO.max && h.xp >= xpNeed(h)) { h.xp -= xpNeed(h); h.lv++; ev(st, h.o, 1, `${h.name}: уровень ${h.lv}`, { p: a.p }); }
    }
    // Без дела полководец скучает; при пустой казне обижаются все.
    h.loyal = Math.max(0, Math.min(100, h.loyal + TEMPERS[h.temper].drift + (h.army ? .02 : -.05) + (pl.res.gold < 0 ? -.2 : 0)));
    if (h.loyal < 10 && st.time % 10 === 0 && rand(st) < .1) {
      if (arm.get(h.army)?.bt) continue;
      const to = st.players.filter(x => x.alive && x.team !== pl.team && heroesOf(st, x.id).length < heroLimit(x)).sort((a, b) => st.op[h.o][a.id] - st.op[h.o][b.id] || a.id - b.id)[0];
      ev(st, h.o, 0, h.name + (to ? ' перешёл к другому правителю: ' + to.name : ' покинул двор')); if (to) { ev(st, to.id, 1, h.name + ' переходит на твою сторону'); Object.assign(h, { o: to.id, army: 0, loyal: 60 }); } else st.heroes = st.heroes.filter(x => x !== h);
    }
  }
}
