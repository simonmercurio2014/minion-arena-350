// MINION ARENA 350 v2.0 — constantes compartidas cliente/servidor
export const VERSION = '2.0.0';
export const TITLE = 'MINION ARENA 350';

export const GRID = 100;
export const TILE = 3.5;
export const ARENA_UNITS = GRID * TILE; // 350
export const PLAYER_RADIUS = 0.5;
export const PLAYER_HEIGHT = 1.8;
export const WALL_HEIGHT = TILE;
export const FOV = (74 * Math.PI) / 180;
export const MAX_DIST = 36;
export const FOG_COLOR = [24, 18, 46];

export const TARGET_KILLS = 5;
export const MATCH_TIME = 180;
export const RESPAWN_TIME = 2.6;
export const TURN_SPEED = 2.75;
export const COUNTDOWN = 3;
export const NET_TICK = 1 / 30;
export const NET_SNAPSHOT = 1 / 20;
export const MAX_PLAYERS = 4;

export const TEAM_COLORS = [
  [56, 226, 194], [255, 84, 148], [255, 199, 86], [96, 160, 255],
];

export const COLORS = {
  teal: [56, 226, 194], magenta: [255, 84, 148], gold: [255, 199, 86],
  cream: [247, 241, 228], muted: [170, 160, 205], red: [255, 88, 98],
  green: [108, 228, 142], blue: [96, 160, 255], purple: [176, 110, 255],
  ink: [13, 9, 26], orange: [255, 140, 50], ice: [140, 230, 255],
};

export const QUALITY = {
  0: { name: 'BAJA', scale: 0.28, maxDist: 26, particles: 0.35, sprites: true },
  1: { name: 'MEDIA', scale: 0.42, maxDist: 36, particles: 0.7, sprites: true },
  2: { name: 'ALTA', scale: 0.58, maxDist: 44, particles: 1.0, sprites: true },
};

export const THEMES = {
  neon: {
    id: 'neon', name: 'NEÓN', desc: 'La arena original: púrpura, turquesa y oro.',
    wall: { 1: [86, 76, 138], 2: [150, 100, 52], 3: [44, 178, 168] },
    skyTop: [46, 32, 88], skyBottom: [19, 14, 38],
    floorTop: [17, 13, 34], floorBottom: [44, 32, 72],
    fog: [24, 18, 46], accent: [56, 226, 194], blocks: 22, energy: 8,
    hazard: null, hazardTiles: 0,
  },
  desert: {
    id: 'desert', name: 'DESIERTO', desc: 'Ruinas de arena, cajas de madera y sol abrasador.',
    wall: { 1: [176, 138, 86], 2: [122, 86, 48], 3: [72, 190, 170] },
    skyTop: [92, 52, 28], skyBottom: [38, 22, 18],
    floorTop: [72, 50, 30], floorBottom: [130, 96, 58],
    fog: [58, 38, 26], accent: [255, 199, 86], blocks: 18, energy: 7,
    hazard: null, hazardTiles: 0,
  },
  ice: {
    id: 'ice', name: 'HIELO', desc: 'Pasillos helados, reflejos azules y suelo resbaladizo.',
    wall: { 1: [120, 170, 220], 2: [90, 140, 190], 3: [140, 240, 255] },
    skyTop: [28, 52, 88], skyBottom: [10, 18, 34],
    floorTop: [24, 44, 70], floorBottom: [96, 150, 190],
    fog: [22, 38, 62], accent: [140, 230, 255], blocks: 16, energy: 8,
    hazard: 5, hazardTiles: 26,
  },
  volcano: {
    id: 'volcano', name: 'VOLCÁN', desc: 'Roca negra, lava incandescente y columnas de fuego.',
    wall: { 1: [92, 56, 56], 2: [132, 62, 40], 3: [255, 120, 40] },
    skyTop: [70, 14, 14], skyBottom: [20, 6, 8],
    floorTop: [34, 14, 14], floorBottom: [82, 30, 20],
    fog: [44, 12, 12], accent: [255, 140, 50], blocks: 24, energy: 8,
    hazard: 4, hazardTiles: 22,
  },
};

