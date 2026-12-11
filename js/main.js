// Punto de entrada: carga recursos, crea la aplicación y arranca los menús.
import { Sim } from '../shared/sim.js';
import { CHARACTERS } from '../shared/characters.js';
import { WEAPONS } from '../shared/weapons.js';
import { THEMES } from '../shared/constants.js';
import { Settings } from './settings.js';
import { Stats } from './stats.js';
import { InputManager } from './input.js';
import { AudioEngine } from './audio.js';
import { NetClient } from './net.js';
import { Game } from './game.js';
import { Menus } from './menus.js';
import { Renderer } from './renderer.js';
import { Assets } from './assets.js';

const TIPS = [
  'Consejo: el rayo duplica tu daño durante 9 segundos.',
  'Consejo: el escudo reduce el daño recibido un 50 % durante 5 segundos.',
  'Consejo: la munición infinita te permite disparar sin recargar durante 8 segundos.',
  'Consejo: los mapas de HIELO tienen zonas resbaladizas que aumentan tu velocidad.',
  'Consejo: el VOLCÁN tiene lava que quema si te quedas encima.',
  'Consejo: puedes reasignar todas las teclas en CONFIGURACIÓN → CONTROLES.',
  'Consejo: en torneos, cada asalto se gana con 3 bajas.',
  'Consejo: el FANTASMA puede volverse invisible; los bots lo pierden de vista.',
  'Consejo: el TANQUE recibe un 18 % menos de daño, pero se mueve despacio.',
  'Consejo: el arma de rebote permite disparar contra las paredes y sorprender.',
  'Consejo: pulsa TAB en partida para ver la tabla de posiciones.',
  'Consejo: comparte el código de 6 caracteres para invitar a tus amigos.',
];

const settings = new Settings();
const stats = new Stats();
const input = new InputManager(settings);
const audio = new AudioEngine(settings);
const net = new NetClient(settings);

const app = {
  settings, stats, input, audio, net,
  game: null, menus: null,
  showPanel(name) {
    this.menus.show(name);
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.panel === name));
    const panel = document.getElementById('panel');
    if (panel) panel.scrollTop = 0;
  },
  refreshProfile() {
    const p = stats.profile;
    settings.set('profileName', p.name, true);
    const c = CHARACTERS.find(x => x.id === p.charId) || CHARACTERS[0];
    const w = WEAPONS.find(x => x.id === p.weaponId) || WEAPONS[0];
    const avatar = document.getElementById('profile-avatar');
    const name = document.getElementById('profile-name');
    const sub = document.getElementById('profile-sub');
    if (avatar) avatar.textContent = (p.name || 'I').slice(0, 1).toUpperCase();
    if (name) name.textContent = p.name;
    if (sub) sub.textContent = `${c.name} · ${w.name}`;
    const chip = document.getElementById('profile-chip');
    if (chip) chip.title = `${stats.data.overall.wins} victorias · ${stats.data.overall.kills} bajas · ${stats.data.overall.matches} partidas`;
  },
  toast(html, color = '') {
    const cont = document.getElementById('toast-container');
    if (!cont) return;
    const el = document.createElement('div');
    el.className = 'toast ' + color;
    el.innerHTML = html;
    cont.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 3600);
  },
  async toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        settings.set('graphics.fullscreen', true, true);
      } else {
        await document.exitFullscreen();
        settings.set('graphics.fullscreen', false, true);
      }
    } catch (e) {
      this.toast('El navegador no permite pantalla completa en este momento', 'red');
    }
  },
  showRoomAfterMatch() {
    this.showPanel('online');
  },
  updateRoomBadge() { /* el estado de sala se muestra en el panel online */ },
};

const game = new Game(app);
app.game = game;
const menus = new Menus(app);
app.menus = menus;
// Acceso de depuración desde la consola del navegador (no afecta al juego).
window.__minion = app;

// ------------------------------------------------------------ topbar
function updateServerPill() {
  const pill = document.getElementById('server-pill');
  const text = document.getElementById('server-pill-text');
  const dot = pill?.querySelector('.dot');
  if (!pill || !text || !dot) return;
  const st = net.state;
  dot.className = 'dot ' + (st === 'online' ? 'online' : st === 'connecting' || st === 'reconnecting' ? 'connecting' : 'offline');
  if (st === 'online') text.textContent = net.ping ? `ONLINE · ${Math.round(net.ping)} ms` : 'ONLINE';
  else if (st === 'connecting') text.textContent = 'CONECTANDO';
  else if (st === 'reconnecting') text.textContent = 'RECONECTANDO';
  else text.textContent = 'MODO LOCAL';
}

