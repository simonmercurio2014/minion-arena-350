// Entrada de teclado, ratón y mandos. Soporta reasignación y detección de conflictos.
import { ACTION_LABELS } from '../shared/constants.js';
import { clamp } from '../shared/math.js';

export const KEY_NAMES = {
  Space: 'ESPACIO', Escape: 'ESC', Enter: 'ENTER', ShiftLeft: 'SHIFT IZQ', ShiftRight: 'SHIFT DER',
  ControlLeft: 'CTRL IZQ', ControlRight: 'CTRL DER', AltLeft: 'ALT IZQ', AltRight: 'ALT DER',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backspace: 'RETROCESO', Tab: 'TAB', CapsLock: 'BLOQ MAYÚS', Backquote: '`',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
  Minus: '-', Equal: '=', Backslash: '\\', IntlBackslash: '\\', Insert: 'INSERT', Delete: 'SUPR',
  Home: 'INICIO', End: 'FIN', PageUp: 'RE PÁG', PageDown: 'AV PÁG', NumpadEnter: 'ENTER NUM',
  NumpadAdd: '+ NUM', NumpadSubtract: '- NUM', NumpadMultiply: '* NUM', NumpadDivide: '/ NUM',
};

export function keyLabel(code) {
  if (!code) return '—';
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
  if (code.startsWith('F') && code.length <= 3) return code;
  return code.toUpperCase();
}

export function findConflicts(map) {
  const byKey = new Map();
  for (const [action, key] of Object.entries(map)) {
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(action);
  }
  const conflicts = {};
  for (const [key, actions] of byKey) {
    if (actions.length > 1) for (const a of actions) conflicts[a] = actions.filter(x => x !== a).map(x => ACTION_LABELS[x] || x);
  }
  return conflicts;
}

