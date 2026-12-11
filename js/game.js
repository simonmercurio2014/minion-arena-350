// Controlador de partida: local (con bots y pantalla dividida) y online autoritativo.
import {
  GRID, TILE, ARENA_UNITS, MODES, TARGET_KILLS, MATCH_TIME, RESPAWN_TIME, PLAYER_RADIUS,
} from '../shared/constants.js';
import { Sim, emptyInput, sanitizeInput } from '../shared/sim.js';
import { getChar } from '../shared/characters.js';
import { getWeapon, weaponStats } from '../shared/weapons.js';
import { GameMap } from '../shared/mapgen.js';
import { clamp, wrapAngle, normalize, dist } from '../shared/math.js';
import { Renderer } from './renderer.js';
import { HUD } from './hud.js';
import { Assets } from './assets.js';

const BOT_NAMES = ['BIT', 'CHISPA', 'MOTOR', 'TUERCA', 'CABLE', 'PIXEL', 'BOMBILLA', 'ENGRANAJE'];
const BOT_CHARS = ['ojo', 'clasico', 'saltarin', 'vampiro', 'ninja', 'tanque', 'electrico', 'fantasma'];
const BOT_WEAPONS = ['pistola', 'escopeta', 'ametralladora', 'plasma', 'congelador', 'rebote'];

export class Game {
  constructor(app) {
    this.app = app;
    this.settings = app.settings;
    this.stats = app.stats;
    this.input = app.input;
    this.audio = app.audio;
    this.net = app.net;
    this.shell = document.getElementById('game-shell');
    this.canvas = document.getElementById('game-canvas');
    this.overlay = document.getElementById('game-overlay');
    this.hint = document.getElementById('game-hint');
    this.hudCanvas = document.createElement('canvas');
    this.hudCanvas.id = 'hud-canvas';
    this.hudCanvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;';
    this.shell.appendChild(this.hudCanvas);
    this.renderer = new Renderer(this.canvas, this.settings);
    this.hud = new HUD(this.hudCanvas, this.settings);
    this.active = false;
    this.online = false;
    this.paused = false;
    this.finished = false;
    this.sim = null;
    this.map = null;
    this.cfg = null;
    this.viewports = [];
    this.lastTime = 0;
    this.acc = 0;
    this.fps = 60;
    this.fpsAcc = 0;
    this.fpsFrames = 0;
    this.lastSfxSeq = 0;
    this.lastCountdown = -1;
    this.overlayMode = null;
    this.pred = null;
    this.myId = null;
    this.netWorld = null;
    this.ping = 0;
    this.raf = null;
    this.statsRecorded = false;
    this.matchStartedAt = 0;
    this.inputEnabled = false;
    this._resizeBound = () => this.resize();
    this._onKey = (code, e) => this.handleKey(code, e);
    this.net.on('snapshot', () => { /* el render usa getWorld */ });
    this.net.on('finished', msg => this.handleOnlineFinish(msg));
    this.net.on('start', msg => this.startOnline(msg));
    this.net.on('status', s => { this.ping = s.ping || this.ping; });
    this.net.on('ping', p => { this.ping = p; });
    this.net.on('kicked', msg => {
      if (!this.active) return;
      this.showMessage('DESCONECTADO', msg.message || 'La partida se ha cerrado.', [
        ['VOLVER AL MENÚ', () => this.quitToMenu()],
      ]);
    });
  }