function updateMusicButton() {
  const b = document.getElementById('btn-music');
  if (!b) return;
  const muted = settings.get('audio.muteMusic', false);
  b.classList.toggle('off', muted);
  b.title = muted ? 'Activar música (M)' : 'Silenciar música (M)';
}

function bindTopbar() {
  document.querySelectorAll('.nav-item').forEach(b => {
    b.addEventListener('click', () => app.showPanel(b.dataset.panel));
  });
  document.querySelector('.brand')?.addEventListener('click', () => app.showPanel('home'));
  document.getElementById('btn-fullscreen')?.addEventListener('click', () => app.toggleFullscreen());
  document.getElementById('btn-music')?.addEventListener('click', () => {
    audio.ensure();
    const muted = audio.toggleMusicMute();
    if (!muted) audio.startMusic();
    updateMusicButton();
    app.toast(muted ? 'Música silenciada' : 'Música activada');
  });
  input.onToggleMusic = () => {
    if (game.active) return;
    audio.ensure();
    const muted = audio.toggleMusicMute();
    if (!muted) audio.startMusic();
    updateMusicButton();
  };
  input.onToggleFullscreen = () => app.toggleFullscreen();
}

// ------------------------------------------------------------ red
net.on('status', () => updateServerPill());
net.on('ping', () => updateServerPill());
net.on('open', () => {
  updateServerPill();
  if (!game.active) app.toast('Conectado al servidor', '');
});
net.on('welcome', () => updateServerPill());
net.on('room', room => {
  menus.setRoom(room);
  updateServerPill();
  // Si la sala vuelve al lobby mientras mostramos resultados, el anfitrión
  // ha lanzado una revancha: cerramos los resultados y volvemos a la sala.
  if (room && room.state === 'lobby' && game.active && game.finished) {
    game.cleanup();
    app.showRoomAfterMatch();
    app.toast('El anfitrión ha iniciado una revancha', 'gold');
  }
});
net.on('queue', msg => menus.setQueue(msg));
net.on('left', msg => {
  menus.setRoom(null);
  menus.queueing = false;
  if (msg && msg.reason) app.toast(msg.reason, 'red');
});
net.on('tournament', t => menus.setOnlineTournament(t));
net.on('error', msg => {
  app.toast(msg.message || 'Error de red', 'red');
  updateServerPill();
});
net.on('close', () => {
  updateServerPill();
  if (net.inRoom) app.toast('Conexión perdida. Intentando reconectar…', 'red');
});
net.on('kicked', msg => {
  menus.setRoom(null);
  app.toast(msg.message || 'Has sido expulsado de la sala', 'red');
});

// ------------------------------------------------------------ teclado global
window.addEventListener('keydown', e => {
  if (game.active) return;
  const tag = document.activeElement?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (typing) return;
  if (e.code === 'Escape') {
    if (menus.current !== 'home') { e.preventDefault(); app.showPanel('home'); }
  } else if (e.code === 'Tab') {
    e.preventDefault();
    const panels = ['home', 'local', 'online', 'fighters', 'weapons', 'customize', 'tournaments', 'stats', 'settings', 'help'];
    const idx = panels.indexOf(menus.current);
    app.showPanel(panels[(idx + 1) % panels.length]);
  } else if (e.code === 'KeyM') {
    audio.ensure();
    const muted = audio.toggleMusicMute();
    if (!muted) audio.startMusic();
    updateMusicButton();
  } else if (e.code === 'F11') {
    e.preventDefault();
    app.toggleFullscreen();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.active && !game.online && !game.paused && !game.finished) game.pause();
});

// ------------------------------------------------------------ fondo animado de los menús
let menuSim = null;
let menuRenderer = null;
let menuCanvas = null;
let menuThemeTimer = 0;
let menuLast = 0;
let menuAcc = 0;

