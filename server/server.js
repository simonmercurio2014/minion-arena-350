#!/usr/bin/env node
// MINION ARENA 350 v2.0 — servidor autoritativo.
// HTTP estático + WebSocket. El servidor simula todas las partidas online:
// el cliente solo envía intención de movimiento/disparo y recibe snapshots.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

import { Sim, sanitizeInput } from '../shared/sim.js';
import { Bot } from '../shared/bot.js';
import { CHARACTERS } from '../shared/characters.js';
import { WEAPONS } from '../shared/weapons.js';
import { sanitizeCustomization } from '../shared/customization.js';
import { THEMES, MODES, VERSION, TARGET_KILLS, MATCH_TIME, NET_TICK } from '../shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(__dirname, 'data');
const STATS_FILE = path.join(DATA_DIR, 'stats.json');

const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_CONN_PER_IP = parseInt(process.env.MAX_CONN_PER_IP || '12', 10);
const RECONNECT_GRACE = parseInt(process.env.RECONNECT_GRACE || '90000', 10);
// Detrás de un proxy inverso todas las conexiones llegan desde 127.0.0.1.
// TRUST_PROXY=1 hace que el límite por IP use X-Forwarded-For.
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const SNAPSHOT_RATE = 20;
const MAX_ROOM_PLAYERS = 8;
// Valores por defecto de las salas normales. Se pueden ajustar por servidor
// sin tocar el código (útil para pruebas de humo y para partidas cortas).
const DEFAULT_TARGET_KILLS = clampInt(process.env.MATCH_TARGET_KILLS, TARGET_KILLS, 1, 50);
const DEFAULT_MATCH_TIME = clampInt(process.env.MATCH_TIME, MATCH_TIME, 15, 1800);

function clampInt(value, fallback, min, max) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

const CHAR_IDS = new Set(CHARACTERS.map(c => c.id));
const WEAPON_IDS = new Set(WEAPONS.map(w => w.id));
const BOT_NAMES = ['BIT', 'CHISPA', 'MOTOR', 'TUERCA', 'CABLE', 'PIXEL', 'BOMBILLA', 'ENGRANAJE'];
const BOT_CHARS = CHARACTERS.map(c => c.id);
const BOT_WEAPONS = WEAPONS.map(w => w.id);
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map();          // code -> room
const identities = new Map();     // token -> identity
const clientsByToken = new Map(); // token -> client
const ipCounts = new Map();       // ip -> connections
const clients = new Set();        // todos los clientes ws

let stats = loadStats();
let statsDirty = false;
let statsTimer = null;
let shuttingDown = false;

// ------------------------------------------------------------------ utilidades
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function randomToken() { return crypto.randomBytes(24).toString('base64url'); }
function randomSeed() { return crypto.randomBytes(4).readUInt32BE(0); }
function hashToken(token) { return crypto.createHash('sha256').update(String(token)).digest('hex').slice(0, 40); }

function sanitizeName(value) {
  let s = String(value ?? '').replace(/[<>&"'`\\\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim();
  if (!s) s = 'INVITADO';
  return s.slice(0, 16);
}

function validMode(mode) { return !!MODES[mode] && mode !== 'tournament' ? mode : (mode === 'tournament' ? 'tournament' : null); }
function validTheme(theme) { return THEMES[theme] ? theme : null; }
function maxPlayersFor(mode) { return mode === 'duel' ? 2 : mode === 'tournament' ? MAX_ROOM_PLAYERS : 4; }

function newRoomCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 6);
}

function send(client, obj) {
  if (!client || !client.ws || client.ws.readyState !== 1) return false;
  try { client.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
}
function sendError(client, message) { send(client, { t: 'error', message: String(message).slice(0, 180) }); }
function sendQueue(client, searching, room = null) {
  send(client, { t: 'queue', searching: !!searching, room: room ? roomView(room) : null });
}
function closeClient(client, code = 4000, reason = '') {
  if (!client || !client.ws) return;
  try { client.ws.close(code, String(reason).slice(0, 120)); } catch (e) { /* nada */ }
}

// ------------------------------------------------------------------ estadísticas
function emptyStats() {
  return { version: 1, updatedAt: Date.now(), players: {}, recent: [] };
}
function loadStats() {
  try {
    const raw = fs.readFileSync(STATS_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !data.players) return emptyStats();
    if (!Array.isArray(data.recent)) data.recent = [];
    return data;
  } catch (e) {
    return emptyStats();
  }
}
function scheduleStatsSave() {
  statsDirty = true;
  if (statsTimer) return;
  statsTimer = setTimeout(() => {
    statsTimer = null;
    saveStats();
  }, 1500);
}
function saveStats() {
  if (!statsDirty) return;
  statsDirty = false;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    stats.updatedAt = Date.now();
    const tmp = STATS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(stats, null, 2));
    fs.renameSync(tmp, STATS_FILE);
  } catch (e) {
    console.error('[stats] no se pudo guardar:', e.message);
  }
}
function recordMatchStats(room, results) {
  const tokens = room.statsTokens ? [...room.statsTokens] : [];
  for (const token of tokens) {
    const identity = identities.get(token);
    if (!identity) continue;
    const entry = (results.players || []).find(p => p.id === identity.id);
    if (!entry) continue;
    const key = hashToken(token);
    let player = stats.players[key];
    if (!player) {
      player = stats.players[key] = {
        name: identity.name, matches: 0, wins: 0, losses: 0, draws: 0,
        kills: 0, deaths: 0, shots: 0, hits: 0, playTime: 0,
        bestStreak: 0, chars: {}, weapons: {}, firstSeen: Date.now(), lastSeen: Date.now(),
      };
    }
    player.name = identity.name;
    player.matches++;
    const won = results.winnerTeam != null
      ? entry.team === results.winnerTeam
      : results.winner != null
        ? results.winner === entry.id
        : null;
    if (won === true) player.wins++;
    else if (won === false) player.losses++;
    else player.draws++;
    player.kills += entry.kills || 0;
    player.deaths += entry.deaths || 0;
    player.shots += entry.shots || 0;
    player.hits += entry.hits || 0;
    player.playTime += entry.playTime || 0;
    player.bestStreak = Math.max(player.bestStreak || 0, entry.bestStreak || 0);
    player.chars[entry.charId] = (player.chars[entry.charId] || 0) + 1;
    player.weapons[entry.weaponId] = (player.weapons[entry.weaponId] || 0) + 1;
    player.lastSeen = Date.now();
  }
  stats.recent.unshift({
    at: Date.now(),
    mode: room.config.mode,
    theme: room.config.theme,
    winner: results.winner ? (results.players.find(p => p.id === results.winner)?.name || '—') : null,
    winnerTeam: results.winnerTeam,
    players: (results.players || []).slice(0, 8).map(p => ({
      name: p.name, charId: p.charId, weaponId: p.weaponId,
      kills: p.kills, deaths: p.deaths, team: p.team, bot: !!p.bot,
    })),
  });
  if (stats.recent.length > 100) stats.recent.length = 100;
  scheduleStatsSave();
}

