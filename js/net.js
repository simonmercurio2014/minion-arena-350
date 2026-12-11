// Cliente WebSocket: salas, reconexión, ping e interpolación de snapshots.
import { wrapAngle, lerp } from '../shared/math.js';

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

export class NetClient {
  constructor(settings) {
    this.settings = settings;
    this.ws = null;
    this.state = 'offline';
    this.id = null;
    this.token = sessionStorage.getItem('minionarena.token') || null;
    this.room = null;
    this.lastSnapshot = null;
    this.snapshots = [];
    this.ping = 0;
    this.handlers = new Map();
    this.reconnectAttempts = 0;
    this.wantReconnect = false;
    this.manualClose = false;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.lastSend = 0;
    this.pendingQueue = [];
    this.inRoom = false;
    this.url = settings.get('network.server', '') || wsUrl();
    this.lastPong = 0;
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
    return () => this.handlers.get(event).delete(fn);
  }

  emit(event, data) {
    for (const fn of this.handlers.get(event) || []) {
      try { fn(data); } catch (e) { console.error('net handler', e); }
    }
  }

  setState(state, detail) {
    this.state = state;
    this.emit('status', { state, detail, ping: this.ping });
  }

  connect(url = null) {
    if (url) this.url = url;
    if (!this.url) this.url = wsUrl();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.manualClose = false;
    this.setState('connecting');
    let ws;
    try { ws = new WebSocket(this.url); } catch (e) {
      this.setState('error', 'No se pudo abrir la conexión');
      this.emit('error', { message: 'Dirección de servidor no válida.' });
      return;
    }
    this.ws = ws;
    const timeout = setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        try { ws.close(); } catch (e) { /* nada */ }
      }
    }, 7000);

    ws.onopen = () => {
      clearTimeout(timeout);
      this.reconnectAttempts = 0;
      this.setState('online');
      this.emit('open');
      this.send({ t: 'hello', token: this.token, name: this.settings.get('profileName', '') });
      this.startPing();
      if (this.inRoom && this.token) this.send({ t: 'resume', token: this.token, code: this.room?.code });
      const q = this.pendingQueue; this.pendingQueue = [];
      for (const msg of q) this.send(msg);
    };
    ws.onmessage = ev => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      this.handle(msg);
    };
    ws.onerror = () => {
      this.emit('error', { message: 'Error de conexión con el servidor.' });
    };
    ws.onclose = ev => {
      clearTimeout(timeout);
      this.stopPing();
      this.setState('offline');
      this.emit('close', ev);
      if (ev && ev.code === 4001) {
        // Otra pestaña ha tomado la sesión: no reconectar en bucle.
        this.manualClose = true;
        this.inRoom = false;
        this.room = null;
        this.emit('kicked', { message: 'La sesión se ha abierto en otra pestaña.' });
        return;
      }
      if (this.inRoom && !this.manualClose && this.settings.get('network.reconnect', true)) {
        this.scheduleReconnect();
      }
    };
  }

  scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectAttempts++;
    const delay = Math.min(12000, 800 * Math.pow(1.7, this.reconnectAttempts));
    this.setState('reconnecting', Math.round(delay / 1000));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      this.send({ t: 'ping', ts: performance.now() });
    }, 2000);
    this.send({ t: 'ping', ts: performance.now() });
  }

  stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  handle(msg) {
    switch (msg.t) {
      case 'welcome':
        this.id = msg.id;
        if (msg.token) { this.token = msg.token; sessionStorage.setItem('minionarena.token', msg.token); }
        this.emit('welcome', msg);
        break;
      case 'room':
        this.room = msg.room;
        this.inRoom = true;
        this.emit('room', msg.room);
        break;
      case 'left':
        this.room = null;
        this.inRoom = false;
        this.emit('left');
        break;
      case 'start':
        this.snapshots = [];
        this.emit('start', msg);
        break;
      case 'snapshot': {
        const now = performance.now();
        this.lastSnapshot = msg.world;
        this.snapshots.push({ time: now, world: msg.world });
        if (this.snapshots.length > 24) this.snapshots.shift();
        this.emit('snapshot', msg);
        break;
      }
      case 'finished':
        this.emit('finished', msg);
        break;
      case 'tournament':
        this.emit('tournament', msg);
        break;
      case 'queue':
        this.emit('queue', msg);
        break;
      case 'pong':
        if (Number.isFinite(msg.ts)) {
          const rtt = performance.now() - msg.ts;
          this.ping = this.ping ? this.ping * 0.7 + rtt * 0.3 : rtt;
        }
        this.emit('ping', this.ping);
        break;
      case 'error':
        this.emit('error', msg);
        break;
      case 'kicked':
        this.inRoom = false;
        this.room = null;
        this.emit('kicked', msg);
        break;
      default:
        break;
    }
  }

  send(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (obj.t !== 'input' && obj.t !== 'ping') this.pendingQueue.push(obj);
      return false;
    }
    try { this.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  sendInput(input) {
    const now = performance.now();
    if (now - this.lastSend < 30) return;
    this.lastSend = now;
    this.send({ t: 'input', input });
  }

  createRoom(opts) { this.send({ t: 'create', ...opts }); }
  joinRoom(code, opts = {}) { this.send({ t: 'join', code: String(code).toUpperCase().slice(0, 6), ...opts }); }
  quickMatch(opts = {}) { this.send({ t: 'quick', ...opts }); }
  leave() {
    this.send({ t: 'leave' });
    this.inRoom = false;
    this.room = null;
    this.snapshots = [];
  }
  ready(ready) { this.send({ t: 'ready', ready }); }
  select(data) { this.send({ t: 'select', ...data }); }
  config(data) { this.send({ t: 'config', ...data }); }
  start() { this.send({ t: 'start' }); }
  rematch() { this.send({ t: 'rematch' }); }
  disconnect() {
    this.manualClose = true;
    this.inRoom = false;
    this.wantReconnect = false;
    this.stopPing();
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.ws) { try { this.ws.close(); } catch (e) { /* nada */ } }
    this.ws = null;
    this.setState('offline');
  }

  // Devuelve el mundo interpolado ~100 ms en el pasado.
  getWorld(delay = null) {
    if (delay == null) {
      const q = this.settings.get('network.quality', 'auto');
      delay = q === 'low' ? 45 : q === 'high' ? 150 : 90;
    }
    if (!this.snapshots.length) return this.lastSnapshot;
    const target = performance.now() - delay;
    let a = this.snapshots[0], b = null;
    for (let i = this.snapshots.length - 1; i >= 0; i--) {
      if (this.snapshots[i].time <= target) { a = this.snapshots[i]; b = this.snapshots[i + 1] || null; break; }
      a = this.snapshots[i];
    }
    if (!b || b.time <= a.time) return a.world;
    const t = Math.max(0, Math.min(1, (target - a.time) / (b.time - a.time)));
    return interpolateWorld(a.world, b.world, t);
  }
}

function lerpAngle(a, b, t) {
  return a + wrapAngle(b - a) * t;
}

function interpolateWorld(a, b, t) {
  if (!a) return b;
  if (!b) return a;
  const players = b.players.map(pb => {
    const pa = a.players.find(x => x.id === pb.id);
    if (!pa) return pb;
    return {
      ...pb,
      x: lerp(pa.x, pb.x, t),
      y: lerp(pa.y, pb.y, t),
      ang: lerpAngle(pa.ang, pb.ang, t),
      pitch: lerp(pa.pitch || 0, pb.pitch || 0, t),
      hp: lerp(pa.hp, pb.hp, t),
      bob: lerp(pa.bob || 0, pb.bob || 0, t),
      recoil: lerp(pa.recoil || 0, pb.recoil || 0, t),
      muzzle: pb.muzzle || 0,
      respawnT: pb.respawnT,
    };
  });
  const projectiles = b.projectiles.map(pb => {
    const pa = a.projectiles.find(x => x.id === pb.id);
    if (!pa) return pb;
    return { ...pb, x: lerp(pa.x, pb.x, t), y: lerp(pa.y, pb.y, t) };
  });
  return { ...b, players, projectiles };
}
