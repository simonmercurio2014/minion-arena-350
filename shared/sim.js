// Simulación autoritativa compartida por el modo local y el servidor online.
import {
  GRID, TILE, ARENA_UNITS, PLAYER_RADIUS, TARGET_KILLS, MATCH_TIME,
  RESPAWN_TIME, TURN_SPEED, COUNTDOWN, PICKUPS, EVENTS, MODES,
} from './constants.js';
import { getChar } from './characters.js';
import { getWeapon, weaponStats } from './weapons.js';
import { GameMap } from './mapgen.js';
import { RNG, clamp, dist, dist2, wrapAngle, normalize } from './math.js';
import { Bot } from './bot.js';

let _pid = 0;
let _prid = 0;
let _pkid = 0;
let _efid = 0;

export function losClear(map, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  if (d < 0.2) return true;
  const n = Math.floor(d / 0.5) + 1;
  const sx = dx / n, sy = dy / n;
  let x = x1, y = y1;
  for (let i = 0; i < n; i++) {
    x += sx; y += sy;
    if (map.solidAt(x, y)) return false;
  }
  return true;
}

export function createPlayer(opts) {
  const char = getChar(opts.charId);
  const weapon = getWeapon(opts.weaponId);
  const ws = weaponStats(char, weapon.id);
  const p = {
    id: opts.id || `p${++_pid}`,
    name: opts.name || `JUGADOR ${_pid}`,
    charId: char.id,
    weaponId: weapon.id,
    team: opts.team || 0,
    bot: !!opts.bot,
    difficulty: opts.difficulty ?? 1,
    customization: opts.customization || {},
    x: opts.x ?? 0, y: opts.y ?? 0, ang: opts.ang ?? 0, pitch: 0,
    maxHp: char.hp, hp: char.hp,
    mag: ws.mag, ammo: ws.mag,
    reloading: false, reloadT: 0, cd: 0,
    dead: false, respawnT: 0,
    kills: 0, deaths: 0, shots: 0, hits: 0, lastHitShot: -1,
    streak: 0, bestStreak: 0,
    boostT: 0, turboT: 0, shieldT: 0, shieldFactor: 0.45,
    infiniteT: 0, invisT: 0, slowT: 0, superT: 0,
    dashT: 0, damageT: 0, focusT: 0,
    abilityCd: 0, abilityT: 0,
    flash: 0, hitmarker: 0, recoil: 0, muzzle: 0, bob: 0,
    moving: false, sprinting: false,
    prevReload: false,
    invisible: false,
    flags: { boost: false, turbo: false, shield: false, infinite: false, invis: false, slow: false, super: false, dash: false, damage: false, focus: false, abilityReady: true, abilityCd: 0 },
    input: emptyInput(),
    lastDamageBy: null, lastDamageT: 0,
    waveEnemy: !!opts.waveEnemy,
    removeT: 0,
    joinedAt: Date.now(),
    connected: true,
  };
  p.botBrain = p.bot ? new Bot(p, null, p.difficulty) : null;
  return p;
}

export function emptyInput() {
  return {
    fwd: false, back: false, left: false, right: false,
    strafeL: false, strafeR: false, fire: false, reload: false,
    sprint: false, ability: false, use: false,
    ang: null, pitch: null, mouseLook: false,
  };
}

export function sanitizeInput(raw) {
  const out = emptyInput();
  if (!raw || typeof raw !== 'object') return out;
  for (const k of ['fwd', 'back', 'left', 'right', 'strafeL', 'strafeR', 'fire', 'reload', 'sprint', 'ability', 'use', 'mouseLook']) {
    out[k] = !!raw[k];
  }
  if (Number.isFinite(raw.ang)) out.ang = raw.ang;
  if (Number.isFinite(raw.pitch)) out.pitch = clamp(raw.pitch, -0.55, 0.55);
  return out;
}

export class Sim {
  constructor(opts = {}) {
    this.mode = opts.mode || 'duel';
    this.theme = opts.theme || 'neon';
    this.seed = (opts.seed ?? 350) >>> 0;
    this.map = opts.map instanceof GameMap ? opts.map : new GameMap(this.theme, this.seed);
    this.mapSeed = this.seed;
    this.themeId = this.theme;
    this.rng = new RNG(this.seed ^ 0x9e3779b9);
    this.targetKills = opts.targetKills ?? TARGET_KILLS;
    this.matchTime = opts.matchTime ?? MATCH_TIME;
    this.timeLeft = this.matchTime;
    this.countdown = opts.countdown ?? COUNTDOWN;
    this.state = this.countdown > 0 ? 'countdown' : 'playing';
    this.t = 0;
    this.finished = false;
    this.winner = null;
    this.winnerTeam = null;
    this.players = [];
    this.projectiles = [];
    this.pickups = [];
    this.effects = [];
    this.killfeed = [];
    this.sfx = [];
    this.sfxSeq = 0;
    this.toasts = [];
    this.boss = null;
    this.wave = 0;
    this.waveTotal = opts.waveTotal ?? 8;
    this.waveTimer = 0;
    this.eventTimer = opts.autoEvent === false ? Infinity : this.rng.range(18, 30);
    this.autoEvent = opts.autoEvent !== false;
    this.activeEvent = null;
    this.globalDamage = 1;
    this.globalSpeed = 1;
    this.server = !!opts.server;
    this.eventFrequency = opts.eventFrequency ?? 1;
    this.teamMode = !!MODES[this.mode]?.teams;
    this.bossMode = this.mode === 'boss';
    this.survival = this.mode === 'survival';
    this.series = null;
    if (opts.series && opts.series.bestOf > 1) {
      this.series = {
        bestOf: opts.series.bestOf,
        winsNeeded: Math.ceil(opts.series.bestOf / 2),
        round: 1,
        wins: [0, 0],
        roundTarget: this.targetKills,
        lastWinner: null,
      };
    }
    this._seq = 0;

    for (const spec of opts.players || []) this.addPlayer(spec);
    if (this.players.length === 0) {
      this.addPlayer({ name: 'JUGADOR 1', charId: 'ojo', team: 0 });
      this.addPlayer({ name: 'JUGADOR 2', charId: 'clasico', team: 0, bot: true });
    }

    // Recogibles: ciclo de los 8 tipos, duplicados por simetría.
    const kinds = Object.keys(PICKUPS);
    this.map.pickupSpots.forEach(([x, y], i) => {
      this.pickups.push({
        id: `k${++_pkid}`, x, y, kind: kinds[i % kinds.length],
        active: true, timer: 0, phase: i * 0.7, temp: false,
      });
    });

    if (this.bossMode) this.spawnBoss();
    if (this.survival) {
      this.wave = 0;
      this.waveTimer = 1.5;
    }
  }