  // ------------------------------------------------------------ inicio local
  startLocal(config) {
    this.cleanup();
    this.online = false;
    this.cfg = {
      mode: config.mode || 'duel',
      theme: config.theme || 'neon',
      seed: config.seed ?? ((Math.random() * 1e9) >>> 0),
      targetKills: config.targetKills ?? TARGET_KILLS,
      matchTime: config.matchTime ?? MATCH_TIME,
      autoEvent: config.autoEvent !== false,
      waveTotal: config.waveTotal ?? 8,
      difficulty: config.difficulty ?? this.settings.get('game.difficulty', 1),
      series: config.series || null,
      modeName: config.modeName || MODES[config.mode]?.name || config.mode,
      players: config.players || [],
      tournament: config.tournament || null,
      onFinish: config.onFinish || null,
      finishLabel: config.finishLabel || null,
      stats: config.stats !== false,
    };
    const specs = this.buildLocalPlayers(this.cfg);
    this.sim = new Sim({
      mode: this.cfg.mode,
      theme: this.cfg.theme,
      seed: this.cfg.seed,
      targetKills: this.cfg.targetKills,
      matchTime: this.cfg.matchTime,
      autoEvent: this.cfg.autoEvent,
      waveTotal: this.cfg.waveTotal,
      series: this.cfg.series,
      players: specs,
    });
    this.sim.countdown = config.countdown ?? 3;
    this.sim.state = this.sim.countdown > 0 ? 'countdown' : 'playing';
    this.map = this.sim.map;
    this.myId = this.sim.players[0].id;
    this.humans = this.sim.players.filter(p => !p.bot).slice(0, 2);
    for (const h of this.humans) h.human = true;
    // inicializar ángulos de ratón/mando
    this.humans.forEach((h, i) => {
      this.input.setAim(i, h.ang);
      this.input.pitch[h === this.humans[0] ? 'p1' : 'p2'] = 0;
    });
    this.beginMatch(false);
  }

  buildLocalPlayers(cfg) {
    const mode = cfg.mode;
    const humans = cfg.players && cfg.players.length ? cfg.players : [{ name: this.stats.profile.name, charId: this.stats.profile.charId, weaponId: this.stats.profile.weaponId, human: true }];
    const specs = [];
    const used = new Set();
    const teamMode = !!MODES[mode]?.teams;
    humans.forEach((h, i) => {
      // El torneo local pasa el rival como entrada de jugador con bot:true.
      // Hay que respetarlo o el rival se queda quieto y aparece pantalla dividida.
      const isBot = !!h.bot;
      specs.push({
        name: h.name || `JUGADOR ${i + 1}`,
        charId: h.charId || 'ojo',
        weaponId: h.weaponId || 'pistola',
        customization: h.customization || (i === 0 ? this.stats.customization : {}),
        team: teamMode ? 0 : i,
        bot: isBot,
        human: !isBot,
        difficulty: cfg.difficulty,
      });
      used.add(h.charId || 'ojo');
    });

    if (mode === 'duel') {
      const bots = Math.max(0, 2 - humans.length);
      for (let i = 0; i < bots; i++) {
        specs.push(this.botSpec(specs.length, teamMode ? 1 : 1, cfg.difficulty));
      }
    } else if (mode === 'ffa') {
      const bots = Math.max(0, 4 - humans.length);
      for (let i = 0; i < bots; i++) specs.push(this.botSpec(specs.length, specs.length, cfg.difficulty));
    } else if (mode === 'survival') {
      if (humans.length < 2) specs.push(this.botSpec(specs.length, 0, Math.max(1, cfg.difficulty)));
    } else if (mode === 'boss') {
      if (humans.length < 2) specs.push(this.botSpec(specs.length, 0, Math.max(1, cfg.difficulty)));
    } else if (mode === 'tournament') {
      const bots = Math.max(0, 2 - humans.length);
      for (let i = 0; i < bots; i++) specs.push(this.botSpec(specs.length, 1, cfg.difficulty));
    }
    return specs;
  }

  botSpec(i, team, difficulty) {
    const name = BOT_NAMES[i % BOT_NAMES.length];
    const charId = BOT_CHARS[(i + 2) % BOT_CHARS.length];
    const weaponId = BOT_WEAPONS[(i + 1) % BOT_WEAPONS.length];
    return { name, charId, weaponId, team, bot: true, difficulty };
  }

