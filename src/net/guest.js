// Гость: шлёт команды, крутит симуляцию только по кадрам хоста, сверяет хэш, принимает снимки, переподключается.
import { Assembler, encodeSync, LIMIT_HOST, plain, isInt, isStr } from './proto.js';
import { validLobby, MAX_SLOTS } from './lobby.js';
import { withTimeout, sleep, TIMEOUT_MSG } from './link.js';

const HASH_EVERY = 25, MAX_PENDING = 3000, DEAD_MS = 15000;
const REFUSE = {
  build: (h, me) => `Версии игры различаются (у хоста ${h}, у вас ${me}). Обновите страницу (Ctrl+F5) — у обоих должна быть одна версия.`,
  full: () => 'Все места в этой партии заняты.',
  replaced: () => 'Вы вошли в эту партию из другой вкладки — эта отключена.',
  kick: () => 'Хост убрал вас из партии.',
  self: () => 'Это ваша же игра: откройте ссылку в другом браузере или на другом устройстве.',
};

export function guestSide(S) {
  let link = null, waiting = false, pending = new Map(), lastHost = 0, lag = false, closing = false;
  let snapId = 0, earlySnap = null;
  const send = obj => { if (link?.open) link.send(encodeSync(obj)); };

  async function connect() {
    const l = await withTimeout(S.transport.join(S.lobby.room, { onStatus: st => S.emit('peer', { type: 'status', status: st }) }), 10000, TIMEOUT_MSG);
    if (closing) { l.close(); return; }
    link = l; lastHost = S.clock.now(); snapId = 0; earlySnap = null;
    const bad = why => { S.log?.('bad from host', why); S.emit('error', { code: 'proto', msg: 'Хост прислал повреждённые данные (' + why + ').' }); };
    const receive = m => { if (l === link && !closing) onMsg(m); };
    const asm = new Assembler(LIMIT_HOST, receive, bad), asmB = new Assembler(LIMIT_HOST, receive, bad);
    l.onchunk = (d, bulk) => (bulk ? asmB : asm).push(d);
    l.onclose = () => { if (link === l) { link = null; gone(); } };
    send({ t: 'hello', v: 1, build: S.build, uid: S.me.uid, name: S.me.name, turn: S.state && !waiting ? S.turn : -1, gid: S.gid || '' });
  }

  async function gone() {
    if (closing) return;
    S.emit('peer', { type: 'host-gone' });
    for (let a = 1; a <= 3 && !closing; a++) {
      await sleep((S.retryMs ?? 1500) * a);
      if (closing) return;
      try { await connect(); return; } catch (e) { S.log?.('reconnect', a, e.message); }
    }
    if (!closing) S.emit('lost', { canTakeOver: !!S.state && S.started, msg: 'Связь с хостом потеряна.' + (S.state ? ' Можно продолжить игру у себя.' : '') });
  }

  function apply(n, c) {
    S.game.step(S.state, c); S.turn = n; S.lastFrameAt = S.clock.now();
    if (n % HASH_EVERY === 0) send({ t: 'hash', turn: n, h: S.game.hash(S.state) });
    S.emit('tick', { turn: n, cmds: c });
  }
  function drain() {
    for (const n of [...pending.keys()]) if (n <= S.turn) pending.delete(n);
    while (pending.has(S.turn + 1)) { const n = S.turn + 1, c = pending.get(n); pending.delete(n); apply(n, c); }
  }
  const validCmds = c => Array.isArray(c) && c.length <= 1024 && c.every(x => x && isInt(x.pid, 0, 64) && x.cmd && typeof x.cmd === 'object' && !Array.isArray(x.cmd) && plain(x.cmd, 6));

  function onMsg(m) {
    lastHost = S.clock.now();
    if (lag) { lag = false; S.emit('lag', { host: true, on: false }); }
    switch (m.t) {
      case 'refuse': {
        closing = true; const f = REFUSE[m.why] || (() => 'Хост отказал в подключении.');
        S.emit('error', { code: 'refuse:' + m.why, msg: f(isStr(m.build, 64) ? m.build : '?', S.build) }); link?.close(); return;
      }
      case 'welcome':
        if (!validLobby(m.lobby) || !isInt(m.you, -1, MAX_SLOTS - 1)) return;
        S.mySlot = m.you; S.lobby = m.lobby;
        if (m.started) { if (!(S.state && m.gid === S.gid)) { waiting = true; pending.clear(); } }
        S.emit('lobby', S.lobby); return;
      case 'lobby': if (validLobby(m.lobby)) { S.lobby = m.lobby; S.emit('lobby', S.lobby); } return;
      case 'start':
        if (!plain(m.cfg, 8) || !isStr(m.gid, 32)) return;
        if (validLobby(m.lobby)) S.lobby = m.lobby;
        S.state = S.game.create(m.cfg); S.turn = 0; S.gid = m.gid; S.started = true; S.lastFrameAt = S.clock.now(); waiting = false; pending.clear();
        S.emit('lobby', S.lobby); S.emit('started', { turn: 0 }); drain(); return;
      case 'frame': {
        if (!isInt(m.n, 1) || !validCmds(m.c)) return;
        if (waiting || !S.state) { if (pending.size < MAX_PENDING) pending.set(m.n, m.c); return; }
        if (m.n === S.turn + 1) { apply(m.n, m.c); drain(); }
        else if (m.n > S.turn + 1) { S.log?.('gap', m.n, S.turn); pending.set(m.n, m.c); send({ t: 'need' }); }
        return;
      }
      case 'resync':
        if (!isInt(m.turn) || !isInt(m.id, 1) || m.id <= snapId) return;
        snapId = m.id; waiting = true; pending.clear();
        // Каналы WebRTC независимы. Снимок иногда обгоняет welcome и resync.
        if (earlySnap?.id === snapId) { const snap = earlySnap; earlySnap = null; onMsg(snap); }
        return;
      case 'snap': {
        if (!isInt(m.id, 1) || !isInt(m.turn) || !isStr(m.data, LIMIT_HOST) || !isStr(m.gid, 32)) return;
        if (m.id > snapId) { earlySnap = m; return; }
        if (m.id < snapId || !waiting) return;
        let st; try { st = S.game.deserialize(m.data, S.lobby.slots); } catch (e) { S.emit('error', { code: 'snap', msg: 'Не удалось прочитать снимок игры.' }); return; }
        const first = !S.started; S.log?.('g snap', m.turn, S.turn, waiting);
        S.state = st; S.turn = m.turn; S.gid = m.gid; S.started = true; S.lastFrameAt = S.clock.now(); waiting = false;
        if (first) S.emit('started', { turn: S.turn, late: true });
        S.emit('resync', { turn: S.turn }); drain(); return;
      }
      case 'ping': send({ t: 'pong', n: isInt(m.n) ? m.n : 0, turn: S.state && !waiting ? S.turn : -1 }); return;
      case 'chat': if (isStr(m.text, 300) && isStr(m.from ?? '', 24)) S.emit('chat', { slot: isInt(m.slot, -1, MAX_SLOTS - 1) ? m.slot : -1, from: m.from || '', text: m.text }); return;
    }
  }

  return {
    async open() {
      try { await connect(); }
      catch (e) { S.emit('error', { code: 'connect', msg: e.message }); throw e; }
    },
    onClock(now) {
      if (link && !lag && now - lastHost > 5000) { lag = true; S.emit('lag', { host: true, on: true }); }
      if (link && now - lastHost > DEAD_MS) link.close(); // WebRTC может не закрыть канал сам, когда вкладка хоста закрыта
    },
    send(cmd) { send({ t: 'cmd', c: cmd }); },
    edit(patch) { send({ t: 'set', p: patch }); },
    chat(text) { send({ t: 'chat', text: String(text).slice(0, 300) }); },
    get waiting() { return waiting; },
    get link() { return link; },
    close() { closing = true; link?.close(); link = null; },
  };
}