  addPlayer(spec) {
    const merged = { ...spec };
    if (merged.x == null || merged.y == null) {
      const spawn = this.map.spawns[this.players.length % this.map.spawns.length];
      merged.x = spawn[0];
      merged.y = spawn[1];
    }
    if (merged.ang == null) {
      merged.ang = Math.atan2(ARENA_UNITS / 2 - merged.y, ARENA_UNITS / 2 - merged.x);
    }
    if (!this.teamMode && this.mode !== 'survival' && this.mode !== 'boss' && merged.team == null) {
      merged.team = this.players.length;
    }
    const p = createPlayer(merged);
    p.botBrain = p.bot ? new Bot(p, this.map, p.difficulty) : null;
    this.players.push(p);
    return p;
  }

  player(id) { return this.players.find(p => p.id === id); }
  humans() { return this.players.filter(p => !p.bot && !p.waveEnemy); }
  enemiesOf(p) {
    if (this.mode === 'ffa' || this.mode === 'tournament') return this.players.filter(o => o !== p && !o.dead);
    return this.players.filter(o => o !== p && o.team !== p.team && !o.dead);
  }

  emitSfx(name, volume = 1, x = null, y = null, weapon = null) {
    this.sfx.push({ seq: ++this.sfxSeq, name, volume, x, y, weapon });
    if (this.sfx.length > 40) this.sfx.shift();
  }

  addEffect(kind, x, y, color = [255, 255, 255], text = '', extra = {}) {
    this.effects.push({ id: `e${++_efid}`, kind, x, y, color, text, ttl: extra.ttl ?? 0.6, t: 0, ...extra });
    if (this.effects.length > 180) this.effects.shift();
  }

  toast(text, color, playerId) {
    this.toasts.push({ text, color, playerId, ttl: 1.8 });
    if (this.toasts.length > 20) this.toasts.shift();
  }

  setInput(id, raw) {
    const p = this.player(id);
    if (!p || p.dead) return;
    p.input = sanitizeInput(raw);
  }

