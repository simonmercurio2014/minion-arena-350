// Renderizador 3D por raycasting con texturas procedurales, sprites y efectos.
import { TILE, GRID, QUALITY, THEMES } from '../shared/constants.js';
import { clamp } from '../shared/math.js';
import { Assets } from './assets.js';
import { drawCharacter } from './characterArt.js';

const TEX = 64;
const SHADES = 8;
const textureCache = new Map();

function makeTexture(theme, type) {
  const key = theme.id + '|' + type;
  if (textureCache.has(key)) return textureCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = TEX; cv.height = TEX;
  const ctx = cv.getContext('2d');
  const base = theme.wall[type] || theme.wall[1];
  const r = (base[0] * 0.55) | 0, g = (base[1] * 0.55) | 0, b = (base[2] * 0.55) | 0;
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, TEX, TEX);

  let seed = 350 + type * 97 + theme.id.length * 31;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  if (type === 1) {
    // Ladrillos
    const bh = 16, bw = 32;
    for (let row = 0; row < TEX / bh; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < TEX / bw + 1; col++) {
        const x = col * bw + off, y = row * bh;
        const f = 0.82 + rnd() * 0.3;
        ctx.fillStyle = `rgb(${clamp(base[0] * f, 0, 255) | 0},${clamp(base[1] * f, 0, 255) | 0},${clamp(base[2] * f, 0, 255) | 0})`;
        ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    for (let y = 0; y < TEX; y += bh) ctx.fillRect(0, y, TEX, 1.5);
  } else if (type === 2) {
    // Cajas / paneles metálicos
    for (let y = 0; y < TEX; y += 16) {
      for (let x = 0; x < TEX; x += 16) {
        const f = 0.78 + rnd() * 0.35;
        ctx.fillStyle = `rgb(${clamp(base[0] * f, 0, 255) | 0},${clamp(base[1] * f, 0, 255) | 0},${clamp(base[2] * f, 0, 255) | 0})`;
        ctx.fillRect(x + 1, y + 1, 14, 14);
        ctx.strokeStyle = 'rgba(0,0,0,.35)';
        ctx.strokeRect(x + 1.5, y + 1.5, 13, 13);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    ctx.fillRect(0, 0, TEX, 2);
  } else {
    // Paneles de energía
    const grad = ctx.createLinearGradient(0, 0, 0, TEX);
    grad.addColorStop(0, `rgba(${base[0]},${base[1]},${base[2]},1)`);
    grad.addColorStop(0.5, `rgba(${base[0] * 0.35 | 0},${base[1] * 0.35 | 0},${base[2] * 0.35 | 0},1)`);
    grad.addColorStop(1, `rgba(${base[0]},${base[1]},${base[2]},1)`);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, TEX, TEX);
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, TEX - 6, TEX - 6);
    ctx.strokeStyle = `rgba(${clamp(base[0] + 60, 0, 255)},${clamp(base[1] + 60, 0, 255)},${clamp(base[2] + 60, 0, 255)},.95)`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(TEX / 2, 6); ctx.lineTo(TEX / 2, TEX - 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, TEX / 2); ctx.lineTo(TEX - 6, TEX / 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.beginPath(); ctx.arc(TEX / 2, TEX / 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    for (let i = 0; i < 26; i++) ctx.fillRect(rnd() * TEX, rnd() * TEX, 1, 1);
  }

  // ruido sutil
  const img = ctx.getImageData(0, 0, TEX, TEX);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 16;
    img.data[i] = clamp(img.data[i] + n, 0, 255);
    img.data[i + 1] = clamp(img.data[i + 1] + n, 0, 255);
    img.data[i + 2] = clamp(img.data[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);

  const levels = [];
  for (let s = 0; s < SHADES; s++) {
    const f = 0.2 + (s / (SHADES - 1)) * 0.8;
    const c2 = document.createElement('canvas');
    c2.width = TEX; c2.height = TEX;
    const x2 = c2.getContext('2d');
    x2.drawImage(cv, 0, 0);
    x2.globalCompositeOperation = 'source-atop';
    x2.fillStyle = `rgba(6,4,14,${1 - f})`;
    x2.fillRect(0, 0, TEX, TEX);
    x2.globalCompositeOperation = 'source-over';
    levels.push(c2);
  }
  const entry = { base: cv, levels };
  textureCache.set(key, entry);
  return entry;
}

export class Renderer {
  constructor(canvas, settings, assets = Assets) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.settings = settings;
    this.assets = assets;
    this.width = 1;
    this.height = 1;
    this.cssW = 1;
    this.cssH = 1;
    this.scale = 0.42;
    this.zBuffer = new Float32Array(1);
    this.zbufView = null;
    this.frame = 0;
    this.theme = THEMES.neon;
    this.stars = null;
    this._charBufs = new Map();
    this._playerPoses = new Map();
  }

  // Lienzo reutilizable por personaje: dibuja el modelo articulado y luego lo
  // recorta contra el z-buffer igual que los antiguos sprites. El tamaño se
  // ajusta por distancia (LOD) para no dibujar detalles invisibles.
  charBuffer(key, height = 240) {
    let cv = this._charBufs.get(key);
    if (!cv) {
      cv = document.createElement('canvas');
      cv.width = 192;
      cv.height = 240;
      this._charBufs.set(key, cv);
    }
    const h = Math.max(48, Math.min(240, Math.round(height / 32) * 32));
    if (cv.height !== h) {
      cv.height = h;
      cv.width = Math.round(h * 0.8);
    }
    return cv;
  }

  resize(cssW, cssH, scale = null) {
    const quality = this.settings.get('graphics.quality', 1);
    const q = QUALITY[quality] || QUALITY[1];
    const resMul = this.settings.get('graphics.resolution', 1);
    this.scale = scale ?? q.scale * resMul;
    this.cssW = Math.max(1, Math.round(cssW));
    this.cssH = Math.max(1, Math.round(cssH));
    // Escala interna manteniendo SIEMPRE la proporción de la ventana.
    // El mínimo se aplica a ambos ejes para no deformar la imagen en pantallas estrechas.
    let rw = this.cssW * this.scale;
    let rh = this.cssH * this.scale;
    const fit = Math.max(1, 320 / rw, 180 / rh);
    rw *= fit; rh *= fit;
    const cap = 2560;
    const capFit = Math.min(1, cap / Math.max(rw, rh));
    this.width = Math.max(2, Math.round(rw * capFit));
    this.height = Math.max(2, Math.round(rh * capFit));
    if (this.canvas.width !== this.width) this.canvas.width = this.width;
    if (this.canvas.height !== this.height) this.canvas.height = this.height;
    this.zBuffer = new Float32Array(this.width + 4);
    this.ctx.imageSmoothingEnabled = true;
    this.makeStars();
  }

  makeStars() {
    const rnd = (s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; })(991);
    this.stars = Array.from({ length: 70 }, () => ({
      a: rnd() * Math.PI * 2, y: rnd() * 0.42, r: 0.4 + rnd() * 1.4, b: 0.25 + rnd() * 0.65,
    }));
  }

  setTheme(theme) {
    this.theme = typeof theme === 'string' ? (THEMES[theme] || THEMES.neon) : (theme || THEMES.neon);
  }

  renderWorld(rect, camera, world, opts = {}) {
    const ctx = this.ctx;
    const theme = this.theme = world?.theme && THEMES[world.theme] ? THEMES[world.theme] : this.theme;
    const maxDist = opts.maxDist ?? this.settings.get('graphics.maxDist', 30);
    const dark = opts.dark ? 0.62 : 1;
    const horizon = rect.y + rect.h * 0.5 + (camera.pitch || 0) * rect.h * 0.55;
    const fov = ((opts.fov ?? this.settings.get('camera.fov', 74)) * Math.PI) / 180;
    const projPlane = (rect.w / 2) / Math.tan(fov / 2);
    const dirX = Math.cos(camera.ang), dirY = Math.sin(camera.ang);
    const planeX = -dirY * Math.tan(fov / 2), planeY = dirX * Math.tan(fov / 2);
    const camHeight = 1.72;
    this.qualityOpts = {
      shadows: this.settings.get('graphics.shadows', true),
      effects: this.settings.get('graphics.effects', true),
      particles: this.settings.get('graphics.particles', true),
      damageNumbers: this.settings.get('game.damageNumbers', true),
      antialias: this.settings.get('graphics.antialias', true),
    };
    ctx.imageSmoothingEnabled = this.qualityOpts.antialias;

    ctx.save();
    ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.w, rect.h); ctx.clip();

    this.drawSky(ctx, rect, horizon, camera, theme, dark);
    this.drawFloor(ctx, rect, horizon, theme, dark, camera);
    if (opts.grid !== false) this.drawFloorGrid(ctx, rect, camera, horizon, projPlane, theme, maxDist);
    this.castWalls(ctx, rect, camera, world, horizon, projPlane, dirX, dirY, planeX, planeY, maxDist, dark);
    this.drawFog(ctx, rect, horizon, theme, dark);

    const zbuf = this.zbufView;
    if (world) this.drawEntities(ctx, rect, camera, world, horizon, projPlane, dirX, dirY, planeX, planeY, zbuf, opts);

    // viñeta de profundidad
    if (opts.vignette !== false) {
      const g = ctx.createRadialGradient(
        rect.x + rect.w / 2, rect.y + rect.h / 2, Math.min(rect.w, rect.h) * 0.25,
        rect.x + rect.w / 2, rect.y + rect.h / 2, Math.max(rect.w, rect.h) * 0.72,
      );
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(2,1,8,.55)');
      ctx.fillStyle = g;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
    ctx.restore();
    this.frame++;
  }

  drawSky(ctx, rect, horizon, camera, theme, dark) {
    const skyH = Math.max(1, horizon - rect.y);
    const g = ctx.createLinearGradient(0, rect.y, 0, horizon);
    g.addColorStop(0, `rgb(${theme.skyTop.map(v => v * dark | 0).join(',')})`);
    g.addColorStop(1, `rgb(${theme.skyBottom.map(v => v * dark | 0).join(',')})`);
    ctx.fillStyle = g;
    ctx.fillRect(rect.x, rect.y, rect.w, skyH + 2);

    // estrellas / partículas lejanas
    const ang = camera.ang;
    for (const s of this.stars) {
      let rel = s.a - ang * 0.6;
      rel = ((rel % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (rel > Math.PI) continue;
      const sx = rect.x + (rel / Math.PI) * rect.w;
      const sy = rect.y + s.y * skyH;
      ctx.globalAlpha = s.b * (0.5 + 0.5 * Math.sin(this.frame * 0.02 + s.a * 10)) * dark;
      ctx.fillStyle = theme.accent;
      ctx.fillRect(sx, sy, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    if (theme.id === 'desert') {
      const rel = ((0.9 - ang) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (rel < Math.PI) {
        const sx = rect.x + (rel / Math.PI) * rect.w;
        const sy = horizon - skyH * 0.42;
        const r = Math.max(18, rect.w * 0.07);
        const g2 = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, r * 2.2);
        g2.addColorStop(0, 'rgba(255,230,160,.95)');
        g2.addColorStop(0.4, 'rgba(255,170,70,.45)');
        g2.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(sx, sy, r * 2.2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (theme.id === 'volcano') {
      const g2 = ctx.createLinearGradient(0, horizon - skyH * 0.5, 0, horizon);
      g2.addColorStop(0, 'rgba(255,90,30,0)');
      g2.addColorStop(1, 'rgba(255,90,30,.28)');
      ctx.fillStyle = g2;
      ctx.fillRect(rect.x, rect.y, rect.w, skyH);
    } else if (theme.id === 'ice') {
      ctx.globalAlpha = 0.16;
      for (let i = 0; i < 4; i++) {
        const y = rect.y + skyH * (0.18 + i * 0.13) + Math.sin(this.frame * 0.008 + i) * 6;
        const g2 = ctx.createLinearGradient(rect.x, y, rect.x + rect.w, y);
        g2.addColorStop(0, 'rgba(140,230,255,0)');
        g2.addColorStop(0.4, 'rgba(140,230,255,.7)');
        g2.addColorStop(0.6, 'rgba(120,180,255,.6)');
        g2.addColorStop(1, 'rgba(140,230,255,0)');
        ctx.fillStyle = g2;
        ctx.fillRect(rect.x, y, rect.w, 8 + i * 3);
      }
      ctx.globalAlpha = 1;
    }
  }

  drawFloor(ctx, rect, horizon, theme, dark, camera) {
    const floorY = Math.max(rect.y, horizon);
    const h = rect.y + rect.h - floorY;
    if (h <= 0) return;
    const g = ctx.createLinearGradient(0, floorY, 0, rect.y + rect.h);
    g.addColorStop(0, `rgb(${theme.fog.map(v => v * dark | 0).join(',')})`);
    g.addColorStop(0.25, `rgb(${theme.floorTop.map(v => v * dark | 0).join(',')})`);
    g.addColorStop(1, `rgb(${theme.floorBottom.map(v => v * dark | 0).join(',')})`);
    ctx.fillStyle = g;
    ctx.fillRect(rect.x, floorY, rect.w, h);
    // línea de horizonte luminosa
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = `rgb(${theme.accent.join(',')})`;
    ctx.fillRect(rect.x, floorY - 1, rect.w, 2);
    ctx.globalAlpha = 1;
  }

  projectPoint(rect, camera, horizon, projPlane, dirX, dirY, planeX, planeY, x, y, z = 0) {
    const dx = x - camera.x, dy = y - camera.y;
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const tx = invDet * (dirY * dx - dirX * dy);
    const depth = invDet * (-planeY * dx + planeX * dy);
    if (depth <= 0.18) return null;
    const sx = rect.x + rect.w / 2 * (1 + tx / depth);
    const sy = horizon + (1.72 - z) * projPlane / depth;
    return { x: sx, y: sy, depth };
  }

  drawFloorGrid(ctx, rect, camera, horizon, projPlane, theme, maxDist) {
    const dirX = Math.cos(camera.ang), dirY = Math.sin(camera.ang);
    const fov = ((this.settings.get('camera.fov', 74)) * Math.PI) / 180;
    const planeX = -dirY * Math.tan(fov / 2), planeY = dirX * Math.tan(fov / 2);
    const step = TILE;
    const radius = 7;
    const cx = Math.floor(camera.x / step), cy = Math.floor(camera.y / step);
    ctx.strokeStyle = `rgba(${theme.accent.join(',')},.13)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = -radius; i <= radius; i++) {
      const gx = (cx + i) * step;
      let prev = null;
      for (let j = -radius; j <= radius; j += 1) {
        const gy = (cy + j) * step;
        const pt = this.projectPoint(rect, camera, horizon, projPlane, dirX, dirY, planeX, planeY, gx, gy, 0);
        if (pt && prev && pt.depth < maxDist && prev.depth < maxDist) {
          ctx.moveTo(prev.x, prev.y); ctx.lineTo(pt.x, pt.y);
        }
        prev = pt;
      }
      const gy = (cy + i) * step;
      prev = null;
      for (let j = -radius; j <= radius; j += 1) {
        const gx2 = (cx + j) * step;
        const pt = this.projectPoint(rect, camera, horizon, projPlane, dirX, dirY, planeX, planeY, gx2, gy, 0);
        if (pt && prev && pt.depth < maxDist && prev.depth < maxDist) {
          ctx.moveTo(prev.x, prev.y); ctx.lineTo(pt.x, pt.y);
        }
        prev = pt;
      }
    }
    ctx.stroke();
  }

  castWalls(ctx, rect, camera, world, horizon, projPlane, dirX, dirY, planeX, planeY, maxDist, dark) {
    const map = world?.map;
    if (!map) { this.zbufView = new Float32Array(rect.w + 4); return; }
    const w = Math.round(rect.w);
    if (!this.zbufView || this.zbufView.length < w + 4) this.zbufView = new Float32Array(w + 4);
    const zbuf = this.zbufView;
    const posX = camera.x / TILE, posY = camera.y / TILE;
    const textures = [null, makeTexture(this.theme, 1), makeTexture(this.theme, 2), makeTexture(this.theme, 3)];
    const camH = 1.72;
    const fogFar = Math.max(6, maxDist);

    for (let col = 0; col < w; col++) {
      const cameraX = (2 * col) / w - 1;
      const rayX = dirX + planeX * cameraX;
      const rayY = dirY + planeY * cameraX;
      let mapX = Math.floor(posX), mapY = Math.floor(posY);
      const deltaX = Math.abs(1 / (rayX || 1e-9));
      const deltaY = Math.abs(1 / (rayY || 1e-9));
      let stepX, stepY, sideDistX, sideDistY;
      if (rayX < 0) { stepX = -1; sideDistX = (posX - mapX) * deltaX; }
      else { stepX = 1; sideDistX = (mapX + 1 - posX) * deltaX; }
      if (rayY < 0) { stepY = -1; sideDistY = (posY - mapY) * deltaY; }
      else { stepY = 1; sideDistY = (mapY + 1 - posY) * deltaY; }
      let side = 0, tile = 0, guard = 0;
      while (guard++ < 160) {
        if (sideDistX < sideDistY) { sideDistX += deltaX; mapX += stepX; side = 0; }
        else { sideDistY += deltaY; mapY += stepY; side = 1; }
        if (mapX < 0 || mapY < 0 || mapX >= GRID || mapY >= GRID) { tile = 1; break; }
        tile = map.grid[mapY * GRID + mapX];
        if (tile === 1 || tile === 2 || tile === 3) break;
      }
      const perp = side === 0 ? (sideDistX - deltaX) : (sideDistY - deltaY);
      const worldDist = Math.max(0.05, perp * TILE);
      zbuf[col] = worldDist;
      if (worldDist > fogFar) continue;

      const lineH = projPlane / Math.max(0.08, perp);
      const bottom = horizon + (camH * projPlane) / worldDist;
      const top = bottom - lineH;
      let wallX = side === 0 ? posY + perp * rayY : posX + perp * rayX;
      wallX -= Math.floor(wallX);

      let brightness = clamp(1.08 - (worldDist / fogFar) * 0.95, 0.14, 1) * (side === 1 ? 0.74 : 1) * dark;
      const level = clamp(Math.round(brightness * (SHADES - 1)), 0, SHADES - 1);
      const tex = textures[tile] || textures[1];
      const sx = clamp(Math.floor(wallX * TEX), 0, TEX - 1);
      const drawTop = Math.max(rect.y - 2, top);
      const drawBottom = Math.min(rect.y + rect.h + 2, bottom);
      const drawH = drawBottom - drawTop;
      if (drawH <= 0) continue;
      const srcY = ((drawTop - top) / lineH) * TEX;
      const srcH = (drawH / lineH) * TEX;
      ctx.drawImage(tex.levels[level], sx, clamp(srcY, 0, TEX - 1), 1, Math.max(0.5, Math.min(srcH, TEX - srcY)), rect.x + col, drawTop, 1.05, drawH);
    }
    // rellenar columnas fuera del canvas de textura (no debería ocurrir)
  }

  drawFog(ctx, rect, horizon, theme, dark) {
    const g = ctx.createLinearGradient(0, horizon - rect.h * 0.24, 0, horizon + rect.h * 0.24);
    const c = theme.fog.map(v => (v * dark) | 0);
    g.addColorStop(0, `rgba(${c.join(',')},0)`);
    g.addColorStop(0.5, `rgba(${c.join(',')},.5)`);
    g.addColorStop(1, `rgba(${c.join(',')},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(rect.x, horizon - rect.h * 0.24, rect.w, rect.h * 0.48);
  }

  drawEntities(ctx, rect, camera, world, horizon, projPlane, dirX, dirY, planeX, planeY, zbuf, opts) {
    const list = [];
    const myId = camera.playerId;
    const push = (obj) => {
      // Cada tipo guarda sus coordenadas en una propiedad distinta.
      const src = obj.kind === 'player' ? obj.p
        : obj.kind === 'pickup' ? obj.pk
          : obj.kind === 'projectile' ? obj.pr
            : obj.kind === 'boss' ? obj.boss
              : obj.kind === 'effect' ? obj.e : obj;
      if (!src || !Number.isFinite(src.x) || !Number.isFinite(src.y)) return;
      const dx = src.x - camera.x, dy = src.y - camera.y;
      const det = planeX * dirY - dirX * planeY;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-8) return;
      const invDet = 1 / det;
      const tx = invDet * (dirY * dx - dirX * dy);
      const depth = invDet * (-planeY * dx + planeX * dy);
      if (!Number.isFinite(depth) || depth <= 0.2 || depth > 55) return;
      obj._sx = rect.x + rect.w / 2 * (1 + tx / depth);
      obj._depth = depth;
      obj._floor = horizon + 1.72 * projPlane / depth;
      if (!Number.isFinite(obj._sx) || !Number.isFinite(obj._floor)) return;
      list.push(obj);
    };

    if (world.players) {
      for (const p of world.players) {
        if (p.id === myId) continue;
        if (p.dead) continue;
        if (p.invisible) continue;
        push({ kind: 'player', p });
      }
    }
    if (world.pickups) {
      for (const pk of world.pickups) {
        if (!pk.active) continue;
        push({ kind: 'pickup', pk });
      }
    }
    if (world.projectiles) {
      for (const pr of world.projectiles) push({ kind: 'projectile', pr });
    }
    if (world.boss && world.boss.alive) push({ kind: 'boss', boss: world.boss });
    if (world.effects) {
      for (const e of world.effects) {
        if (e.kind === 'beam' || e.kind === 'damage' || e.kind === 'spark' || e.kind === 'explosion' || e.kind === 'muzzle' || e.kind === 'spawn') {
          if (this.qualityOpts && !this.qualityOpts.effects) continue;
          if (this.qualityOpts && !this.qualityOpts.particles && (e.kind === 'spark' || e.kind === 'explosion')) continue;
          if (this.qualityOpts && !this.qualityOpts.damageNumbers && e.kind === 'damage') continue;
          push({ kind: 'effect', e });
        }
      }
    }

    list.sort((a, b) => b._depth - a._depth);
    ctx.save();
    ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.w, rect.h); ctx.clip();

    for (const item of list) {
      if (item.kind === 'player') this.drawPlayer(ctx, rect, item, projPlane, zbuf, world, camera);
      else if (item.kind === 'pickup') this.drawPickup(ctx, item, projPlane, zbuf);
      else if (item.kind === 'projectile') this.drawProjectile(ctx, item, projPlane, zbuf);
      else if (item.kind === 'boss') this.drawBoss(ctx, rect, item, projPlane, zbuf);
      else if (item.kind === 'effect') this.drawEffect(ctx, rect, camera, horizon, projPlane, dirX, dirY, planeX, planeY, item, zbuf);
    }
    ctx.restore();
  }

  drawSpriteClipped(ctx, img, sx, sy, w, h, depth, zbuf, rect, stripW = 2) {
    const x0 = Math.max(rect.x, Math.floor(sx));
    const x1 = Math.min(rect.x + rect.w, Math.ceil(sx + w));
    if (x1 <= x0 || w <= 0 || h <= 0) return;
    let hidden = false;
    for (let x = x0; x < x1; x += stripW) {
      const zi = Math.round(x - rect.x);
      if (zi >= 0 && zi < zbuf.length && zbuf[zi] < depth - 0.12) { hidden = true; break; }
    }
    if (!hidden) {
      ctx.drawImage(img, sx, sy, w, h);
      return;
    }
    for (let x = x0; x < x1; x += stripW) {
      const zi = Math.round(x - rect.x);
      if (zi < 0 || zi >= zbuf.length) continue;
      if (zbuf[zi] >= depth - 0.12) {
        const u0 = (x - sx) / w;
        const u1 = (x + stripW - sx) / w;
        const sWidth = Math.max(0.5, (u1 - u0) * img.width);
        ctx.drawImage(img, u0 * img.width, 0, sWidth, img.height, x, sy, stripW + 0.6, h);
      }
    }
  }

  drawShadow(ctx, x, floorY, width, depth) {
    if (this.qualityOpts && !this.qualityOpts.shadows) return;
    ctx.globalAlpha = clamp(0.5 - depth * 0.006, 0.08, 0.4);
    ctx.fillStyle = '#04030a';
    ctx.beginPath();
    ctx.ellipse(x, floorY, width * 0.42, Math.max(2, width * 0.12), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Polvo al correr/andar: da sensación de peso y velocidad.
  drawFootDust(ctx, x, floorY, width, phase, sprinting) {
    if (this.qualityOpts && !this.qualityOpts.particles) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const n = sprinting ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const a = phase * 0.8 + i * 1.9;
      const px = x + Math.sin(a) * width * (0.16 + i * 0.07);
      const py = floorY - 1 - ((a * 6 + i * 3) % 6);
      const r = Math.max(1.1, width * 0.032) * (1 + 0.35 * Math.sin(a * 2));
      ctx.globalAlpha = 0.10 + 0.10 * Math.abs(Math.sin(a));
      ctx.fillStyle = '#cfc6ff';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.8, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  playerView(p, camera) {
    if (!camera) return 0;
    const toCam = Math.atan2(camera.y - p.y, camera.x - p.x);
    const diff = Math.atan2(Math.sin(p.ang - toCam), Math.cos(p.ang - toCam));
    return Math.round(diff / (Math.PI / 4));
  }

  drawPlayer(ctx, rect, item, projPlane, zbuf, world, camera) {
    const p = item.p;
    const depth = item._depth;
    const hPx = (2.05 * projPlane) / depth;
    const wPx = hPx * (192 / 240);
    const top = item._floor - hPx;
    const shoot = (p.recoil || 0) > 0.16 || (p.muzzle || 0) > 0.01;
    const ended = world && (world.state === 'ended' || world.state === 'results' || world.state === 'finished');
    let state = 'idle';
    if (p.flags?.dash || p.dashT > 0) state = 'dash';
    else if ((p.flash || 0) > 0.42) state = 'hit';
    else if (shoot) state = 'shoot';
    else if (p.moving) state = p.sprinting ? 'run' : 'walk';
    else if (ended) {
      const top = Math.max(...(world.players || []).map(x => x.kills || 0));
      state = (p.kills || 0) >= top ? 'celebrate' : 'idle';
    }

    const cv = this.charBuffer('p:' + p.id, hPx * 1.25);
    const cctx = cv.getContext('2d');
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.clearRect(0, 0, cv.width, cv.height);

    // Transición suave entre poses (idle↔andar↔correr↔disparar↔impacto).
    const now = performance.now() / 1000;
    const smoothable = s => s === 'idle' || s === 'walk' || s === 'run' || s === 'shoot' || s === 'hit' || s === 'dash';
    let anim = this._playerPoses.get(p.id);
    if (!anim) {
      anim = { state, since: now, prev: null };
      this._playerPoses.set(p.id, anim);
    } else if (anim.state !== state) {
      anim.prev = smoothable(anim.state) && smoothable(state) ? anim.state : null;
      anim.state = state;
      anim.since = now;
    }
    let prevState = null;
    let blend = 1;
    if (anim.prev) {
      const k = (now - anim.since) / 0.16;
      if (k >= 1) anim.prev = null;
      else { prevState = anim.prev; blend = k; }
    }

    drawCharacter(cctx, {
      x: cv.width / 2, y: cv.height - 4, height: cv.height - 8,
      view: this.playerView(p, camera), charId: p.charId, customization: p.customization || {},      state, t: performance.now() / 1000, phase: p.bob || 0,
      recoil: p.recoil || 0, weaponId: p.weaponId, flash: p.flash || 0,
      shadowOn: false, prevState, blend,
    });

    this.drawShadow(ctx, item._sx, item._floor, wPx, depth);
    if (p.moving && !p.dead) this.drawFootDust(ctx, item._sx, item._floor, wPx, p.bob || 0, !!p.sprinting);
    const flash = p.flash || 0;
    if (flash > 0.08) ctx.filter = `brightness(${(1 + flash * 1.1).toFixed(2)}) saturate(${(1 - flash * 0.3).toFixed(2)})`;
    this.drawSpriteClipped(ctx, cv, item._sx - wPx / 2, top, wPx, hPx, depth, zbuf, rect, 2);
    ctx.filter = 'none';

    if (p.flags?.shield) {
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(this.frame * 0.12);
      ctx.strokeStyle = '#78dcff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(item._sx, item._floor - hPx * 0.52, wPx * 0.55, hPx * 0.52, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (p.flags?.boost) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#ffc756';
      ctx.beginPath(); ctx.ellipse(item._sx, item._floor - hPx * 0.5, wPx * 0.55, hPx * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // barra de vida + nombre
    const barW = clamp(hPx * 0.7, 30, 110);
    const barY = top - 16;
    ctx.fillStyle = 'rgba(8,5,18,.8)';
    ctx.fillRect(item._sx - barW / 2 - 1, barY - 1, barW + 2, 7);
    const hpF = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
    ctx.fillStyle = p.team === 0 ? '#38e2c2' : '#ff5494';
    ctx.fillRect(item._sx - barW / 2, barY, barW * hpF, 5);
    ctx.font = '600 10px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(247,241,228,.9)';
    ctx.fillText(p.name || 'MINION', item._sx, barY - 5);
    if (p.waveEnemy) {
      ctx.fillStyle = '#ff6a5c';
      ctx.font = '700 9px Segoe UI, sans-serif';
      ctx.fillText('ENEMIGO', item._sx, top - 30);
    }
    ctx.textAlign = 'left';
  }

  drawPickup(ctx, item, projPlane, zbuf) {
    const pk = item.pk;
    const depth = item._depth;
    const bob = Math.sin(this.frame * 0.05 + (pk.phase || 0)) * 0.12;
    const size = (1.05 * projPlane) / depth;
    const cy = item._floor - (0.75 + bob) * projPlane / depth;
    this.drawShadow(ctx, item._sx, item._floor, size * 1.2, depth);
    const icon = this.assets.pickupIcon(pk.kind);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(icon, item._sx - size / 2, cy - size / 2, size, size);
    ctx.globalAlpha = 1;
  }

  drawProjectile(ctx, item, projPlane, zbuf) {
    const pr = item.pr;
    const depth = item._depth;
    const size = Math.max(4, (0.42 * projPlane) / depth);
    const cy = item._floor - (1.15 * projPlane) / depth;
    const orb = this.assets.orb(pr.color || [255, 255, 255]);
    // estela
    const tx = item._sx - (pr.vx || 0) * 0.02 * (projPlane / depth) * 0.2;
    const ty = cy - (pr.vy || 0) * 0.02 * (projPlane / depth) * 0.2;
    ctx.globalAlpha = 0.35;
    ctx.drawImage(orb, tx - size * 0.8, ty - size * 0.8, size * 1.6, size * 1.6);
    ctx.globalAlpha = 1;
    ctx.drawImage(orb, item._sx - size / 2, cy - size / 2, size, size);
  }

  drawBoss(ctx, rect, item, projPlane, zbuf) {
    const b = item.boss;
    const depth = item._depth;
    const hPx = (5.2 * projPlane) / depth;
    const wPx = hPx * (192 / 240) * 1.1;
    const top = item._floor - hPx;
    const cv = this.charBuffer('boss');
    const cctx = cv.getContext('2d');
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.clearRect(0, 0, cv.width, cv.height);
    drawCharacter(cctx, {
      x: cv.width / 2, y: cv.height - 4, height: cv.height - 8, view: 0,
      charId: 'tanque', state: b.flash > 0.3 ? 'hit' : 'idle',
      t: performance.now() / 1000, flash: b.flash || 0,
      customization: {
        color: [224, 52, 62], outfit: 'elite', glasses: 'laser', hat: 'corona',
        backpack: 'propulsor', accessory: 'capa', eyes: 'enfadado', effect: 'llamas',
      },
      weaponId: 'ametralladora', shadowOn: false,
    });
    this.drawShadow(ctx, item._sx, item._floor, wPx, depth);
    this.drawSpriteClipped(ctx, cv, item._sx - wPx / 2, top, wPx, hPx, depth, zbuf, rect, 2);
    ctx.font = '700 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffc756';
    ctx.fillText(b.name || 'MINION GIGANTE', item._sx, top - 10);
    ctx.textAlign = 'left';
  }

  drawEffect(ctx, rect, camera, horizon, projPlane, dirX, dirY, planeX, planeY, item, zbuf) {
    const e = item.e;
    const depth = item._depth;
    const t = e.ttl ? clamp(1 - (e.t || 0) / e.ttl, 0, 1) : 0.5;
    const proj = (x, y, z) => this.projectPoint(rect, camera, horizon, projPlane, dirX, dirY, planeX, planeY, x, y, z);

    if (e.kind === 'beam') {
      const a = proj(e.x, e.y, 1.2);
      const b = proj(e.x2 ?? e.x, e.y2 ?? e.y, 1.2);
      if (a && b) {
        ctx.globalAlpha = 0.35 + 0.5 * (1 - t);
        ctx.strokeStyle = `rgb(${(e.color || [120, 220, 255]).join(',')})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.lineWidth = 8; ctx.globalAlpha *= 0.25;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      return;
    }
    if (e.kind === 'damage') {
      const pt = proj(e.x, e.y, 2.1 + t * 0.8);
      if (!pt) return;
      ctx.globalAlpha = clamp(1 - t, 0, 1);
      ctx.font = '800 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgb(${(e.color || [255, 230, 120]).join(',')})`;
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
      ctx.strokeText(e.text || '', pt.x, pt.y);
      ctx.fillText(e.text || '', pt.x, pt.y);
      ctx.globalAlpha = 1; ctx.textAlign = 'left';
      return;
    }
    if (e.kind === 'explosion') {
      const pt = proj(e.x, e.y, 1.1);
      if (!pt) return;
      const rad = ((e.radius || 2) * projPlane) / depth * (0.35 + t * 0.9);
      if (!Number.isFinite(rad) || rad <= 0) return;
      const g = ctx.createRadialGradient(pt.x, pt.y, rad * 0.1, pt.x, pt.y, rad);
      const c = e.color || [255, 160, 70];
      g.addColorStop(0, `rgba(255,255,255,${0.7 * (1 - t)})`);
      g.addColorStop(0.4, `rgba(${c.join(',')},${0.55 * (1 - t)})`);
      g.addColorStop(1, `rgba(${c.join(',')},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2); ctx.fill();
      return;
    }
    if (e.kind === 'spawn') {
      const pt = proj(e.x, e.y, 0.05);
      if (!pt) return;
      const rad = ((1.4 + t * 1.4) * projPlane) / depth;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = `rgb(${(e.color || [56, 226, 194]).join(',')})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(pt.x, pt.y, rad, rad * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }
    if (e.kind === 'muzzle') {
      const pt = proj(e.x, e.y, 1.3);
      if (!pt) return;
      const rad = Math.max(6, (0.5 * projPlane) / depth);
      if (!Number.isFinite(rad) || rad <= 0) return;
      const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, rad);
      const c = e.color || [255, 230, 160];
      g.addColorStop(0, `rgba(255,255,255,${1 - t})`);
      g.addColorStop(1, `rgba(${c.join(',')},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2); ctx.fill();
      return;
    }
    // chispa
    const hash = (e.id || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const z = 0.35 + (hash % 17) / 10;
    const pt = proj(e.x, e.y, z);
    if (!pt) return;
    const size = Math.max(1.5, (0.11 * projPlane) / depth);
    ctx.globalAlpha = clamp(1 - t, 0, 1) * 0.9;
    ctx.fillStyle = `rgb(${(e.color || [255, 255, 255]).join(',')})`;
    ctx.fillRect(pt.x - size / 2, pt.y - size / 2, size, size);
    ctx.globalAlpha = 1;
  }
}