  // ------------------------------------------------------------ inicio online
  startOnline(startMsg) {
    this.cleanup();
    this.online = true;
    const cfg = startMsg.config || {};
    this.cfg = {
      mode: cfg.mode || 'duel',
      theme: cfg.theme || 'neon',
      seed: cfg.seed ?? 350,
      targetKills: cfg.targetKills ?? TARGET_KILLS,
      matchTime: cfg.matchTime ?? MATCH_TIME,
      autoEvent: cfg.autoEvent !== false,
      waveTotal: cfg.waveTotal ?? 8,
      modeName: cfg.modeName || MODES[cfg.mode]?.name || cfg.mode,
      players: cfg.players || [],
      online: true,
    };
    this.myId = startMsg.you || this.net.id;
    this.map = new GameMap(this.cfg.theme, this.cfg.seed);
    this.netWorld = null;
    this.pred = null;
    this.matchStartedAt = performance.now();
    this.beginMatch(true);
    const me = (cfg.players || []).find(p => p.id === this.myId) || cfg.players?.[0];
    if (me) {
      this.input.setAim(0, me.ang || 0);
      this.input.pitch.p1 = 0;
    }
  }

  handleNetStart(msg) {
    if (!this.online) this.startOnline(msg);
  }

  beginMatch(online) {
    this.shell.classList.remove('hidden');
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.overlayMode = null;
    this.finished = false;
    this.paused = false;
    this.active = true;
    this.statsRecorded = false;
    this.inputEnabled = true;
    this.acc = 0;
    this.lastTime = performance.now();
    this.lastSfxSeq = 0;
    this.lastCountdown = -1;
    this.matchStartedAt = performance.now();
    this.fps = 60;
    this.resize();
    window.addEventListener('resize', this._resizeBound);
    document.getElementById('menu-shell')?.classList.add('hidden');
    this.input.enabled = true;
    this.input.onPause = () => this.togglePause();
    this.input.onPointerUnlock = () => {
      if (this.active && !this.paused && !this.finished) this.pause();
    };
    this.input.onActionKey = this._onKey;
    this.input.attach(this.canvas);
    this.audio.ensure();
    this.audio.startMusic();
    this.audio.play('cuenta', 0.8);
    const names = this.sim ? this.sim.players.filter(p => !p.bot).map(p => p.name) : (this.cfg.players || []).map(p => p.name);
    this.showHint(`WASD mover · RATÓN apuntar · CLIC disparar · R recargar · F habilidad · ESC pausa${names.length > 1 ? ' · P2: FLECHAS + , .' : ''}`);
    this.input.requestLock();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(t => this.loop(t));
  }

  showHint(text, ms = 5200) {
    this.hint.textContent = text;
    this.hint.classList.remove('hidden');
    clearTimeout(this._hintT);
    this._hintT = setTimeout(() => this.hint.classList.add('hidden'), ms);
  }