  step(dt) {
    dt = clamp(dt, 0.001, 0.05);
    this.t += dt;
    this._seq++;

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt;
      if (e.kind === 'spark' || e.kind === 'beam') {
        e.x += (e.vx || 0) * dt; e.y += (e.vy || 0) * dt;
      }
      if (e.t >= e.ttl) this.effects.splice(i, 1);
    }
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].ttl -= dt;
      if (this.toasts[i].ttl <= 0) this.toasts.splice(i, 1);
    }
    for (let i = this.killfeed.length - 1; i >= 0; i--) {
      this.killfeed[i].ttl -= dt;
      if (this.killfeed[i].ttl <= 0) this.killfeed.splice(i, 1);
    }

    if (this.finished) return;

    if (this.countdown > 0) {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.state = 'playing';
        this.emitSfx('cuenta', 0.9);
      }
      return;
    }

    this.updateEvent(dt);

    for (const p of this.players) {
      if (p.bot && p.botBrain) {
        p.botBrain.map = this.map;
        p.botBrain.update(dt, this);
      }
      this.updatePlayer(p, dt);
    }

    this.updateProjectiles(dt);
    this.updatePickups(dt);
    if (this.bossMode) this.updateBoss(dt);
    if (this.survival) this.updateSurvival(dt);

    // limpiar enemigos de oleada muertos
    for (const p of this.players) {
      if (p.waveEnemy && p.dead) {
        p.removeT -= dt;
        if (p.removeT <= 0) p.removed = true;
      }
    }
    this.players = this.players.filter(p => !p.removed);

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) this.finish();
    if (!this.bossMode && !this.survival && !this.finished) {
      if (this.series) {
        for (const p of this.players) {
          if (p.kills >= this.series.roundTarget) { this.endSeriesRound(p); break; }
        }
      } else {
        for (const p of this.players) {
          if (p.kills >= this.targetKills) { this.finish(); break; }
        }
      }
    }
  }

  endSeriesRound(winner) {
    if (!this.series || this.finished) return;
    const team = winner.team === 1 ? 1 : 0;
    this.series.wins[team]++;
    this.series.lastWinner = winner.name;
    this.toast(`ASALTO ${this.series.round} · ${winner.name}`, getChar(winner.charId).color, null);
    this.killfeed.push({ text: `Asalto ${this.series.round} para ${winner.name}`, color: getChar(winner.charId).color, ttl: 4 });
    this.emitSfx('cuenta', 0.9);
    if (this.series.wins[team] >= this.series.winsNeeded) {
      this.finish();
      return;
    }
    this.series.round++;
    this.series.roundTarget += this.targetKills;
    for (const p of this.players) {
      if (p.waveEnemy) continue;
      p.dead = false;
      p.respawnT = 0;
      p.hp = p.maxHp;
      p.ammo = weaponStats(getChar(p.charId), p.weaponId).mag;
      p.reloading = false;
      p.cd = 0.4;
      p.boostT = p.turboT = p.shieldT = p.infiniteT = p.invisT = p.superT = p.slowT = 0;
      p.dashT = p.damageT = p.focusT = 0;
      const enemies = this.players.filter(o => o !== p && o.team !== p.team && !o.dead);
      const ep = enemies.length ? [enemies[0].x, enemies[0].y] : null;
      const [sx, sy] = this.map.spawnFor(ep);
      p.x = sx; p.y = sy;
      p.ang = Math.atan2(ARENA_UNITS / 2 - sy, ARENA_UNITS / 2 - sx);
      p.invuln = 1.5;
      this.addEffect('spawn', sx, sy, getChar(p.charId).color);
    }
    this.countdown = 3;
    this.state = 'countdown';
    this.pickups.forEach(pk => { pk.active = true; pk.timer = 0; });
  }

  updateEvent(dt) {
    if (this.activeEvent) {
      this.activeEvent.ttl -= dt;
      if (this.activeEvent.ttl <= 0) {
        this.activeEvent = null;
        this.globalDamage = 1;
        this.globalSpeed = 1;
        this.pickups = this.pickups.filter(k => !k.temp);
      }
    }
    if (!this.autoEvent || this.finished) return;
    this.eventTimer -= dt;
    if (this.eventTimer <= 0) {
      this.eventTimer = this.rng.range(22, 34) / this.eventFrequency;
      this.triggerEvent(this.rng.choice(Object.keys(EVENTS)));
    }
  }

  triggerEvent(kind) {
    const def = EVENTS[kind];
    if (!def) return;
    this.activeEvent = { ...def, ttl: def.duration, max: def.duration };
    this.globalDamage = 1;
    this.globalSpeed = 1;
    if (kind === 'doble') this.globalDamage = 2;
    if (kind === 'rapidos') this.globalSpeed = 1.35;
    if (kind === 'caos') { this.globalDamage = 2; this.globalSpeed = 1.35; }
    if (kind === 'cajas') this.rainCrates();
    this.emitSfx(def.sound || 'cuenta', 0.8);
    this.toast(def.name, def.color, null);
  }

  rainCrates() {
    const kinds = ['escudo', 'municion', 'super', 'invis', 'full', 'rayo'];
    const open = [];
    for (let i = 0; i < 40; i++) {
      const x = this.rng.range(12, ARENA_UNITS - 12);
      const y = this.rng.range(12, ARENA_UNITS - 12);
      if (this.map.free(x, y, 0.8) && !this.map.hazardAt(x, y)) open.push([x, y]);
      if (open.length >= 6) break;
    }
    for (let i = 0; i < Math.min(4, open.length); i++) {
      const [x, y] = open[i];
      this.pickups.push({
        id: `k${++_pkid}`, x, y, kind: kinds[i % kinds.length],
        active: true, timer: 0, phase: 0, temp: true,
      });
    }
  }

  updatePlayer(p, dt) {
    if (p.dead) {
      p.respawnT -= dt;
      if (p.respawnT <= 0 && !p.waveEnemy) this.respawn(p);
      return;
    }
    const c = getChar(p.charId);
    const ws = weaponStats(c, p.weaponId);

    p.invuln = Math.max(0, (p.invuln || 0) - dt);
    p.boostT = Math.max(0, p.boostT - dt);
    p.turboT = Math.max(0, p.turboT - dt);
    p.shieldT = Math.max(0, p.shieldT - dt);
    p.infiniteT = Math.max(0, p.infiniteT - dt);
    p.invisT = Math.max(0, p.invisT - dt);
    p.slowT = Math.max(0, p.slowT - dt);
    p.superT = Math.max(0, p.superT - dt);
    p.dashT = Math.max(0, p.dashT - dt);
    p.damageT = Math.max(0, p.damageT - dt);
    p.focusT = Math.max(0, p.focusT - dt);
    p.abilityT = Math.max(0, p.abilityT - dt);
    p.abilityCd = Math.max(0, p.abilityCd - dt);
    p.flash = Math.max(0, p.flash - dt * 3);
    p.hitmarker = Math.max(0, p.hitmarker - dt);
    p.recoil = Math.max(0, p.recoil - dt * 4.5);
    p.muzzle = Math.max(0, p.muzzle - dt);
    p.cd = Math.max(0, p.cd - dt);
    p.lastDamageT = Math.max(0, p.lastDamageT - dt);

    const inp = p.input;
    if (inp.ang != null) {
      const maxTurn = (TURN_SPEED * (this.server ? 4.5 : 1000)) * dt;
      p.ang = p.ang + clamp(wrapAngle(inp.ang - p.ang), -maxTurn, maxTurn);
    } else {
      const turn = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      p.ang = wrapAngle(p.ang + turn * TURN_SPEED * dt);
    }
    if (inp.pitch != null) p.pitch = clamp(inp.pitch, -0.55, 0.55);

    let fwd = (inp.fwd ? 1 : 0) - (inp.back ? 1 : 0);
    let strafe = (inp.strafeR ? 1 : 0) - (inp.strafeL ? 1 : 0);
    p.sprinting = inp.sprint && (fwd !== 0 || strafe !== 0);
    p.moving = fwd !== 0 || strafe !== 0;

    if (p.moving) {
      const [mx, my] = normalize(
        Math.cos(p.ang) * fwd - Math.sin(p.ang) * strafe,
        Math.sin(p.ang) * fwd + Math.cos(p.ang) * strafe,
      );
      let sp = c.speed;
      if (p.turboT > 0) sp *= 1.32;
      if (p.superT > 0) sp *= 1.6;
      if (p.sprinting) sp *= 1.24;
      if (p.slowT > 0) sp *= 0.55;
      if (p.dashT > 0) sp *= 3.1;
      sp *= this.globalSpeed;
      if (this.map.iceAt(p.x, p.y)) sp *= 1.12;
      const [nx, ny] = this.map.move(p.x, p.y, mx * sp * dt, my * sp * dt, PLAYER_RADIUS);
      p.x = nx; p.y = ny;
      p.bob += dt * (p.sprinting ? 13 : 9);
    } else {
      p.bob += dt * 1.5;
    }

    if (p.reloading) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) {
        p.ammo = ws.mag;
        p.reloading = false;
        this.emitSfx('recarga', 0.6, p.x, p.y);
      }
    }
    if (inp.reload && !p.prevReload) this.startReload(p);
    p.prevReload = inp.reload;

    if (inp.ability && p.abilityCd <= 0) this.useAbility(p);
    if (inp.fire && p.cd <= 0 && p.ammo > 0 && !p.reloading) this.shoot(p, ws);

    // lava / suelo peligroso
    if (this.map.hazardAt(p.x, p.y)) {
      this.takeDamage(p, 10 * dt, null, true);
      if (this.rng.float() < dt * 4) this.addEffect('spark', p.x, p.y, [255, 110, 40]);
    }

    // estadísticas de tiempo jugado
    p.playTime = (p.playTime || 0) + dt;
    p.invisible = p.invisT > 0;
    p.flags = {
      boost: p.boostT > 0, turbo: p.turboT > 0, shield: p.shieldT > 0,
      infinite: p.infiniteT > 0, invis: p.invisT > 0, slow: p.slowT > 0,
      super: p.superT > 0, dash: p.dashT > 0, damage: p.damageT > 0,
      focus: p.focusT > 0, abilityReady: p.abilityCd <= 0, abilityCd: p.abilityCd,
    };
  }

  startReload(p) {
    const ws = weaponStats(getChar(p.charId), p.weaponId);
    if (p.reloading || p.ammo >= ws.mag) return;
    p.reloading = true;
    p.reloadT = ws.reload;
  }

  shoot(p, ws = null) {
    ws = ws || weaponStats(getChar(p.charId), p.weaponId);
    if (p.infiniteT <= 0) p.ammo -= 1;
    p.cd = ws.rate;
    p.recoil = 1;
    p.muzzle = 0.085;
    p.shots++;
    const baseAng = p.ang;
    const moveSpread = p.moving ? 1.25 : 1;
    const focus = p.focusT > 0 ? 0.15 : 1;
    const spread = ws.spread * moveSpread * focus;
    for (let i = 0; i < ws.pellets; i++) {
      const ang = baseAng + (this.rng.float() - 0.5) * 2 * spread * (ws.pellets > 1 ? 1.6 : 1);
      this.addProjectile(p, ang, ws);
    }
    this.emitSfx(ws.sound || 'disparo', 0.55, p.x, p.y, p.weaponId);
    if (p.infiniteT <= 0 && p.ammo <= 0) this.startReload(p);
  }

  addProjectile(p, ang, ws) {
    const c = getChar(p.charId);
    let x = p.x + Math.cos(ang) * 0.85;
    let y = p.y + Math.sin(ang) * 0.85;
    if (!this.map.free(x, y, 0.15)) { x = p.x; y = p.y; }
    let dmg = ws.damage;
    if (p.boostT > 0) dmg *= 2;
    if (p.damageT > 0) dmg *= 1.4;
    dmg *= this.globalDamage;
    const splash = ws.splash || (p.charId === 'electrico' ? 1.15 : 0);
    this.projectiles.push({
      id: `r${++_prid}`, x, y,
      vx: Math.cos(ang) * ws.speed, vy: Math.sin(ang) * ws.speed,
      owner: p.id, team: p.team, dmg, color: ws.color,
      life: ws.life, maxLife: ws.life, alive: true,
      splash, splashDmg: dmg * 0.65, bounces: ws.bounces,
      slow: ws.slow, trail: [], kind: ws.id,
    });
    this.addEffect('muzzle', x, y, ws.color, '', { ttl: 0.12 });
  }

  updateProjectiles(dt) {
    for (const pr of this.projectiles) {
      if (!pr.alive) continue;
      pr.life -= dt;
      if (pr.life <= 0) { pr.alive = false; continue; }
      const dx = pr.vx * dt, dy = pr.vy * dt;
      const d = Math.hypot(dx, dy);
      const n = Math.max(1, Math.ceil(d / 0.3));
      const sx = dx / n, sy = dy / n;
      for (let i = 0; i < n && pr.alive; i++) {
        pr.x += sx; pr.y += sy;
        if (this.map.solidAt(pr.x, pr.y)) {
          if (pr.bounces > 0) {
            pr.bounces--;
            pr.x -= sx; pr.y -= sy;
            const hitX = this.map.solidAt(pr.x + Math.sign(pr.vx) * 0.06, pr.y);
            const hitY = this.map.solidAt(pr.x, pr.y + Math.sign(pr.vy) * 0.06);
            if (hitX) pr.vx *= -1;
            if (hitY) pr.vy *= -1;
            if (!hitX && !hitY) { pr.vx *= -1; pr.vy *= -1; }
            this.addEffect('spark', pr.x, pr.y, pr.color, '', { ttl: 0.2 });
          } else {
            pr.alive = false;
            this.explode(pr);
            break;
          }
          continue;
        }
        for (const other of this.players) {
          if (other.id === pr.owner || other.dead || other.invuln > 0) continue;
          if (this.teamMode && other.team === pr.team) continue;
          if (this.mode === 'tournament' && other.team === pr.team && other.id !== pr.owner) continue;
          if (dist2(other.x, other.y, pr.x, pr.y) < 0.62 * 0.62) {
            const owner = this.player(pr.owner);
            if (owner && !owner.waveEnemy) {
              if (owner.lastHitShot !== owner.shots) { owner.hits++; owner.lastHitShot = owner.shots; }
              owner.hitmarker = 0.28;
            }
            this.takeDamage(other, pr.dmg, owner, false);
            if (pr.slow) other.slowT = Math.max(other.slowT, pr.slow);
            pr.alive = false;
            this.explode(pr);
            this.addEffect('spark', pr.x, pr.y, pr.color, '', { ttl: 0.35 });
            this.emitSfx('impacto', 0.55, pr.x, pr.y);
            break;
          }
        }
        if (this.boss && this.boss.alive && pr.alive && pr.team !== this.boss.team) {
          if (dist2(this.boss.x, this.boss.y, pr.x, pr.y) < this.boss.radius * this.boss.radius) {
            this.damageBoss(pr.dmg);
            pr.alive = false;
            this.explode(pr);
            this.addEffect('spark', pr.x, pr.y, pr.color, '', { ttl: 0.35 });
            break;
          }
        }
      }
      pr.trail.push([pr.x, pr.y]);
      if (pr.trail.length > 5) pr.trail.shift();
    }
    this.projectiles = this.projectiles.filter(p => p.alive);
  }

  explode(pr) {
    if (pr.splash > 0) {
      for (const other of this.players) {
        if (other.id === pr.owner || other.dead || other.invuln > 0) continue;
        if (this.teamMode && other.team === pr.team) continue;
        const d = dist(other.x, other.y, pr.x, pr.y);
        if (d < pr.splash) {
          const f = 1 - d / pr.splash;
          this.takeDamage(other, pr.splashDmg * f, this.player(pr.owner), false);
          if (pr.slow) other.slowT = Math.max(other.slowT, pr.slow);
        }
      }
      this.addEffect('explosion', pr.x, pr.y, pr.color, '', { ttl: 0.4, radius: pr.splash });
      this.emitSfx('impacto', 0.8, pr.x, pr.y);
    }
  }

  takeDamage(victim, amount, attacker, environmental = false) {
    if (!victim || victim.dead) return false;
    if (!environmental && victim.invuln > 0) return false;
    let dmg = amount;
    const c = getChar(victim.charId);
    if (c.id === 'clasico') dmg *= 0.9;
    if (c.id === 'tanque') dmg *= 0.82;
    if (victim.shieldT > 0) dmg *= victim.shieldFactor;
    victim.hp -= dmg;
    victim.flash = Math.min(1, victim.flash + 0.6);
    victim.lastDamageBy = attacker ? attacker.id : null;
    victim.lastDamageT = 1.4;
    if (!environmental && attacker && dmg >= 1) {
      const col = attacker.id === 'boss' ? [255, 110, 90] : getChar(attacker.charId).color;
      this.addEffect('damage', victim.x, victim.y, col, String(Math.round(dmg)), { ttl: 0.8 });
    }
    if (attacker && attacker.id !== victim.id) {
      if (getChar(attacker.charId).id === 'vampiro') {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + dmg * 0.15);
      }
    }
    if (victim.hp <= 0) {
      victim.hp = 0;
      this.die(victim, attacker);
    }
    return true;
  }

  die(victim, attacker) {
    victim.dead = true;
    victim.deaths++;
    victim.streak = 0;
    victim.respawnT = RESPAWN_TIME;
    victim.reloading = false;
    victim.boostT = victim.turboT = victim.shieldT = victim.infiniteT = 0;
    victim.invisT = victim.superT = victim.slowT = victim.dashT = victim.damageT = 0;
    if (victim.waveEnemy) victim.removeT = 0.35;
    if (attacker && attacker.id !== victim.id) {
      attacker.kills++;
      attacker.streak++;
      attacker.bestStreak = Math.max(attacker.bestStreak, attacker.streak);
      this.killfeed.push({
        text: `${attacker.name} eliminó a ${victim.name}`,
        color: getChar(attacker.charId).color, ttl: 4,
      });
    } else {
      this.killfeed.push({ text: `${victim.name} cayó`, color: getChar(victim.charId).color, ttl: 3 });
    }
    this.emitSfx('muerte', 0.8, victim.x, victim.y);
    for (let i = 0; i < 14; i++) {
      this.addEffect('spark', victim.x, victim.y, getChar(victim.charId).color, '', {
        ttl: 0.5, vx: this.rng.range(-3, 3), vy: this.rng.range(-3, 3), vz: this.rng.range(0.4, 2),
      });
    }
    if (this.bossMode) this.checkBossDefeat();
  }

  respawn(p) {
    const enemies = this.players.filter(o => o.team !== p.team && !o.dead);
    const ep = enemies.length ? [enemies[0].x, enemies[0].y] : null;
    const [x, y] = this.map.spawnFor(ep);
    p.x = x; p.y = y;
    p.ang = Math.atan2(ARENA_UNITS / 2 - y, ARENA_UNITS / 2 - x);
    p.hp = p.maxHp;
    p.ammo = weaponStats(getChar(p.charId), p.weaponId).mag;
    p.reloading = false; p.reloadT = 0; p.cd = 0.25;
    p.dead = false; p.invuln = 1.6;
    p.boostT = p.turboT = p.shieldT = p.infiniteT = p.invisT = p.superT = p.slowT = 0;
    p.dashT = p.damageT = p.focusT = 0;
    p.flash = 0; p.recoil = 0;
    this.addEffect('spawn', x, y, getChar(p.charId).color);
  }

  updatePickups(dt) {
    for (const pk of this.pickups) {
      if (!pk.active) {
        pk.timer -= dt;
        if (pk.timer <= 0) { pk.active = true; pk.phase = 0; }
        continue;
      }
      for (const p of this.players) {
        if (p.dead) continue;
        if (dist2(p.x, p.y, pk.x, pk.y) < 1.1 * 1.1) {
          this.applyPickup(pk, p);
          break;
        }
      }
    }
  }

  applyPickup(pk, p) {
    pk.active = false;
    pk.timer = PICKUPS[pk.kind]?.respawn ?? 15;
    const color = PICKUPS[pk.kind]?.color || [255, 255, 255];
    switch (pk.kind) {
      case 'vida': p.hp = Math.min(p.maxHp, p.hp + 45); this.toast('+45 VIDA', color, p.id); this.emitSfx('recoger', 0.7, pk.x, pk.y); break;
      case 'rayo': p.boostT = 9; this.toast('DAÑO x2', color, p.id); this.emitSfx('escudo', 0.7, pk.x, pk.y); break;
      case 'turbo': p.turboT = 9; this.toast('TURBO', color, p.id); this.emitSfx('turbo', 0.7, pk.x, pk.y); break;
      case 'escudo': p.shieldT = 5; p.shieldFactor = 0.5; this.toast('ESCUDO 5s', color, p.id); this.emitSfx('escudo', 0.7, pk.x, pk.y); break;
      case 'municion': p.infiniteT = 8; this.toast('MUNICIÓN INFINITA', color, p.id); this.emitSfx('recarga', 0.8, pk.x, pk.y); break;
      case 'super': p.superT = 8; this.toast('SÚPER VELOCIDAD', color, p.id); this.emitSfx('turbo', 0.8, pk.x, pk.y); break;
      case 'invis': p.invisT = 7; this.toast('INVISIBILIDAD', color, p.id); this.emitSfx('escudo', 0.7, pk.x, pk.y); break;
      case 'full': p.hp = p.maxHp; this.toast('VIDA COMPLETA', color, p.id); this.emitSfx('recoger', 0.9, pk.x, pk.y); break;
    }
    this.addEffect('spark', pk.x, pk.y, color);
  }

  useAbility(p) {
    const c = getChar(p.charId);
    const a = c.ability;
    if (!a) return;
    p.abilityCd = a.cooldown;
    p.abilityT = a.duration || 0.2;
    this.emitSfx('escudo', 0.8, p.x, p.y);
    switch (a.id) {
      case 'focus': p.focusT = a.duration; this.toast('FOCO', c.color, p.id); break;
      case 'fortress':
      case 'bulwark': p.shieldT = a.duration; p.shieldFactor = a.id === 'bulwark' ? 0.4 : 0.45; this.toast(a.name, c.color, p.id); break;
      case 'dash':
      case 'shadowdash': p.dashT = a.duration; this.toast(a.name, c.color, p.id); break;
      case 'fury': p.damageT = a.duration; this.toast('FURIA', c.color, p.id); break;
      case 'invisibility': p.invisT = a.duration; this.toast('INVISIBILIDAD', c.color, p.id); break;
      case 'chain': this.chainLightning(p); break;
    }
  }

  chainLightning(p) {
    const targets = this.enemiesOf(p)
      .filter(o => dist(o.x, o.y, p.x, p.y) <= 14 && losClear(this.map, p.x, p.y, o.x, o.y))
      .sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))
      .slice(0, 3);
    let from = [p.x, p.y];
    for (const t of targets) {
      this.takeDamage(t, 38, p, false);
      this.addEffect('beam', from[0], from[1], [120, 220, 255], '', {
        ttl: 0.18, x2: t.x, y2: t.y,
      });
      from = [t.x, t.y];
    }
    if (targets.length === 0) {
      this.addEffect('beam', p.x, p.y, [120, 220, 255], '', {
        ttl: 0.18, x2: p.x + Math.cos(p.ang) * 8, y2: p.y + Math.sin(p.ang) * 8,
      });
    }
  }

  spawnBoss() {
    const [x, y] = [ARENA_UNITS / 2, ARENA_UNITS / 2];
    this.boss = {
      x, y, hp: 1800, maxHp: 1800, radius: 2.4, team: 1,
      phase: 1, attackT: 2.5, chargeT: 0, chargeAng: 0,
      alive: true, flash: 0, name: 'MINION GIGANTE',
    };
    this.addEffect('spawn', x, y, [255, 90, 90]);
  }

  updateBoss(dt) {
    const b = this.boss;
    if (!b || !b.alive) return;
    b.flash = Math.max(0, b.flash - dt * 3);
    const humans = this.players.filter(p => p.team === 0 && !p.dead);
    if (!humans.length) return;
    const target = humans.reduce((a, p) => dist2(p.x, p.y, b.x, b.y) < dist2(a.x, a.y, b.x, b.y) ? p : a, humans[0]);
    const frac = b.hp / b.maxHp;
    b.phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;

    if (b.chargeT > 0) {
      b.chargeT -= dt;
      const sp = 18 * (b.phase === 3 ? 1.3 : 1);
      const [nx, ny] = this.map.move(b.x, b.y, Math.cos(b.chargeAng) * sp * dt, Math.sin(b.chargeAng) * sp * dt, b.radius);
      b.x = nx; b.y = ny;
      for (const p of humans) {
        if (dist2(p.x, p.y, b.x, b.y) < (b.radius + 0.6) ** 2) this.takeDamage(p, 25 * dt * 3, null, true);
      }
      return;
    }

    const ang = Math.atan2(target.y - b.y, target.x - b.x);
    b.attackT -= dt;
    if (b.attackT <= 0) {
      const phase = b.phase;
      b.attackT = phase === 1 ? 2.4 : phase === 2 ? 1.8 : 1.25;
      const pattern = this.rng.int(0, phase === 1 ? 1 : 2);
      if (pattern === 0) {
        const n = phase === 3 ? 16 : 12;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + this.rng.range(-0.08, 0.08);
          this.bossProjectile(b.x, b.y, a, 14, [255, 90, 90]);
        }
        this.emitSfx('disparo', 0.9, b.x, b.y);
      } else if (pattern === 1) {
        for (let i = -1; i <= 1; i++) this.bossProjectile(b.x, b.y, ang + i * 0.16, 16, [255, 150, 70]);
        this.emitSfx('disparo', 0.9, b.x, b.y);
      } else {
        b.chargeT = 1.1;
        b.chargeAng = ang;
        this.emitSfx('turbo', 0.9, b.x, b.y);
      }
    }
    // movimiento lento hacia el objetivo
    const sp = (b.phase === 3 ? 5.2 : 3.6);
    const [nx, ny] = this.map.move(b.x, b.y, Math.cos(ang) * sp * dt, Math.sin(ang) * sp * dt, b.radius);
    b.x = nx; b.y = ny;
  }

  bossProjectile(x, y, ang, dmg, color) {
    const sp = 24;
    this.projectiles.push({
      id: `r${++_prid}`, x, y,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      owner: 'boss', team: 1, dmg, color,
      life: 4, maxLife: 4, alive: true, splash: 0, splashDmg: 0,
      bounces: 0, slow: 0, trail: [], kind: 'boss',
    });
  }

  damageBoss(dmg) {
    const b = this.boss;
    if (!b || !b.alive) return;
    b.hp -= dmg;
    b.flash = 1;
    if (b.hp <= 0) {
      b.hp = 0;
      b.alive = false;
      this.emitSfx('muerte', 1, b.x, b.y);
      for (let i = 0; i < 40; i++) {
        this.addEffect('spark', b.x, b.y, [255, 140, 60], '', {
          ttl: 1.2, vx: this.rng.range(-6, 6), vy: this.rng.range(-6, 6), vz: this.rng.range(0.4, 3),
        });
      }
      this.finish(true);
    }
  }

  checkBossDefeat() {
    if (!this.boss || this.boss.alive) return;
    const alive = this.players.filter(p => p.team === 0 && !p.dead);
    if (alive.length === 0) this.finish(false);
  }

  updateSurvival(dt) {
    const aliveEnemies = this.players.filter(p => p.waveEnemy && !p.dead);
    if (this.wave === 0) {
      this.wave = 1;
      this.spawnWave();
      return;
    }
    if (aliveEnemies.length === 0) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        if (this.wave >= this.waveTotal) { this.finish(true); return; }
        this.wave++;
        this.spawnWave();
        this.waveTimer = 4;
      }
    }
    if (this.players.filter(p => p.team === 0 && !p.dead).length === 0) this.finish(false);
  }

  spawnWave() {
    const count = Math.min(2 + this.wave, 6);
    const chars = ['ojo', 'clasico', 'saltarin', 'vampiro', 'ninja', 'electrico', 'fantasma'];
    for (let i = 0; i < count; i++) {
      const spawn = this.map.spawns[(i + this.wave) % this.map.spawns.length];
      const charId = chars[(i + this.wave) % chars.length];
      const enemy = this.addPlayer({
        name: `MINION ${this.wave}-${i + 1}`, charId, weaponId: i % 3 === 0 ? 'escopeta' : 'pistola',
        team: 1, bot: true, difficulty: Math.min(2, 1 + Math.floor(this.wave / 4)),
        waveEnemy: true, x: spawn[0] + this.rng.range(-2, 2), y: spawn[1] + this.rng.range(-2, 2),
      });
      enemy.maxHp *= 0.8 + this.wave * 0.08;
      enemy.hp = enemy.maxHp;
      enemy.ammo = weaponStats(getChar(charId), enemy.weaponId).mag;
    }
    this.toast(`OLEADA ${this.wave} / ${this.waveTotal}`, [255, 140, 60], null);
    this.emitSfx('cuenta', 0.9);
  }

  finish(teamWin = null) {
    if (this.finished) return;
    this.finished = true;
    this.state = 'finished';
    if (this.bossMode) {
      this.winnerTeam = teamWin === true ? 0 : 1;
      this.winner = null;
      this.emitSfx(teamWin === true ? 'victoria' : 'derrota', 0.9);
      return;
    }
    if (this.survival) {
      this.winnerTeam = teamWin === true ? 0 : 1;
      this.winner = null;
      this.emitSfx(teamWin === true ? 'victoria' : 'derrota', 0.9);
      return;
    }
    const sorted = [...this.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    let best = sorted[0];
    if (this.series) {
      const w0 = this.series.wins[0], w1 = this.series.wins[1];
      if (w0 !== w1) {
        const team = w0 > w1 ? 0 : 1;
        const candidates = this.players.filter(p => (p.team === 1 ? 1 : 0) === team);
        best = candidates.sort((a, b) => b.kills - a.kills)[0] || best;
        this.winner = best;
        this.winnerTeam = team;
        this.emitSfx('victoria', 0.9);
        return;
      }
    }
    const tie = sorted.filter(p => p.kills === best.kills);
    this.winner = tie.length === 1 ? best : null;
    this.emitSfx(this.winner ? 'victoria' : 'derrota', 0.9);
  }

  results() {
    return {
      winner: this.winner ? this.winner.id : null,
      winnerTeam: this.winnerTeam,
      players: this.players.filter(p => !p.waveEnemy).map(p => ({
        id: p.id, name: p.name, charId: p.charId, weaponId: p.weaponId, team: p.team,
        kills: p.kills, deaths: p.deaths, shots: p.shots, hits: p.hits,
        bestStreak: p.bestStreak, playTime: p.playTime || 0,
        accuracy: p.shots ? p.hits / p.shots : 0,
      })),
      timeLeft: this.timeLeft,
      wave: this.wave,
      bossHp: this.boss ? this.boss.hp : null,
      series: this.series ? { bestOf: this.series.bestOf, wins: this.series.wins.slice(), round: this.series.round, winsNeeded: this.series.winsNeeded } : null,
    };
  }

  snapshot(forPlayer = null) {
    const hideInvis = (p) => p.invisT > 0 && p.id !== forPlayer;
    return {
      seq: this._seq,
      t: this.t,
      state: this.state,
      countdown: this.countdown,
      timeLeft: this.timeLeft,
      mode: this.mode,
      theme: this.themeId,
      mapSeed: this.mapSeed,
      targetKills: this.targetKills,
      players: this.players.map(p => ({
        id: p.id, name: p.name, charId: p.charId, weaponId: p.weaponId,
        team: p.team, x: p.x, y: p.y, ang: p.ang, pitch: p.pitch,
        hp: p.hp, maxHp: p.maxHp, ammo: p.ammo, mag: weaponStats(getChar(p.charId), p.weaponId).mag,
        reloading: p.reloading, reloadT: p.reloadT,
        kills: p.kills, deaths: p.deaths, dead: p.dead, respawnT: p.respawnT,
        streak: p.streak, bestStreak: p.bestStreak,
        flash: p.flash || 0, hitmarker: p.hitmarker || 0,
        moving: !!p.moving, sprinting: !!p.sprinting, bob: p.bob || 0,
        recoil: p.recoil || 0, muzzle: p.muzzle || 0,
        flags: {
          boost: p.boostT > 0, turbo: p.turboT > 0, shield: p.shieldT > 0,
          infinite: p.infiniteT > 0, invis: p.invisT > 0, slow: p.slowT > 0,
          super: p.superT > 0, dash: p.dashT > 0, damage: p.damageT > 0,
          focus: p.focusT > 0, abilityReady: p.abilityCd <= 0,
          abilityCd: p.abilityCd,
        },
        invisible: hideInvis(p),
        bot: p.bot, waveEnemy: p.waveEnemy,
        customization: p.customization,
      })),
      projectiles: this.projectiles.map(pr => ({
        id: pr.id, x: pr.x, y: pr.y, vx: pr.vx, vy: pr.vy,
        color: pr.color, owner: pr.owner, team: pr.team, kind: pr.kind,
      })),
      pickups: this.pickups.map(pk => ({
        id: pk.id, x: pk.x, y: pk.y, kind: pk.kind, active: pk.active, phase: pk.phase, temp: pk.temp,
      })),
      effects: this.effects.slice(-80).map(e => ({
        id: e.id, kind: e.kind, x: e.x, y: e.y, color: e.color, text: e.text,
        t: e.t, ttl: e.ttl, x2: e.x2, y2: e.y2, radius: e.radius,
      })),
      killfeed: this.killfeed.map(k => ({ text: k.text, color: k.color, ttl: k.ttl })),
      toasts: this.toasts.map(t => ({ text: t.text, color: t.color, playerId: t.playerId, ttl: t.ttl })),
      sfx: this.sfx.slice(-20),
      event: this.activeEvent ? { id: this.activeEvent.id, name: this.activeEvent.name, ttl: this.activeEvent.ttl, max: this.activeEvent.max, color: this.activeEvent.color } : null,
      boss: this.boss ? {
        x: this.boss.x, y: this.boss.y, hp: this.boss.hp, maxHp: this.boss.maxHp,
        phase: this.boss.phase, alive: this.boss.alive, radius: this.boss.radius,
        flash: this.boss.flash, name: this.boss.name,
      } : null,
      wave: this.wave, waveTotal: this.waveTotal,
      series: this.series ? {
        bestOf: this.series.bestOf, wins: this.series.wins.slice(),
        round: this.series.round, roundTarget: this.series.roundTarget,
        winsNeeded: this.series.winsNeeded, lastWinner: this.series.lastWinner,
      } : null,
      results: this.finished ? this.results() : null,
    };
  }
}
