// Carga de sprites, avatares y generación de imágenes derivadas (tintes, iconos, orbes).
import { THEMES, PICKUPS } from '../shared/constants.js';
import { getChar } from '../shared/characters.js';

const SPRITE_KEYS = ['ojo', 'clasico', 'saltarin', 'vampiro'];
const BASE = 'assets/sprites/';

export const Assets = {
  sprites: {},
  avatars: {},
  audioData: {},
  loaded: false,
  _tintCache: new Map(),
  _iconCache: new Map(),
  _orbCache: new Map(),
  _minimapCache: new Map(),

  async load(onProgress = () => {}) {
    const jobs = [];
    let done = 0;
    const total = SPRITE_KEYS.length * 2 + 12;
    const tick = () => { done++; onProgress(done / total); };

    for (const k of SPRITE_KEYS) {
      jobs.push(loadImage(BASE + k + '.png').then(img => { this.sprites[k] = img; tick(); }));
      jobs.push(loadImage(BASE + k + '_avatar.png').then(img => { this.avatars[k] = img; tick(); }));
    }
    for (const name of ['musica', 'sfx_clic', 'sfx_cuenta', 'sfx_derrota', 'sfx_disparo', 'sfx_escudo',
      'sfx_impacto', 'sfx_muerte', 'sfx_recarga', 'sfx_recoger', 'sfx_turbo', 'sfx_victoria']) {
      jobs.push(fetch('assets/audio/' + name + '.wav')
        .then(r => r.arrayBuffer())
        .then(b => { this.audioData[name.replace('sfx_', '')] = b; tick(); })
        .catch(() => tick()));
    }
    await Promise.all(jobs);
    this.loaded = true;
    return this;
  },

  avatar(charId) {
    const c = getChar(charId);
    return this.avatars[c.sprite] || this.avatars.ojo;
  },

  sprite(charId, customization = {}) {
    const c = getChar(charId);
    const base = this.sprites[c.sprite] || this.sprites.ojo;
    const color = customization.color || c.color;
    const key = `${c.id}|${color.join(',')}|${customization.helmet || ''}|${customization.accessory || ''}|${customization.eyes || ''}|${customization.effect || ''}`;
    if (this._tintCache.has(key)) return this._tintCache.get(key);
    const cv = document.createElement('canvas');
    cv.width = base.width; cv.height = base.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(base, 0, 0);
    // tinte suave conservando el dibujo original
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = c.id === 'fantasma' ? 0.55 : 0.32;
    ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    drawAccessory(ctx, customization, cv.width, cv.height, color);
    this._tintCache.set(key, cv);
    return cv;
  },

  pickupIcon(kind) {
    if (this._iconCache.has(kind)) return this._iconCache.get(kind);
    const def = PICKUPS[kind] || PICKUPS.vida;
    const size = 96;
    const cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    const ctx = cv.getContext('2d');
    const col = `rgb(${def.color[0]},${def.color[1]},${def.color[2]})`;
    const grad = ctx.createRadialGradient(48, 48, 4, 48, 48, 46);
    grad.addColorStop(0, `rgba(${def.color.join(',')},.35)`);
    grad.addColorStop(1, `rgba(${def.color.join(',')},0)`);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
    ctx.beginPath(); ctx.arc(48, 48, 27, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18,14,34,.92)'; ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 3;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (def.icon === 'heart') {
      ctx.beginPath();
      ctx.moveTo(48, 62);
      ctx.bezierCurveTo(26, 48, 30, 30, 42, 30);
      ctx.bezierCurveTo(48, 30, 48, 36, 48, 36);
      ctx.bezierCurveTo(48, 36, 48, 30, 54, 30);
      ctx.bezierCurveTo(66, 30, 70, 48, 48, 62);
      ctx.fill();
    } else if (def.icon === 'bolt') {
      ctx.beginPath(); ctx.moveTo(54, 24); ctx.lineTo(38, 50); ctx.lineTo(48, 50);
      ctx.lineTo(42, 72); ctx.lineTo(60, 44); ctx.lineTo(49, 44); ctx.closePath(); ctx.fill();
    } else if (def.icon === 'clock' || def.icon === 'speed') {
      ctx.beginPath(); ctx.arc(48, 48, 15, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(48, 48); ctx.lineTo(48, 37); ctx.moveTo(48, 48); ctx.lineTo(57, 53); ctx.stroke();
    } else if (def.icon === 'shield') {
      ctx.beginPath(); ctx.moveTo(48, 26); ctx.lineTo(64, 34); ctx.lineTo(61, 56);
      ctx.lineTo(48, 68); ctx.lineTo(35, 56); ctx.lineTo(32, 34); ctx.closePath(); ctx.fill();
    } else if (def.icon === 'ammo') {
      ctx.fillRect(40, 30, 6, 34); ctx.fillRect(49, 30, 6, 34); ctx.fillRect(58, 30, 6, 34);
      ctx.fillRect(38, 62, 28, 6);
    } else if (def.icon === 'eye') {
      ctx.beginPath(); ctx.ellipse(48, 48, 20, 12, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(48, 48, 5, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const r = i % 2 ? 8 : 18;
        ctx[i ? 'lineTo' : 'moveTo'](48 + Math.cos(a) * r, 48 + Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill();
    }
    this._iconCache.set(kind, cv);
    return cv;
  },

  orb(color) {
    const key = color.join(',');
    if (this._orbCache.has(key)) return this._orbCache.get(key);
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,.95)');
    g.addColorStop(0.22, `rgba(${color.join(',')},.95)`);
    g.addColorStop(1, `rgba(${color.join(',')},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    this._orbCache.set(key, cv);
    return cv;
  },

  bossSprite() {
    if (this._boss) return this._boss;
    const base = this.sprites.clasico;
    const cv = document.createElement('canvas');
    cv.width = base.width; cv.height = base.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(base, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = 'rgb(220,50,50)';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    // corona de jefe
    ctx.fillStyle = '#ffc756';
    const w = cv.width, h = cv.height;
    ctx.beginPath();
    ctx.moveTo(w * 0.28, h * 0.12); ctx.lineTo(w * 0.34, h * 0.02); ctx.lineTo(w * 0.42, h * 0.10);
    ctx.lineTo(w * 0.5, h * 0.0); ctx.lineTo(w * 0.58, h * 0.10); ctx.lineTo(w * 0.66, h * 0.02);
    ctx.lineTo(w * 0.72, h * 0.12); ctx.closePath(); ctx.fill();
    this._boss = cv;
    return cv;
  },

  minimap(map, size = 200) {
    const key = `${map.theme.id}|${map.seed}|${size}`;
    if (this._minimapCache.has(key)) return this._minimapCache.get(key);
    const cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = 'rgb(20,15,38)'; ctx.fillRect(0, 0, size, size);
    const s = size / 100;
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 100; x++) {
        const t = map.tile(x, y);
        if (!t) continue;
        if (t === 4) ctx.fillStyle = 'rgb(200,60,20)';
        else if (t === 5) ctx.fillStyle = 'rgb(120,200,240)';
        else {
          const c = map.theme.wall[t] || map.theme.wall[1];
          ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        }
        ctx.fillRect(x * s, y * s, Math.ceil(s), Math.ceil(s));
      }
    }
    this._minimapCache.set(key, cv);
    return cv;
  },
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar ' + src));
    img.src = src;
  });
}

function drawAccessory(ctx, customization, w, h, color) {
  const helm = customization.helmet || 'none';
  const acc = customization.accessory || 'none';
  const eyes = customization.eyes || 'normal';
  const col = `rgb(${color[0]},${color[1]},${color[2]})`;
  if (helm === 'banda') {
    ctx.fillStyle = col; ctx.fillRect(w * 0.18, h * 0.12, w * 0.64, h * 0.08);
  } else if (helm === 'casco') {
    ctx.fillStyle = 'rgba(220,230,255,.85)';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.2, w * 0.3, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(80,100,140,.6)'; ctx.fillRect(w * 0.2, h * 0.18, w * 0.6, h * 0.04);
  } else if (helm === 'corona') {
    ctx.fillStyle = '#ffc756';
    ctx.beginPath();
    ctx.moveTo(w * 0.28, h * 0.16); ctx.lineTo(w * 0.34, h * 0.05); ctx.lineTo(w * 0.42, h * 0.14);
    ctx.lineTo(w * 0.5, h * 0.03); ctx.lineTo(w * 0.58, h * 0.14); ctx.lineTo(w * 0.66, h * 0.05);
    ctx.lineTo(w * 0.72, h * 0.16); ctx.closePath(); ctx.fill();
  }
  if (acc === 'gafas') {
    ctx.strokeStyle = '#101018'; ctx.lineWidth = Math.max(2, w * 0.02);
    ctx.beginPath(); ctx.arc(w * 0.38, h * 0.38, w * 0.09, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(w * 0.62, h * 0.38, w * 0.09, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.47, h * 0.38); ctx.lineTo(w * 0.53, h * 0.38); ctx.stroke();
  } else if (acc === 'bigote') {
    ctx.fillStyle = '#201018';
    ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.55, w * 0.2, h * 0.035, 0, 0, Math.PI * 2); ctx.fill();
  } else if (acc === 'auriculares') {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, w * 0.025);
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.36, w * 0.31, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = col; ctx.fillRect(w * 0.16, h * 0.34, w * 0.07, h * 0.13);
    ctx.fillRect(w * 0.77, h * 0.34, w * 0.07, h * 0.13);
  }
  if (eyes === 'laser') {
    ctx.fillStyle = '#ff3b5c';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.38, w * 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,59,92,.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(w * 0.55, h * 0.38); ctx.lineTo(w * 0.8, h * 0.38); ctx.stroke();
  } else if (eyes === 'feliz') {
    ctx.strokeStyle = '#101018'; ctx.lineWidth = Math.max(2, w * 0.02);
    ctx.beginPath(); ctx.arc(w * 0.42, h * 0.4, w * 0.06, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(w * 0.58, h * 0.4, w * 0.06, Math.PI, 0); ctx.stroke();
  }
}
