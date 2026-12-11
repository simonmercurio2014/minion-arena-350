// Configuración persistente en localStorage, con perfiles y valores por defecto.
import { DEFAULT_SETTINGS, KEY_DEFAULTS } from '../shared/constants.js';

const KEY = 'minionarena.settings.v2';

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
// Solo se aceptan acciones conocidas: evita claves basura en ajustes
// importados o guardados por versiones anteriores.
function cleanControls(map, defaults) {
  const out = { ...defaults };
  if (!isObj(map)) return out;
  for (const key of Object.keys(defaults)) {
    if (typeof map[key] === 'string') out[key] = map[key];
  }
  return out;
}
function deepMerge(base, extra) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!isObj(extra)) return out;
  for (const [k, v] of Object.entries(extra)) {
    if (isObj(v) && isObj(out[k])) out[k] = deepMerge(out[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

export class Settings {
  constructor() {
    this.data = this.load();
    this.listeners = new Set();
    this.saveTimer = null;
  }
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const merged = deepMerge(DEFAULT_SETTINGS, parsed);
        merged.controls.p1 = cleanControls(merged.controls.p1, KEY_DEFAULTS.p1);
        merged.controls.p2 = cleanControls(merged.controls.p2, KEY_DEFAULTS.p2);
        return merged;
      }
    } catch (e) { console.warn('Configuración corrupta, usando valores por defecto', e); }
    return deepMerge(DEFAULT_SETTINGS, {});
  }
  save(immediate = false) {
    const doSave = () => {
      try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { console.warn(e); }
      this.listeners.forEach(fn => { try { fn(this.data); } catch (e) { console.warn(e); } });
    };
    if (immediate) { clearTimeout(this.saveTimer); doSave(); return; }
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(doSave, 180);
  }
  get(path, fallback = undefined) {
    let cur = this.data;
    for (const p of path.split('.')) {
      if (cur == null || typeof cur !== 'object') return fallback;
      cur = cur[p];
    }
    return cur === undefined ? fallback : cur;
  }
  set(path, value, immediate = false) {
    const parts = path.split('.');
    let cur = this.data;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!isObj(cur[p])) cur[p] = {};
      cur = cur[p];
    }
    cur[parts[parts.length - 1]] = value;
    this.save(immediate);
  }
  reset(section = null) {
    if (!section) this.data = deepMerge(DEFAULT_SETTINGS, {});
    else {
      const def = DEFAULT_SETTINGS[section];
      if (def !== undefined) this.data[section] = deepMerge(def, {});
    }
    this.save(true);
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  export() { return JSON.stringify(this.data, null, 2); }
  import(json) {
    const parsed = JSON.parse(json);
    this.data = deepMerge(DEFAULT_SETTINGS, parsed);
    this.data.controls.p1 = cleanControls(this.data.controls.p1, KEY_DEFAULTS.p1);
    this.data.controls.p2 = cleanControls(this.data.controls.p2, KEY_DEFAULTS.p2);
    this.save(true);
  }
}

export async function toggleFullscreen(settings) {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      settings.set('graphics.fullscreen', true, true);
    } else {
      await document.exitFullscreen();
      settings.set('graphics.fullscreen', false, true);
    }
  } catch (e) {
    console.warn('Pantalla completa no disponible', e);
  }
}
