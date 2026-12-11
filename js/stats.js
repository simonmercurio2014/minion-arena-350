// Estadísticas, perfil y personalización persistentes en localStorage.
import { getChar } from '../shared/characters.js';
import { getWeapon } from '../shared/weapons.js';
import { DEFAULT_CUSTOMIZATION, sanitizeCustomization } from '../shared/customization.js';

const KEY = 'minionarena.stats.v2';

const EMPTY = () => ({
  version: 2,
  profile: {
    name: 'INVITADO',
    charId: 'ojo',
    weaponId: 'pistola',
    customization: { ...DEFAULT_CUSTOMIZATION },
    presets: [],
  },
  overall: {
    matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0,
    shots: 0, hits: 0, bestStreak: 0, playTime: 0, onlineMatches: 0, onlineWins: 0,
  },
  perChar: {}, perWeapon: {},
  history: [],
  tournaments: [],
  records: { bestKills: 0, bestStreak: 0, bestAccuracy: 0, longestMatch: 0 },
  achievements: {},
});

function clone(o) { return JSON.parse(JSON.stringify(o)); }

export class Stats {
  constructor() {
    this.data = this.load();
    this.listeners = new Set();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const base = EMPTY();
        return {
          ...base, ...parsed,
          profile: {
            ...base.profile, ...(parsed.profile || {}),
            customization: sanitizeCustomization(parsed.profile?.customization),
            presets: Array.isArray(parsed.profile?.presets) ? parsed.profile.presets.slice(0, 8) : [],
          },
          overall: { ...base.overall, ...(parsed.overall || {}) },
          records: { ...base.records, ...(parsed.records || {}) },
          history: Array.isArray(parsed.history) ? parsed.history.slice(0, 60) : [],
          tournaments: Array.isArray(parsed.tournaments) ? parsed.tournaments.slice(0, 30) : [],
        };
      }
    } catch (e) { console.warn('Estadísticas corruptas, reiniciando', e); }
    return EMPTY();
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { console.warn(e); }
    this.listeners.forEach(fn => { try { fn(this.data); } catch (e) { /* nada */ } });
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  get profile() { return this.data.profile; }
  get customization() { return this.data.profile.customization; }

  setName(name) {
    this.data.profile.name = String(name || 'INVITADO').trim().slice(0, 16).toUpperCase() || 'INVITADO';
    this.save();
  }

  setLoadout(charId, weaponId) {
    this.data.profile.charId = getChar(charId).id;
    this.data.profile.weaponId = getWeapon(weaponId).id;
    this.save();
  }

  setCustomization(patch) {
    this.data.profile.customization = sanitizeCustomization({ ...this.data.profile.customization, ...patch });
    this.save();
  }

  savePreset(name) {
    const list = this.data.profile.presets || (this.data.profile.presets = []);
    const clean = String(name || '').trim().toUpperCase().slice(0, 18) || `CONFIG ${list.length + 1}`;
    const preset = {
      id: 'c' + Date.now().toString(36),
      name: clean,
      charId: this.data.profile.charId,
      customization: { ...this.data.profile.customization },
    };
    const idx = list.findIndex(p => p.name === clean);
    if (idx >= 0) list[idx] = preset; else list.push(preset);
    if (list.length > 8) list.shift();
    this.save();
    return preset;
  }

  applyPreset(id) {
    const p = (this.data.profile.presets || []).find(x => x.id === id);
    if (!p) return false;
    this.data.profile.charId = getChar(p.charId).id;
    this.data.profile.customization = sanitizeCustomization(p.customization);
    this.save();
    return true;
  }

  deletePreset(id) {
    const list = this.data.profile.presets || [];
    const idx = list.findIndex(p => p.id === id);
    if (idx < 0) return false;
    list.splice(idx, 1);
    this.save();
    return true;
  }

  recordMatch(summary, opts = {}) {
    const d = this.data;
    const me = summary.players.find(p => p.id === summary.myId) || summary.players[0];
    if (!me) return;
    const won = opts.won;
    d.overall.matches++;
    if (opts.online) d.overall.onlineMatches++;
    if (won === true) { d.overall.wins++; if (opts.online) d.overall.onlineWins++; }
    else if (won === false) d.overall.losses++;
    else d.overall.draws++;
    d.overall.kills += me.kills;
    d.overall.deaths += me.deaths;
    d.overall.shots += me.shots;
    d.overall.hits += me.hits;
    d.overall.playTime += me.playTime || opts.duration || 0;
    d.overall.bestStreak = Math.max(d.overall.bestStreak, me.bestStreak || 0);

    const ch = me.charId || 'ojo';
    if (!d.perChar[ch]) d.perChar[ch] = { kills: 0, deaths: 0, wins: 0, matches: 0, playTime: 0 };
    d.perChar[ch].kills += me.kills;
    d.perChar[ch].deaths += me.deaths;
    d.perChar[ch].matches++;
    if (won === true) d.perChar[ch].wins++;
    d.perChar[ch].playTime += me.playTime || 0;

    const wp = me.weaponId || 'pistola';
    if (!d.perWeapon[wp]) d.perWeapon[wp] = { kills: 0, shots: 0, hits: 0, matches: 0 };
    d.perWeapon[wp].kills += me.kills;
    d.perWeapon[wp].shots += me.shots;
    d.perWeapon[wp].hits += me.hits;
    d.perWeapon[wp].matches++;

    const acc = me.shots ? me.hits / me.shots : 0;
    d.records.bestKills = Math.max(d.records.bestKills, me.kills);
    d.records.bestStreak = Math.max(d.records.bestStreak, me.bestStreak || 0);
    d.records.bestAccuracy = Math.max(d.records.bestAccuracy, acc);
    d.records.longestMatch = Math.max(d.records.longestMatch, me.playTime || 0);

    const place = summary.players
      .slice()
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .findIndex(p => p.id === me.id) + 1;

    d.history.unshift({
      date: Date.now(),
      mode: opts.mode || 'duel',
      modeName: opts.modeName || opts.mode || 'duel',
      theme: opts.theme || 'neon',
      online: !!opts.online,
      result: won === true ? 'victoria' : won === false ? 'derrota' : 'empate',
      place,
      kills: me.kills, deaths: me.deaths, shots: me.shots, hits: me.hits,
      accuracy: acc, bestStreak: me.bestStreak || 0,
      charId: ch, weaponId: wp, duration: me.playTime || 0,
      players: summary.players.map(p => ({ name: p.name, kills: p.kills, deaths: p.deaths, bot: !!p.bot })),
    });
    if (d.history.length > 60) d.history.length = 60;

    // logros sencillos
    const ach = d.achievements;
    if (!ach.firstWin && won === true) ach.firstWin = Date.now();
    if (!ach.streak5 && (me.bestStreak || 0) >= 5) ach.streak5 = Date.now();
    if (!ach.kills50 && d.overall.kills >= 50) ach.kills50 = Date.now();
    if (!ach.accuracy60 && acc >= 0.6 && me.shots >= 20) ach.accuracy60 = Date.now();
    if (!ach.boss && opts.mode === 'boss' && won === true) ach.boss = Date.now();
    if (!ach.tournament && opts.tournamentWin) ach.tournament = Date.now();

    this.save();
    return { won, place, accuracy: acc };
  }

  recordTournament(info) {
    this.data.tournaments.unshift({
      date: Date.now(), name: info.name || 'TORNEO', online: !!info.online,
      champion: info.champion || '—', result: info.result || '—',
      rounds: info.rounds || [], players: info.players || [],
    });
    if (this.data.tournaments.length > 30) this.data.tournaments.length = 30;
    if (info.result === 'CAMPEÓN') this.data.achievements.tournament = Date.now();
    this.save();
  }

  accuracy() {
    const o = this.data.overall;
    return o.shots ? o.hits / o.shots : 0;
  }

  kd() {
    const o = this.data.overall;
    return o.deaths ? o.kills / o.deaths : o.kills;
  }

  favoriteChar() {
    let best = null, bestN = -1;
    for (const [id, v] of Object.entries(this.data.perChar)) {
      if (v.matches > bestN) { bestN = v.matches; best = id; }
    }
    return best;
  }

  favoriteWeapon() {
    let best = null, bestN = -1;
    for (const [id, v] of Object.entries(this.data.perWeapon)) {
      if (v.matches > bestN) { bestN = v.matches; best = id; }
    }
    return best;
  }

  reset() {
    this.data = EMPTY();
    this.save();
  }

  export() { return JSON.stringify(this.data, null, 2); }

  import(json) {
    const parsed = JSON.parse(json);
    const base = EMPTY();
    this.data = {
      ...base, ...parsed,
      profile: {
        ...base.profile, ...(parsed.profile || {}),
        customization: sanitizeCustomization(parsed.profile?.customization),
        presets: Array.isArray(parsed.profile?.presets) ? parsed.profile.presets.slice(0, 8) : [],
      },
    };
    this.save();
  }
}