// ------------------------------------------------------------------ vistas
function findMember(room, token) { return room ? room.members.find(m => m.token === token) : null; }
function connectedMembers(room) { return room.members.filter(m => m.connected); }
function hostMember(room) { return findMember(room, room.hostToken); }

function memberView(room, m) {
  return {
    id: m.id, name: m.name, charId: m.charId, weaponId: m.weaponId,
    customization: m.customization, ready: !!m.ready, connected: !!m.connected,
    host: m.token === room.hostToken,
  };
}
function slotView(s) {
  return s ? { id: s.id, name: s.name, charId: s.charId, weaponId: s.weaponId, human: !!s.human } : null;
}
function tournamentView(room) {
  const t = room.tournament;
  if (!t) return null;
  return {
    name: t.name, theme: t.theme, roundIndex: t.roundIndex, bestOfs: t.bestOfs.slice(),
    roundNames: ['CUARTOS', 'SEMIFINAL', 'FINAL'],
    rounds: t.rounds.map(round => round.map(m => ({
      a: slotView(m.a), b: slotView(m.b), winner: slotView(m.winner),
      scoreA: m.scoreA || 0, scoreB: m.scoreB || 0, bestOf: m.bestOf,
    }))),
    champion: slotView(t.champion),
  };
}
function roomView(room) {
  return {
    code: room.code, private: !!room.private, state: room.state,
    mode: room.config.mode, theme: room.config.theme, botFill: !!room.config.botFill,
    hostId: hostMember(room)?.id || null,
    maxPlayers: maxPlayersFor(room.config.mode),
    players: room.members.map(m => memberView(room, m)),
    tournament: tournamentView(room),
  };
}

function broadcastRoom(room) {
  if (!room || !rooms.has(room.code)) return;
  const view = roomView(room);
  for (const m of room.members) {
    if (!m.connected) continue;
    const c = clientsByToken.get(m.token);
    if (c) send(c, { t: 'room', room: view });
  }
}
function broadcastTournament(room) {
  if (!room || !room.tournament) return;
  const view = tournamentView(room);
  for (const m of room.members) {
    if (!m.connected) continue;
    const c = clientsByToken.get(m.token);
    if (c) send(c, { t: 'tournament', tournament: view });
  }
}

function startPayload(room, member) {
  const sim = room.sim;
  return {
    t: 'start',
    you: member.id,
    config: {
      mode: room.config.mode, theme: room.config.theme, seed: sim.mapSeed,
      targetKills: sim.targetKills, matchTime: sim.matchTime,
      autoEvent: sim.autoEvent, waveTotal: sim.waveTotal,
      modeName: MODES[room.config.mode]?.name || room.config.mode,
      players: sim.players.map(p => ({
        id: p.id, name: p.name, charId: p.charId, weaponId: p.weaponId,
        team: p.team, ang: p.ang, bot: !!p.bot,
      })),
    },
  };
}
function sendStart(room, member) {
  const c = clientsByToken.get(member.token);
  if (c) send(c, startPayload(room, member));
}

// ------------------------------------------------------------------ identidad
function ensureIdentity(client, token, name) {
  let identity = token && typeof token === 'string' && token.length >= 16 && token.length <= 120
    ? identities.get(token) : null;
  if (!identity) {
    const newToken = randomToken();
    identity = {
      token: newToken,
      id: 'u' + crypto.randomBytes(7).toString('hex'),
      name: sanitizeName(name || 'INVITADO'),
      roomCode: null,
      lastSeen: Date.now(),
    };
    identities.set(newToken, identity);
  } else if (name) {
    identity.name = sanitizeName(name);
  }
  identity.lastSeen = Date.now();

  const previous = clientsByToken.get(identity.token);
  if (previous && previous !== client) {
    previous.replaced = true;
    previous.identity = null;
    closeClient(previous, 4001, 'Sesión abierta en otra pestaña');
  }
  client.token = identity.token;
  client.id = identity.id;
  client.identity = identity;
  clientsByToken.set(identity.token, client);
  return identity;
}