export const PICKUPS = {
  vida: { id: 'vida', label: 'VIDA +45', short: 'VIDA', color: [96, 232, 138], respawn: 14, icon: 'heart' },
  rayo: { id: 'rayo', label: 'DAÑO x2', short: 'RAYO', color: [255, 196, 70], respawn: 16, icon: 'bolt' },
  turbo: { id: 'turbo', label: 'TURBO', short: 'TURBO', color: [96, 172, 255], respawn: 16, icon: 'clock' },
  escudo: { id: 'escudo', label: 'ESCUDO 5s', short: 'ESCUDO', color: [120, 220, 255], respawn: 18, icon: 'shield' },
  municion: { id: 'municion', label: 'MUNICIÓN INFINITA 8s', short: 'MUNICIÓN', color: [255, 230, 120], respawn: 18, icon: 'ammo' },
  super: { id: 'super', label: 'SÚPER VELOCIDAD 8s', short: 'SÚPER', color: [255, 120, 240], respawn: 18, icon: 'speed' },
  invis: { id: 'invis', label: 'INVISIBILIDAD 7s', short: 'INVISIBLE', color: [180, 160, 255], respawn: 20, icon: 'eye' },
  full: { id: 'full', label: 'VIDA COMPLETA', short: 'VIDA FULL', color: [80, 255, 160], respawn: 24, icon: 'star' },
};

export const EVENTS = {
  cajas: { id: 'cajas', name: 'LLUVIA DE CAJAS', desc: 'Caen suministros por toda la arena.', duration: 12, color: [255, 199, 86], sound: 'turbo' },
  doble: { id: 'doble', name: 'DOBLE DAÑO', desc: 'Todo el daño se duplica.', duration: 15, color: [255, 84, 148], sound: 'escudo' },
  rapidos: { id: 'rapidos', name: 'MINIONS RÁPIDOS', desc: 'Todos se mueven más rápido.', duration: 15, color: [96, 172, 255], sound: 'turbo' },
  oscura: { id: 'oscura', name: 'ARENA OSCURA', desc: 'La visibilidad se reduce.', duration: 15, color: [140, 110, 220], sound: 'derrota' },
  caos: { id: 'caos', name: 'CAOS TOTAL', desc: 'Todos los eventos a la vez.', duration: 12, color: [255, 120, 40], sound: 'muerte' },
};

export const MODES = {
  duel: { id: 'duel', name: 'DUELO 1 VS 1', players: 2, teams: false, desc: 'Cinco bajas o tres minutos. El clásico.' },
  ffa: { id: 'ffa', name: 'TODOS CONTRA TODOS', players: 4, teams: false, desc: 'Cuatro luchadores, sin aliados.' },
  survival: { id: 'survival', name: 'SUPERVIVENCIA', players: 2, teams: true, desc: 'Oleadas cooperativas de minions.' },
  boss: { id: 'boss', name: 'MODO JEFE', players: 2, teams: true, desc: 'Cooperativo contra el Minion Gigante.' },
  tournament: { id: 'tournament', name: 'TORNEO', players: 4, teams: false, desc: 'Eliminación directa: Bo3, Bo5 y Bo7.' },
};

export const KEY_DEFAULTS = {
  p1: {
    fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
    strafeL: 'KeyQ', strafeR: 'KeyE', fire: 'Space', reload: 'KeyR',
    sprint: 'ShiftLeft', ability: 'KeyF', use: 'KeyC', pause: 'Escape',
  },
  p2: {
    fwd: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
    strafeL: 'Comma', strafeR: 'Period', fire: 'ControlRight', reload: 'Backspace',
    sprint: 'ShiftRight', ability: 'Slash', use: 'KeyM', pause: 'Escape',
  },
};

