// Общий шаг новых систем двора и сумма их бонусов (pl.aura читает mod()).
import { heroTick } from './heroes.js';
import { rulerTick, REIGN } from './dynasty.js';
import { spyTick } from './spies.js';
import { vassalTick } from './vassals.js';
import { favorTick, GODS, GK, FAVOR, chosen } from './favor.js';
import { fateTick } from './fate.js';
import { chronicleTick } from './chronicle.js';

function aura(st) {
  const best = {}; for (const g of GK) best[g] = chosen(st, g);
  for (const pl of st.players) {
    const m = {}, add = (o, k = 1) => { for (const x of Object.keys(o)) m[x] = Math.round(((m[x] || 0) + o[x] * k) * 1e4) / 1e4; };
    if (pl.ruler) add(REIGN[pl.ruler.trait].m); if (pl.strife) add({ gold: -.15, food: -.1, train: -.2, mood: -8 }); if (pl.kin != null) add({ gold: .04 });
    if (pl.favor) for (const g of GK) if (pl.favor[g] >= FAVOR.boon) add(GODS[g].boon, best[g] === pl.id ? 2 : 1);
    pl.aura = m;
  }
}
export function sagaTick(w, st) { favorTick(st); rulerTick(w, st); heroTick(st); spyTick(w, st); vassalTick(st); fateTick(st); aura(st); chronicleTick(st); }