// ------------------------------------------------------------------ salas
function makeMember(client, opts = {}) {
  return {
    token: client.token,
    id: client.id,
    name: sanitizeName(opts.name || client.identity?.name || 'INVITADO'),
    charId: CHAR_IDS.has(opts.charId) ? opts.charId : 'ojo',
    weaponId: WEAPON_IDS.has(opts.weaponId) ? opts.weaponId : 'pistola',
    customization: sanitizeCustomization(opts.customization),
    ready: false,
    connected: true,
    disconnectedAt: 0,
    timer: null,
    joinedAt: Date.now(),
  };
}

function createRoom(client, msg = {}) {
  if (client.room) leaveRoom(client, true);
  const mode = validMode(msg.mode) || 'ffa';
  const theme = validTheme(msg.theme) || 'neon';
  const room = {
    code: newRoomCode(),
    hostToken: client.token,
    private: msg.private !== false,
    config: {
      mode, theme, botFill: msg.botFill !== false,
      targetKills: DEFAULT_TARGET_KILLS, matchTime: DEFAULT_MATCH_TIME, autoEvent: true,
    },
    state: 'lobby',
    members: [],
    sim: null,
    matchTokens: new Set(),
    statsTokens: new Set(),
    tournament: null,
    tournamentMatch: null,
    tournamentTimer: null,
    lastResults: null,
    finishHandled: false,
    acc: 0,
    snapAcc: 0,
    botSeq: 0,
    createdAt: Date.now(),
  };
  const member = makeMember(client, msg);
  member.ready = true;
  room.members.push(member);
  client.room = room;
  client.identity.roomCode = room.code;
  rooms.set(room.code, room);
  broadcastRoom(room);
  send(client, { t: 'room', room: roomView(room) });
  return room;
}

function addToRoom(client, room, opts = {}) {
  const existing = findMember(room, client.token);
  if (existing) { resumeMember(client, room, existing); return; }
  if (room.state !== 'lobby') { sendError(client, 'La partida ya ha comenzado. Pide otro código o espera a la revancha.'); return; }
  const max = maxPlayersFor(room.config.mode);
  if (room.members.length >= max) { sendError(client, 'La sala está completa.'); return; }
  const member = makeMember(client, opts);
  room.members.push(member);
  client.room = room;
  client.identity.roomCode = room.code;
  broadcastRoom(room);
  send(client, { t: 'room', room: roomView(room) });
}

function joinRoom(client, msg) {
  const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (code.length !== 6) { sendError(client, 'Código de sala no válido.'); return; }
  const room = rooms.get(code);
  if (!room) { sendError(client, 'No existe ninguna sala con ese código.'); return; }
  addToRoom(client, room, msg);
}

function quickMatch(client, msg = {}) {
  if (client.room) { sendQueue(client, false, client.room); return; }
  const opts = {
    name: msg.name, charId: msg.charId, weaponId: msg.weaponId,
    customization: msg.customization,
  };
  let best = null;
  for (const room of rooms.values()) {
    if (room.private || room.state !== 'lobby' || room.config.mode === 'tournament') continue;
    if (room.members.length >= maxPlayersFor(room.config.mode)) continue;
    if (!best || room.members.length > best.members.length) best = room;
  }
  if (best) {
    addToRoom(client, best, opts);
    sendQueue(client, false, best);
  } else {
    const room = createRoom(client, {
      mode: 'ffa', theme: Object.keys(THEMES)[randomSeed() % 4], private: false,
      botFill: true, ...opts,
    });
    sendQueue(client, false, room);
  }
}

function transferHost(room) {
  const current = hostMember(room);
  if (current) return;
  const next = connectedMembers(room)[0] || room.members[0];
  if (next) room.hostToken = next.token;
}

function convertMemberToBot(room, member) {
  const sim = room.sim;
  if (sim) {
    const p = sim.player(member.id);
    if (p && !p.bot) {
      p.bot = true;
      p.botBrain = new Bot(p, sim.map, 1);
      p.input = sanitizeInput(null);
    }
  }
  if (room.tournament) {
    for (const round of room.tournament.rounds) {
      for (const match of round) {
        for (const slot of [match.a, match.b]) {
          if (slot && (slot.memberToken === member.token || slot.id === member.id)) slot.human = false;
        }
      }
    }
  }
}

function finalizeDisconnect(room, member) {
  if (!rooms.has(room.code)) return;
  if (member.connected) return;
  if (member.timer) { clearTimeout(member.timer); member.timer = null; }
  const idx = room.members.indexOf(member);
  if (idx < 0) return;
  convertMemberToBot(room, member);
  room.members.splice(idx, 1);
  if (room.hostToken === member.token) { room.hostToken = null; transferHost(room); }
  const identity = identities.get(member.token);
  if (identity) identity.roomCode = null;
  if (room.members.length === 0) {
    destroyRoom(room);
    return;
  }
  broadcastRoom(room);
  if (room.tournament) broadcastTournament(room);
}