export const ACTION_LABELS = {
  fwd: 'Avanzar', back: 'Retroceder', left: 'Girar izquierda', right: 'Girar derecha',
  strafeL: 'Lateral izquierdo', strafeR: 'Lateral derecho', fire: 'Disparar',
  reload: 'Recargar', sprint: 'Correr', ability: 'Habilidad especial',
  use: 'Interactuar', pause: 'Pausar',
};

export const DEFAULT_SETTINGS = {
  version: 2,
  language: 'es',
  profile: 0,
  camera: {
    mode: 'fp', fov: 74, sensX: 1, sensY: 0.8, invertY: false,
    smoothing: 0.35, turnSpeed: 1, distance: 8, bob: true, shake: true,
  },
  controls: {
    p1: { ...KEY_DEFAULTS.p1 },
    p2: { ...KEY_DEFAULTS.p2 },
    mouse: true, gamepad: true, gamepadDeadzone: 0.18,
  },
  graphics: {
    quality: 1, resolution: 1, fpsLimit: 0, fullscreen: false,
    vsync: true, maxDist: 36, shadows: true, effects: true,
    particles: true, antialias: true,
  },
  audio: {
    master: 0.9, music: 0.55, sfx: 0.75, weapons: 0.8,
    muteMusic: false, muteSfx: false,
  },
  game: {
    minimap: true, damageIndicators: true, damageNumbers: true,
    showFps: false, showPing: true, crosshair: true,
    crosshairStyle: 'dot', hudScale: 1, difficulty: 1, autoEvent: true,
  },
  network: {
    server: '', region: 'auto', reconnect: true, quality: 'auto',
  },
  statsProfile: 'local',
};

export const LANGS = {
  es: {
    play: 'JUGAR', local: 'JUGAR LOCAL', online: 'JUGAR ONLINE',
    fighters: 'LUCHADORES', weapons: 'ARMAS', customize: 'PERSONALIZACIÓN',
    tournaments: 'TORNEOS', stats: 'ESTADÍSTICAS', settings: 'CONFIGURACIÓN',
    help: 'AYUDA', back: 'VOLVER', start: 'INICIAR', cancel: 'CANCELAR',
    createRoom: 'CREAR SALA', joinRoom: 'UNIRSE', quickMatch: 'PARTIDA RÁPIDA',
    roomCode: 'CÓDIGO DE SALA', players: 'JUGADORES', ready: 'LISTO',
    waiting: 'ESPERANDO', connecting: 'CONECTANDO', connected: 'CONECTADO',
    disconnected: 'DESCONECTADO', reconnecting: 'RECONECTANDO',
    victory: 'VICTORIA', defeat: 'DERROTA', draw: 'EMPATE',
    restart: 'REVANCHA', menu: 'MENÚ', leave: 'SALIR',
  },
  en: {
    play: 'PLAY', local: 'PLAY LOCAL', online: 'PLAY ONLINE',
    fighters: 'FIGHTERS', weapons: 'WEAPONS', customize: 'CUSTOMIZE',
    tournaments: 'TOURNAMENTS', stats: 'STATS', settings: 'SETTINGS',
    help: 'HELP', back: 'BACK', start: 'START', cancel: 'CANCEL',
    createRoom: 'CREATE ROOM', joinRoom: 'JOIN', quickMatch: 'QUICK MATCH',
    roomCode: 'ROOM CODE', players: 'PLAYERS', ready: 'READY',
    waiting: 'WAITING', connecting: 'CONNECTING', connected: 'CONNECTED',
    disconnected: 'DISCONNECTED', reconnecting: 'RECONNECTING',
    victory: 'VICTORY', defeat: 'DEFEAT', draw: 'DRAW',
    restart: 'REMATCH', menu: 'MENU', leave: 'LEAVE',
  },
};