  // Captura la vista 3D y el HUD en un PNG descargable (F12 o botón de pausa).
  screenshot() {
    try {
      const view = this.renderer?.canvas;
      const hud = this.hudCanvas;
      if (!view || !view.width) return false;
      const w = Math.max(2, hud?.width || view.width);
      const h = Math.max(2, hud?.height || view.height);
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#05040d';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(view, 0, 0, w, h);
      if (hud && hud.width > 1 && hud.height > 1) ctx.drawImage(hud, 0, 0, w, h);
      out.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const d = new Date();
        const pad = n => String(n).padStart(2, '0');
        a.href = url;
        a.download = `minionarena_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }, 'image/png');
      return true;
    } catch (e) {
      return false;
    }
  }

  resize() {
    if (!this.active) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.resize(w, h);
    this.hud.resize(w, h);
    this.computeViewports(w, h);
  }

  computeViewports(w, h) {
    const count = this.localViewCount();
    this.viewports = [];
    if (count >= 2) {
      const half = Math.floor(w / 2);
      for (let i = 0; i < 2; i++) {
        this.viewports.push({
          css: { x: i * half, y: 0, w: i === 0 ? half : w - half, h },
          internal: {
            x: Math.round(i * half * this.renderer.scale), y: 0,
            w: Math.round((i === 0 ? half : w - half) * this.renderer.scale), h: this.renderer.height,
          },
        });
      }
    } else {
      this.viewports.push({
        css: { x: 0, y: 0, w, h },
        internal: { x: 0, y: 0, w: this.renderer.width, h: this.renderer.height },
      });
    }
  }

  localViewCount() {
    if (this.online) return 1;
    return Math.min(2, (this.sim?.players || []).filter(p => !p.bot && !p.waveEnemy).length || 1);
  }

  // ------------------------------------------------------------ bucle
  loop(t) {
    if (!this.active) return;
    this.raf = requestAnimationFrame(tt => this.loop(tt));
    let dt = (t - this.lastTime) / 1000;
    this.lastTime = t;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.1);
    this.fpsAcc += dt; this.fpsFrames++;
    if (this.fpsAcc >= 0.4) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0; this.fpsFrames = 0;
    }

    if (!this.paused && !this.finished) {
      if (this.online) this.updateOnline(dt);
      else this.updateLocal(dt);
    }
    const limit = this.settings.get('graphics.fpsLimit', 0);
    if (limit > 0 && t - (this.lastRender || 0) < 1000 / limit - 1.5) {
      this.input.resetFrame();
      return;
    }
    this.lastRender = t;
    this.render();
    this.input.resetFrame();
  }

  updateLocal(dt) {
    const sim = this.sim;
    if (!sim) return;
    // entrada de humanos
    const humans = sim.players.filter(p => !p.bot && !p.waveEnemy);
    humans.forEach((p, i) => {
      if (p.dead) { p.input = emptyInput(); return; }
      const inp = this.input.getInput(i, { mouse: i === 0 });
      p.input = sanitizeInput(inp);
      if (inp.ang != null) p.ang = inp.ang;
      if (inp.pitch != null) p.pitch = inp.pitch;
      if (i === 0 && !this.input.pointerLocked && !inp.mouseLook) {
        // sin bloqueo de ratón el jugador sigue pudiendo girar con teclado
      }
    });
    this.acc += dt;
    let steps = 0;
    const step = 1 / 60;
    while (this.acc >= step && steps < 5) {
      sim.step(step);
      this.acc -= step;
      steps++;
    }
    if (steps === 5) this.acc = 0;
    this.processSfx(sim.sfx, this.sim.players[0]);
    this.handleCountdown(sim);
    if (sim.finished && !this.finished) this.finishLocal();
  }

  updateOnline(dt) {
    const world = this.net.getWorld();
    if (!world) return;
    this.netWorld = world;
    const me = world.players.find(p => p.id === this.myId);
    if (me) {
      const inp = this.input.getInput(0, { mouse: true });
      if (this.inputEnabled && !me.dead) {
        this.net.sendInput(inp);
        this.updatePrediction(dt, me, inp, world);
      } else {
        this.net.sendInput(emptyInput());
      }
    }
    this.processSfx(world.sfx || [], me);
    this.handleCountdown(world);
    if (world.state === 'finished' && !this.finished) {
      // el mensaje 'finished' llega aparte; usamos el snapshot como respaldo
      this.finishOnline(world.results);
    }
  }

  updatePrediction(dt, me, inp, world) {
    if (!this.pred) {
      this.pred = { x: me.x, y: me.y, ang: me.ang, pitch: me.pitch || 0 };
      this.input.setAim(0, me.ang);
    }
    const p = this.pred;
    if (inp.ang != null) p.ang = inp.ang;
    else {
      const turn = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      p.ang = wrapAngle(p.ang + turn * 2.75 * dt);
    }
    if (inp.pitch != null) p.pitch = inp.pitch;
    const c = getChar(me.charId);
    let fwd = (inp.fwd ? 1 : 0) - (inp.back ? 1 : 0);
    let strafe = (inp.strafeR ? 1 : 0) - (inp.strafeL ? 1 : 0);
    if (fwd || strafe) {
      const [mx, my] = normalize(
        Math.cos(p.ang) * fwd - Math.sin(p.ang) * strafe,
        Math.sin(p.ang) * fwd + Math.cos(p.ang) * strafe,
      );
      let sp = c.speed;
      const f = me.flags || {};
      if (f.turbo) sp *= 1.32;
      if (f.super) sp *= 1.6;
      if (inp.sprint) sp *= 1.24;
      if (f.slow) sp *= 0.55;
      if (f.dash) sp *= 3.1;
      const [nx, ny] = this.map.move(p.x, p.y, mx * sp * dt, my * sp * dt, PLAYER_RADIUS);
      p.x = nx; p.y = ny;
    }
    const d = dist(p.x, p.y, me.x, me.y);
    if (d > 2.2) { p.x = me.x; p.y = me.y; }
    else { p.x += (me.x - p.x) * Math.min(1, dt * 5); p.y += (me.y - p.y) * Math.min(1, dt * 5); }
  }

  handleCountdown(world) {
    const c = Math.ceil(world.countdown || 0);
    if (c > 0 && c !== this.lastCountdown) {
      this.lastCountdown = c;
      if (c <= 3) this.audio.play('cuenta', 0.6);
    }
  }

  processSfx(list, listener) {
    if (!list) return;
    for (const s of list) {
      if (!s || s.seq <= this.lastSfxSeq) continue;
      this.lastSfxSeq = s.seq;
      if (s.x != null && listener) this.audio.playSpatial(s.name, s.x, s.y, listener, s.volume ?? 1);
      else this.audio.play(s.name, s.volume ?? 1);
      if (s.name === 'impacto' && listener && s.x != null) {
        const d = dist(s.x, s.y, listener.x, listener.y);
        if (d < 8) this.shake(0.25);
      }
    }
  }

  shake(amount) {
    this._shake = Math.min(1.2, (this._shake || 0) + amount);
  }

  render() {
    if (!this.renderer || !this.viewports.length) return;
    const world = this.online ? this.netWorld : this.sim;
    if (!world) return;
    const theme = this.online ? this.cfg.theme : this.sim.themeId;
    this.renderer.setTheme(theme);
    const dark = !!(world.event && (world.event.id === 'oscura' || world.event.id === 'caos'));
    const maxDist = this.settings.get('graphics.maxDist', 30) * (dark ? 0.65 : 1);
    const sim = this.sim;
    const humans = this.online ? [] : (sim?.players || []).filter(p => !p.bot && !p.waveEnemy);
    const views = this.online ? 1 : Math.max(1, this.localViewCount());

    for (let i = 0; i < views; i++) {
      const vp = this.viewports[i];
      if (!vp) continue;
      let cam;
      let player;
      if (this.online) {
        const me = world.players.find(p => p.id === this.myId) || world.players[0];
        player = me;
        cam = this.pred ? { x: this.pred.x, y: this.pred.y, ang: this.pred.ang, pitch: this.pred.pitch, playerId: me?.id } : { x: me?.x || 0, y: me?.y || 0, ang: me?.ang || 0, pitch: 0, playerId: me?.id };
      } else {
        player = humans[i] || world.players[0];
        cam = { x: player.x, y: player.y, ang: player.ang, pitch: player.pitch || 0, playerId: player.id };
      }
      const shake = this._shake || 0;
      if (shake > 0) {
        cam.pitch += Math.sin(performance.now() * 0.06) * 0.014 * shake;
        cam.ang += Math.sin(performance.now() * 0.043) * 0.006 * shake;
      }
      if (!this.online && player.moving && this.settings.get('camera.bob', true)) {
        cam.pitch += Math.sin(player.bob || 0) * 0.007;
      }
      this.renderer.renderWorld(vp.internal, cam, world, { dark, maxDist });
    }
    if (this._shake) this._shake = Math.max(0, this._shake - 0.06);

    // HUD
    for (let i = 0; i < views; i++) {
      const vp = this.viewports[i];
      if (!vp) continue;
      let player;
      if (this.online) {
        player = world.players.find(p => p.id === this.myId) || world.players[0];
        if (player && this.pred) player = { ...player, x: this.pred.x, y: this.pred.y, ang: this.pred.ang };
      } else {
        player = humans[i] || world.players[0];
      }
      const extras = {
        map: this.map,
        fps: this.fps,
        ping: this.ping,
        online: this.online,
        netState: this.net.state === 'online' ? 'ONLINE' : this.net.state.toUpperCase(),
        showScores: this.input.keyDown('Tab'),
        modeName: this.cfg?.modeName,
        mode: this.cfg?.mode,
        paused: this.paused,
        clear: i === 0,
      };
      this.hud.draw(vp.css, player, world, extras);
    }
    // Separador central de la pantalla dividida.
    if (views >= 2) {
      const ctx = this.hud.ctx;
      ctx.setTransform(this.hud.dpr, 0, 0, this.hud.dpr, 0, 0);
      const x = Math.round(this.hud.w / 2);
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(x - 2, 0, 4, this.hud.h);
      ctx.fillStyle = 'rgba(56,226,194,.35)';
      ctx.fillRect(x - 0.5, 0, 1, this.hud.h);
    }
  }

  // ------------------------------------------------------------ pausa / fin
  togglePause() {
    if (!this.active) return;
    if (this.finished) return;
    if (this.paused) this.resume();
    else this.pause();
  }

  pause() {
    if (this.paused || this.finished) return;
    this.paused = true;
    this.inputEnabled = false;
    this.input.releaseLock();
    this.net.sendInput(emptyInput());
    const online = this.online;
    const sens = this.settings.get('camera.sensX', 1);
    const vol = this.settings.get('audio.master', 0.9);
    this.overlay.innerHTML = `
      <div class="overlay-card" style="max-width:560px">
        <h2>PAUSA</h2>
        <p class="sub">${online ? 'La partida online sigue en el servidor. Tu minion queda inmóvil.' : 'La partida está detenida.'}</p>
        <div class="row" style="justify-content:space-between;margin:10px 0">
          <span class="small muted">SENSIBILIDAD DEL RATÓN</span>
          <div class="range-line" style="width:220px"><input id="pause-sens" type="range" min="0.2" max="2.5" step="0.05" value="${sens}"><output id="pause-sens-out">${sens.toFixed(2)}</output></div>
        </div>
        <div class="row" style="justify-content:space-between;margin:10px 0">
          <span class="small muted">VOLUMEN GENERAL</span>
          <div class="range-line" style="width:220px"><input id="pause-vol" type="range" min="0" max="1" step="0.05" value="${vol}"><output id="pause-vol-out">${Math.round(vol * 100)}%</output></div>
        </div>
        <div class="overlay-actions">
          <button class="btn primary" data-act="resume">CONTINUAR</button>
          <button class="btn" data-act="screenshot">CAPTURA (F12)</button>
          ${online ? '' : '<button class="btn" data-act="restart">REINICIAR</button>'}
          <button class="btn danger" data-act="leave">${online ? 'ABANDONAR PARTIDA' : 'SALIR AL MENÚ'}</button>
        </div>
        <p class="tiny muted" style="text-align:center;margin-top:12px">ESC o clic en CONTINUAR para volver al juego</p>
      </div>`;
    this.overlay.classList.remove('hidden');
    this.overlayMode = 'pause';
    this.overlay.querySelector('[data-act=resume]').onclick = () => this.resume();
    const shotBtn = this.overlay.querySelector('[data-act=screenshot]');
    if (shotBtn) shotBtn.onclick = () => {
      if (!this.screenshot()) return;
      const prev = shotBtn.textContent;
      shotBtn.textContent = 'CAPTURA GUARDADA';
      setTimeout(() => { if (shotBtn.isConnected) shotBtn.textContent = prev; }, 1600);
    };
    this.overlay.querySelector('[data-act=restart]')?.addEventListener('click', () => this.restart());
    this.overlay.querySelector('[data-act=leave]').onclick = () => {
      if (online) this.net.leave();
      this.quitToMenu();
    };
    const sensEl = this.overlay.querySelector('#pause-sens');
    sensEl.oninput = () => {
      this.settings.set('camera.sensX', parseFloat(sensEl.value));
      this.overlay.querySelector('#pause-sens-out').textContent = parseFloat(sensEl.value).toFixed(2);
    };
    const volEl = this.overlay.querySelector('#pause-vol');
    volEl.oninput = () => {
      this.settings.set('audio.master', parseFloat(volEl.value));
      this.audio.applyVolumes();
      this.overlay.querySelector('#pause-vol-out').textContent = Math.round(parseFloat(volEl.value) * 100) + '%';
    };
  }

  resume() {
    if (!this.active) return;
    this.paused = false;
    this.inputEnabled = true;
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.overlayMode = null;
    this.lastTime = performance.now();
    this.input.requestLock();
  }

  restart() {
    if (this.online) { this.resume(); return; }
    const cfg = { ...this.cfg };
    cfg.seed = (Math.random() * 1e9) >>> 0;
    cfg.onFinish = this.cfg.onFinish;
    this.startLocal(cfg);
  }

  handleKey(code, event) {
    if (!this.active) return;
    if (code === 'Escape') {
      // onPause ya se encarga; esto cubre overlays
      return;
    }
    if (code === 'F12' && !this.finished) {
      event?.preventDefault();
      if (this.screenshot()) this.showHint('CAPTURA GUARDADA', 1800);
      return;
    }
    if (code === 'KeyP' && !this.finished) this.togglePause();
    if (code === 'Tab') this.input.keys.add('Tab');
  }

  finishLocal() {
    const sim = this.sim;
    const summary = { ...sim.results(), myId: this.myId, mode: this.cfg.mode, theme: this.cfg.theme };
    let won = null;
    if (sim.winnerTeam != null) won = sim.winnerTeam === 0;
    else if (sim.winner) won = sim.winner.id === this.myId;
    summary.won = won;
    this.finished = true;
    this.inputEnabled = false;
    this.input.releaseLock();
    this.audio.stopMusic();
    this.audio.play(won === false ? 'derrota' : 'victoria', 0.9);
    if (this.cfg.stats !== false) {
      this.stats.recordMatch(summary, {
        won, online: false, mode: this.cfg.mode, modeName: this.cfg.modeName,
        theme: this.cfg.theme, tournamentWin: this.cfg.tournament?.isFinal && won,
      });
    }
    if (this.cfg.onFinish) {
      const label = this.cfg.finishLabel || 'CONTINUAR';
      this.showResults(summary, won, [{ label, primary: true, act: () => {
        this.overlay.classList.add('hidden');
        this.cleanup();
        this.cfg.onFinish(summary);
      } }]);
    } else {
      this.showResults(summary, won, [
        { label: 'REVANCHA', primary: true, act: () => this.restart() },
        { label: 'MENÚ', act: () => this.quitToMenu() },
      ]);
    }
  }

  handleOnlineFinish(msg) {
    if (!this.online || this.finished) return;
    this.finishOnline(msg.results, msg);
  }

  finishOnline(results, msg = {}) {
    if (this.finished) return;
    this.finished = true;
    this.inputEnabled = false;
    this.input.releaseLock();
    this.audio.stopMusic();
    const summary = results || this.netWorld?.results || { players: [] };
    summary.myId = this.myId;
    const me = summary.players?.find(p => p.id === this.myId);
    let won = null;
    if (summary.winnerTeam != null) won = summary.winnerTeam === 0;
    else if (summary.winner) won = summary.winner === this.myId;
    this.audio.play(won === false ? 'derrota' : 'victoria', 0.9);
    if (this.cfg?.stats !== false && me) {
      this.stats.recordMatch(summary, {
        won, online: true, mode: this.cfg.mode, modeName: this.cfg.modeName, theme: this.cfg.theme,
        tournamentWin: this.cfg.tournament?.isFinal && won,
      });
    }
    const actions = [
      { label: 'VOLVER A LA SALA', primary: true, act: () => {
        this.overlay.classList.add('hidden');
        this.cleanup();
        this.app.showRoomAfterMatch();
      } },
      { label: 'MENÚ', act: () => { this.net.leave(); this.quitToMenu(); } },
    ];
    if (msg.canRematch) actions.unshift({ label: 'REVANCHA', act: () => {
      this.net.rematch();
      this.overlay.classList.add('hidden');
      this.cleanup();
      this.app.showRoomAfterMatch();
    } });
    this.showResults(summary, won, actions);
  }

  showResults(summary, won, actions) {
    const players = summary.players || [];
    const sorted = [...players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const title = won === true ? 'VICTORIA' : won === false ? 'DERROTA' : 'EMPATE';
    const color = won === true ? 'var(--teal)' : won === false ? 'var(--red)' : 'var(--gold)';
    const rows = sorted.map(p => {
      const acc = p.shots ? Math.round((p.hits / p.shots) * 100) : 0;
      return `<tr class="${p.id === this.myId ? 'me' : ''}"><td>${escapeHtml(p.name)}${p.bot ? ' <span class="tiny muted">BOT</span>' : ''}</td>
        <td>${p.kills}</td><td>${p.deaths}</td><td>${p.bestStreak || 0}</td><td>${acc}%</td></tr>`;
    }).join('');
    const me = players.find(p => p.id === this.myId);
    const acc = me && me.shots ? Math.round((me.hits / me.shots) * 100) : 0;
    this.overlay.innerHTML = `
      <div class="overlay-card">
        <h2 style="color:${color}">${title}</h2>
        <p class="sub">${this.cfg?.modeName || ''} · ${(this.cfg?.theme || '').toUpperCase()}</p>
        <div class="stat-cards" style="grid-template-columns:repeat(4,1fr);margin-bottom:16px">
          <div class="stat-card"><div class="k">BAJAS</div><div class="v">${me?.kills ?? 0}</div></div>
          <div class="stat-card"><div class="k">MUERTES</div><div class="v magenta">${me?.deaths ?? 0}</div></div>
          <div class="stat-card"><div class="k">PRECISIÓN</div><div class="v gold">${acc}%</div></div>
          <div class="stat-card"><div class="k">RACHA</div><div class="v">${me?.bestStreak ?? 0}</div></div>
        </div>
        <table class="result-table">
          <thead><tr><th>JUGADOR</th><th>BAJAS</th><th>MUERTES</th><th>RACHA</th><th>PRECISIÓN</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="overlay-actions">${actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : 'ghost'}" data-act="${i}">${a.label}</button>`).join('')}</div>
      </div>`;
    this.overlay.classList.remove('hidden');
    this.overlayMode = 'results';
    actions.forEach((a, i) => {
      this.overlay.querySelector(`[data-act="${i}"]`).onclick = a.act;
    });
  }

  showMessage(title, text, actions) {
    this.overlay.innerHTML = `
      <div class="overlay-card" style="max-width:480px">
        <h2>${title}</h2>
        <p class="sub">${text}</p>
        <div class="overlay-actions">${actions.map((a, i) => `<button class="btn ${i === 0 ? 'primary' : 'ghost'}" data-act="${i}">${a[0]}</button>`).join('')}</div>
      </div>`;
    this.overlay.classList.remove('hidden');
    this.overlayMode = 'message';
    actions.forEach((a, i) => { this.overlay.querySelector(`[data-act="${i}"]`).onclick = a[1]; });
  }

  quitToMenu() {
    this.cleanup();
    this.shell.classList.add('hidden');
    document.getElementById('menu-shell')?.classList.remove('hidden');
    this.app.showPanel('home');
    this.app.refreshProfile();
    this.audio.startMusic();
  }

  cleanup() {
    this.active = false;
    this.paused = false;
    this.finished = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    window.removeEventListener('resize', this._resizeBound);
    this.input.enabled = false;
    this.input.releaseLock();
    this.input.onPause = null;
    this.input.onPointerUnlock = null;
    this.input.onActionKey = null;
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.hint.classList.add('hidden');
    clearTimeout(this._hintT);
    this.sim = null;
    this.netWorld = null;
    this.pred = null;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
