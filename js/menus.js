// Menús y pantallas del juego. Todo el HTML se genera desde este módulo.
import {
  CHARACTERS, getChar,
} from '../shared/characters.js';
import { WEAPONS, getWeapon } from '../shared/weapons.js';
import { THEMES, MODES, PICKUPS, EVENTS, KEY_DEFAULTS, ACTION_LABELS, TARGET_KILLS, MATCH_TIME } from '../shared/constants.js';
import { formatTime } from '../shared/math.js';
import {
  CUSTOM_CATEGORIES, RARITIES, DEFAULT_CUSTOMIZATION,
  isUnlocked, unlockText, bodyColor,
} from '../shared/customization.js';
import { drawCharacter } from './characterArt.js';import { keyLabel, findConflicts } from './input.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = ts => new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: '2-digit' });
const pct = v => Math.round(v * 100);
const bar = v => `<div class="bar"><i style="width:${Math.max(3, Math.min(100, v))}%"></i></div>`;

const QUALITY_NAMES = ['BAJA', 'MEDIA', 'ALTA'];

function saveLocalCfg(cfg) {
  try { localStorage.setItem('minionarena.localcfg', JSON.stringify(cfg)); } catch (e) { /* nada */ }
}
function loadLocalCfg() {
  try {
    const raw = localStorage.getItem('minionarena.localcfg');
    if (raw) return JSON.parse(raw);
  } catch (e) { /* nada */ }
  return null;
}

export class Menus {
  constructor(app) {
    this.app = app;
    this.settings = app.settings;
    this.stats = app.stats;
    this.input = app.input;
    this.net = app.net;
    this.panel = document.getElementById('panel');
    this.current = 'home';
    this.settingsTab = 'camera';
    this.room = null;
    this.queueing = false;
    this.tour = null;
    this.onlineTour = null;
    this._previewRaf = null;
    const saved = loadLocalCfg();
    this.localCfg = saved || {
      mode: 'duel', theme: 'neon', p2: 'bot', difficulty: this.settings.get('game.difficulty', 1),
      targetKills: TARGET_KILLS, matchTime: MATCH_TIME, autoEvent: true, seed: null,
      p1: { charId: this.stats.profile.charId, weaponId: this.stats.profile.weaponId },
      p2loadout: { charId: 'clasico', weaponId: 'escopeta' },
    };
    this.localCfg.p1 = this.localCfg.p1 || { charId: this.stats.profile.charId, weaponId: this.stats.profile.weaponId };
    this.localCfg.p2loadout = this.localCfg.p2loadout || { charId: 'clasico', weaponId: 'escopeta' };
    this.bind();
  }