function destroyRoom(room) {
  if (room.tournamentTimer) { clearTimeout(room.tournamentTimer); room.tournamentTimer = null; }
  for (const m of room.members) {
    if (m.timer) clearTimeout(m.timer);
    const identity = identities.get(m.token);
    if (identity) identity.roomCode = null;
    const c = clientsByToken.get(m.token);
    if (c && c.room === room) c.room = null;
  }
  room.members.length = 0;
  room.sim = null;
  rooms.delete(room.code);
}

function leaveRoom(client, silent = false) {
  const room = client.room;
  client.room = null;
  if (client.identity) client.identity.roomCode = null;
  if (!room) {
    if (!silent) send(client, { t: 'left' });
    return;
  }
  const member = findMember(room, client.token);
  if (member) {
    if (member.timer) { clearTimeout(member.timer); member.timer = null; }
    member.connected = false;
    convertMemberToBot(room, member);
    const idx = room.members.indexOf(member);
    if (idx >= 0) room.members.splice(idx, 1);
    if (room.hostToken === member.token) { room.hostToken = null; transferHost(room); }
  }
  if (!silent) send(client, { t: 'left' });
  if (room.members.length === 0) { destroyRoom(room); return; }
  broadcastRoom(room);
  if (room.tournament) broadcastTournament(room);
}

function resumeMember(client, room, member) {
  if (member.timer) { clearTimeout(member.timer); member.timer = null; }
  member.connected = true;
  member.disconnectedAt = 0;
  client.room = room;
  client.identity.roomCode = room.code;
  send(client, { t: 'room', room: roomView(room) });
  if (room.state === 'playing' && room.sim && room.matchTokens.has(member.token)) {
    const p = room.sim.player(member.id);
    if (p && !p.bot) send(client, startPayload(room, member));
  }
  if (room.state === 'finished' && room.lastResults) {
    send(client, { t: 'finished', results: room.lastResults, canRematch: true });
  }
  broadcastRoom(room);
  if (room.tournament) broadcastTournament(room);
}

