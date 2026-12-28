import { esc } from './dom.js';

export function betrayButton(pl) {
  return `<button class="btn sm danger" data-a="betray" data-to="${pl.id}">Предать ${esc(pl.name)} и начать войну</button>`;
}

export function sharedVictory(G) {
  const {joint, players, over} = G.st;
  if (over || !joint?.ids.includes(G.pid)) return '';
  const voted = joint.votes.includes(G.pid);
  return `<b>Остались союзники · ${joint.votes.length} из ${joint.ids.length} за мир</b>
    ${voted ? '<span class="pos">Ты за общую победу. Ждём остальных.</span>' : '<button class="btn sm main" data-a="joint">Разделить победу</button>'}
    ${joint.ids.filter(i=>i!==G.pid).map(i=>betrayButton(players[i])).join('')}`;
}

// Подтверждение в интерфейсе игры не приостанавливает сетевую партию у ведущего.
export function treatyAction(G,a,d) {
  if (a === 'joint') G.send({t:'joint'});
  if (a !== 'betray') return;
  const to = Number(d.to), cmd = {t:'betray',to};
  const err = G.can(cmd).err;
  if (err) return G.feed.toast(err,{bad:true});
  G.feed.toast(`Разорвать союз с правителем ${G.st.players[to].name} (игрок №${to+1}) и немедленно начать войну?`,{
    bad:true, long:true, acts:[['Отмена',()=>{}],['Начать войну',()=>G.send(cmd)]]
  });
}
