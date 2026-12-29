import { campaignInfo } from '../sim/campaign.js';
import { bar } from './widgets.js';
import { BLD } from '../sim/data.js';
import { bldCost } from '../sim/rules.js';
import { esc, patch, delegate } from './dom.js';
import { cost, secs } from './fmt.js';
import { targetName } from './attack.js';
import { settleSpot } from './hints.js';
import { settleCost } from '../sim/rules.js';
import { provName } from '../sim/worldgen.js';
import { icon } from './icons.js';

const stages = [
  ['farm','Обеспечь людей едой'],
  ['farm','Расширь посевы для мельницы'],
  ['lumber','Пополняй запас дерева'],
  ['quarry','Добывай камень для стен'],
  ['mill','Перемели зерно в муку'],
  ['bakery','Накорми город хлебом'],
  ['academy','Начни копить знания']
];

export function createTasks(G) {
  const box = G.hud.taskBox;
  let plan, attackP = -1, spot = -1, spotAt = -9;
  const put = html => patch(box, html + '<button class="ib tx" data-a="hide" aria-label="Скрыть задание" title="Скрыть задание">×</button>');
  function render() {
    box.hidden = !G.prefs.tasks;
    if (box.hidden) return;
    const lands = G.st.prov.filter(v => v.o === G.pid);
    const built = lands.flatMap(v=>v.b);
    const i = stages.findIndex(([k],n) => built.filter(b=>b.k===k).length <= stages.slice(0,n).filter(([prev])=>prev===k).length);
    const info = campaignInfo(G.st,G.me);
    // Есть войско и рядом лёгкая цель: подсказываем напасть.
    const army = G.st.armies.some(a => a.o === G.pid && !a.bt && a.to < 0);
    const prey = army && G.me.provs < 6 && G.war.targets().find(x => x.kind !== 'realm' && x.s.r >= 1.25);
    if (prey) {
      attackP = prey.p;
      put(`<div class="why">Совет</div><b>${prey.T.kind === 'search' ? 'Обыщи' : 'Напади на'}: ${targetName(G, prey.p)}</b><div class="row"><button class="btn sm main" data-a="attack">План нападения</button></div>`);
      return;
    }
    attackP = -1;
    // Можно расшириться: крупная кнопка вместо очередного шага.
    if (Math.abs(G.st.time - spotAt) >= 2) { spotAt = G.st.time; spot = settleSpot(G); }
    if (spot >= 0) {
      put(`<div class="why">Можно расшириться · ${esc(provName(G.world, spot))}</div><button class="btn main hero" data-a="settle"><i class="ic-big">${icon('build',{size:24})}</i><span class="g"><b>Основать хутор</b><em>${cost(settleCost(G.me),G.me)}</em></span></button>`);
      return;
    }
    const [k, title] = info?.stage === 1 && !built.some(b=>b.k==='lumber') ? ['lumber'] : stages[i] || [];
    const j = k && lands.flatMap(v=>v.q).find(x=>x.b===k);
    const site = !j && k && G.bestFor(k);
    plan = site && { t:'build', k, p:site.p, s:site.s };
    const btn = (act,n) => '<button class="btn sm" data-a="'+act+'">'+n+'</button>';
    const next = j ? 'В очереди · '+BLD[k].n+' · '+secs(j.t) :
      plan ? btn('build', BLD[k].n+' · '+cost(bldCost(G.me,k,1),G.me))+btn('show','Где?') :
      k ? btn('lands','Найди место для постройки') : btn('tech','Открытия')+btn('goals','Цели партии');
    if (info) {
      const goal = info.stage === 0 ? (built.some(b=>['farm','fish','hunt'].includes(b.k)&&b.w&&!b.off) ? 'Жители · '+Math.floor(G.st.prov[G.me.cap].pop)+' / 8' : 'Наладь добычу еды') : info.stage === 1 ? '12 жителей и 2 постройки' : info.goal;
      put(`<button class="quest" data-a="goals" title="Цели партии"><i class="art hut"></i><span>${info.name}${info.next?' → '+info.next:''}<small>${goal}</small>${bar(info.progress)}</span></button><div class="row">${k?next:btn('goals','Цели партии')}</div>`);
      return;
    }
    put('<div class="why">'+(k ? 'Первые шаги · '+(i+1)+' / '+stages.length : 'Совет державы')+'</div><b>'+(title || 'Выбери путь к победе')+'</b><div class="row">'+next+'</div>');
  }
  delegate(box,'click', a=>{
    if (a==='hide') { G.prefs.tasks=false; G.savePrefs(); render(); G.dirty(); return G.feed.toast('Задания скрыты. Вернуть: меню ☰ → «Показать задания»'); }
    if (a==='attack' && attackP >= 0) { G.select({p:attackP}); G.focus(attackP,40); return; }
    if (a==='settle') { if (spot >= 0) { G.focus(spot,34); G.select({p:spot}); } return; }
    if (a==='lands') G.openSheet('list');
    else if (a==='tech'||a==='goals') G.openSheet(a);
    else if (plan) {
      const {p,s}=plan;
      G.focus(p,24);
      if (a==='show' || !G.send(plan)) { G.select({p,s}); G.panel.groupFor(plan.k); }
      else G.select({p});
    }
  });
  return {render};
}