function createMenuSim(themeId = null) {
  const theme = themeId || Object.keys(THEMES)[Math.floor(Math.random() * 4)];
  const players = [];
  for (let i = 0; i < 4; i++) {
    const c = CHARACTERS[(i * 2 + Math.floor(Math.random() * 8)) % CHARACTERS.length];
    const w = WEAPONS[(i + Math.floor(Math.random() * 6)) % WEAPONS.length];
    players.push({
      name: ['BIT', 'CHISPA', 'TUERCA', 'PIXEL'][i], charId: c.id, weaponId: w.id,
      bot: true, difficulty: 1 + (i % 2), team: i,
    });
  }
  const sim = new Sim({
    mode: 'ffa', theme, seed: (Math.random() * 1e9) >>> 0, players,
    autoEvent: false, countdown: 0, matchTime: 999,
  });
  sim.countdown = 0;
  sim.state = 'playing';
  return sim;
}

function initMenuBackground() {
  menuCanvas = document.getElementById('menu-bg');
  if (!menuCanvas) return;
  menuRenderer = new Renderer(menuCanvas, settings, Assets);
  menuRenderer.resize(window.innerWidth, window.innerHeight, 0.38);
  menuSim = createMenuSim();
  menuThemeTimer = 0;
  menuLast = performance.now();
  requestAnimationFrame(menuLoop);
}

function menuLoop(t) {
  if (!menuSim || !menuRenderer) return;
  requestAnimationFrame(menuLoop);
  const dt = Math.min(0.1, (t - menuLast) / 1000);
  menuLast = t;
  if (game.active) return;
  menuAcc += dt;
  let steps = 0;
  while (menuAcc >= 1 / 30 && steps < 3) {
    menuSim.step(1 / 30);
    menuAcc -= 1 / 30;
    steps++;
  }
  menuThemeTimer += dt;
  if (menuThemeTimer > 38) {
    menuThemeTimer = 0;
    menuSim = createMenuSim();
    menuAcc = 0;
  }
  const w = window.innerWidth, h = window.innerHeight;
  if (menuRenderer.cssW !== w || menuRenderer.cssH !== h) menuRenderer.resize(w, h, 0.38);
  menuRenderer.setTheme(menuSim.themeId);
  const center = 175;
  const ang = t * 0.00008;
  const radius = 20;
  const x = center + Math.cos(ang) * radius;
  const y = center + Math.sin(ang) * radius;
  const cam = {
    x, y, ang: Math.atan2(center - y, center - x) + Math.PI / 2,
    pitch: 0.02 + Math.sin(t * 0.0002) * 0.02, playerId: '__menu__',
  };
  menuRenderer.renderWorld({ x: 0, y: 0, w: menuRenderer.width, h: menuRenderer.height }, cam, menuSim, { maxDist: 28, vignette: true });
}

// ------------------------------------------------------------ carga inicial
async function boot() {
  bindTopbar();
  app.refreshProfile();
  updateMusicButton();
  updateServerPill();
  menus.show('home');

  const progress = document.getElementById('loading-progress');
  const status = document.getElementById('loading-status');
  const tip = document.getElementById('loading-tip');
  let tipIdx = Math.floor(Math.random() * TIPS.length);
  tip.textContent = TIPS[tipIdx];
  const tipTimer = setInterval(() => {
    tipIdx = (tipIdx + 1) % TIPS.length;
    if (tip) tip.textContent = TIPS[tipIdx];
  }, 3200);

  try {
    await Assets.load(p => {
      if (progress) progress.style.width = Math.round(p * 100) + '%';
      if (status) status.textContent = p < 0.6 ? 'Cargando sprites y audio…' : 'Preparando la arena…';
    });
  } catch (e) {
    console.error(e);
    if (status) status.textContent = 'Algunos recursos no se pudieron cargar. El juego seguirá con lo disponible.';
  }
  clearInterval(tipTimer);
  if (progress) progress.style.width = '100%';
  if (status) status.textContent = '¡LISTO!';
  setTimeout(() => {
    document.getElementById('loading')?.classList.add('done');
    document.getElementById('menu-shell')?.classList.remove('hidden');
    initMenuBackground();
    app.showPanel('home');
    audio.ensure();
    audio.startMusic();
  }, 420);

  // Reconexión automática tras recargar: si este navegador ya tenía sesión,
  // el servidor conserva la plaza unos segundos y el hello la reanuda.
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    if (sessionStorage.getItem('minionarena.token')) {
      setTimeout(() => net.connect(), 500);
    }
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(reg => {
      // Busca una versión nueva en cada arranque; el nuevo SW toma el control
      // de inmediato y la siguiente carga ya usa el código actualizado.
      reg.update().catch(() => {});
    }).catch(() => {});
  }
}

boot();
