import { BLD, ERAS, UNIT, UK, RG } from '../sim/data.js';
import { atkOf, defAvg, mod } from '../sim/rules.js';
import { trainingRate } from '../sim/econ.js';
import { esc } from './dom.js';
import { cost, UI_, secs } from './fmt.js';
import { bar, order, sec } from './widgets.js';

const decimal = n => String(+n.toFixed(3)).replace('.', ',');

function queue(G, p, v) {
  if (!v.tr?.length) return '';
  const [head] = v.tr;
  const unit = UNIT[head.u], school = BLD[unit.at];
  const rate = trainingRate(G.world, G.st, p, unit.at);
  const status = rate ? 'Следующий выпуск через ' + secs((school.train - head.t) / rate)
    : 'Приостановлено · ' + school.n + ' не работает';
  return '<div class="queue"><b>Очередь провинции</b>' + v.tr.map((j, i) => {
    const cancel = order(G, { t: 'cancelTrain', p, i, u: j.u }, 'Отменить', 'btn sm ghost',
      'Вернуть стоимость необученных войск. Жители вернутся при наличии места');
    return `<div class="row">${UI_[j.u]} ${UNIT[j.u].n} × ${j.n}<span class="sp"></span>${cancel}</div>` +
      (i ? '' : bar(head.t / school.train, !rate) + '<div class="row">' + status + '</div>');
  }).join('') + '</div>';
}

function unitCard(G, p, v, u, selected) {
  const pl = G.me, U = UNIT[u], school = BLD[U.at];
  const cmd = { t: 'raise', p, u, n: 1 };
  const err = G.can(cmd).err;
  const rate = trainingRate(G.world, G.st, p, U.at);
  const delay = rate ? secs(school.train / rate) : school.n;
  const limit = err ? 0 : Math.min(50, Math.floor((v.pop - 4) / U.pop),
    ...Object.entries(U.cost).map(([r, n]) => Math.floor(pl.res[r] / n)));
  const composition = Object.fromEntries(UK.map(k => [k, +(k === u)]));
  const attack = atkOf(pl, { u: composition, mor: 1, xp: 0 });
  const defence = defAvg(pl, composition);
  const detail = U.beats.length ? 'Уязвимые цели · ' + U.beats.map(k => UNIT[k].n.toLowerCase()).join(', ')
    : 'Урон стенам · ' + decimal(U.wall * (1 + mod(pl, 'siege')));
  const buttons = [1, 5, 10].map(n => {
    const amount = Math.min(n, limit);
    const total = Object.entries(U.cost).map(([r, k]) => k * amount + ' ' + RG[r]).join(', ');
    return order(G, { ...cmd, n }, amount && amount < n ? 'до ' + n : '+' + n,
      'btn sm', U.n + (amount ? ' × ' + amount + ' · ' + total : ''));
  }).join('');
  const requirement = !selected && rate ? school.n + ' · ' : '';
  const reason = err && v.b.some(b => b.k === U.at) && !rate && pl.era >= U.era
    ? 'Остановлено · ' + school.n : err;
  return `<div class="it"><div class="g">
    <div class="row"><b>${UI_[u]} ${U.n}</b><small>${delay}</small></div>
    <span>Атака ${decimal(attack)} · Защита ${decimal(defence)} · Скорость ${decimal(U.spd)}</span>
    <small>${detail}</small>
    <span>${requirement}${ERAS[U.era].s} · ${ERAS[U.era].n}</span>
    <small>${cost(U.cost, pl)} · ${U.pop} чел. · ${decimal(U.upk)} ◉/с</small>
    <div class="row">${buttons}${reason ? '' : '<small>Доступно ' + limit + '</small>'}</div>
    ${reason ? '<div class="neg why">' + esc(reason) + '</div>' : ''}
  </div></div>`;
}

export function recruitment(G, p, v, b = null) {
  if (v.o !== G.me.id) return '';
  const types = UK.filter(u => b ? UNIT[u].at === b.k : UNIT[u].at);
  if (!types.length) return '';
  return sec('Набор войск') + queue(G, p, v) +
    '<div class="why">Оплата сразу. В поселении останутся минимум 4 жителя.</div>' +
    '<div class="list">' + types.map(u => unitCard(G, p, v, u, b)).join('') + '</div>';
}