function resumeClient(client, msg) {
  if (!client.token) { sendError(client, 'Sesión no iniciada.'); return; }
  const identity = client.identity;
  const code = String(msg.code || identity.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const room = code ? rooms.get(code) : null;
  if (!room) {
    client.identity.roomCode = null;
    send(client, { t: 'left', reason: 'La sala ya no existe.' });
    sendError(client, 'La sala ya no existe o tu plaza ha caducado.');
    return;
  }
  const member = findMember(room, client.token);
  if (!member) {
    client.identity.roomCode = null;
    send(client, { t: 'left', reason: 'Tu plaza en la sala ha caducado.' });
    sendError(client, 'Tu plaza en la sala ha caducado. Vuelve a unirte con el código.');
    return;
  }
  resumeMember(client, room, member);
}

// ------------------------------------------------------------------ partida normal
function memberSpec(member, team) {
  return {
    id: member.id, name: member.name, charId: member.charId, weaponId: member.weaponId,
    customization: member.customization, team, bot: false,
  };
}
function botSpec(room, team, index) {
  const name = BOT_NAMES[index % BOT_NAMES.length];
  const charId = BOT_CHARS[(index * 3 + 2) % BOT_CHARS.length];
  const weaponId = BOT_WEAPONS[(index * 2 + 1) % BOT_WEAPONS.length];
  return {
    id: 'bot_' + (room.botSeq++), name, charId, weaponId, team,
    bot: true, difficulty: 1,
  };
}

function startGame(room, client) {
  if (client.token !== room.hostToken) { sendError(client, 'Solo el anfitrión puede iniciar la partida.'); return; }
  if (room.state !== 'lobby') { sendError(client, 'La partida ya está en curso.'); return; }
  const humans = connectedMembers(room);
  if (!humans.length) { sendError(client, 'No hay jugadores conectados.'); return; }
  if (!humans.every(m => m.ready)) { sendError(client, 'Todos los jugadores deben marcar LISTO.'); return; }
  if (room.config.mode === 'tournament') { startTournament(room); return; }

  const mode = room.config.mode;
  const max = maxPlayersFor(mode);
  if (humans.length > max) { sendError(client, 'Hay más jugadores que plazas para este modo.'); return; }

  const specs = humans.map((m, i) => {
    let team;
    if (mode === 'survival' || mode === 'boss') team = 0;
    else if (mode === 'duel') team = i % 2;
    else team = i;
    return memberSpec(m, team);
  });

  const fill = !!room.config.botFill;
  if (mode === 'duel') {
    let i = 0;
    while (specs.length < 2 && fill) specs.push(botSpec(room, specs.length, i++));
    if (specs.length < 2) { sendError(client, 'El duelo necesita dos jugadores. Activa el relleno con bots.'); return; }
  } else if (mode === 'ffa') {
    let i = 0;
    while (specs.length < 4 && fill) specs.push(botSpec(room, specs.length, i++));
    if (specs.length < 2) { sendError(client, 'Todos contra todos necesita al menos dos jugadores.'); return; }
  }
  // survival y boss no rellenan: las oleadas y el jefe los genera la simulación.

  const seed = randomSeed();
  const sim = new Sim({
    mode, theme: room.config.theme, seed,
    targetKills: room.config.targetKills, matchTime: room.config.matchTime,
    autoEvent: room.config.autoEvent, waveTotal: 8,
    players: specs, server: true, countdown: 3,
  });
  room.sim = sim;
  room.state = 'playing';
  room.finishHandled = false;
  room.lastResults = null;
  room.acc = 0;
  room.snapAcc = 0;
  room.matchTokens = new Set(humans.map(m => m.token));
  room.statsTokens = new Set(humans.map(m => m.token));
  room.startedAt = Date.now();

  for (const m of humans) sendStart(room, m);
  broadcastRoom(room);
}

// ------------------------------------------------------------------ torneos
function makeRound(slots, bestOf) {
  const matches = [];
  for (let i = 0; i < slots.length; i += 2) {
    matches.push({
      a: slots[i] || null, b: slots[i + 1] || null,
      winner: null, scoreA: 0, scoreB: 0, bestOf,
    });
  }
  return matches;
}
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function startTournament(room) {
  const humans = connectedMembers(room);
  const slots = humans.map(m => ({
    id: m.id, memberToken: m.token, name: m.name, charId: m.charId,
    weaponId: m.weaponId, customization: m.customization, human: true,
  }));
  let i = 0;
  while (slots.length < MAX_ROOM_PLAYERS) {
    slots.push({
      id: 'b' + (++i), memberToken: null,
      name: BOT_NAMES[(i - 1) % BOT_NAMES.length],
      charId: BOT_CHARS[(i * 3 + 1) % BOT_CHARS.length],
      weaponId: BOT_WEAPONS[(i * 2 + 2) % BOT_WEAPONS.length],
      customization: {}, human: false,
    });
  }
  shuffle(slots);
  room.tournament = {
    name: 'COPA MINION ONLINE',
    theme: room.config.theme,
    slots,
    rounds: [makeRound(slots, 3), [], []],
    roundIndex: 0,
    bestOfs: [3, 5, 7],
    champion: null,
    startedAt: Date.now(),
  };
  room.state = 'playing';
  room.sim = null;
  room.matchTokens.clear();
  room.statsTokens.clear();
  room.tournamentMatch = null;
  room.finishHandled = false;
  room.lastResults = null;
  broadcastRoom(room);
  broadcastTournament(room);
  advanceTournament(room);
}

function slotConnected(room, slot) {
  if (!slot || !slot.human || !slot.memberToken) return false;
  const member = findMember(room, slot.memberToken);
  return !!member && member.connected;
}
function slotSpec(slot, team, human) {
  return {
    id: slot.id, name: slot.name, charId: slot.charId, weaponId: slot.weaponId,
    customization: slot.customization || {}, team, bot: !human, difficulty: 1,
  };
}
function simulateTournamentMatch(match) {
  const power = slot => {
    const c = CHARACTERS.find(x => x.id === slot.charId) || CHARACTERS[0];
    const w = WEAPONS.find(x => x.id === slot.weaponId) || WEAPONS[0];
    return c.hp * 0.5 + c.damage * 3 + c.speed * 2 + w.dmg * 20 + (1 / w.rate) * 4;
  };
  const pa = power(match.a) + Math.random() * 20;
  const pb = power(match.b) + Math.random() * 20;
  const aWins = pa >= pb;
  const need = Math.ceil(match.bestOf / 2);
  match.scoreA = aWins ? need : Math.floor(Math.random() * need);
  match.scoreB = aWins ? Math.floor(Math.random() * need) : need;
  match.winner = aWins ? match.a : match.b;
}

function startTournamentMatch(room, match, aHuman, bHuman) {
  const sim = new Sim({
    mode: 'tournament', theme: room.tournament.theme, seed: randomSeed(),
    targetKills: 3, matchTime: 300, autoEvent: true,
    series: { bestOf: match.bestOf }, players: [
      slotSpec(match.a, 0, aHuman),
      slotSpec(match.b, 1, bHuman),
    ],
    server: true, countdown: 3,
  });
  room.sim = sim;
  room.state = 'playing';
  room.finishHandled = false;
  room.acc = 0;
  room.snapAcc = 0;
  room.tournamentMatch = match;
  const tokens = [];
  if (aHuman) tokens.push(match.a.memberToken);
  if (bHuman) tokens.push(match.b.memberToken);
  room.matchTokens = new Set(tokens);
  room.statsTokens = new Set(tokens);
  for (const token of tokens) {
    const member = findMember(room, token);
    if (member) sendStart(room, member);
  }
  broadcastRoom(room);
  broadcastTournament(room);
}

function advanceTournament(room) {
  if (!rooms.has(room.code) || !room.tournament || room.sim) return;
  const t = room.tournament;
  let guard = 0;
  while (guard++ < 64) {
    const round = t.rounds[t.roundIndex];
    if (!round) break;
    const pending = round.find(m => !m.winner && m.a && m.b);
    if (pending) {
      const aHuman = slotConnected(room, pending.a);
      const bHuman = slotConnected(room, pending.b);
      if (!aHuman && !bHuman) {
        simulateTournamentMatch(pending);
        continue;
      }
      startTournamentMatch(room, pending, aHuman, bHuman);
      return;
    }
    // Ronda completada.
    if (t.roundIndex >= 2) {
      t.champion = round[0]?.winner || null;
      room.state = 'finished';
      room.sim = null;
      room.matchTokens.clear();
      broadcastTournament(room);
      broadcastRoom(room);
      return;
    }
    const winners = round.map(m => m.winner);
    t.rounds[t.roundIndex + 1] = makeRound(winners, t.bestOfs[t.roundIndex + 1]);
    t.roundIndex++;
  }
}

function scheduleTournamentAdvance(room, delay = 5000) {
  if (room.tournamentTimer) clearTimeout(room.tournamentTimer);
  room.tournamentTimer = setTimeout(() => {
    room.tournamentTimer = null;
    if (rooms.has(room.code)) advanceTournament(room);
  }, delay);
}

// ------------------------------------------------------------------ fin de partida
function handleMatchFinish(room) {
  if (room.finishHandled || !room.sim) return;
  room.finishHandled = true;
  const sim = room.sim;
  const results = sim.results();
  room.lastResults = results;
  recordMatchStats(room, results);

  if (room.tournament && room.tournamentMatch) {
    const match = room.tournamentMatch;
    let winnerSlot = null;
    if (results.winner === match.a.id) winnerSlot = match.a;
    else if (results.winner === match.b.id) winnerSlot = match.b;
    else if (results.winnerTeam != null) winnerSlot = results.winnerTeam === 0 ? match.a : match.b;
    else winnerSlot = Math.random() < 0.5 ? match.a : match.b;
    match.winner = winnerSlot;
    const wins = results.series?.wins || [winnerSlot === match.a ? 1 : 0, winnerSlot === match.b ? 1 : 0];
    match.scoreA = wins[0];
    match.scoreB = wins[1];

    for (const token of room.matchTokens) {
      const c = clientsByToken.get(token);
      if (c) send(c, { t: 'finished', results, canRematch: false });
    }
    room.sim = null;
    room.tournamentMatch = null;
    room.matchTokens.clear();
    room.statsTokens.clear();
    room.finishHandled = false;
    room.state = 'playing';
    broadcastRoom(room);
    broadcastTournament(room);
    scheduleTournamentAdvance(room, 5200);
    return;
  }

  room.state = 'finished';
  for (const m of room.members) {
    if (!m.connected) continue;
    const c = clientsByToken.get(m.token);
    if (c) send(c, { t: 'finished', results, canRematch: true });
  }
  broadcastRoom(room);
}

function rematch(room, client) {
  if (client.token !== room.hostToken) { sendError(client, 'Solo el anfitrión puede iniciar la revancha.'); return; }
  if (room.state !== 'finished') { sendError(client, 'La partida todavía no ha terminado.'); return; }
  if (room.tournamentTimer) { clearTimeout(room.tournamentTimer); room.tournamentTimer = null; }
  room.sim = null;
  room.matchTokens.clear();
  room.statsTokens.clear();
  room.tournament = null;
  room.tournamentMatch = null;
  room.lastResults = null;
  room.finishHandled = false;
  room.state = 'lobby';
  for (const m of room.members) m.ready = m.connected;
  broadcastRoom(room);
}

// ------------------------------------------------------------------ bucle de simulación
function sendSnapshots(room) {
  if (!room.sim) return;
  for (const token of room.matchTokens) {
    const member = findMember(room, token);
    if (!member || !member.connected) continue;
    const c = clientsByToken.get(token);
    if (!c) continue;
    const player = room.sim.player(member.id);
    if (!player) continue;
    send(c, { t: 'snapshot', world: room.sim.snapshot(member.id) });
  }
}

let lastTick = performance.now();
const tickTimer = setInterval(() => {
  const now = performance.now();
  let dt = (now - lastTick) / 1000;
  lastTick = now;
  if (dt > 0.25) dt = 0.25;
  if (dt <= 0) return;

  for (const room of rooms.values()) {
    if (room.state !== 'playing' || !room.sim) continue;
    if (room.sim.finished) { handleMatchFinish(room); continue; }
    room.acc += dt;
    let steps = 0;
    while (room.acc >= NET_TICK && steps < 6 && !room.sim.finished) {
      room.sim.step(NET_TICK);
      room.acc -= NET_TICK;
      steps++;
      room.snapAcc += NET_TICK;
      if (room.snapAcc >= 1 / SNAPSHOT_RATE) {
        room.snapAcc = 0;
        sendSnapshots(room);
      }
    }
    if (steps >= 6) room.acc = 0;
    if (room.sim && room.sim.finished) handleMatchFinish(room);
  }
}, 16);

// Limpieza de identidades antiguas y salas vacías.
const maintenanceTimer = setInterval(() => {
  const now = Date.now();
  for (const [token, identity] of identities) {
    if (!identity.roomCode && now - identity.lastSeen > 24 * 60 * 60 * 1000) identities.delete(token);
  }
  for (const room of [...rooms.values()]) {
    if (room.members.length === 0 && room.state !== 'playing') destroyRoom(room);
    for (const member of room.members) {
      if (!member.connected && !member.timer) {
        member.timer = setTimeout(() => finalizeDisconnect(room, member), 1000);
      }
    }
  }
}, 60000);

// ------------------------------------------------------------------ mensajes
function onMessage(client, raw) {
  const now = Date.now();
  if (now - client.windowStart > 1000) { client.windowStart = now; client.msgCount = 0; }
  client.msgCount++;
  if (client.msgCount > 180) { closeClient(client, 4008, 'Demasiados mensajes'); return; }
  if (raw.length > 16 * 1024) { closeClient(client, 4009, 'Mensaje demasiado grande'); return; }

  let msg;
  try { msg = JSON.parse(raw.toString('utf8')); } catch (e) { return; }
  if (!msg || typeof msg.t !== 'string') return;

  if (msg.t === 'hello') {
    ensureIdentity(client, msg.token, msg.name);
    send(client, { t: 'welcome', id: client.id, token: client.token, version: VERSION });
    if (client.identity?.roomCode) {
      const room = rooms.get(client.identity.roomCode);
      const member = findMember(room, client.token);
      if (room && member) resumeMember(client, room, member);
      else {
        // La sala ya no existe (o la plaza caducó): el cliente debe limpiar
        // su vista de sala en vez de quedarse con un estado fantasma.
        client.identity.roomCode = null;
        send(client, { t: 'left', reason: 'La sala anterior ya no está disponible.' });
      }
    }
    return;
  }

  if (!client.token) { sendError(client, 'Envía primero el mensaje hello.'); return; }

  switch (msg.t) {
    case 'ping':
      send(client, { t: 'pong', ts: msg.ts });
      break;
    case 'resume':
      resumeClient(client, msg);
      break;
    case 'create':
      createRoom(client, msg);
      break;
    case 'join':
      joinRoom(client, msg);
      break;
    case 'quick':
      quickMatch(client, msg);
      break;
    case 'cancel':
      sendQueue(client, false, client.room);
      break;
    case 'leave':
      leaveRoom(client, false);
      break;
    case 'ready': {
      const room = client.room;
      const member = findMember(room, client.token);
      if (!room || !member || room.state !== 'lobby') return;
      member.ready = !!msg.ready;
      broadcastRoom(room);
      break;
    }
    case 'select': {
      const room = client.room;
      const member = findMember(room, client.token);
      if (!room || !member || room.state !== 'lobby') return;
      if (CHAR_IDS.has(msg.charId)) member.charId = msg.charId;
      if (WEAPON_IDS.has(msg.weaponId)) member.weaponId = msg.weaponId;
      if (msg.customization) member.customization = sanitizeCustomization(msg.customization);
      if (msg.name) member.name = sanitizeName(msg.name);
      broadcastRoom(room);
      break;
    }
    case 'config': {
      const room = client.room;
      if (!room || room.state !== 'lobby') return;
      if (client.token !== room.hostToken) { sendError(client, 'Solo el anfitrión puede cambiar la configuración.'); return; }
      if (msg.mode && validMode(msg.mode)) {
        const mode = validMode(msg.mode);
        if (room.members.length > maxPlayersFor(mode)) { sendError(client, 'La sala tiene demasiados jugadores para ese modo.'); return; }
        room.config.mode = mode;
      }
      if (msg.theme && validTheme(msg.theme)) room.config.theme = msg.theme;
      if (typeof msg.botFill === 'boolean') room.config.botFill = msg.botFill;
      broadcastRoom(room);
      break;
    }
    case 'start': {
      const room = client.room;
      if (!room) return;
      startGame(room, client);
      break;
    }
    case 'rematch': {
      const room = client.room;
      if (!room) return;
      rematch(room, client);
      break;
    }
    case 'input': {
      const room = client.room;
      if (!room || !room.sim || room.state !== 'playing') return;
      if (!room.matchTokens.has(client.token)) return;
      if (now - (client.lastInput || 0) < 16) return;
      client.lastInput = now;
      room.sim.setInput(client.id, msg.input);
      break;
    }
    default:
      break;
  }
}

function onClose(client) {
  clients.delete(client);
  if (client.token && clientsByToken.get(client.token) === client) clientsByToken.delete(client.token);
  if (client.replaced) return;
  const room = client.room;
  if (!room) return;
  const member = findMember(room, client.token);
  if (!member) return;
  member.connected = false;
  member.ready = false;
  member.disconnectedAt = Date.now();
  if (room.sim) {
    const p = room.sim.player(member.id);
    if (p) p.input = sanitizeInput(null);
  }
  if (member.timer) clearTimeout(member.timer);
  member.timer = setTimeout(() => finalizeDisconnect(room, member), RECONNECT_GRACE);
  broadcastRoom(room);
  if (room.tournament) broadcastTournament(room);
}

// ------------------------------------------------------------------ HTTP estático
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function leaderboard() {
  return Object.values(stats.players)
    .map(p => ({
      name: p.name,
      matches: p.matches, wins: p.wins, losses: p.losses, draws: p.draws || 0,
      kills: p.kills, deaths: p.deaths, accuracy: p.shots ? p.hits / p.shots : 0,
      kd: p.deaths ? p.kills / p.deaths : p.kills,
      playTime: p.playTime, bestStreak: p.bestStreak,
      lastSeen: p.lastSeen,
    }))
    .sort((a, b) => b.wins - a.wins || b.kills - a.kills || b.matches - a.matches)
    .slice(0, 50);
}

function handleHttp(req, res) {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Método no permitido');
    return;
  }
  if (url.pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true, version: VERSION, uptime: Math.round(process.uptime()),
      rooms: rooms.size, players: clients.size,
      mode: process.env.TLS_CERT && process.env.TLS_KEY ? 'https' : 'http',
    });
    return;
  }
  if (url.pathname === '/api/rooms') {
    sendJson(res, 200, {
      rooms: [...rooms.values()].filter(r => !r.private).map(r => ({
        code: r.code, mode: r.config.mode, theme: r.config.theme,
        players: r.members.length, maxPlayers: maxPlayersFor(r.config.mode), state: r.state,
      })),
    });
    return;
  }
  if (url.pathname === '/api/leaderboard') {
    sendJson(res, 200, { updatedAt: stats.updatedAt, players: leaderboard() });
    return;
  }
  if (url.pathname === '/api/stats') {
    sendJson(res, 200, { updatedAt: stats.updatedAt, players: leaderboard(), recent: stats.recent.slice(0, 30) });
    return;
  }

  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch (e) { pathname = '/'; }
  // El código del servidor, sus datos y las dependencias nunca se sirven al navegador.
  if (pathname === '/server' || pathname.startsWith('/server/') ||
      pathname === '/node_modules' || pathname.startsWith('/node_modules/') ||
      pathname.startsWith('/.git')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
    return;
  }
  if (pathname === '/') pathname = '/index.html';
  const file = path.resolve(ROOT, '.' + pathname);
  const rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Prohibido');
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No encontrado');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const isHtml = ext === '.html';
    const isServiceWorker = path.basename(file) === 'sw.js';
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': isHtml || isServiceWorker ? 'no-cache' : ext === '.wav' || ext === '.png' ? 'public, max-age=86400' : 'public, max-age=300',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; base-uri 'self'; form-action 'self'",
    };
    if (process.env.TLS_CERT) headers['Strict-Transport-Security'] = 'max-age=31536000';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}

