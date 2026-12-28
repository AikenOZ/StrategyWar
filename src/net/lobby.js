// Лобби: места, правка мест, проверка того, что прислали.
import { isInt, isStr, isColor, cleanText, plain } from './proto.js';

export const HUMAN_LIMIT = 4, MIN_BOTS = 4, MAX_BOTS = 6, MAX_SLOTS = HUMAN_LIMIT + MAX_BOTS;
export const HUMAN_COLORS = ['#0072B2', '#E69F00', '#009E73', '#CC79A7'];
export const AI_COLORS = ['#d56147', '#83b840', '#b185e4', '#38bdc4', '#db7391', '#b39362'];
export const KINDS = ['human', 'ai', 'open', 'closed'];
const GUEST_FIELDS = ['name', 'color', 'domain', 'ready'];
const HOST_FIELDS = [...GUEST_FIELDS, 'team', 'kind', 'level'];

/** 64-битный хэш строки (cyrb53-подобный) — по нему узнаём вернувшегося игрока, сам uid никому не рассылаем. */
export function uidHash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function slot(kind, i, extra = {}) {
  return { name: kind === 'ai' ? 'ИИ ' + (i + 1) : '', color: kind === 'ai' ? AI_COLORS[i % AI_COLORS.length] : HUMAN_COLORS[i % HUMAN_COLORS.length], team: kind === 'ai' ? i : 0,
    kind, level: 1, domain: '', ready: kind === 'ai', connected: kind === 'ai', u: '', pid: -1, ...extra };
}
export function defaultLobby(me, room) {
  return { room: room || '', cfg: { seed: 0, size: 1, opts: {} },
    slots: [slot('human', 0, { name: me.name, u: uidHash(me.uid), connected: true }), ...Array.from({ length: HUMAN_LIMIT - 1 }, (_, i) => slot('open', i + 1, {team:i + 1})),
      ...Array.from({ length: MIN_BOTS }, (_, i) => slot('ai', HUMAN_LIMIT + i, {name:'ИИ ' + (i + 1), color:AI_COLORS[i]}))] };
}

/** Применить правку места. Возвращает true, если что-то поменялось. */
export function editSlot(s, patch, asHost) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
  const allowed = asHost ? HOST_FIELDS : GUEST_FIELDS; let changed = false;
  for (const k of Object.keys(patch)) {
    if (!allowed.includes(k)) continue;
    let v = patch[k];
    if (k === 'name') { if (typeof v !== 'string') continue; v = cleanText(v, 24); }
    else if (k === 'color') { if (!isColor(v)) continue; v = v.toUpperCase(); }
    else if (k === 'team') { if (!isInt(v, 0, MAX_SLOTS - 1)) continue; }
    else if (k === 'level') { if (!isInt(v, 0, 3)) continue; }
    else if (k === 'domain') { if (!isStr(v, 24)) continue; v = cleanText(v, 24); }
    else if (k === 'ready') { if (typeof v !== 'boolean') continue; }
    else if (k === 'kind') { if (!KINDS.includes(v)) continue; }
    if (s[k] !== v) { s[k] = v; changed = true; }
  }
  if (changed && 'kind' in patch) {
    if (s.kind !== 'human') { s.u = ''; s.connected = s.kind === 'ai'; s.ready = s.kind === 'ai'; }
    if (s.kind === 'ai' && !s.name) s.name = 'ИИ';
  }
  return changed;
}

export const publicLobby = l => ({ room: l.room, cfg: l.cfg, slots: l.slots.map(s => ({ ...s })) });

/** Проверка лобби, пришедшего от хоста. */
export function validLobby(l) {
  if (!l || typeof l !== 'object' || !isStr(l.room, 64) || !plain(l.cfg, 6) || !Array.isArray(l.slots) || l.slots.length > MAX_SLOTS) return false;
  return l.slots.every(s => s && typeof s === 'object' && isStr(s.name, 24) && (s.color === '' || isColor(s.color)) && isInt(s.team, 0, MAX_SLOTS - 1)
    && KINDS.includes(s.kind) && isInt(s.level, 0, 3) && isStr(s.domain, 24) && typeof s.ready === 'boolean' && typeof s.connected === 'boolean'
    && isStr(s.u, 32) && isInt(s.pid, -1, MAX_SLOTS));
}

/** Конфиг для game.create: только занятые места, pid по порядку. */
export function gameConfig(lobby) {
  const slots = []; for (const s of lobby.slots) { if (s.kind === 'human' || s.kind === 'ai') { s.pid = slots.length; slots.push({ name: s.name || 'Игрок', color: s.color, team: s.team, kind: s.kind, level: s.level, domain: s.domain }); } else s.pid = -1; }
  return { seed: lobby.cfg.seed, size: lobby.cfg.size, opts: lobby.cfg.opts, slots };
}