  bind() {
    this.panel.addEventListener('click', e => {
      const el = e.target.closest('[data-action]');
      if (!el || !this.panel.contains(el)) return;
      e.preventDefault();
      this.action(el.dataset.action, el.dataset, el);
    });
    this.panel.addEventListener('input', e => {
      const el = e.target;
      if (el.dataset.setting) {
        const path = el.dataset.setting;
        let val = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
        this.applySetting(path, val, el);
      }
      if (el.dataset.local) {
        const [key, sub] = el.dataset.local.split('.');
        let val = el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'number') val = parseInt(val, 10);
        if (sub) {
          if (!this.localCfg[key]) this.localCfg[key] = {};
          this.localCfg[key][sub] = val;
        } else this.localCfg[key] = val;
        saveLocalCfg(this.localCfg);
      }
    });
    this.panel.addEventListener('change', e => {
      const el = e.target;
      if (el.dataset.action) {
        this.action(el.dataset.action, { ...el.dataset, value: el.value }, el);
        return;
      }
      if (el.dataset.setting) {
        const path = el.dataset.setting;
        let val = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
        this.applySetting(path, val, el);
      }
      if (el.dataset.local) {
        const [key, sub] = el.dataset.local.split('.');
        let val = el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'number') val = parseInt(val, 10);
        if (sub) {
          if (!this.localCfg[key]) this.localCfg[key] = {};
          this.localCfg[key][sub] = val;
        } else this.localCfg[key] = val;
        saveLocalCfg(this.localCfg);
      }
      if (el.dataset.settingsTab) {
        this.settingsTab = el.dataset.settingsTab;
        this.render();
      }
    });
  }

  // ------------------------------------------------------------ navegación
  show(panel) {
    this.current = panel;
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.panel === panel));
    if (panel === 'online') {
      if (!this.net.room && this.net.state === 'offline') this.net.connect();
      this.render();
      return;
    }
    if (panel === 'tournaments' && this.net.room?.mode === 'tournament') {
      this.onlineTour = this.net.room.tournament || this.onlineTour;
    }
    this.render();
  }

  render() {
    if (this._previewRaf) { cancelAnimationFrame(this._previewRaf); this._previewRaf = null; }
    if (this._heroRaf) { cancelAnimationFrame(this._heroRaf); this._heroRaf = null; }
    const map = {
      home: () => this.home(), local: () => this.local(), online: () => this.online(),
      fighters: () => this.fighters(), weapons: () => this.weapons(), customize: () => this.customize(),
      tournaments: () => this.tournaments(), stats: () => this.statsPanel(), settings: () => this.settingsPanel(),
      help: () => this.help(),
    };
    this.panel.innerHTML = (map[this.current] || map.home)();
    this.afterRender();
  }

  afterRender() {
    if (this.current === 'customize') this.drawPreview();
    if (this.current === 'home') this.drawHomeHero();
    if (this.current === 'online') this.bindOnline();
    const sFile = this.panel.querySelector('#import-settings-file');
    if (sFile) sFile.addEventListener('change', async () => {
      const f = sFile.files[0]; if (!f) return;
      try { this.settings.import(await f.text()); this.app.audio.applyVolumes(); this.render(); this.app.toast('Ajustes importados'); }
      catch (e) { this.app.toast('Archivo de ajustes no válido', 'red'); }
    });
    const tFile = this.panel.querySelector('#import-stats-file');
    if (tFile) tFile.addEventListener('change', async () => {
      const f = tFile.files[0]; if (!f) return;
      try { this.stats.import(await f.text()); this.app.refreshProfile(); this.render(); this.app.toast('Estadísticas importadas'); }
      catch (e) { this.app.toast('Archivo de estadísticas no válido', 'red'); }
    });
  }

  action(name, ds, el) {
    switch (name) {
      case 'panel': this.show(ds.panel); break;
      case 'quick-local': this.startLocal('duel'); break;
      case 'start-local': this.startLocal(this.localCfg.mode); break;
      case 'mode-local': this.localCfg.mode = ds.mode; saveLocalCfg(this.localCfg); this.show('local'); break;
      case 'theme-local': this.localCfg.theme = ds.theme; saveLocalCfg(this.localCfg); this.render(); break;
      case 'p2-type': this.localCfg.p2 = ds.type; saveLocalCfg(this.localCfg); this.render(); break;
      case 'difficulty': this.settings.set('game.difficulty', parseInt(ds.value, 10)); this.localCfg.difficulty = parseInt(ds.value, 10); this.render(); break;
      case 'toggle-local': {
        const key = ds.key || 'autoEvent';
        this.localCfg[key] = !this.localCfg[key];
        saveLocalCfg(this.localCfg);
        this.render();
        break;
      }
      case 'toggle': {
        const path = ds.setting;
        const val = !this.settings.get(path);
        this.settings.set(path, val);
        if (path.startsWith('audio.')) this.app.audio.applyVolumes();
        if (path.startsWith('graphics.') && this.app.game.active) this.app.game.resize();
        this.render();
        break;
      }
      case 'set-quality': {
        this.settings.set('graphics.quality', parseInt(ds.value, 10));
        if (this.app.game.active) this.app.game.resize();
        this.render();
        break;
      }
      case 'set-difficulty':
        this.settings.set('game.difficulty', parseInt(ds.value, 10));
        this.localCfg.difficulty = parseInt(ds.value, 10);
        this.render();
        break;
      case 'crosshair-style': this.settings.set('game.crosshairStyle', ds.value); this.render(); break;
      case 'online-botfill': this.onlineCfg.botFill = !this.onlineCfg.botFill; this.render(); break;
      case 'room-char': this.net.select({ charId: ds.id, customization: this.stats.customization }); break;
      case 'room-weapon': this.net.select({ weaponId: ds.id, customization: this.stats.customization }); break;
      case 'random-seed': this.localCfg.seed = (Math.random() * 1e9) >>> 0; saveLocalCfg(this.localCfg); this.render(); break;
      case 'pick-char': {
        this.stats.setLoadout(ds.id, this.stats.profile.weaponId);
        this.app.refreshProfile();
        this.render();
        this.app.toast(`Luchador: <b>${getChar(ds.id).name}</b>`);
        break;
      }
      case 'pick-weapon': {
        this.stats.setLoadout(this.stats.profile.charId, ds.id);
        this.app.refreshProfile();
        this.render();
        this.app.toast(`Arma: <b>${getWeapon(ds.id).name}</b>`);
        break;
      }
      case 'p1-char': this.localCfg.p1.charId = ds.id; saveLocalCfg(this.localCfg); this.render(); break;
      case 'p1-weapon': this.localCfg.p1.weaponId = ds.id; saveLocalCfg(this.localCfg); this.render(); break;
      case 'p2-char': this.localCfg.p2loadout.charId = ds.id; saveLocalCfg(this.localCfg); this.render(); break;
      case 'p2-weapon': this.localCfg.p2loadout.weaponId = ds.id; saveLocalCfg(this.localCfg); this.render(); break;
      case 'inv-cat': this.invCat = ds.cat; this.render(); break;
      case 'equip-item': this.equipItem(ds.cat, ds.id); break;
      case 'preview-rotate': this.previewAngle = (this.previewAngle || 0) + (parseInt(ds.dir, 10) || 1) * (Math.PI / 4); break;
      case 'preview-anim': this.previewState = ds.state; this.render(); break;
      case 'preview-zoom': this.previewZoom = parseFloat(ds.value) || 1; break;
      case 'save-preset': {
        const inp = this.panel.querySelector('#preset-name');
        this.stats.savePreset(inp?.value || '');
        this.render();
        this.app.toast('Configuración guardada');
        break;
      }
      case 'apply-preset':
        if (this.stats.applyPreset(ds.id)) {
          this.app.refreshProfile();
          this.render();
          this.app.toast('Configuración aplicada');
        }
        break;
      case 'delete-preset':
        this.stats.deletePreset(ds.id);
        this.render();
        break;
      case 'save-name': {
        const inp = this.panel.querySelector('#profile-name-input');
        this.stats.setName(inp?.value || 'INVITADO');
        this.app.refreshProfile();
        this.app.toast('Nombre guardado');
        break;
      }
      case 'settings-tab': this.settingsTab = ds.tab; this.render(); break;
      case 'rebind': this.rebind(ds.player, ds.key, el); break;
      case 'reset-controls': this.resetControls(ds.player); break;
      case 'reset-settings': this.settings.reset(ds.section || null); this.app.audio.applyVolumes(); this.render(); this.app.toast('Ajustes restaurados'); break;
      case 'reset-stats': if (confirm('¿Borrar todas las estadísticas locales? Esta acción no se puede deshacer.')) { this.stats.reset(); this.app.refreshProfile(); this.render(); this.app.toast('Estadísticas borradas'); } break;
      case 'export-settings': this.download('minionarena-ajustes.json', this.settings.export()); break;
      case 'import-settings': this.panel.querySelector('#import-settings-file')?.click(); break;
      case 'export-stats': this.download('minionarena-estadisticas.json', this.stats.export()); break;
      case 'import-stats': this.panel.querySelector('#import-stats-file')?.click(); break;
      case 'fullscreen': this.app.toggleFullscreen(); break;
      case 'test-sound': this.app.audio.play('disparo', 0.8); break;
      case 'connect': this.connect(); break;
      case 'server-apply': {
        const inp = this.panel.querySelector('#server-url');
        this.settings.set('network.server', inp?.value.trim() || '');
        this.net.disconnect();
        this.net.url = this.settings.get('network.server', '') || undefined;
        this.connect();
        break;
      }
      case 'create-room': this.createRoom(); break;
      case 'join-room': {
        const inp = this.panel.querySelector('#join-code');
        const code = (inp?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 6) { this.app.toast('El código debe tener 6 caracteres', 'red'); return; }
        this.net.joinRoom(code, this.joinOpts());
        this.app.toast('Conectando a la sala…');
        break;
      }
      case 'quick-match': this.queueing = true; this.net.quickMatch(this.joinOpts()); this.render(); break;
      case 'cancel-queue': this.queueing = false; this.net.send({ t: 'cancel' }); this.render(); break;
      case 'leave-room': this.net.leave(); this.room = null; this.queueing = false; this.render(); break;
      case 'ready': this.net.ready(!this.room?.players?.find(p => p.id === this.net.id)?.ready); break;
      case 'start-room': this.net.start(); break;
      case 'room-mode': this.net.config({ mode: ds.mode }); break;
      case 'room-theme': this.net.config({ theme: ds.theme }); break;
      case 'room-botfill': this.net.config({ botFill: ds.value === '1' }); break;
      case 'tour-start': this.startTournament(); break;
      case 'tour-play': this.playTournamentMatch(); break;
      case 'tour-abandon': if (confirm('¿Abandonar el torneo actual?')) { this.tour = null; this.render(); } break;
      case 'tour-online': this.createOnlineTournament(); break;
      case 'tour-sim': this.simulateRest(); break;
      case 'clear-room': this.room = null; this.render(); break;
      case 'stat-tab': this.statsTab = ds.tab; this.render(); break;
      case 'copy-code': {
        const code = ds.code || this.room?.code;
        if (code && navigator.clipboard) navigator.clipboard.writeText(code).then(() => this.app.toast('Código copiado'), () => {});
        break;
      }
      default: break;
    }
  }

  applySetting(path, val, el) {
    if (path === 'graphics.fullscreen') {
      this.app.toggleFullscreen();
      return;
    }
    this.settings.set(path, val);
    if (path.startsWith('audio.')) this.app.audio.applyVolumes();
    if (path.startsWith('graphics.')) {
      if (this.app.game.active) this.app.game.resize();
      this.render();
    }
    const out = el.parentElement?.querySelector('output');
    if (out && el.type === 'range') {
      if (path.startsWith('audio.') && path !== 'controls.gamepadDeadzone') out.textContent = Math.round(val * 100) + '%';
      else if (path === 'controls.gamepadDeadzone') out.textContent = Number(val).toFixed(2);
      else out.textContent = val;
    }
    if (path === 'camera.sensX' || path === 'camera.sensY') {
      const o = el.parentElement?.querySelector('output');
      if (o) o.textContent = Number(val).toFixed(2);
    }
    if (path === 'graphics.quality' || path === 'graphics.resolution') this.render();
  }

  // ------------------------------------------------------------ HOME
  home() {
    const p = this.stats.profile;
    const o = this.stats.data.overall;
    const modes = [
      ['duel', 'DUELO', '1 VS 1 · 5 BAJAS', '⚔', false],
      ['ffa', 'TODOS CONTRA TODOS', '4 LUCHADORES', '✦', false],
      ['survival', 'SUPERVIVENCIA', 'OLEADAS CO-OP', '☠', true],
      ['boss', 'JEFE SECRETO', 'MINION GIGANTE', '♛', true],
    ];
    return `
      <section class="hero">
        <div class="hero-copy">
          <div class="hero-kicker">SHOOTER MULTIJUGADOR · HTML5 · SIN INSTALACIÓN</div>
          <h2>MINION <em>ARENA</em> 350</h2>
          <p>La arena de 350 × 350 vuelve en versión web. Ocho luchadores, seis armas, cuatro mapas, eventos imprevisibles y un jefe secreto. Juega solo, a pantalla dividida o contra otros jugadores por internet.</p>
          <div class="hero-actions">
            <button class="btn primary xl" data-action="quick-local">JUGAR AHORA</button>
            <button class="btn" data-action="panel" data-panel="local">PARTIDA LOCAL</button>
            <button class="btn gold" data-action="panel" data-panel="online">JUGAR ONLINE</button>
          </div>
          <div class="row" style="margin-top:16px;gap:16px;flex-wrap:wrap">
            <span class="chip">v2.0.0</span>
            <span class="chip gold">8 LUCHADORES</span>
            <span class="chip magenta">6 ARMAS</span>
            <span class="chip gray">4 MAPAS + ALEATORIO</span>
          </div>
        </div>
        <div class="hero-art">
          <div class="ring"></div><div class="ring"></div>
          <canvas id="home-hero" class="hero-character" width="320" height="380" aria-label="${esc(getChar(p.charId).name)}"></canvas>
        </div>
      </section>

      <div class="mode-grid">
        ${modes.map(([id, name, sub, ico, hot]) => `
          <button class="mode-card ${hot ? 'hot' : ''}" data-action="mode-local" data-mode="${id}">
            <span class="mc-tag">${hot ? 'CO-OP' : 'LOCAL'}</span>
            <span class="mc-ico">${ico}</span>
            <h4>${name}</h4>
            <p>${sub}</p>
          </button>`).join('')}
      </div>

      <div class="dashboard">
        <div class="panel-box pad">
          <div class="row between" style="margin-bottom:8px">
            <h3 style="font-family:var(--display);font-size:23px;letter-spacing:1px">NOVEDADES DE LA VERSIÓN 2.0</h3>
            <span class="chip">ACTUALIZADO</span>
          </div>
          <div class="news-list">
            <div class="news-item"><span class="news-dot"></span><div><b>Cuatro luchadores nuevos</b><span>NINJA, TANQUE, ELÉCTRICO y FANTASMA, con habilidades activas y pasivas propias.</span></div></div>
            <div class="news-item"><span class="news-dot" style="background:var(--gold);box-shadow:0 0 10px var(--gold)"></span><div><b>Arsenal ampliado</b><span>Escopeta, ametralladora, plasma, congelador y arma de rebote, cada una con sonido y efectos.</span></div></div>
            <div class="news-item"><span class="news-dot" style="background:var(--magenta);box-shadow:0 0 10px var(--magenta)"></span><div><b>Multijugador real</b><span>Salas privadas con código, partida rápida, LAN por IP y servidor autoritativo que valida todo.</span></div></div>
            <div class="news-item"><span class="news-dot" style="background:var(--blue);box-shadow:0 0 10px var(--blue)"></span><div><b>Torneos y jefe secreto</b><span>Bo3, Bo5 y Bo7, clasificación local y un Minion Gigante cooperativo con tres fases.</span></div></div>
          </div>
        </div>
        <div class="panel-box pad">
          <div class="row between" style="margin-bottom:10px"><h3 style="font-family:var(--display);font-size:23px;letter-spacing:1px">TU PERFIL</h3><span class="chip gold">${o.matches} PARTIDAS</span></div>
          <div class="row" style="gap:12px;margin-bottom:12px">
            <img src="assets/sprites/${getChar(p.charId).sprite}_avatar.png" style="width:70px;height:70px;object-fit:contain;background:rgba(255,255,255,.04);border-radius:14px;border:1px solid var(--line)" alt="">
            <div><b style="font-size:15px;letter-spacing:1px">${esc(p.name)}</b><div class="small muted">${esc(getChar(p.charId).name)} · ${esc(getWeapon(p.weaponId).name)}</div>
            <div class="small" style="margin-top:4px"><span class="teal">${o.wins}V</span> · <span class="magenta">${o.losses}D</span> · <span class="gold">${this.stats.kd().toFixed(2)} K/D</span></div></div>
          </div>
          <div class="roster-mini">
            ${CHARACTERS.slice(0, 4).map(c => `<button data-action="panel" data-panel="fighters"><img src="assets/sprites/${c.sprite}_avatar.png" alt="">${c.name}</button>`).join('')}
          </div>
          <div class="row" style="margin-top:12px;gap:7px">
            <button class="btn sm primary" data-action="panel" data-panel="customize">PERSONALIZAR</button>
            <button class="btn sm" data-action="panel" data-panel="stats">ESTADÍSTICAS</button>
          </div>
        </div>
      </div>

      <div class="panel-box pad" style="margin-top:16px">
        <div class="row between">
          <div><h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px">CONSEJO DE LA ARENA</h3>
          <p class="small muted" style="margin:4px 0 0">Los recogibles reaparecen. El escudo reduce el daño un 50 % y la munición infinita dura 8 segundos.</p></div>
          <div class="row" style="gap:6px">
            ${Object.values(PICKUPS).slice(0, 5).map(pk => `<span class="chip" style="background:rgba(${pk.color.join(',')},.12);border-color:rgba(${pk.color.join(',')},.35);color:rgb(${pk.color.join(',')})">${pk.short}</span>`).join('')}
          </div>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------ LOCAL
  local() {
    const cfg = this.localCfg;
    const mode = MODES[cfg.mode] || MODES.duel;
    const chars = CHARACTERS.map(c => `<option value="${c.id}" ${cfg.p1.charId === c.id ? 'selected' : ''}>${c.name} · ${c.tag}</option>`).join('');
    const weapons = WEAPONS.map(w => `<option value="${w.id}" ${cfg.p1.weaponId === w.id ? 'selected' : ''}>${w.name}</option>`).join('');
    const chars2 = CHARACTERS.map(c => `<option value="${c.id}" ${cfg.p2loadout.charId === c.id ? 'selected' : ''}>${c.name} · ${c.tag}</option>`).join('');
    const weapons2 = WEAPONS.map(w => `<option value="${w.id}" ${cfg.p2loadout.weaponId === w.id ? 'selected' : ''}>${w.name}</option>`).join('');
    const c1 = getChar(cfg.p1.charId), w1 = getWeapon(cfg.p1.weaponId);
    const c2 = getChar(cfg.p2loadout.charId), w2 = getWeapon(cfg.p2loadout.weaponId);
    const themeIds = ['neon', 'desert', 'ice', 'volcano', 'random'];
    const seedVal = cfg.seed ?? '';
    return `
      <div class="page-head">
        <div><h2 class="section-title">JUGAR <em>LOCAL</em></h2><div class="section-sub">PARTIDA OFFLINE · BOTS · PANTALLA DIVIDIDA</div></div>
        <div class="actions"><button class="btn sm" data-action="panel" data-panel="tournaments">TORNEO LOCAL</button><button class="btn sm primary" data-action="start-local">INICIAR PARTIDA</button></div>
      </div>

      <div class="setup-grid">
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:24px;letter-spacing:1px;margin-bottom:8px">MODO DE JUEGO</h3>
          <div class="mode-pills">
            ${Object.values(MODES).filter(m => m.id !== 'tournament').map(m => `<button class="mode-pill ${cfg.mode === m.id ? 'active' : ''}" data-action="mode-local" data-mode="${m.id}">${m.name}</button>`).join('')}
          </div>
          <p class="small muted" style="margin:10px 0 16px">${mode.desc}</p>

          <div class="player-setup">
            <div class="player-slot p1">
              <div class="row between"><h4>JUGADOR 1</h4><span class="chip">RATÓN + TECLADO</span></div>
              <div class="avatar-pick">
                <img src="assets/sprites/${c1.sprite}_avatar.png" alt="">
                <div style="flex:1">
                  <div class="field"><label>LUCHADOR</label><select data-local="p1.charId">${chars}</select></div>
                  <div class="field" style="margin-top:6px"><label>ARMA</label><select data-local="p1.weaponId">${weapons}</select></div>
                </div>
              </div>
              <div class="small muted" style="margin-top:8px">${c1.hp} HP · ${c1.speed} vel · ${c1.damage} daño · ${c1.ability.name}</div>
            </div>
            <div class="player-slot p2">
              <div class="row between"><h4>JUGADOR 2</h4>
                <div class="seg"><button class="${cfg.p2 === 'bot' ? 'active' : ''}" data-action="p2-type" data-type="bot">BOT</button><button class="${cfg.p2 === 'human' ? 'active' : ''}" data-action="p2-type" data-type="human">HUMANO</button></div>
              </div>
              <div class="avatar-pick">
                <img src="assets/sprites/${c2.sprite}_avatar.png" alt="">
                <div style="flex:1">
                  <div class="field"><label>LUCHADOR</label><select data-local="p2loadout.charId">${chars2}</select></div>
                  <div class="field" style="margin-top:6px"><label>ARMA</label><select data-local="p2loadout.weaponId">${weapons2}</select></div>
                </div>
              </div>
              <div class="small muted" style="margin-top:8px">${cfg.p2 === 'human' ? 'Teclado: flechas, coma y punto. Pantalla dividida.' : 'Controlado por la CPU.'}</div>
            </div>
          </div>

          <div class="row" style="margin-top:14px;gap:10px;flex-wrap:wrap">
            <div class="field" style="min-width:150px"><label>DIFICULTAD DE LOS BOTS</label>
              <div class="seg">
                ${['FÁCIL', 'NORMAL', 'DIFÍCIL'].map((n, i) => `<button class="${cfg.difficulty === i ? 'active' : ''}" data-action="difficulty" data-value="${i}">${n}</button>`).join('')}
              </div>
            </div>
            <div class="field"><label>BAJAS PARA GANAR</label>
              <select data-local="targetKills">${[3, 5, 7, 10].map(n => `<option value="${n}" ${cfg.targetKills === n ? 'selected' : ''}>${n} bajas</option>`).join('')}</select>
            </div>
            <div class="field"><label>DURACIÓN MÁXIMA</label>
              <select data-local="matchTime">${[[120, '2 minutos'], [180, '3 minutos'], [300, '5 minutos']].map(([n, l]) => `<option value="${n}" ${cfg.matchTime === n ? 'selected' : ''}>${l}</option>`).join('')}</select>
            </div>
          </div>
          <div class="row" style="margin-top:10px;gap:14px;flex-wrap:wrap">
            <label class="row" style="gap:8px;cursor:pointer"><span class="small">EVENTOS AUTOMÁTICOS</span><button class="toggle ${cfg.autoEvent ? 'on' : ''}" data-action="toggle-local" data-key="autoEvent" style="border:0"></button></label>
            <div class="field" style="flex-direction:row;align-items:center;gap:8px"><label>SEMILLA DEL MAPA</label><input type="number" data-local="seed" value="${seedVal}" placeholder="ALEATORIA" style="width:130px;height:32px"><button class="btn sm" data-action="random-seed">ALEATORIA</button></div>
          </div>
        </div>

        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:24px;letter-spacing:1px;margin-bottom:8px">MAPA</h3>
          <div class="grid two" style="gap:8px">
            ${themeIds.map(id => {
              const t = id === 'random' ? { name: 'ALEATORIO', desc: 'Una arena nueva cada partida.', accent: [255, 199, 86], id: 'random' } : THEMES[id];
              return `<button class="mode-card ${cfg.theme === id ? 'selected' : ''}" data-action="theme-local" data-theme="${id}" style="min-height:96px;border-color:${cfg.theme === id ? 'var(--teal)' : ''}">
                <span class="mc-ico" style="color:rgb(${t.accent.join(',')})">◈</span><h4 style="font-size:18px">${t.name}</h4><p>${t.desc}</p></button>`;
            }).join('')}
          </div>
          <div class="notice info" style="margin-top:12px">La arena mide 350 × 350 unidades (100 × 100 casillas), con cuatro puntos de aparición, cajas, columnas y recogibles. Los mapas se generan con semilla reproducible.</div>
          <div class="row between" style="margin-top:14px">
            <div><div class="tiny muted">LUCHADOR</div><b>${c1.name}</b></div>
            <div><div class="tiny muted">ARMA</div><b>${w1.name}</b></div>
            <div><div class="tiny muted">RIVAL</div><b>${cfg.p2 === 'human' ? 'JUGADOR 2' : 'BOT ' + ['FÁCIL', 'NORMAL', 'DIFÍCIL'][cfg.difficulty]}</b></div>
          </div>
        </div>
      </div>

      <div class="start-bar">
        <div><b style="font-family:var(--display);font-size:22px;letter-spacing:1px">${mode.name}</b><div class="small muted">${mode.desc} · ${cfg.targetKills} bajas · ${formatTime(cfg.matchTime)}</div></div>
        <div class="row" style="gap:8px"><button class="btn" data-action="panel" data-panel="settings">AJUSTES</button><button class="btn primary xl" style="min-height:52px;font-size:18px" data-action="start-local">INICIAR</button></div>
      </div>`;
  }

  startLocal(mode) {
    if (mode) this.localCfg.mode = mode;
    const cfg = this.localCfg;
    const theme = cfg.theme === 'random' ? Object.keys(THEMES)[Math.floor(Math.random() * 4)] : cfg.theme;
    const parsed = cfg.seed === '' || cfg.seed == null ? NaN : parseInt(cfg.seed, 10);
    const seed = Number.isFinite(parsed) ? parsed : ((Math.random() * 1e9) >>> 0);
    const players = [{
      name: this.stats.profile.name, charId: cfg.p1.charId, weaponId: cfg.p1.weaponId,
      customization: this.stats.customization, human: true,
    }];
    if (cfg.p2 === 'human') {
      players.push({
        name: 'JUGADOR 2', charId: cfg.p2loadout.charId, weaponId: cfg.p2loadout.weaponId,
        customization: {}, human: true,
      });
    }
    this.app.game.startLocal({
      mode: cfg.mode, theme, seed,
      targetKills: parseInt(cfg.targetKills, 10),
      matchTime: parseInt(cfg.matchTime, 10),
      autoEvent: cfg.autoEvent,
      difficulty: parseInt(cfg.difficulty, 10),
      players,
    });
  }

  // ------------------------------------------------------------ FIGHTERS
  fighters() {
    const selected = this.stats.profile.charId;
    return `
      <div class="page-head">
        <div><h2 class="section-title">LUCHADORES</h2><div class="section-sub">8 PERSONAJES · HABILIDADES ACTIVAS Y PASIVAS</div></div>
        <div class="actions"><button class="btn sm" data-action="panel" data-panel="weapons">VER ARMAS</button><button class="btn sm primary" data-action="quick-local">JUGAR</button></div>
      </div>
      <div class="fighter-grid">
        ${CHARACTERS.map(c => {
          const hp = Math.round(c.hp / 160 * 100), sp = Math.round(c.speed / 19 * 100);
          const dmg = Math.round(c.damage / 34 * 100), mag = Math.round(c.mag / 8 * 100);
          return `<article class="fighter-card ${selected === c.id ? 'selected' : ''}">
            <div class="fc-top">
              <img src="assets/sprites/${c.sprite}_avatar.png" alt="${c.name}">
              <div><h4>${c.name}</h4><div class="tag">${c.tag}</div></div>
              ${selected === c.id ? '<span class="chip" style="margin-left:auto">ELEGIDO</span>' : ''}
            </div>
            <p class="desc">${c.desc}</p>
            <div class="statbar"><span>VIDA</span>${bar(hp)}<b>${c.hp}</b></div>
            <div class="statbar"><span>VELOCIDAD</span>${bar(sp)}<b>${c.speed}</b></div>
            <div class="statbar"><span>DAÑO</span>${bar(dmg)}<b>${c.damage}</b></div>
            <div class="statbar"><span>CARGADOR</span>${bar(mag)}<b>${c.mag}</b></div>
            <div class="fc-ability">${c.ability.name} <span>${c.ability.desc} · ${c.ability.cooldown}s de recarga</span></div>
            <div class="small muted" style="margin-top:6px">${c.passive}</div>
            <div class="pick-row"><button class="${selected === c.id ? 'active' : ''}" data-action="pick-char" data-id="${c.id}">${selected === c.id ? 'SELECCIONADO' : 'ELEGIR'}</button></div>
          </article>`;
        }).join('')}
      </div>`;
  }

  // ------------------------------------------------------------ WEAPONS
  weapons() {
    const selected = this.stats.profile.weaponId;
    return `
      <div class="page-head">
        <div><h2 class="section-title">ARMAS</h2><div class="section-sub">6 ARMAS · ESTADÍSTICAS, EFECTOS Y SONIDOS PROPIOS</div></div>
        <div class="actions"><button class="btn sm" data-action="panel" data-panel="fighters">VER LUCHADORES</button><button class="btn sm primary" data-action="quick-local">JUGAR</button></div>
      </div>
      <div class="weapon-grid">
        ${WEAPONS.map(w => {
          const dps = Math.round(w.dmg * w.pellets / w.rate * 10) / 10;
          return `<article class="weapon-card ${selected === w.id ? 'selected' : ''}">
            <div class="weapon-icon" style="--wc:${w.color.join(',')}"></div>
            <div class="row between"><h4>${w.name}</h4>${selected === w.id ? '<span class="chip gold">ELEGIDA</span>' : ''}</div>
            <div class="tag">${w.tag}</div>
            <p class="desc">${w.desc}</p>
            <div class="statbar"><span>DAÑO</span>${bar(Math.min(100, w.dmg * 55))}<b>${Math.round(w.dmg * 100)}%</b></div>
            <div class="statbar"><span>CADENCIA</span>${bar(Math.min(100, 100 / w.rate))}<b>${(1 / w.rate).toFixed(1)}/s</b></div>
            <div class="statbar"><span>CARGADOR</span>${bar(Math.min(100, w.mag * 52))}<b>${w.mag.toFixed(1)}x</b></div>
            <div class="statbar"><span>ALCANCE</span>${bar(Math.min(100, w.life * 30))}<b>${w.life.toFixed(1)}s</b></div>
            <div class="small muted" style="margin-top:8px">${w.pellets > 1 ? w.pellets + ' perdigones · ' : ''}${w.splash ? 'Daño en área · ' : ''}${w.bounces ? w.bounces + ' rebotes · ' : ''}${w.slow ? 'Ralentiza ' + w.slow + ' s · ' : ''}DPS base ${dps}</div>
            <div class="pick-row"><button class="${selected === w.id ? 'active' : ''}" data-action="pick-weapon" data-id="${w.id}">${selected === w.id ? 'SELECCIONADA' : 'ELEGIR'}</button></div>
          </article>`;
        }).join('')}
      </div>
      <div class="panel-box pad" style="margin-top:16px">
        <div class="row between"><div><b>El arma elegida se usa en todas las partidas.</b><div class="small muted">Las estadísticas se multiplican por el luchador seleccionado. Prueba combinaciones: TANQUE + AMETRALLADORA aguanta; NINJA + ESCOPETA es letal de cerca.</div></div><span class="chip gold">CONSEJO</span></div>
      </div>`;
  }

  // ------------------------------------------------------------ CUSTOMIZE
  customize() {
    const p = this.stats.profile;
    const cu = p.customization;
    const c = getChar(p.charId);
    this.invCat = this.invCat || 'outfit';
    this.previewState = this.previewState || 'idle';
    this.previewZoom = this.previewZoom || 1;
    this.previewAngle = this.previewAngle || 0;
    const cat = CUSTOM_CATEGORIES[this.invCat] || CUSTOM_CATEGORIES.outfit;
    const items = cat.items.map(it => this.invCard(cat.key, it, p, cu)).join('');
    const accent = (cu.color || c.color).join(',');
    const presets = (p.presets || []).map(pr => `
      <div class="preset-row">
        <button class="preset-apply" data-action="apply-preset" data-id="${pr.id}">${esc(pr.name)}</button>
        <button class="preset-del" data-action="delete-preset" data-id="${pr.id}" title="Borrar">×</button>
      </div>`).join('') || '<div class="small muted">Sin configuraciones guardadas.</div>';
    return `
      <div class="page-head page-head-glow">
        <div><h2 class="section-title">VESTIDOR <em>MINION</em></h2><div class="section-sub">INVENTARIO Y PERSONALIZACIÓN · GUARDADO AUTOMÁTICO</div></div>
        <div class="actions">
          <button class="btn sm" data-action="panel" data-panel="fighters">LUCHADOR</button>
          <button class="btn sm primary" data-action="quick-local">PROBAR EN PARTIDA</button>
        </div>
      </div>
      <div class="inventory-layout">
        <aside class="inv-side panel-box">
          <div class="inv-profile">
            <div class="inv-avatar" style="--accent:rgb(${accent})">${esc(p.name.slice(0, 1))}</div>
            <div class="inv-id"><b>${esc(p.name)}</b><small>${c.name} · ${c.tag}</small></div>
          </div>
          <div class="field" style="margin:0 0 10px"><label>NOMBRE DE JUGADOR</label>
            <div class="row"><input id="profile-name-input" type="text" maxlength="16" value="${esc(p.name)}" style="flex:1"><button class="btn sm primary" data-action="save-name">OK</button></div>
          </div>
          <div class="inv-cats">
            ${Object.values(CUSTOM_CATEGORIES).map(ct => `
              <button class="inv-cat ${ct.key === cat.key ? 'active' : ''}" data-action="inv-cat" data-cat="${ct.key}">
                <span class="ic">${ct.icon}</span>${ct.name}
              </button>`).join('')}
          </div>
          <div class="inv-presets">
            <div class="inv-sub">CONFIGURACIONES</div>
            <div class="row" style="gap:6px"><input id="preset-name" type="text" maxlength="18" placeholder="NOMBRE" style="flex:1;height:32px"><button class="btn sm" data-action="save-preset">GUARDAR</button></div>
            <div class="preset-list">${presets}</div>
          </div>
        </aside>

        <section class="inv-stage panel-box">
          <div class="stage-canvas-wrap" style="--accent:rgb(${accent})">
            <canvas id="custom-preview" width="560" height="640"></canvas>
            <div class="stage-badge"><b>${esc(c.name)}</b><span>${c.tag}</span></div>
            <div class="stage-hint">ARRASTRA PARA GIRAR · RUEDA PARA ZOOM</div>
          </div>
          <div class="stage-controls">
            <div class="stage-group">
              <button class="stage-btn" data-action="preview-rotate" data-dir="-1" title="Girar izquierda">◀</button>
              <button class="stage-btn" data-action="preview-rotate" data-dir="1" title="Girar derecha">▶</button>
            </div>
            <div class="stage-group">
              ${[['idle', 'ESPERA'], ['walk', 'ANDAR'], ['run', 'CORRER'], ['shoot', 'DISPARAR'], ['jump', 'SALTAR'], ['fall', 'CAER'], ['celebrate', 'CELEBRAR']].map(([id, n]) => `
                <button class="stage-btn ${(this.previewState || 'idle') === id ? 'active' : ''}" data-action="preview-anim" data-state="${id}">${n}</button>`).join('')}
            </div>
            <label class="stage-zoom">ZOOM
              <input type="range" min="0.7" max="1.5" step="0.05" value="${this.previewZoom}" data-action="preview-zoom">
            </label>
          </div>
          <div class="inv-equipped">
            <span class="dot" style="background:rgb(${accent})"></span>
            ${this.equippedSummary(cu)}
          </div>
        </section>

        <section class="inv-items panel-box">
          <div class="inv-items-head">
            <div><h3>${cat.name}</h3><small>${cat.items.filter(i => isUnlocked(i, this.stats.data)).length} / ${cat.items.length} desbloqueados</small></div>
            <span class="chip gold">RAREZA</span>
          </div>
          <div class="inv-grid">${items}</div>
        </section>
      </div>`;
  }

  invCard(category, item, profile, cu) {
    const unlocked = isUnlocked(item, this.stats.data);
    let equipped = false;
    if (category === 'character') equipped = profile.charId === item.id;
    else if (category === 'color') {
      const cur = cu.color ? cu.color.join(',') : 'default';
      equipped = cur === (item.value ? item.value.join(',') : 'default');
    } else equipped = cu[category] === item.id;
    const rar = RARITIES[item.rarity] || RARITIES.comun;
    return `
      <article class="inv-card ${equipped ? 'equipped' : ''} ${unlocked ? '' : 'locked'}" data-action="equip-item" data-cat="${category}" data-id="${item.id}" style="--rarity:rgb(${rar.color.join(',')})">
        <div class="inv-icon">
          <canvas width="104" height="128" data-inv-icon="${category}:${item.id}"></canvas>
          ${unlocked ? '' : '<span class="inv-lock">BLOQUEADO</span>'}
          ${equipped ? '<span class="inv-equipped-tag">EQUIPADO</span>' : ''}
        </div>
        <div class="inv-name">${esc(item.name)}</div>
        <div class="inv-rarity">${rar.name}</div>
        ${unlocked
          ? `<button class="inv-equip" data-action="equip-item" data-cat="${category}" data-id="${item.id}">${equipped ? 'QUITAR' : 'EQUIPAR'}</button>`
          : `<div class="inv-req">${esc(unlockText(item, this.stats.data))}</div>`}
      </article>`;
  }

  equippedSummary(cu) {
    const parts = [];
    const add = (catKey, label) => {
      const it = CUSTOM_CATEGORIES[catKey]?.items.find(i => i.id === cu[catKey]);
      if (it && !/^(ninguno|ninguna|normal|clasico)$/.test(it.id)) parts.push(label + ' ' + it.name);
    };
    add('hat', 'Sombrero:');
    add('glasses', 'Gafas:');
    add('outfit', 'Traje:');
    add('backpack', 'Mochila:');
    add('accessory', 'Accesorio:');
    add('effect', 'Efecto:');
    return parts.length ? parts.join(' · ') : 'Apariencia base sin extras.';
  }

  setCustom(key, value) {
    this.stats.setCustomization({ [key]: value });
    this.render();
  }

  joinOpts() {
    const p = this.stats.profile;
    return {
      charId: p.charId, weaponId: p.weaponId,
      customization: this.stats.customization, name: p.name,
    };
  }

  equipItem(category, id) {
    const item = CUSTOM_CATEGORIES[category]?.items.find(i => i.id === id);
    if (!item) return;
    if (!isUnlocked(item, this.stats.data)) {
      this.app.toast(`Bloqueado: ${unlockText(item, this.stats.data)}`, 'red');
      return;
    }
    const p = this.stats.profile;
    if (category === 'character') {
      if (p.charId === id) return;
      this.stats.setLoadout(id, p.weaponId);
      this.app.refreshProfile();
      this.render();
      this.app.toast(`Luchador: <b>${esc(item.name)}</b>`);
      return;
    }
    if (category === 'color') {
      const cur = p.customization.color ? p.customization.color.join(',') : 'default';
      const target = item.value ? item.value.join(',') : 'default';
      this.stats.setCustomization({ color: cur === target ? null : item.value });
    } else {
      const cur = p.customization[category];
      const def = DEFAULT_CUSTOMIZATION[category];
      this.stats.setCustomization({ [category]: cur === id && def && def !== id ? def : id });
    }
    if (this.net.room && this.net.room.state === 'lobby') {
      this.net.select({ customization: this.stats.customization });
    }
    this.app.refreshProfile();
    this.render();
    this.app.toast(`<b>${esc(item.name)}</b> equipado`);
  }

  // Retrato vivo de la portada: mismo renderizador que la partida, con
  // respiración, ligero giro y sombra. Sustituye a la imagen estática.
  drawHomeHero() {
    const cv = this.panel.querySelector('#home-hero');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const p = this.stats.profile;
    const cu = this.stats.customization;
    const draw = () => {
      if (!this.panel.querySelector('#home-hero')) { this._heroRaf = null; return; }
      const w = cv.width, h = cv.height;
      const now = performance.now() / 1000;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      drawCharacter(ctx, {
        x: w / 2, y: h - 16, height: h - 34,
        view: Math.round(Math.sin(now * 0.55) * 1.1),
        charId: p.charId, customization: cu,
        state: 'idle', t: now, weaponId: p.weaponId,
        shadowOn: true,
      });
      this._heroRaf = requestAnimationFrame(draw);
    };
    draw();
  }

  drawPreview() {
    const cv = this.panel.querySelector('#custom-preview');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const p = this.stats.profile;
    const cu = p.customization;
    const ch = getChar(p.charId);
    const accent = cu.color || ch.color;
    let stars = null;

    const draw = () => {
      if (!this.panel.querySelector('#custom-preview')) return;
      const now = performance.now() / 1000;
      const w = cv.width, h = cv.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Fondo animado: halo, rejilla tecnológica y partículas.
      const bg = ctx.createRadialGradient(w / 2, h * 0.42, 20, w / 2, h * 0.5, w * 0.78);
      bg.addColorStop(0, `rgba(${accent.join(',')},.20)`);
      bg.addColorStop(0.55, 'rgba(20,14,44,.72)');
      bg.addColorStop(1, 'rgba(9,5,22,1)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.strokeStyle = `rgba(${accent.join(',')},.10)`;
      ctx.lineWidth = 1;
      const off = (now * 18) % 44;
      for (let x = -44; x < w + 44; x += 44) {
        ctx.beginPath(); ctx.moveTo(x + off, 0); ctx.lineTo(x + off, h); ctx.stroke();
      }
      for (let y = -44; y < h + 44; y += 44) {
        ctx.beginPath(); ctx.moveTo(0, y + off); ctx.lineTo(w, y + off); ctx.stroke();
      }
      ctx.restore();

      // Anillo de plataforma.
      const ringY = h * 0.86;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${accent.join(',')},.42)`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(w / 2, ringY, 150, 30, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = `rgba(${accent.join(',')},.16)`;
      ctx.beginPath(); ctx.ellipse(w / 2, ringY, 195, 40, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // Partículas flotantes.
      if (!stars) {
        stars = Array.from({ length: 26 }, () => ({
          x: Math.random() * w, y: Math.random() * h,
          r: 0.6 + Math.random() * 1.9, s: 4 + Math.random() * 14,
        }));
      }
      for (const st of stars) {
        const y = (st.y - now * st.s) % h;
        const yy = y < 0 ? y + h : y;
        ctx.fillStyle = `rgba(${accent.join(',')},${0.16 + 0.2 * Math.sin(now * 2 + st.x)})`;
        ctx.beginPath(); ctx.arc(st.x, yy, st.r, 0, Math.PI * 2); ctx.fill();
      }

      const view = Math.round(this.previewAngle / (Math.PI / 4)) % 8;
      const state = this.previewState || 'idle';
      const recoil = state === 'shoot' ? 0.45 + 0.45 * Math.sin(now * 13) : 0;
      if (!this._previewAnim) this._previewAnim = { state, since: now, prev: null };
      else if (this._previewAnim.state !== state) {
        this._previewAnim.prev = this._previewAnim.state;
        this._previewAnim.state = state;
        this._previewAnim.since = now;
      }
      let previewPrev = null;
      let previewBlend = 1;
      if (this._previewAnim.prev) {
        const k = (now - this._previewAnim.since) / 0.16;
        if (k >= 1) this._previewAnim.prev = null;
        else { previewPrev = this._previewAnim.prev; previewBlend = k; }
      }
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#04030a';
      ctx.beginPath(); ctx.ellipse(w / 2, ringY + 4, 92 * this.previewZoom, 15 * this.previewZoom, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      drawCharacter(ctx, {
        x: w / 2, y: ringY + 4, height: 430 * this.previewZoom,
        view, charId: p.charId, customization: cu,
        state, t: now, recoil, weaponId: p.weaponId,
        shadowOn: true, phase: state === 'walk' || state === 'run' ? now * (state === 'run' ? 13.5 : 8.4) : null,
        prevState: previewPrev, blend: previewBlend,
      });

      // Reflejo tenue en el suelo.
      ctx.save();
      ctx.globalAlpha = 0.10;
      ctx.translate(0, ringY * 2 + 8);
      ctx.scale(1, -0.5);
      drawCharacter(ctx, {
        x: w / 2, y: ringY + 4, height: 430 * this.previewZoom,
        view, charId: p.charId, customization: cu,
        state, t: now, recoil, weaponId: p.weaponId, shadowOn: false,
        prevState: previewPrev, blend: previewBlend,
      });
      ctx.restore();

      this._previewRaf = requestAnimationFrame(draw);
    };
    draw();

    // Arrastrar para girar y rueda para zoom.
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', e => {
      this._previewDrag = { x: e.clientX, a: this.previewAngle };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (!this._previewDrag) return;
      this.previewAngle = this._previewDrag.a + (e.clientX - this._previewDrag.x) * 0.012;
    });
    cv.addEventListener('pointerup', () => { this._previewDrag = null; });
    cv.addEventListener('pointercancel', () => { this._previewDrag = null; });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      this.previewZoom = Math.max(0.7, Math.min(1.5, this.previewZoom - e.deltaY * 0.001));
    }, { passive: false });

    this.renderInvIcons();
  }

  renderInvIcons() {
    const profile = this.stats.profile;
    this.panel.querySelectorAll('canvas[data-inv-icon]').forEach((cv, idx) => {
      const [category, id] = cv.dataset.invIcon.split(':');
      const item = CUSTOM_CATEGORIES[category]?.items.find(i => i.id === id);
      if (!item) return;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, cv.width, cv.height);
      let charId = profile.charId;
      let customization = profile.customization;
      if (category === 'character') {
        charId = item.id;
        customization = { ...profile.customization };
      } else if (category === 'color') {
        customization = { ...profile.customization, color: item.value };
      } else {
        customization = { ...profile.customization, [category]: item.id };
      }
      const ch = getChar(charId);
      const accent = bodyColor(customization, ch);
      const g = ctx.createRadialGradient(cv.width / 2, cv.height * 0.55, 4, cv.width / 2, cv.height * 0.55, cv.width * 0.75);
      g.addColorStop(0, `rgba(${accent.join(',')},.22)`);
      g.addColorStop(1, `rgba(${accent.join(',')},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      drawCharacter(ctx, {
        x: cv.width / 2, y: cv.height - 6, height: cv.height - 16,
        view: 0, charId, customization,
        state: 'idle', t: 0.5 + idx * 0.13, weaponId: profile.weaponId,
        shadowOn: true,
      });
    });
  }

  // ------------------------------------------------------------ ONLINE
  online() {
    this.onlineCfg = this.onlineCfg || { mode: 'ffa', theme: 'neon', private: true, botFill: true };
    if (this.net.room) return this.roomPanel();
    const st = this.net.state;
    const stateText = { offline: 'DESCONECTADO', connecting: 'CONECTANDO', online: 'CONECTADO', reconnecting: 'RECONECTANDO', error: 'ERROR' }[st] || st.toUpperCase();
    const dotClass = st === 'online' ? 'online' : st === 'connecting' || st === 'reconnecting' ? 'connecting' : '';
    const isFile = location.protocol === 'file:';
    return `
      <div class="page-head">
        <div><h2 class="section-title">JUGAR <em>ONLINE</em></h2><div class="section-sub">SERVIDOR AUTORITATIVO · SALAS PRIVADAS · LAN</div></div>
        <div class="actions"><button class="btn sm" data-action="panel" data-panel="local">JUGAR LOCAL</button></div>
      </div>
      <div class="online-grid">
        <div class="panel-box pad">
          <div class="row between" style="margin-bottom:12px">
            <h3 style="font-family:var(--display);font-size:24px;letter-spacing:1px">SALAS</h3>
            <div class="net-status"><span class="dot ${dotClass}"></span><span>${stateText}</span>${this.net.ping ? `<span class="teal">· ${Math.round(this.net.ping)} ms</span>` : ''}</div>
          </div>
          ${isFile ? `<div class="notice" style="margin-bottom:12px">Estás abriendo el juego como archivo local. Para multijugador necesitas el servidor Node: abre <b>http://localhost:8080</b> tras ejecutar <b>INICIAR_SERVIDOR.bat</b>. El modo local funciona sin servidor.</div>` : ''}
          <div class="net-card" style="margin-bottom:12px">
            <h4>CREAR SALA PRIVADA</h4>
            <p class="small muted" style="margin:2px 0 10px">Se genera un código de 6 caracteres para invitar a tus amigos.</p>
            <div class="row wrap" style="gap:8px">
              <div class="field" style="flex:1;min-width:120px"><label>MODO</label><select data-online="mode">${Object.values(MODES).map(m => `<option value="${m.id}" ${this.onlineCfg.mode === m.id ? 'selected' : ''}>${m.name}</option>`).join('')}</select></div>
              <div class="field" style="flex:1;min-width:110px"><label>MAPA</label><select data-online="theme"><option value="neon" ${this.onlineCfg.theme === 'neon' ? 'selected' : ''}>NEÓN</option><option value="desert">DESIERTO</option><option value="ice">HIELO</option><option value="volcano">VOLCÁN</option><option value="random">ALEATORIO</option></select></div>
            </div>
            <div class="row between" style="margin-top:10px">
              <label class="row" style="gap:8px;cursor:pointer"><button class="toggle ${this.onlineCfg.botFill ? 'on' : ''}" data-action="online-botfill"></button><span class="small">RELLENAR CON BOTS</span></label>
              <button class="btn primary" data-action="create-room" ${st === 'offline' ? '' : ''}>CREAR SALA</button>
            </div>
          </div>
          <div class="net-card" style="margin-bottom:12px">
            <h4>UNIRSE POR CÓDIGO</h4>
            <p class="small muted" style="margin:2px 0 10px">Introduce el código de 6 caracteres de la sala.</p>
            <div class="row"><input id="join-code" class="code-input" maxlength="6" placeholder="ABC123" autocomplete="off" spellcheck="false"><button class="btn gold" data-action="join-room" style="min-height:62px">UNIRSE</button></div>
          </div>
          <div class="net-card">
            <h4>PARTIDA RÁPIDA</h4>
            <p class="small muted" style="margin:2px 0 10px">Busca una sala pública con hueco y entra automáticamente.</p>
            ${this.queueing ? `<div class="quick-status">Buscando partida… <button class="btn sm" data-action="cancel-queue" style="margin-left:10px">CANCELAR</button></div>` : `<button class="btn magenta" data-action="quick-match">BUSCAR PARTIDA</button>`}
          </div>
        </div>
        <div>
          <div class="panel-box pad" style="margin-bottom:14px">
            <div class="row between" style="margin-bottom:10px"><h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px">SERVIDOR</h3><span class="chip ${st === 'online' ? '' : 'gray'}">${stateText}</span></div>
            <div class="field"><label>DIRECCIÓN (VACÍO = MISMO HOST)</label>
              <div class="row"><input id="server-url" type="text" placeholder="wss://tu-servidor.com/ws" value="${esc(this.settings.get('network.server', ''))}" style="flex:1"><button class="btn sm" data-action="server-apply">APLICAR</button></div>
            </div>
            <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
              <button class="btn sm" data-action="connect">CONECTAR</button>
              <button class="btn sm ghost" data-action="panel" data-panel="settings">AJUSTES DE RED</button>
            </div>
            <div class="notice info" style="margin-top:12px">LAN: en el PC anfitrión ejecuta el servidor y usa <b>ws://IP-DEL-ANFITRIÓN:8080/ws</b> en los demás equipos. El servidor muestra su IP al arrancar.</div>
          </div>
          <div class="panel-box pad">
            <h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:8px">SEGURIDAD</h3>
            <div class="faq-item"><b>Servidor autoritativo</b><span>El cliente solo envía intención de movimiento y disparo. El servidor valida posiciones, impactos, vida, munición, recargas, recogibles y resultados.</span></div>
            <div class="faq-item"><b>Salas privadas</b><span>Códigos de 6 caracteres, límite de conexiones, validación de mensajes y reconexión con token temporal.</span></div>
            <div class="faq-item"><b>HTTPS / WSS</b><span>En producción usa HTTPS y WSS. El servidor incluye soporte para certificados; nunca se guardan contraseñas en texto plano.</span></div>
            <div class="faq-item"><b>Sin ventajas de cliente</b><span>La vida, el daño y las bajas se calculan en el servidor. El cliente no puede declarar victorias ni modificar estadísticas online.</span></div>
          </div>
        </div>
      </div>`;
  }

  roomPanel() {
    const r = this.room;
    if (!r) return this.online();
    const me = r.players.find(p => p.id === this.net.id);
    const isHost = r.hostId === this.net.id;
    const max = r.maxPlayers || (r.mode === 'duel' ? 2 : 4);
    const slots = [];
    for (let i = 0; i < max; i++) {
      const p = r.players[i];
      if (p) {
        slots.push(`<div class="lobby-player"><span class="lp-color" style="background:rgb(${(getChar(p.charId).color).join(',')})"></span>
          <div style="flex:1"><b>${esc(p.name)} ${p.host ? '<span class="chip gold" style="padding:1px 4px;font-size:8px">ANFITRIÓN</span>' : ''}</b><small>${getChar(p.charId).name} · ${getWeapon(p.weaponId).name}</small></div>
          <span class="lp-ready ${p.ready ? '' : 'no'}">${p.ready ? 'LISTO' : 'ESPERANDO'}</span></div>`);
      } else {
        slots.push(`<div class="lobby-player empty"><span class="lp-color" style="background:#443a68"></span><div style="flex:1"><b>HUECO LIBRE</b><small>Esperando jugador o bot</small></div></div>`);
      }
    }
    const minPlayers = (r.mode === 'duel' || r.mode === 'ffa') && !r.botFill ? 2 : 1;
    const allReady = r.players.length >= minPlayers && r.players.every(p => p.ready);
    const tournament = r.mode === 'tournament' ? (this.onlineTour || r.tournament) : null;
    return `
      <div class="page-head">
        <div><h2 class="section-title">SALA <em>${esc(r.code)}</em></h2><div class="section-sub">${MODES[r.mode]?.name || r.mode} · ${(r.theme || 'neon').toUpperCase()} · ${r.private ? 'PRIVADA' : 'PÚBLICA'}</div></div>
        <div class="actions"><button class="btn sm" data-action="copy-code" data-code="${r.code}">COPIAR CÓDIGO</button><button class="btn sm danger" data-action="leave-room">SALIR</button></div>
      </div>
      <div class="online-grid">
        <div class="panel-box pad">
          <div class="row between" style="margin-bottom:14px">
            <div><div class="tiny muted">CÓDIGO DE SALA</div><div class="room-code">${r.code}</div></div>
            <div class="net-status"><span class="dot ${this.net.state === 'online' ? 'online' : 'connecting'}"></span>${this.net.state === 'online' ? 'CONECTADO' : 'RECONECTANDO'}${this.net.ping ? ` · ${Math.round(this.net.ping)} ms` : ''}</div>
          </div>
          <div class="lobby-list">${slots.join('')}</div>
          <div class="row between" style="margin-top:16px">
            <button class="btn ${me?.ready ? 'primary' : ''}" data-action="ready">${me?.ready ? 'LISTO ✓' : 'MARCAR LISTO'}</button>
            ${isHost ? `<button class="btn gold" data-action="start-room" ${allReady ? '' : 'disabled'}>INICIAR PARTIDA</button>` : '<span class="small muted">Esperando al anfitrión…</span>'}
          </div>
          ${!allReady ? '<p class="tiny muted" style="margin-top:8px">Todos los jugadores deben marcar LISTO. Si faltan jugadores y el relleno con bots está activo, el anfitrión puede iniciar igualmente.</p>' : ''}
        </div>
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:8px">CONFIGURACIÓN</h3>
          ${isHost ? `
            <div class="field" style="margin-bottom:10px"><label>MODO</label><div class="mode-pills">${Object.values(MODES).map(m => `<button class="mode-pill ${r.mode === m.id ? 'active' : ''}" data-action="room-mode" data-mode="${m.id}">${m.name}</button>`).join('')}</div></div>
            <div class="field" style="margin-bottom:10px"><label>MAPA</label><div class="mode-pills">${['neon', 'desert', 'ice', 'volcano'].map(t => `<button class="mode-pill ${r.theme === t ? 'active' : ''}" data-action="room-theme" data-theme="${t}">${THEMES[t].name}</button>`).join('')}</div></div>
            <div class="option-row"><div class="ol"><b>Rellenar con bots</b><span>Completa los huecos libres al iniciar.</span></div><button class="toggle ${r.botFill ? 'on' : ''}" data-action="room-botfill" data-value="${r.botFill ? '0' : '1'}"></button></div>
          ` : `<p class="small muted">El anfitrión elige el modo y el mapa. Tú puedes cambiar de luchador y arma en la sala.</p>`}
          <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">
            ${CHARACTERS.map(c => `<button class="mode-pill ${me?.charId === c.id ? 'active' : ''}" data-action="room-char" data-id="${c.id}" title="${c.name}">${c.name}</button>`).join('')}
          </div>
          <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">
            ${WEAPONS.map(w => `<button class="mode-pill ${me?.weaponId === w.id ? 'active' : ''}" data-action="room-weapon" data-id="${w.id}">${w.name}</button>`).join('')}
          </div>
          <div class="notice info" style="margin-top:12px">El servidor valida tu selección. Si cambias de luchador, el servidor reinicia tu cargador al empezar.</div>
        </div>
      </div>
      ${tournament ? `<div class="panel-box pad" style="margin-top:16px"><h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:8px">TORNEO ONLINE</h3>${this.bracketHtml(tournament, false)}</div>` : ''}`;
  }

  bindOnline() {
    const code = this.panel.querySelector('#join-code');
    if (code) {
      code.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); this.action('join-room', {}); }
      });
      code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    }
    const server = this.panel.querySelector('#server-url');
    if (server) server.addEventListener('keydown', e => { if (e.key === 'Enter') this.action('server-apply', {}); });
    this.panel.querySelectorAll('[data-online]').forEach(sel => {
      sel.addEventListener('change', () => { this.onlineCfg[sel.dataset.online] = sel.value; });
    });
  }

  setRoom(room) {
    this.room = room;
    this.queueing = false;
    if (room?.tournament) this.onlineTour = room.tournament;
    if (this.current === 'online') this.render();
    this.app.updateRoomBadge?.();
  }

  setQueue(msg) {
    this.queueing = !!msg.searching;
    if (msg.room) this.setRoom(msg.room);
    if (this.current === 'online') this.render();
  }

  setOnlineTournament(t) {
    this.onlineTour = t;
    if (this.current === 'online' || this.current === 'tournaments') this.render();
  }

  connect() {
    if (location.protocol === 'file:') {
      this.app.toast('Abre el juego desde http://localhost:8080 para jugar online', 'red');
      return;
    }
    this.net.connect(this.settings.get('network.server', '') || undefined);
    this.app.toast('Conectando al servidor…');
  }

  createRoom() {
    this.net.createRoom({
      mode: this.onlineCfg.mode, theme: this.onlineCfg.theme,
      private: true, botFill: this.onlineCfg.botFill,
      charId: this.stats.profile.charId, weaponId: this.stats.profile.weaponId,
      customization: this.stats.customization, name: this.stats.profile.name,
    });
    this.app.toast('Creando sala…');
  }

  createOnlineTournament() {
    this.net.connect(this.settings.get('network.server', '') || undefined);
    this.net.createRoom({
      mode: 'tournament', theme: this.localCfg.theme === 'random' ? 'neon' : this.localCfg.theme,
      private: true, botFill: true,
      charId: this.stats.profile.charId, weaponId: this.stats.profile.weaponId,
      customization: this.stats.customization, name: this.stats.profile.name,
    });
    this.show('online');
    this.app.toast('Creando torneo online…');
  }

  // ------------------------------------------------------------ TORNEOS
  tournaments() {
    return `
      <div class="page-head">
        <div><h2 class="section-title">TORNEOS</h2><div class="section-sub">ELIMINACIÓN DIRECTA · BO3 · BO5 · BO7</div></div>
        <div class="actions"><button class="btn sm" data-action="panel" data-panel="local">PARTIDA RÁPIDA</button><button class="btn sm magenta" data-action="tour-online">TORNEO ONLINE</button></div>
      </div>
      ${this.tour ? this.tournamentView() : this.tournamentSetup()}
      <div class="panel-box pad" style="margin-top:16px">
        <h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:8px">HISTORIAL DE TORNEOS</h3>
        ${this.stats.data.tournaments.length ? `<table class="table"><thead><tr><th>FECHA</th><th>TORNEO</th><th>RESULTADO</th><th>CAMPEÓN</th><th>ONLINE</th></tr></thead><tbody>
          ${this.stats.data.tournaments.map(t => `<tr><td>${fmtDate(t.date)}</td><td>${esc(t.name)}</td><td class="${t.result === 'CAMPEÓN' ? 'teal' : t.result.includes('SUBCAMPEÓN') ? 'gold' : ''}">${esc(t.result)}</td><td>${esc(t.champion)}</td><td>${t.online ? 'SÍ' : 'NO'}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty-state">Aún no has disputado ningún torneo. Empieza uno local o crea una sala de torneo online.</div>'}
      </div>`;
  }

  tournamentSetup() {
    return `
      <div class="grid two">
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:26px;letter-spacing:1px">COPA MINION 350</h3>
          <p class="small muted" style="line-height:1.6">Torneo local de 8 participantes: tú contra 7 minions controlados por la CPU. Cuartos al mejor de 3, semifinal al mejor de 5 y final al mejor de 7. Cada asalto se gana llegando a 3 bajas; la serie continúa hasta que alguien consigue la mayoría de asaltos.</p>
          <div class="stat-cards" style="grid-template-columns:repeat(3,1fr);margin:14px 0">
            <div class="stat-card"><div class="k">CUARTOS</div><div class="v" style="font-size:22px">BO3</div></div>
            <div class="stat-card"><div class="k">SEMIFINAL</div><div class="v gold" style="font-size:22px">BO5</div></div>
            <div class="stat-card"><div class="k">FINAL</div><div class="v magenta" style="font-size:22px">BO7</div></div>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn primary xl" data-action="tour-start">EMPEZAR TORNEO</button>
            <button class="btn" data-action="tour-online">TORNEO ONLINE</button>
          </div>
          <div class="notice info" style="margin-top:12px">El torneo guarda el bracket y el historial. Si cierras el juego, el historial de torneos terminados se conserva; el bracket en curso se reinicia.</div>
        </div>
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:10px">FORMATO</h3>
          <div class="faq-item"><b>Cuartos · Bo3</b><span>Gana 2 asaltos antes que tu rival. 8 participantes, 4 combates.</span></div>
          <div class="faq-item"><b>Semifinal · Bo5</b><span>Gana 3 asaltos. Los 4 supervivientes se cruzan.</span></div>
          <div class="faq-item"><b>Final · Bo7</b><span>Gana 4 asaltos para llevarte la Copa Minion 350.</span></div>
          <div class="faq-item"><b>Asaltos</b><span>Cada asalto termina al llegar a 3 bajas. Entre asaltos se restauran vida, munición y posiciones con cuenta atrás.</span></div>
          <div class="faq-item"><b>Desempate</b><span>Si se agota el tiempo, gana quien tenga más asaltos; si persiste el empate, más bajas totales.</span></div>
        </div>
      </div>`;
  }

  startTournament() {
    const names = ['BIT', 'CHISPA', 'TUERCA', 'CABLE', 'PIXEL', 'MOTOR', 'BOMBILLA', 'ENGRANAJE'];
    const chars = CHARACTERS.map(c => c.id);
    const weps = WEAPONS.map(w => w.id);
    const slots = [{
      id: 'you', name: this.stats.profile.name, charId: this.stats.profile.charId,
      weaponId: this.stats.profile.weaponId, bot: false, human: true,
    }];
    for (let i = 0; i < 7; i++) {
      slots.push({
        id: 'b' + i, name: names[i], charId: chars[(i * 3 + 1) % chars.length],
        weaponId: weps[(i * 2 + 1) % weps.length], bot: true, human: false,
      });
    }
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    this.tour = {
      name: 'COPA MINION 350', slots, rounds: [this.makeRound(slots, 3), [], []],
      roundIndex: 0, bestOfs: [3, 5, 7], champion: null, eliminated: false,
      recorded: false, startedAt: Date.now(), theme: this.localCfg.theme === 'random' ? Object.keys(THEMES)[Math.floor(Math.random() * 4)] : this.localCfg.theme,
      roundNames: ['CUARTOS', 'SEMIFINAL', 'FINAL'],
    };
    this.render();
    this.app.toast('Torneo creado: cuartos al mejor de 3');
  }

  makeRound(slots, bestOf) {
    const matches = [];
    for (let i = 0; i < slots.length; i += 2) {
      matches.push({ a: slots[i] || null, b: slots[i + 1] || null, winner: null, scoreA: 0, scoreB: 0, bestOf });
    }
    return matches;
  }

  tournamentView() {
    const t = this.tour;
    const pm = this.playerMatch();
    let status = '';
    if (t.champion) {
      status = t.champion.id === 'you' ? '<span class="teal">¡CAMPEÓN DE LA COPA MINION 350!</span>' : `Campeón: <b>${esc(t.champion.name)}</b>`;
    } else if (t.eliminated) {
      status = '<span class="magenta">Eliminado. Puedes simular el resto del torneo.</span>';
    } else if (pm) {
      status = `Tu próximo combate: <b>${esc(pm.a.id === 'you' ? pm.b.name : pm.a.name)}</b> · ${t.roundNames[t.roundIndex]} · BO${pm.bestOf}`;
    } else {
      status = 'Simulando el resto del bracket…';
    }
    return `
      <div class="panel-box pad" style="margin-bottom:14px">
        <div class="row between" style="flex-wrap:wrap;gap:10px">
          <div><h3 style="font-family:var(--display);font-size:26px;letter-spacing:1px">${esc(t.name)}</h3><div class="small muted">${status}</div></div>
          <div class="row" style="gap:8px">
            ${pm ? `<button class="btn primary" data-action="tour-play">JUGAR ${t.roundNames[t.roundIndex]} · BO${pm.bestOf}</button>` : ''}
            ${t.eliminated && !t.champion ? `<button class="btn" data-action="tour-sim">SIMULAR RESTO</button>` : ''}
            <button class="btn danger" data-action="tour-abandon">ABANDONAR</button>
          </div>
        </div>
      </div>
      <div class="panel-box pad">${this.bracketHtml(t, true)}</div>`;
  }

  playerMatch() {
    const t = this.tour;
    if (!t || t.eliminated || t.champion) return null;
    const round = t.rounds[t.roundIndex];
    if (!round) return null;
    return round.find(m => !m.winner && (m.a?.id === 'you' || m.b?.id === 'you')) || null;
  }

  playTournamentMatch() {
    const t = this.tour;
    const m = this.playerMatch();
    if (!m) return;
    const me = m.a.id === 'you' ? m.a : m.b;
    const opp = m.a.id === 'you' ? m.b : m.a;
    this.app.game.startLocal({
      mode: 'tournament', theme: t.theme, seed: (Math.random() * 1e9) >>> 0,
      targetKills: 3, matchTime: 300, autoEvent: true, difficulty: 1,
      series: { bestOf: m.bestOf },
      modeName: `${t.roundNames[t.roundIndex]} · AL MEJOR DE ${m.bestOf}`,
      players: [
        { name: me.name, charId: me.charId, weaponId: me.weaponId, customization: this.stats.customization, human: true },
        { name: opp.name, charId: opp.charId, weaponId: opp.weaponId, bot: true },
      ],
      tournament: { isFinal: t.roundIndex === 2 },
      finishLabel: 'VOLVER AL BRACKET',
      onFinish: summary => this.tournamentMatchDone(summary, m),
    });
  }

  tournamentMatchDone(summary, match) {
    const t = this.tour;
    if (!t) return;
    const playerWon = summary.won === true;
    match.winner = playerWon ? (match.a.id === 'you' ? match.a : match.b) : (match.a.id === 'you' ? match.b : match.a);
    const sw = summary.series?.wins || [0, 0];
    match.scoreA = match.a.id === 'you' ? sw[0] : sw[1];
    match.scoreB = match.a.id === 'you' ? sw[1] : sw[0];
    // simular los demás combates de la ronda
    for (const m of t.rounds[t.roundIndex]) {
      if (!m.winner && m.a && m.b) this.simulateMatch(m);
    }
    if (!playerWon) t.eliminated = true;
    this.advanceBracket();
    if (t.eliminated) {
      this.simulateRest();
      this.app.toast('Has sido eliminado del torneo', 'red');
    } else if (t.champion) {
      this.app.toast(t.champion.id === 'you' ? '¡CAMPEÓN DE LA COPA MINION 350!' : 'Torneo finalizado');
    } else {
      this.app.toast(`Ronda completada. Siguiente: ${t.roundNames[t.roundIndex]}`);
    }
    this.render();
  }

  simulateMatch(m) {
    const power = s => getChar(s.charId).hp + getChar(s.charId).damage * 2 + getChar(s.charId).speed * 2;
    const pa = power(m.a), pb = power(m.b);
    const aWins = Math.random() < pa / (pa + pb);
    const need = Math.ceil(m.bestOf / 2);
    m.scoreA = aWins ? need : Math.floor(Math.random() * need);
    m.scoreB = aWins ? Math.floor(Math.random() * need) : need;
    m.winner = aWins ? m.a : m.b;
  }

  advanceBracket() {
    const t = this.tour;
    for (let r = 0; r < 3; r++) {
      const round = t.rounds[r];
      if (!round.length) continue;
      if (round.every(m => m.winner)) {
        if (r === 2) {
          t.champion = round[0].winner;
          this.recordTournament();
          continue;
        }
        if (!t.rounds[r + 1].length) {
          const winners = round.map(m => m.winner);
          t.rounds[r + 1] = this.makeRound(winners, t.bestOfs[r + 1]);
        }
        if (t.roundIndex === r) t.roundIndex = r + 1;
      } else if (t.roundIndex === r) {
        // ronda actual
      }
    }
    if (t.champion) t.recorded = true;
  }

  simulateRest() {
    const t = this.tour;
    if (!t) return;
    for (let r = t.roundIndex; r < 3; r++) {
      const round = t.rounds[r];
      for (const m of round) {
        if (!m.winner && m.a && m.b) this.simulateMatch(m);
      }
      if (round.every(m => m.winner) && r < 2) {
        if (!t.rounds[r + 1].length) {
          t.rounds[r + 1] = this.makeRound(round.map(m => m.winner), t.bestOfs[r + 1]);
        }
      }
    }
    t.roundIndex = 2;
    const final = t.rounds[2][0];
    if (final?.winner) t.champion = final.winner;
    this.recordTournament();
    this.render();
  }

  recordTournament() {
    const t = this.tour;
    if (!t || t.recorded) return;
    t.recorded = true;
    let result = 'PARTICIPANTE';
    if (t.champion) result = t.champion.id === 'you' ? 'CAMPEÓN' : (t.eliminated ? 'ELIMINADO' : 'SUBCAMPEÓN');
    if (t.eliminated && !t.champion) result = 'ELIMINADO';
    if (t.champion && t.champion.id !== 'you' && t.eliminated) result = 'ELIMINADO';
    this.stats.recordTournament({
      name: t.name, champion: t.champion?.name || '—', result,
      players: t.slots.map(s => s.name),
      rounds: t.rounds.map(r => r.map(m => ({ a: m.a?.name, b: m.b?.name, scoreA: m.scoreA, scoreB: m.scoreB, winner: m.winner?.name }))),
    });
  }

  bracketHtml(t, local) {
    const cols = ['CUARTOS · BO3', 'SEMIFINAL · BO5', 'FINAL · BO7'];
    const html = t.rounds.map((round, r) => {
      const matches = round.length ? round.map(m => {
        const aWin = m.winner && m.winner.id === m.a?.id;
        const bWin = m.winner && m.winner.id === m.b?.id;
        const isMeA = m.a?.id === 'you' || m.a?.id === this.net.id;
        const isMeB = m.b?.id === 'you' || m.b?.id === this.net.id;
        return `<div class="match-box">
          <div class="mp ${aWin ? 'win' : m.winner ? 'lose' : ''}"><span>${esc(m.a?.name || '—')}${isMeA ? ' <span class="teal">(TÚ)</span>' : ''}</span><b>${m.scoreA || 0}</b></div>
          <div class="mp ${bWin ? 'win' : m.winner ? 'lose' : ''}"><span>${esc(m.b?.name || '—')}${isMeB ? ' <span class="teal">(TÚ)</span>' : ''}</span><b>${m.scoreB || 0}</b></div>
        </div>`;
      }).join('') : '<div class="match-box" style="opacity:.35"><div class="mp"><span>Por determinar</span></div><div class="mp"><span>Por determinar</span></div></div>';
      return `<div class="bracket-col"><h5>${cols[r]}</h5>${matches}</div>`;
    }).join('');
    return `<div class="bracket">${html}
      <div class="bracket-col"><h5>CAMPEÓN</h5>
        <div class="champion-box">${t.champion ? `<div style="font-size:34px">🏆</div><b style="font-family:var(--display);font-size:22px;letter-spacing:1px;color:var(--gold)">${esc(t.champion.name)}</b><div class="small muted">${esc(t.name)}</div>` : '<div style="font-size:30px;opacity:.4">🏆</div><div class="small muted">Por decidir</div>'}</div>
      </div></div>`;
  }

  // ------------------------------------------------------------ ESTADÍSTICAS
  statsPanel() {
    const s = this.stats.data;
    const o = s.overall;
    const favC = this.stats.favoriteChar(), favW = this.stats.favoriteWeapon();
    const acc = this.stats.accuracy();
    const achievements = [
      ['firstWin', 'Primera victoria'], ['streak5', 'Racha de 5'], ['kills50', '50 bajas'],
      ['accuracy60', 'Precisión 60 %'], ['boss', 'Jefe derrotado'], ['tournament', 'Campeón de torneo'],
    ];
    return `
      <div class="page-head">
        <div><h2 class="section-title">ESTADÍSTICAS</h2><div class="section-sub">LOCALES Y ONLINE · GUARDADAS EN ESTE NAVEGADOR</div></div>
        <div class="actions"><button class="btn sm" data-action="export-stats">EXPORTAR</button><button class="btn sm" data-action="import-stats">IMPORTAR</button><button class="btn sm danger" data-action="reset-stats">BORRAR</button><input id="import-stats-file" type="file" accept="application/json" style="display:none"></div>
      </div>
      <div class="stat-cards">
        <div class="stat-card"><div class="k">PARTIDAS</div><div class="v">${o.matches}</div></div>
        <div class="stat-card"><div class="k">VICTORIAS</div><div class="v">${o.wins}</div></div>
        <div class="stat-card"><div class="k">DERROTAS</div><div class="v magenta">${o.losses}</div></div>
        <div class="stat-card"><div class="k">K/D</div><div class="v gold">${this.stats.kd().toFixed(2)}</div></div>
        <div class="stat-card"><div class="k">BAJAS</div><div class="v">${o.kills}</div></div>
        <div class="stat-card"><div class="k">MUERTES</div><div class="v magenta">${o.deaths}</div></div>
        <div class="stat-card"><div class="k">PRECISIÓN</div><div class="v gold">${Math.round(acc * 100)}%</div></div>
        <div class="stat-card"><div class="k">TIEMPO JUGADO</div><div class="v" style="font-size:23px">${formatTime(o.playTime)}</div></div>
      </div>
      <div class="grid two" style="margin-top:14px">
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:10px">FAVORITOS</h3>
          <div class="row" style="gap:14px;margin-bottom:12px">
            <div class="stat-card" style="flex:1"><div class="k">LUCHADOR FAVORITO</div><div class="v" style="font-size:22px">${favC ? getChar(favC).name : '—'}</div></div>
            <div class="stat-card" style="flex:1"><div class="k">ARMA FAVORITA</div><div class="v gold" style="font-size:22px">${favW ? getWeapon(favW).name : '—'}</div></div>
          </div>
          <table class="table"><thead><tr><th>LUCHADOR</th><th>PARTIDAS</th><th>BAJAS</th><th>MUERTES</th><th>VICTORIAS</th></tr></thead><tbody>
            ${Object.entries(s.perChar).sort((a, b) => b[1].matches - a[1].matches).map(([id, v]) => `<tr><td>${getChar(id).name}</td><td>${v.matches}</td><td>${v.kills}</td><td>${v.deaths}</td><td class="teal">${v.wins}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin datos todavía.</td></tr>'}
          </tbody></table>
        </div>
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:10px">RÉCORDS Y LOGROS</h3>
          <div class="stat-cards" style="grid-template-columns:repeat(2,1fr)">
            <div class="stat-card"><div class="k">MEJOR RACHA</div><div class="v">${s.records.bestStreak}</div></div>
            <div class="stat-card"><div class="k">MÁS BAJAS</div><div class="v gold">${s.records.bestKills}</div></div>
            <div class="stat-card"><div class="k">MEJOR PRECISIÓN</div><div class="v gold">${Math.round(s.records.bestAccuracy * 100)}%</div></div>
            <div class="stat-card"><div class="k">PARTIDA MÁS LARGA</div><div class="v" style="font-size:22px">${formatTime(s.records.longestMatch)}</div></div>
          </div>
          <div class="row wrap" style="gap:7px;margin-top:14px">
            ${achievements.map(([id, name]) => `<span class="chip ${s.achievements[id] ? '' : 'gray'}">${s.achievements[id] ? '✓' : '·'} ${name}</span>`).join('')}
          </div>
          <div class="row between" style="margin-top:14px"><span class="small muted">Online: ${o.onlineMatches} partidas · ${o.onlineWins} victorias</span><span class="chip">${s.history.length} EN HISTORIAL</span></div>
        </div>
      </div>
      <div class="panel-box pad" style="margin-top:14px">
        <h3 style="font-family:var(--display);font-size:22px;letter-spacing:1px;margin-bottom:10px">HISTORIAL DE PARTIDAS</h3>
        ${s.history.length ? `<table class="table"><thead><tr><th>FECHA</th><th>MODO</th><th>MAPA</th><th>RESULTADO</th><th>POS.</th><th>BAJAS</th><th>MUERTES</th><th>PRECISIÓN</th><th>DURACIÓN</th></tr></thead><tbody>
          ${s.history.slice(0, 18).map(h => `<tr><td>${fmtDate(h.date)}</td><td>${esc(h.modeName || h.mode)}${h.online ? ' <span class="chip" style="padding:1px 4px;font-size:8px">ONLINE</span>' : ''}</td><td>${(h.theme || '').toUpperCase()}</td><td class="${h.result === 'victoria' ? 'teal' : h.result === 'derrota' ? 'magenta' : 'gold'}">${h.result.toUpperCase()}</td><td>${h.place}º</td><td>${h.kills}</td><td>${h.deaths}</td><td>${Math.round((h.accuracy || 0) * 100)}%</td><td>${formatTime(h.duration)}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty-state">Todavía no hay partidas registradas. Juega una partida local o online para empezar tu historial.</div>'}
      </div>`;
  }

  // ------------------------------------------------------------ AJUSTES
  settingsPanel() {
    const tabs = [
      ['camera', 'CÁMARA'], ['controls', 'CONTROLES'], ['graphics', 'GRÁFICOS'],
      ['audio', 'AUDIO'], ['game', 'JUEGO'], ['network', 'RED'], ['save', 'GUARDADO'],
    ];
    const body = {
      camera: () => this.settingsCamera(), controls: () => this.settingsControls(),
      graphics: () => this.settingsGraphics(), audio: () => this.settingsAudio(),
      game: () => this.settingsGame(), network: () => this.settingsNetwork(),
      save: () => this.settingsSave(),
    }[this.settingsTab] || (() => this.settingsCamera());
    return `
      <div class="page-head">
        <div><h2 class="section-title">CONFIGURACIÓN</h2><div class="section-sub">TODOS LOS AJUSTES SE GUARDAN AUTOMÁTICAMENTE</div></div>
        <div class="actions"><button class="btn sm" data-action="export-settings">EXPORTAR</button><button class="btn sm" data-action="import-settings">IMPORTAR</button><input id="import-settings-file" type="file" accept="application/json" style="display:none"></div>
      </div>
      <div class="settings-layout">
        <div class="settings-tabs">
          ${tabs.map(([id, name]) => `<button class="settings-tab ${this.settingsTab === id ? 'active' : ''}" data-action="settings-tab" data-tab="${id}">${name}</button>`).join('')}
          <button class="settings-tab" data-action="reset-settings" data-section="">RESTAURAR TODO</button>
        </div>
        <div class="settings-panel">${body()}</div>
      </div>`;
  }

  settingsCamera() {
    const c = this.settings.get('camera', {});
    return `
      <h3>CÁMARA</h3><div class="hint">Ajustes de visión en primera persona. El motor de raycasting no admite tercera persona; no se ofrece una opción falsa.</div>
      <div class="option-row"><div class="ol"><b>Modo de cámara</b><span>Vista en primera persona con raycaster y billboards.</span></div><span class="chip">PRIMERA PERSONA</span></div>
      ${sliderRow('Campo de visión', 'FOV horizontal en grados. Más FOV = más visión y algo de distorsión.', 'camera.fov', c.fov, 60, 100, 1, '°')}
      ${sliderRow('Sensibilidad horizontal', 'Multiplicador del ratón al girar.', 'camera.sensX', c.sensX, 0.2, 2.5, 0.05)}
      ${sliderRow('Sensibilidad vertical', 'Multiplicador del ratón al mirar arriba/abajo.', 'camera.sensY', c.sensY, 0.2, 2, 0.05)}
      ${toggleRow('Invertir eje vertical', 'Invierte el movimiento vertical del ratón.', 'camera.invertY', c.invertY)}
      ${toggleRow('Balanceo de cámara', 'Movimiento sutil al caminar y correr.', 'camera.bob', c.bob)}
      ${toggleRow('Sacudida al recibir daño', 'La cámara vibra al impacto y al disparar.', 'camera.shake', c.shake)}
      <div class="notice info" style="margin-top:14px">La cámara usa la posición y el ángulo validados por el servidor. En online hay predicción local para que el ratón responda al instante.</div>`;
  }

  settingsControls() {
    const p1 = this.settings.get('controls.p1', {});
    const p2 = this.settings.get('controls.p2', {});
    const conf1 = findConflicts(p1), conf2 = findConflicts(p2);
    const cross = [];
    for (const [a, k1] of Object.entries(p1)) {
      if (a === 'pause') continue; // la pausa es global y comparte tecla a propósito
      for (const [b, k2] of Object.entries(p2)) {
        if (b === 'pause') continue;
        if (k1 && k1 === k2) cross.push(`${ACTION_LABELS[a]} (P1) y ${ACTION_LABELS[b]} (P2) usan ${keyLabel(k1)}`);
      }
    }
    const list = (player, map, conf) => `
      <div class="panel-box pad" style="box-shadow:none;margin-top:12px">
        <div class="row between"><h4 style="font-family:var(--display);font-size:20px;letter-spacing:1px;color:${player === 'p1' ? 'var(--teal)' : 'var(--magenta)'}">JUGADOR ${player === 'p1' ? '1' : '2'}</h4><button class="btn sm" data-action="reset-controls" data-player="${player}">RESTAURAR</button></div>
        ${Object.keys(ACTION_LABELS).map(a => `<div class="keybind-row"><span>${ACTION_LABELS[a]}</span><button class="key-btn ${conf[a] ? 'conflict' : ''}" data-action="rebind" data-player="${player}" data-key="${a}">${keyLabel(map[a])}</button></div>`).join('')}
      </div>`;
    return `
      <h3>CONTROLES</h3><div class="hint">Pulsa un botón de tecla y luego la tecla deseada. ESC cancela la captura.</div>
      <div class="option-row"><div class="ol"><b>Ratón para P1</b><span>Bloqueo de puntero y apuntado con ratón.</span></div><button class="toggle ${this.settings.get('controls.mouse') ? 'on' : ''}" data-action="toggle" data-setting="controls.mouse"></button></div>
      <div class="option-row"><div class="ol"><b>Gamepad API</b><span>Mando conectado para P1 o P2. Sticks y gatillos.</span></div><button class="toggle ${this.settings.get('controls.gamepad') ? 'on' : ''}" data-action="toggle" data-setting="controls.gamepad"></button></div>
      ${sliderRow('Zona muerta del mando', 'Umbral mínimo de los sticks.', 'controls.gamepadDeadzone', this.settings.get('controls.gamepadDeadzone'), 0.05, 0.4, 0.01)}
      <div class="small muted" style="margin-top:6px">Mando detectado: ${esc(this.input.gamepadStatus())}</div>
      ${conf1 && Object.keys(conf1).length || conf2 && Object.keys(conf2).length ? `<div class="notice" style="margin-top:10px">Hay conflictos dentro de un mismo jugador: ${Object.entries({ ...conf1, ...conf2 }).map(([a, b]) => `${ACTION_LABELS[a]} ↔ ${b.join(', ')}`).join(' · ')}</div>` : ''}
      ${cross.length ? `<div class="notice" style="margin-top:10px">Conflicto entre jugadores: ${cross.slice(0, 4).join(' · ')}</div>` : ''}
      ${list('p1', p1, conf1)}
      ${list('p2', p2, conf2)}
      <div class="notice info" style="margin-top:12px">P2 por defecto: flechas para moverse/girar, <b>,</b> y <b>.</b> para lateral, <b>CTRL DER</b> disparar, <b>/</b> habilidad, <b>RETROCESO</b> recargar.</div>`;
  }

  settingsGraphics() {
    const g = this.settings.get('graphics', {});
    return `
      <h3>GRÁFICOS</h3><div class="hint">El renderizador usa Canvas 2D con resolución interna escalable. Si notas tirones, baja la calidad.</div>
      <div class="option-row"><div class="ol"><b>Calidad</b><span>Resolución interna, distancia y partículas.</span></div>
        <div class="seg">${QUALITY_NAMES.map((n, i) => `<button class="${g.quality === i ? 'active' : ''}" data-action="set-quality" data-value="${i}">${n}</button>`).join('')}</div>
      </div>
      ${sliderRow('Escala de resolución', 'Multiplica la resolución interna del raycaster.', 'graphics.resolution', g.resolution, 0.6, 1.3, 0.1, 'x')}
      <div class="option-row"><div class="ol"><b>Límite de FPS</b><span>0 = sin límite (vsync del navegador).</span></div>
        <select data-setting="graphics.fpsLimit" style="width:110px">${[0, 30, 60, 120].map(v => `<option value="${v}" ${g.fpsLimit === v ? 'selected' : ''}>${v || 'SIN LÍMITE'}</option>`).join('')}</select>
      </div>
      <div class="option-row"><div class="ol"><b>Pantalla completa</b><span>También con F11.</span></div><button class="toggle ${document.fullscreenElement ? 'on' : ''}" data-action="fullscreen"></button></div>
      <div class="option-row"><div class="ol"><b>VSync</b><span>Controlado por el navegador; no se puede forzar desde JavaScript.</span></div><span class="chip gray">AUTOMÁTICO</span></div>
      ${sliderRow('Distancia máxima', 'Más distancia = más arena visible y menos rendimiento.', 'graphics.maxDist', g.maxDist, 18, 38, 1)}
      ${toggleRow('Sombras', 'Sombras proyectadas bajo jugadores y objetos.', 'graphics.shadows', g.shadows)}
      ${toggleRow('Efectos', 'Explosiones, chispas, haces y números de daño.', 'graphics.effects', g.effects)}
      ${toggleRow('Partículas', 'Chispas ambientales y de impacto.', 'graphics.particles', g.particles)}
      ${toggleRow('Suavizado de imagen', 'Interpolación al escalar el canvas 3D.', 'graphics.antialias', g.antialias)}
      <div class="notice info" style="margin-top:12px">Resolución actual: ${this.app.game.renderer ? this.app.game.renderer.width + ' × ' + this.app.game.renderer.height : 'se aplica al entrar en partida'}.</div>`;
  }

  settingsAudio() {
    const a = this.settings.get('audio', {});
    return `
      <h3>AUDIO</h3><div class="hint">Música y 11 efectos originales del juego, con paneo espacial.</div>
      ${sliderRow('Volumen general', 'Afecta a música y efectos.', 'audio.master', a.master, 0, 1, 0.05)}
      ${sliderRow('Música', 'Bucle de la banda sonora original.', 'audio.music', a.music, 0, 1, 0.05)}
      ${sliderRow('Efectos', 'Impactos, recogibles, cuenta atrás y muertes.', 'audio.sfx', a.sfx, 0, 1, 0.05)}
      ${sliderRow('Armas', 'Volumen relativo de disparos e impactos.', 'audio.weapons', a.weapons, 0, 1, 0.05)}
      ${toggleRow('Silenciar música', 'Mantiene los efectos activos.', 'audio.muteMusic', a.muteMusic)}
      ${toggleRow('Silenciar efectos', 'Mantiene la música activa.', 'audio.muteSfx', a.muteSfx)}
      <div class="row" style="margin-top:14px;gap:8px"><button class="btn" data-action="test-sound">PROBAR EFECTO</button><button class="btn ghost" data-action="toggle" data-setting="audio.muteMusic">${a.muteMusic ? 'ACTIVAR MÚSICA' : 'SILENCIAR MÚSICA'}</button></div>
      <div class="notice info" style="margin-top:12px">El navegador requiere una interacción para iniciar el audio. Pulsa cualquier botón si no suena al entrar.</div>`;
  }

  settingsGame() {
    const g = this.settings.get('game', {});
    return `
      <h3>JUEGO</h3><div class="hint">HUD, ayudas visuales y dificultad de los bots locales.</div>
      ${toggleRow('Minimapa', 'Mapa de la arena con jugadores y recogibles.', 'game.minimap', g.minimap)}
      ${toggleRow('Indicadores de daño', 'Viñeta roja al recibir golpes.', 'game.damageIndicators', g.damageIndicators)}
      ${toggleRow('Números de daño', 'Cantidad de daño flotante sobre el objetivo.', 'game.damageNumbers', g.damageNumbers)}
      ${toggleRow('Mostrar FPS', 'Contador de rendimiento.', 'game.showFps', g.showFps)}
      ${toggleRow('Mostrar ping', 'Latencia de red en partidas online.', 'game.showPing', g.showPing)}
      ${toggleRow('Punto de mira', 'Mira central.', 'game.crosshair', g.crosshair)}
      <div class="option-row"><div class="ol"><b>Estilo de mira</b><span>Punto, cruz o círculo.</span></div><div class="seg">${[['dot', 'PUNTO'], ['cross', 'CRUZ'], ['circle', 'CÍRCULO']].map(([id, n]) => `<button class="${g.crosshairStyle === id ? 'active' : ''}" data-action="crosshair-style" data-value="${id}">${n}</button>`).join('')}</div></div>
      ${sliderRow('Escala del HUD', 'Tamaño de la interfaz en partida.', 'game.hudScale', g.hudScale, 0.8, 1.3, 0.05, 'x')}
      <div class="option-row"><div class="ol"><b>Dificultad de bots</b><span>Fácil, normal o difícil. También se puede cambiar en Jugar Local.</span></div><div class="seg">${['FÁCIL', 'NORMAL', 'DIFÍCIL'].map((n, i) => `<button class="${g.difficulty === i ? 'active' : ''}" data-action="set-difficulty" data-value="${i}">${n}</button>`).join('')}</div></div>
      ${toggleRow('Eventos automáticos', 'Lluvia de cajas, doble daño, minions rápidos, arena oscura y caos.', 'game.autoEvent', g.autoEvent)}
      <div class="notice info" style="margin-top:12px">Los eventos tienen aviso, sonido y duración. Puedes desactivarlos aquí o en la configuración de partida local.</div>`;
  }

  settingsNetwork() {
    const n = this.settings.get('network', {});
    const st = this.net.state;
    return `
      <h3>RED</h3><div class="hint">Conexión con el servidor autoritativo. El modo local no necesita red.</div>
      <div class="field"><label>DIRECCIÓN DEL SERVIDOR</label><div class="row"><input id="server-url" type="text" value="${esc(n.server || '')}" placeholder="wss://servidor.com/ws" style="flex:1"><button class="btn sm" data-action="server-apply">APLICAR</button></div></div>
      <div class="option-row"><div class="ol"><b>Reconexión automática</b><span>Si se cae la conexión, intenta volver a la sala con tu token temporal.</span></div><button class="toggle ${n.reconnect ? 'on' : ''}" data-action="toggle" data-setting="network.reconnect"></button></div>
      <div class="option-row"><div class="ol"><b>Calidad de red</b><span>Retardo de interpolación de snapshots.</span></div><select data-setting="network.quality" style="width:130px">${[['auto', 'AUTO'], ['low', 'BAJA LATENCIA'], ['high', 'SUAVE']].map(([v, l]) => `<option value="${v}" ${n.quality === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="row between" style="margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:10px;background:rgba(20,13,42,.6)">
        <div class="net-status"><span class="dot ${st === 'online' ? 'online' : st === 'connecting' || st === 'reconnecting' ? 'connecting' : ''}"></span>${st.toUpperCase()}${this.net.ping ? ` · ${Math.round(this.net.ping)} ms` : ''}</div>
        <button class="btn sm" data-action="connect">CONECTAR</button>
      </div>
      <div class="notice info" style="margin-top:12px"><b>LAN:</b> ejecuta el servidor en el PC anfitrión y usa <b>ws://IP:8080/ws</b>. <b>Internet:</b> publica el servidor detrás de HTTPS/WSS; el cliente usa automáticamente <b>wss://tu-dominio/ws</b> si la página es HTTPS.</div>
      <div class="notice" style="margin-top:10px">Nunca se envían contraseñas. Los tokens de reconexión son aleatorios y caducan. El servidor valida todos los mensajes y limita las conexiones por IP.</div>`;
  }

  settingsSave() {
    const used = (() => { try { return (JSON.stringify(localStorage).length / 1024).toFixed(1); } catch (e) { return '?'; } })();
    return `
      <h3>GUARDADO</h3><div class="hint">Ajustes, perfil, personalización y estadísticas se guardan en localStorage.</div>
      <div class="stat-cards" style="grid-template-columns:repeat(2,1fr)">
        <div class="stat-card"><div class="k">PERFIL</div><div class="v" style="font-size:22px">${esc(this.stats.profile.name)}</div></div>
        <div class="stat-card"><div class="k">ALMACENAMIENTO</div><div class="v" style="font-size:22px">${used} KB</div></div>
      </div>
      <div class="row wrap" style="gap:8px;margin-top:14px">
        <button class="btn" data-action="export-settings">EXPORTAR AJUSTES</button>
        <button class="btn" data-action="import-settings">IMPORTAR AJUSTES</button>
        <button class="btn" data-action="export-stats">EXPORTAR ESTADÍSTICAS</button>
        <button class="btn" data-action="import-stats">IMPORTAR ESTADÍSTICAS</button>
      </div>
      <div class="row wrap" style="gap:8px;margin-top:12px">
        <button class="btn danger" data-action="reset-settings" data-section="">RESTAURAR AJUSTES</button>
        <button class="btn danger" data-action="reset-stats">BORRAR ESTADÍSTICAS</button>
      </div>
      <div class="notice info" style="margin-top:14px">Los archivos exportados son JSON legibles. Puedes copiarlos a otro navegador con IMPORTAR. No contienen contraseñas ni datos personales.</div>
      <div class="notice" style="margin-top:10px">Si el navegador borra los datos del sitio, se perderán ajustes y estadísticas. Exporta una copia si quieres conservarlos.</div>`;
  }

  rebind(player, key, el) {
    if (!el) return;
    el.classList.add('capturing');
    el.textContent = 'PULSA UNA TECLA…';
    const cancel = e => {
      if (e.code === 'Escape') {
        this.input.cancelCapture();
        window.removeEventListener('keydown', cancel, true);
        this.render();
      }
    };
    window.addEventListener('keydown', cancel, true);
    this.input.captureNext(code => {
      window.removeEventListener('keydown', cancel, true);
      this.settings.set(`controls.${player}.${key}`, code);
      const map = this.settings.get(`controls.${player}`);
      const conf = findConflicts(map);
      this.render();
      if (conf[key]) this.app.toast(`Conflicto: ${ACTION_LABELS[key]} comparte tecla con ${conf[key].join(', ')}`, 'red');
      else this.app.toast(`${ACTION_LABELS[key]} → ${keyLabel(code)}`);
    });
  }

  resetControls(player) {
    if (player) this.settings.set(`controls.${player}`, { ...KEY_DEFAULTS[player] });
    else { this.settings.set('controls.p1', { ...KEY_DEFAULTS.p1 }); this.settings.set('controls.p2', { ...KEY_DEFAULTS.p2 }); }
    this.render();
    this.app.toast('Controles restaurados');
  }

  // ------------------------------------------------------------ AYUDA
  help() {
    const p1 = this.settings.get('controls.p1', {});
    const p2 = this.settings.get('controls.p2', {});
    return `
      <div class="page-head">
        <div><h2 class="section-title">AYUDA</h2><div class="section-sub">CONTROLES, MODOS, MULTIJUGADOR Y SOLUCIÓN DE PROBLEMAS</div></div>
        <div class="actions"><button class="btn sm primary" data-action="quick-local">JUGAR</button></div>
      </div>
      <div class="help-grid">
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:23px;letter-spacing:1px;margin-bottom:10px">CONTROLES</h3>
          <div class="row" style="gap:20px;flex-wrap:wrap">
            <div><div class="chip" style="margin-bottom:8px">JUGADOR 1</div>
              <div class="key-list">${Object.keys(ACTION_LABELS).map(a => `<span class="keycap">${keyLabel(p1[a])}</span><span>${ACTION_LABELS[a]}</span>`).join('')}</div>
            </div>
            <div><div class="chip magenta" style="margin-bottom:8px">JUGADOR 2</div>
              <div class="key-list">${Object.keys(ACTION_LABELS).map(a => `<span class="keycap">${keyLabel(p2[a])}</span><span>${ACTION_LABELS[a]}</span>`).join('')}</div>
            </div>
          </div>
          <div class="notice info" style="margin-top:12px">Puedes reasignar todas las teclas en CONFIGURACIÓN → CONTROLES. También se admite mando mediante Gamepad API.</div>
        </div>
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:23px;letter-spacing:1px;margin-bottom:10px">CÓMO JUGAR</h3>
          <div class="faq-item"><b>Objetivo</b><span>Consigue 5 bajas antes que tus rivales o ten más bajas cuando acabe el tiempo (3 minutos).</span></div>
          <div class="faq-item"><b>Reaparición</b><span>Al morir reapareces a los 2,6 segundos con invulnerabilidad temporal.</span></div>
          <div class="faq-item"><b>Recogibles</b><span>Vida +45, daño x2, turbo, escudo, munición infinita, súper velocidad, invisibilidad y vida completa.</span></div>
          <div class="faq-item"><b>Habilidades</b><span>Cada luchador tiene una habilidad activa (F) y una pasiva. Mira la ficha en LUCHADORES.</span></div>
          <div class="faq-item"><b>Eventos</b><span>Lluvia de cajas, doble daño, minions rápidos, arena oscura y caos total. Aviso, sonido y duración visibles.</span></div>
          <div class="faq-item"><b>Torneos</b><span>Cuartos Bo3, semifinal Bo5 y final Bo7. Cada asalto se gana con 3 bajas.</span></div>
        </div>
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:23px;letter-spacing:1px;margin-bottom:10px">MULTIJUGADOR</h3>
          <div class="faq-item"><b>Salas privadas</b><span>Crea una sala, comparte el código de 6 caracteres y espera a que todos marquen LISTO.</span></div>
          <div class="faq-item"><b>Partida rápida</b><span>Entra en la primera sala pública con hueco. Puedes cancelar la búsqueda.</span></div>
          <div class="faq-item"><b>LAN sin internet</b><span>Ejecuta el servidor en un PC y conecta los demás por IP local. No hace falta servicio en la nube.</span></div>
          <div class="faq-item"><b>Reconexión</b><span>Si se cae la red, el cliente intenta volver a la misma sala con un token temporal. El servidor guarda tu sitio unos segundos.</span></div>
          <div class="faq-item"><b>Servidor</b><span>El servidor Node está incluido. Consulta la documentación para desplegarlo con HTTPS/WSS.</span></div>
        </div>
        <div class="panel-box pad">
          <h3 style="font-family:var(--display);font-size:23px;letter-spacing:1px;margin-bottom:10px">PROBLEMAS FRECUENTES</h3>
          <div class="faq-item"><b>No suena el audio</b><span>El navegador exige una interacción. Pulsa JUGAR o cualquier botón; revisa el volumen en AJUSTES → AUDIO.</span></div>
          <div class="faq-item"><b>Va lento</b><span>Baja la calidad a BAJA, reduce la escala de resolución y la distancia máxima. Cierra otras pestañas con canvas.</span></div>
          <div class="faq-item"><b>No conecta online</b><span>Comprueba que el servidor está arrancado y la dirección es correcta. En HTTPS debe ser WSS; en HTTP, WS.</span></div>
          <div class="faq-item"><b>No puedo girar</b><span>Haz clic en la pantalla para capturar el ratón. ESC libera el puntero y abre la pausa.</span></div>
          <div class="faq-item"><b>Captura de pantalla</b><span>Pulsa F12 durante la partida o usa el botón CAPTURA de la pausa. Se descarga un PNG con la vista y el HUD.</span></div>
          <div class="faq-item"><b>Pantalla completa</b><span>F11 o el botón ⛶. Algunos navegadores requieren pulsar una tecla.</span></div>
        </div>
      </div>
      <div class="panel-box pad" style="margin-top:14px">
        <div class="row between" style="flex-wrap:wrap;gap:10px">
          <div><b>MINION ARENA 350 v2.0.0</b><div class="small muted">Juego web HTML5 + Canvas 2D + WebSockets. Conserva el original en Python como respaldo. Sprites, música y efectos originales.</div></div>
          <div class="row" style="gap:6px"><span class="chip">CHROME</span><span class="chip">EDGE</span><span class="chip">FIREFOX</span></div>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------ utilidades
  download(name, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}

function toggleRow(label, desc, path, value) {
  return `<div class="option-row"><div class="ol"><b>${label}</b><span>${desc}</span></div><button class="toggle ${value ? 'on' : ''}" data-action="toggle" data-setting="${path}"></button></div>`;
}
function sliderRow(label, desc, path, value, min, max, step, suffix = '') {
  const display = suffix === '%' || path.startsWith('audio.') ? Math.round((value ?? 0) * 100) + '%' : (value ?? 0) + suffix;
  return `<div class="option-row"><div class="ol"><b>${label}</b><span>${desc}</span></div>
    <div class="range-line" style="width:230px"><input type="range" min="${min}" max="${max}" step="${step}" value="${value ?? min}" data-setting="${path}"><output>${display}</output></div></div>`;
}