// ------------------------------------------------------------------ arranque
let server;
const tlsCert = process.env.TLS_CERT;
const tlsKey = process.env.TLS_KEY;
if (tlsCert && tlsKey) {
  try {
    server = https.createServer({
      cert: fs.readFileSync(tlsCert),
      key: fs.readFileSync(tlsKey),
    }, handleHttp);
  } catch (e) {
    console.error('[TLS] No se pudieron leer los certificados:', e.message);
    process.exit(1);
  }
} else {
  server = http.createServer(handleHttp);
}

const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 16 * 1024, perMessageDeflate: false,
  clientTracking: true,
});

wss.on('connection', (ws, req) => {
  // Si un navegador envía Origin, debe coincidir con el host del servidor.
  // Evita que otra web use este WebSocket (cross-site WebSocket hijacking).
  const origin = req.headers.origin;
  if (origin) {
    let originHost = '';
    try { originHost = new URL(origin).host; } catch (e) { /* origen inválido */ }
    if (!originHost || originHost !== req.headers.host) {
      try { ws.close(4030, 'Origen no permitido'); } catch (e) { /* nada */ }
      return;
    }
  }
  const forwardedIp = TRUST_PROXY
    ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    : '';
  const ip = (forwardedIp || req.socket.remoteAddress || 'desconocida').replace(/^::ffff:/, '');
  const count = ipCounts.get(ip) || 0;
  if (count >= MAX_CONN_PER_IP) {
    try { ws.close(4029, 'Demasiadas conexiones desde esta IP'); } catch (e) { /* nada */ }
    return;
  }
  ipCounts.set(ip, count + 1);
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  const client = {
    ws, ip, token: null, id: null, identity: null, room: null,
    msgCount: 0, windowStart: Date.now(), lastInput: 0,
    createdAt: Date.now(), replaced: false,
  };
  clients.add(client);
  ws.on('message', raw => {
    try { onMessage(client, raw); }
    catch (e) { console.error('[msg]', e.message); }
  });
  ws.on('close', () => {
    ipCounts.set(ip, Math.max(0, (ipCounts.get(ip) || 1) - 1));
    onClose(client);
  });
  ws.on('error', () => { /* el cierre se gestiona en close */ });
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { try { ws.terminate(); } catch (e) { /* nada */ } continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) { /* nada */ }
  }
}, 30000);

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const addr of list || []) {
      if (addr.family === 'IPv4' && !addr.internal) out.push(addr.address);
    }
  }
  return out;
}