export class InputManager {
  constructor(settings) {
    this.settings = settings;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.buttons = new Set();
    this.pointerLocked = false;
    this.enabled = false;
    this.captureCb = null;
    this.captureTarget = null;
    this.aim = { p1: 0, p2: 0 };
    this.pitch = { p1: 0, p2: 0 };
    this.gamepadIndex = { p1: null, p2: null };
    this.lastGamepad = { p1: null, p2: null };
    this.gamepadActive = false;
    this.listeners = [];
    this.canvas = null;
    this.onPause = null;
    this.onToggleFullscreen = null;
    this.onToggleMusic = null;
    this.onActionKey = null;
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', e => {
      if (this.captureCb) {
        e.preventDefault();
        if (e.code !== 'Escape') {
          const cb = this.captureCb;
          this.captureCb = null;
          cb(e.code);
        } else {
          this.captureCb = null;
          if (this.onCaptureCancel) this.onCaptureCancel();
        }
        return;
      }
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (e.code === 'Escape' && this.onPause) this.onPause();
      if (e.code === 'F11') { e.preventDefault(); this.onToggleFullscreen?.(); }
      if (e.code === 'KeyM' && !this.enabled) this.onToggleMusic?.();
      if (this.onActionKey) this.onActionKey(e.code, e);
      if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.buttons.clear(); });
    document.addEventListener('mousemove', e => {
      if (!this.pointerLocked) return;
      this.mouseDX += e.movementX || 0;
      this.mouseDY += e.movementY || 0;
    });
    document.addEventListener('mousedown', e => {
      if (e.button === 0) this.buttons.add('fire');
      if (e.button === 2) this.buttons.add('aim');
    });
    document.addEventListener('mouseup', e => {
      if (e.button === 0) this.buttons.delete('fire');
      if (e.button === 2) this.buttons.delete('aim');
    });
    document.addEventListener('contextmenu', e => { if (this.pointerLocked) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (!this.pointerLocked && this.enabled && this.onPointerUnlock) this.onPointerUnlock();
    });
    window.addEventListener('gamepadconnected', e => {
      this.gamepadActive = true;
      this._assignGamepad(e.gamepad.index);
    });
    window.addEventListener('gamepaddisconnected', e => {
      if (this.gamepadIndex.p1 === e.gamepad.index) this.gamepadIndex.p1 = null;
      if (this.gamepadIndex.p2 === e.gamepad.index) this.gamepadIndex.p2 = null;
    });
  }

  _assignGamepad(index) {
    if (this.gamepadIndex.p1 == null) this.gamepadIndex.p1 = index;
    else if (this.gamepadIndex.p2 == null) this.gamepadIndex.p2 = index;
  }

  attach(canvas) {
    this.canvas = canvas;
    canvas.addEventListener('click', () => {
      if (this.enabled && !this.pointerLocked) this.requestLock();
    });
  }

  requestLock() {
    if (!this.canvas) return;
    const p = this.canvas.requestPointerLock?.({ unadjustedMovement: true });
    if (p && p.catch) p.catch(() => this.canvas.requestPointerLock?.());
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  captureNext(cb) {
    this.captureCb = cb;
  }

  cancelCapture() { this.captureCb = null; }

  setAim(playerIndex, angle) {
    const k = playerIndex === 0 ? 'p1' : 'p2';
    this.aim[k] = angle;
  }

  getAim(playerIndex) {
    return this.aim[playerIndex === 0 ? 'p1' : 'p2'];
  }

  resetFrame() {
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.pressed.clear();
  }

  wasPressed(code) { return this.pressed.has(code); }

  keyDown(code) { return this.keys.has(code); }

  _pad(index) {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (this.gamepadIndex.p1 == null && this.gamepadIndex.p2 == null && pads) {
      for (const p of pads) if (p && p.connected) this._assignGamepad(p.index);
    }
    const slot = index === 0 ? 'p1' : 'p2';
    const idx = this.gamepadIndex[slot];
    if (idx == null) return null;
    const pad = pads && pads[idx];
    if (!pad || !pad.connected) { this.gamepadIndex[slot] = null; return null; }
    return pad;
  }

  connectedGamepads() {
    if (!navigator.getGamepads) return [];
    return [...navigator.getGamepads()].filter(p => p && p.connected).map(p => ({ index: p.index, id: p.id, mapping: p.mapping }));
  }

  getInput(playerIndex, opts = {}) {
    const slot = playerIndex === 0 ? 'p1' : 'p2';
    const map = this.settings.get(`controls.${slot}`, {});
    const useMouse = opts.mouse !== false && playerIndex === 0 && this.settings.get('controls.mouse', true);
    const usePad = opts.gamepad !== false && this.settings.get('controls.gamepad', true);
    const out = {
      fwd: false, back: false, left: false, right: false,
      strafeL: false, strafeR: false, fire: false, reload: false,
      sprint: false, ability: false, use: false, ang: null, pitch: null, mouseLook: false,
    };
    if (!this.enabled) return out;

    for (const [action, code] of Object.entries(map)) {
      if (!code) continue;
      if (action === 'pause') continue;
      if (this.keys.has(code)) out[action] = true;
    }
    if (useMouse && this.pointerLocked) {
      const sens = this.settings.get('camera.sensX', 1) * 0.0022;
      const sensY = this.settings.get('camera.sensY', 0.8) * 0.0018;
      const invert = this.settings.get('camera.invertY', false) ? -1 : 1;
      this.aim[slot] += this.mouseDX * sens;
      this.pitch[slot] = clamp(this.pitch[slot] - this.mouseDY * sensY * invert, -0.5, 0.5);
      out.ang = this.aim[slot];
      out.pitch = this.pitch[slot];
      out.mouseLook = true;
      if (this.buttons.has('fire')) out.fire = true;
    } else if (playerIndex === 0) {
      this.pitch[slot] *= 0.94;
      if (this.buttons.has('fire')) out.fire = true;
    }

    if (usePad) {
      const pad = this._pad(playerIndex);
      if (pad) {
        const dz = this.settings.get('controls.gamepadDeadzone', 0.18);
        const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
        const rx = pad.axes[2] || 0, ry = pad.axes[3] || 0;
        if (Math.abs(ay) > dz) { if (ay < 0) out.fwd = true; else out.back = true; }
        if (Math.abs(ax) > dz) { if (ax < 0) out.strafeL = true; else out.strafeR = true; }
        if (Math.abs(rx) > dz) {
          this.aim[slot] += rx * 0.045;
          out.ang = this.aim[slot];
        }
        if (Math.abs(ry) > dz) {
          this.pitch[slot] = clamp(this.pitch[slot] - ry * 0.03, -0.5, 0.5);
          out.pitch = this.pitch[slot];
        }
        const btn = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
        if (btn(7) || btn(6)) out.fire = true;
        if (btn(0)) out.ability = true;
        if (btn(2)) out.reload = true;
        if (btn(10)) out.sprint = true;
        if (btn(3)) out.use = true;
        if (btn(9)) out.pause = true;
      }
    }
    return out;
  }

  gamepadStatus() {
    const pads = this.connectedGamepads();
    return pads.length ? pads.map(p => p.id.replace(/\s*\(.*\)$/, '')).join(' · ') : 'NINGUNO';
  }
}
