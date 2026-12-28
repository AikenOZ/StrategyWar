// Хост (и одиночная игра без сети): часы, кадры, ИИ, лобби, проверки гостей, снимки.
import { Assembler, encode, encodeSync, LIMIT_GUEST, Bucket, plain, isInt, isStr, cleanText } from './proto.js';
import { MAX_SLOTS, HUMAN_LIMIT, editSlot, publicLobby, validLobby, gameConfig, uidHash, slot as mkSlot } from './lobby.js';

const SPEEDS = [0.5, 1, 2, 4], HISTORY = 300, HASH_EVERY = 25, LAG_TURNS = 150, MAX_CATCHUP = 25;
export const speedOf = st => (st && SPEEDS.includes(st.speed) ? st.speed : 1);

export function hostSide(S) {
  const peers = new Map(); // link.id -> peer
  let queue = [], history = new Map(), hashes = new Map(), t0 = 0, sent = 0, lastInterval = 0, room = null, pingN = 0, pingT = 0;
  const send = (p, obj) => { if (p.link.open) p.link.send(encodeSync(obj)); };
  const live = () => [...peers.values()].filter(p => p.hello);
  const bcast = obj => { const cs = encodeSync(obj); for (const p of live()) if (p.link.open) p.link.send(cs); };
  const lobbyChanged = () => { bcast({ t: 'lobby', lobby: publicLobby(S.lobby) }); S.emit('lobby', S.lobby); };

  async function open() {
    if (S.role === 'solo') return;
    room = await S.transport.host(S.lobby.room, { onLink, onStatus: st => S.emit('peer', { type: 'status', status: st }) });
  }

  function onLink(link) {
    const p = { link, hello: false, slot: -1, name: '', bad: 0, seen: S.clock.now(), turn: -1, lag: false, snapBusy: false, snapDone: -1e9, snapId: 0,
      cmdB: new Bucket(20, 40, S.clock.now), msgB: new Bucket(60, 120, S.clock.now), chatB: new Bucket(1, 5, S.clock.now) };
    peers.set(link.id, p);
    const bad = why => { if (++p.bad > 20 || !p.hello) drop(p, 'bad: ' + why); };
    const asm = new Assembler(LIMIT_GUEST, m => onMsg(p, m), bad), asmB = new Assembler(LIMIT_GUEST, () => bad('bulk from guest'), bad);
    link.onchunk = (d, bulk) => (bulk ? asmB : asm).push(d);
    link.onclose = () => left(p);
    p.helloTimer = setTimeout(() => { if (!p.hello) drop(p, 'no hello'); }, 10000);
  }
  function drop(p, why) { S.log?.('drop', why); clearTimeout(p.helloTimer); p.link.close(); left(p); }
  function left(p) {
    if (!peers.has(p.link.id)) return; peers.delete(p.link.id); clearTimeout(p.helloTimer);
    const s = S.lobby.slots[p.slot];
    if (p.slot >= 0 && s && s.u && !live().some(q => q.slot === p.slot)) {
      s.connected = false;
      if (!S.started) Object.assign(s, mkSlot('open', p.slot, { team: s.team }));
      S.emit('peer', { type: 'leave', slot: p.slot, name: p.name }); lobbyChanged();
    }
  }

  function onMsg(p, m) {
    if (!peers.has(p.link.id)) return;
    p.seen = S.clock.now();
    if (!p.msgB.take()) { p.bad++; return; }
    if (!p.hello) { if (m.t === 'hello') hello(p, m); else drop(p, 'expected hello'); return; }
    const s = S.lobby.slots[p.slot];
    switch (m.t) {
      case 'cmd': {
        if (!S.started || !s || s.kind !== 'human' || s.pid < 0 || !p.cmdB.take()) return;
        if (!plain(m.c, 5) || typeof m.c !== 'object' || m.c === null || Array.isArray(m.c) || JSON.stringify(m.c).length > 2048) { p.bad++; return; }
        queue.push({ pid: s.pid, cmd: m.c }); return; // pid — только от хоста, по соединению
      }
      case 'set': if (!S.started && s && editSlot(s, m.p, false)) lobbyChanged(); return;
      case 'chat': if (isStr(m.text, 1000) && p.chatB.take()) chat(cleanText(m.text, 300), p.slot, s?.name || p.name); return;
      case 'pong': if (isInt(m.turn, -1)) p.turn = m.turn; if (p.lag) { p.lag = false; S.emit('lag', { slot: p.slot, name: p.name, on: false }); } return;
      case 'hash':
        if (!isInt(m.turn) || !(isInt(m.h, 0, 2 ** 32) || isStr(m.h, 64))) { p.bad++; return; }
        p.turn = Math.max(p.turn, m.turn);
        if (hashes.has(m.turn) && hashes.get(m.turn) !== m.h) resync(p, 3000, 'hash');
        return;
      case 'need': if (S.started) resync(p, 3000, 'gap'); return;
      default: p.bad++;
    }
  }

  function hello(p, m) {
    clearTimeout(p.helloTimer);
    if (m.v !== 1 || !isStr(m.uid, 64) || m.uid.length < 8 || !isStr(m.name, 100)) return drop(p, 'bad hello');
    if (m.build !== S.build) { send(p, { t: 'refuse', why: 'build', build: S.build }); setTimeout(() => p.link.close(), 300); peers.delete(p.link.id); return; }
    const u = uidHash(m.uid), slots = S.lobby.slots;
    if (u === slots[S.mySlot]?.u) { send(p, { t: 'refuse', why: 'self' }); setTimeout(() => p.link.close(), 300); peers.delete(p.link.id); return; }
    let i = slots.findIndex(s => s.kind === 'human' && s.u === u), back = i >= 0;
    if (back) for (const q of live()) if (q.slot === i && q !== p) { send(q, { t: 'refuse', why: 'replaced' }); q.slot = -1; setTimeout(() => q.link.close(), 300); }
    if (!back && !S.started && slots.filter(x => x.kind === 'human' && x.connected).length < HUMAN_LIMIT) { i = slots.findIndex((s, j) => j !== S.mySlot && (s.kind === 'open' || s.kind === 'human' && !s.connected && !s.u)); if (i >= 0 && slots[i].kind === 'open') Object.assign(slots[i], mkSlot('human', i, { team: slots[i].team })); }
    // После старта можно занять только заранее оставленное место без владельца.
    if (!back && S.started) i = slots.findIndex((s, j) => s.kind === 'human' && !s.u && !s.connected && j !== S.mySlot);
    if (i < 0) { send(p, { t: 'refuse', why: 'full' }); setTimeout(() => p.link.close(), 300); peers.delete(p.link.id); return; }
    p.hello = true; p.slot = i; p.uid = m.uid; p.turn = isInt(m.turn, -1) ? m.turn : -1;
    if (i >= 0) { const s = slots[i]; s.u = u; s.connected = true; if (!back || !s.name) s.name = cleanText(m.name, 24) || 'Друг'; p.name = s.name; }
    send(p, { t: 'welcome', you: i, started: S.started, turn: S.turn, gid: S.gid, build: S.build, lobby: publicLobby(S.lobby) });
    S.emit('peer', { type: back ? 'back' : 'join', slot: i, name: p.name });
    lobbyChanged();
    if (S.started) {
      // вернулся с тем же состоянием — дошлём пропущенные кадры, иначе снимок
      if (back && m.gid === S.gid && p.turn >= 0 && p.turn <= S.turn && (p.turn === S.turn || history.has(p.turn + 1))) {
        for (let n = p.turn + 1; n <= S.turn; n++) send(p, { t: 'frame', n, c: history.get(n) });
      } else resync(p, 0, back ? 'back' : 'late');
    }
  }

  /** Снимок: сначала уведомление в основном канале, затем данные по каналу снимков; кадры идут дальше как обычно. */
  async function resync(p, cooldown, why) {
    const t = S.clock.now();
    if (p.snapBusy && why === 'load') p.reload = true;
    if (p.snapBusy || t - p.snapDone < cooldown || !p.link.open) return;
    p.snapBusy = true; S.emit('resync', { slot: p.slot, turn: S.turn, why });
    const turn = S.turn, id = ++p.snapId, data = S.game.serialize(S.state);
    send(p, { t: 'resync', turn, id });
    try { await p.link.sendBulk(await encode({ t: 'snap', turn, id, gid: S.gid, data }, true)); }
    catch (e) { S.log?.('snap fail', e.message); p.link.close(); }
    p.snapBusy = false; p.snapDone = S.clock.now();
    if (p.reload) { p.reload = false; resync(p, 0, 'load'); }
  }

  function frame(now) {
    if (S.game.ai && !S.state.paused && !S.state.over) {
      const extra = S.game.ai(S.state);
      if (Array.isArray(extra)) for (const x of extra) if (x && isInt(x.pid, 0, 64) && x.cmd && typeof x.cmd === 'object') queue.push({ pid: x.pid, cmd: x.cmd });
    }
    const n = S.turn + 1, c = queue; queue = [];
    if (peers.size) bcast({ t: 'frame', n, c });
    S.game.step(S.state, c); S.turn = n; S.lastFrameAt = now;
    // В одиночной игре не нужно сериализовать огромную карту для сверки с гостями.
    if (S.role !== 'solo') {
      history.set(n, c); history.delete(n - HISTORY);
      if (n % HASH_EVERY === 0) { hashes.set(n, S.game.hash(S.state)); hashes.delete(n - HASH_EVERY * 24); }
    }
    S.emit('tick', { turn: n, cmds: c });
  }

  function onClock(now) {
    if (S.role !== 'solo' && now - pingT >= 1000) {
      pingT = now; bcast({ t: 'ping', n: ++pingN, turn: S.turn });
      for (const p of live()) {
        if (!p.lag && now - p.seen > 5000) { p.lag = true; S.emit('lag', { slot: p.slot, name: p.name, on: true }); }
        if (now - p.seen > 15000) { drop(p, 'silent'); continue; } // место держится, вернётся по той же ссылке
        if (S.started && p.turn >= 0 && S.turn - p.turn > LAG_TURNS) resync(p, 10000, 'lag');
      }
    }
    if (!S.started) return;
    const interval = S.frameMs / speedOf(S.state);
    if (interval !== lastInterval) { lastInterval = interval; t0 = S.lastFrameAt || now; sent = 0; }
    if (S.state.paused || S.state.over) { if (queue.length && now - S.lastFrameAt >= S.frameMs) frame(now); t0 = now; sent = 0; return; }
    let due = Math.floor((now - t0) / interval) - sent; const over = due > MAX_CATCHUP;
    if (over) due = MAX_CATCHUP;
    for (let i = 0; i < due; i++) { frame(now); sent++; if (S.state.paused || S.state.over || S.frameMs / speedOf(S.state) !== interval) break; }
    if (over) { t0 = now; sent = 0; } // остальное отставание отбрасываем
  }

  function begin(loaded) {
    S.started = true; S.lastFrameAt = S.clock.now(); lastInterval = 0; queue = []; history = new Map(); hashes = new Map();
    S.emit('started', { turn: S.turn, loaded }); S.emit('lobby', S.lobby);
  }

  return {
    open, onClock, peers,
    resume() { begin('takeover'); lobbyChanged(); },
    get room() { return S.lobby.room; },
    send(cmd) { const s = S.lobby.slots[S.mySlot]; if (S.started && s) queue.push({ pid: s.pid, cmd }); },
    start(cfg = {}) {
      if (S.started) throw new Error('Игра уже идёт');
      Object.assign(S.lobby.cfg, cfg.seed === undefined && !S.lobby.cfg.seed ? { seed: (Math.random() * 2 ** 31) >>> 0 } : {}, cfg);
      const gc = gameConfig(S.lobby);
      S.state = S.game.create(gc); S.turn = 0;
      S.gid = S.newGid(); bcast({ t: 'start', gid: S.gid, cfg: gc, lobby: publicLobby(S.lobby) });
      begin(false);
    },
    loadFrom(str) {
      let env = null; try { const j = JSON.parse(str); if (j && j.pantheon === 1 && typeof j.state === 'string') env = j; } catch {}
      if (env && !validLobby({ room: S.lobby.room, cfg: env.cfg, slots: env.slots })) throw Error('Некорректное лобби в сохранении');
      if (env) {
        const n = env.slots.filter(s => s.kind === 'human').length;
        if (!n || n > HUMAN_LIMIT) throw Error('Некорректное число игроков');
      }
      const state = S.game.deserialize(env ? env.state : str, env?.slots);
      if (env) {
        const slots = env.slots.map(s => ({ ...s, connected: s.kind === 'ai' }));
        const humans = slots.filter(s => s.kind === 'human');
        const me = uidHash(S.me.uid);
        const own = humans.find(s => s.u === me) || humans[0];
        S.mySlot = slots.indexOf(own);
        Object.assign(own, { u: me, connected: true, name: S.me.name });
        S.lobby.slots = slots; S.lobby.cfg = env.cfg;
        // Порядок возвращения друзей может отличаться от порядка мест в файле.
        for (const p of live()) {
          const j = slots.findIndex(s => s.kind === 'human' && !s.connected && s.u === uidHash(p.uid));
          p.slot = j;
          if (j >= 0) slots[j].connected = true;
          else { send(p, { t: 'refuse', why: 'full' }); drop(p, 'no saved seat'); }
        }
      }
      S.state = state; S.turn = env && isInt(env.turn) ? env.turn : 0;
      S.gid = env && isStr(env.gid, 32) ? env.gid : S.newGid(); begin(true); lobbyChanged();
      for (const p of live()) { send(p, { t: 'welcome', you: p.slot, started: true, turn: S.turn, gid: S.gid, build: S.build, lobby: publicLobby(S.lobby) }); resync(p, 0, 'load'); }
    },
    edit(patch, i = S.mySlot) {
      const s = S.lobby.slots[i]; if (S.started || !s || !patch || typeof patch !== 'object') return;
      if (i === S.mySlot) { patch = { ...patch }; delete patch.kind; }
      if (patch.kind === 'human' && s.kind !== 'human' && S.lobby.slots.filter(x => x.kind === 'human').length >= HUMAN_LIMIT) return;
      if (!editSlot(s, patch, true)) return;
      if (s.kind !== 'human') for (const p of live()) if (p.slot === i) { send(p, { t: 'refuse', why: 'kick' }); drop(p, 'slot changed'); }
      lobbyChanged();
    },
    setCfg(patch) { if (!S.started && plain(patch, 6)) { Object.assign(S.lobby.cfg, patch); lobbyChanged(); } },
    addSlot(kind = 'ai') { if (!S.started && S.lobby.slots.length < MAX_SLOTS) { S.lobby.slots.push(mkSlot(kind, S.lobby.slots.length)); lobbyChanged(); } },
    chat: (text, slot = S.mySlot, from = S.lobby.slots[S.mySlot]?.name) => chat(cleanText(text, 300), slot, from),
    kick(i) { for (const p of live()) if (p.slot === i) { send(p, { t: 'refuse', why: 'kick' }); drop(p, 'kick'); } },
    close() { for (const p of peers.values()) p.link.close(); peers.clear(); room?.close(); },
  };
  function chat(text, slot, from) { if (!text) return; const m = { t: 'chat', slot, from, text }; bcast(m); S.emit('chat', m); }
}