server.listen(PORT, HOST, () => {
  const scheme = tlsCert && tlsKey ? 'https' : 'http';
  const wsScheme = scheme === 'https' ? 'wss' : 'ws';
  console.log('');
  console.log('  MINION ARENA 350 v' + VERSION + ' — servidor autoritativo');
  console.log('  -------------------------------------------------');
  console.log('  Local:   ' + scheme + '://localhost:' + PORT);
  for (const ip of lanAddresses()) console.log('  LAN:     ' + scheme + '://' + ip + ':' + PORT);
  console.log('  WebSocket: ' + wsScheme + '://localhost:' + PORT + '/ws');
  console.log('  Salud:   ' + scheme + '://localhost:' + PORT + '/api/health');
  console.log('  Salas:   ' + scheme + '://localhost:' + PORT + '/api/rooms');
  console.log('  -------------------------------------------------');
  console.log('  Ctrl+C para detener. Los datos se guardan en server/data/stats.json');
  console.log('');
});

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n[' + signal + '] Cerrando servidor…');
  clearInterval(tickTimer);
  clearInterval(maintenanceTimer);
  clearInterval(heartbeat);
  saveStats();
  for (const client of clients) { try { client.ws.close(1001, 'Servidor detenido'); } catch (e) { /* nada */ } }
  wss.close(() => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', err => {
  console.error('[error no capturado]', err);
  saveStats();
});
