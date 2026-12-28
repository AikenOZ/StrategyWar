// Длинная партия. Записываем только достигнутый этап, без производных данных.
import { SETTLE_NEW } from './data.js';

export const CAMPAIGN_TIME = 120 * 60;
export const isHut = (st, p) => st.opts?.campaign === true && st.prov[p]?.o >= 0 &&
  st.players[st.prov[p].o].cap === p && st.players[st.prov[p].o].stage === 0;
export const researchFactor = pl => pl.stage == null ? 1 : 2;
export const buildFactor = pl => pl.stage == null ? 1 : 1.6;
export const settleTime = st => st.opts?.campaign === true ? 45 : SETTLE_NEW.t;

const stages = [
  { name: 'Шалаш', goal: '8 жителей и работающие ферма, рыбаки или охотники',
    reward: 'Больше места для домов, 40 дерева и 20 камня', gift: { wood: 40, stone: 20 },
    check: (pl, v) => [v.pop / 8, +v.b.some(b => ['farm', 'fish', 'hunt'].includes(b.k) && b.w && !b.off)] },
  { name: 'Хутор', goal: '12 жителей и две работающие постройки в столице',
    reward: 'Основание хуторов, обращение племён, 80 дерева и 60 еды', gift: { wood: 80, food: 60 },
    check: (pl, v) => [v.pop / 12, v.b.filter(b => !b.off && (b.w || !b.st)).length / 2] },
  { name: 'Община', goal: 'Три провинции и эпоха бронзы',
    reward: '12 оружия и 120 веры', gift: { weap: 12, faith: 120 },
    check: pl => [pl.provs / 3, pl.era / 2] },
  { name: 'Княжество', goal: 'Шесть провинций, город в столице и эпоха железа',
    reward: '300 камня и 300 золота', gift: { stone: 300, gold: 300 },
    check: (pl, v) => [pl.provs / 6, v.lv / 3, pl.era / 3] },
  { name: 'Королевство', goal: '12 провинций, каменные стены столицы и эпоха IV',
    reward: '1000 золота', gift: { gold: 1000 },
    check: (pl, v) => [pl.provs / 12, v.wall / 2, pl.era / 4] },
  { name: 'Держава', goal: 'Завоюй соперников или добейся капитуляции',
    reward: '', check: () => [1] },
];

export function campaignInfo(st, pl) {
  if (st.opts?.campaign !== true || !pl) return null;
  const stage = pl.stage ?? 0, { name, goal, reward, check } = stages[stage];
  const values = check(pl, st.prov[pl.cap]);
  const progress = values.reduce((sum, ratio) => sum + Math.min(1, ratio), 0) / values.length;
  return { stage, name, next: stages[stage + 1]?.name || '', goal, reward, progress, remaining: Math.max(0, CAMPAIGN_TIME - st.time) };
}

export function progressCampaign(st, pl) {
  if (pl.stage == null || pl.stage >= stages.length - 1) return;
  const v = st.prov[pl.cap], current = stages[pl.stage];
  if (!v || v.o !== pl.id || !current.check(pl, v).every(x => x >= 1)) return;
  for (const [k, n] of Object.entries(current.gift)) pl.res[k] += n;
  pl.stage++;
  st.events.push({ e: 'milestone', p: pl.cap, pid: pl.id, pr: 1,
    txt: `${stages[pl.stage].name}. ${current.reward}` });
}

export function campaignGate(st, pl, cmd) {
  if (st.opts?.campaign !== true) return null;
  if (pl.stage === 0 && ['raise', 'wall', 'lvup', 'merc'].includes(cmd.t)) return 'Сначала вырасти из шалаша в хутор';
  if (pl.stage < 2 && ['settle', 'convert'].includes(cmd.t)) return 'Для расширения нужна община';
  return null;
}

// За владения и население, технологии, этапы, святыни.
export function campaignScore(st, pl) {
  if (!pl.alive) return 0;
  const shrines = st.shrine.list.filter(p => st.prov[p].o === pl.id).length;
  return pl.provs * 10 + Math.floor((pl.pop || 0) / 5) + pl.tech.length * 20 +
    (pl.stage || 0) * 100 + shrines * 300;
}

export function campaignWinner(st) {
  const scores = new Map();
  for (const pl of st.players) if (pl.alive) scores.set(pl.team, (scores.get(pl.team) || 0) + campaignScore(st, pl));
  const leaders = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  return leaders.length && leaders[0][1] !== leaders[1]?.[1] ? leaders[0][0] : -1;
}
