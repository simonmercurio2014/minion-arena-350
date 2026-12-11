// Generador de arena 100x100 (350x350 unidades) con temas y rutas alternativas.
import { GRID, TILE, PLAYER_RADIUS, THEMES } from './constants.js';
import { RNG, dist2 } from './math.js';

const SPAWN_TILES = [[18, 18], [81, 81], [18, 81], [81, 18]];
const CENTER = GRID >> 1;

export class GameMap {
  constructor(themeId = 'neon', seed = 350) {
    this.theme = THEMES[themeId] || THEMES.neon;
    this.seed = seed >>> 0;
    this.grid = new Uint8Array(GRID * GRID);
    this.spawnTiles = SPAWN_TILES.map(t => t.slice());
    this.spawns = this.spawnTiles.map(([x, y]) => [(x + 0.5) * TILE, (y + 0.5) * TILE]);
    this.pickupSpots = [];
    this.hazardTiles = [];
    this.generate();
  }

  tile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= GRID || ty >= GRID) return 1;
    return this.grid[ty * GRID + tx];
  }
  solidTile(t) { return t === 1 || t === 2 || t === 3; }
  solidAt(x, y) { return this.solidTile(this.tile(Math.floor(x / TILE), Math.floor(y / TILE))); }
  hazardAt(x, y) { return this.tile(Math.floor(x / TILE), Math.floor(y / TILE)) === 4; }
  iceAt(x, y) { return this.tile(Math.floor(x / TILE), Math.floor(y / TILE)) === 5; }

  free(x, y, r = PLAYER_RADIUS) {
    const tx = x / TILE, ty = y / TILE, tr = r / TILE;
    const x0 = Math.floor(tx - tr), x1 = Math.floor(tx + tr);
    const y0 = Math.floor(ty - tr), y1 = Math.floor(ty + tr);
    for (let tyi = y0; tyi <= y1; tyi++) {
      if (tyi < 0 || tyi >= GRID) return false;
      for (let txi = x0; txi <= x1; txi++) {
        if (txi < 0 || txi >= GRID) return false;
        const t = this.grid[tyi * GRID + txi];
        if (!this.solidTile(t)) continue;
        const cx = tx < txi ? txi : (tx > txi + 1 ? txi + 1 : tx);
        const cy = ty < tyi ? tyi : (ty > tyi + 1 ? tyi + 1 : ty);
        if ((tx - cx) ** 2 + (ty - cy) ** 2 < tr * tr) return false;
      }
    }
    return true;
  }

  move(x, y, dx, dy, r = PLAYER_RADIUS) {
    let nx = x + dx;
    if (this.free(nx, y, r)) x = nx;
    let ny = y + dy;
    if (this.free(x, ny, r)) y = ny;
    return [x, y];
  }

  openNear(tx, ty, r = 1) {
    for (let yy = ty - r; yy <= ty + r; yy++) {
      for (let xx = tx - r; xx <= tx + r; xx++) {
        if (this.solidTile(this.tile(xx, yy))) return false;
      }
    }
    return true;
  }

  spawnFor(enemyPos) {
    if (!enemyPos) return this.spawns[0];
    let best = this.spawns[0], bestD = -1;
    for (const p of this.spawns) {
      const d = dist2(p[0], p[1], enemyPos[0], enemyPos[1]);
      if (d > bestD) { bestD = d; best = p; }
    }
    return best.slice();
  }

  generate() {
    const rng = new RNG(this.seed);
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const g = new Uint8Array(GRID * GRID);
      this.border(g);
      this.randomBlocks(g, rng);
      this.plaza(g);
      this.spawnRooms(g);
      const score = this.analyze(g);
      if (score !== null) {
        best = g;
        if (score > 0.46) break;
      }
    }
    if (!best) best = this.fallback();
    this.grid = best;
    this.placeHazards(rng);
    this.placePickups(rng);
  }

  border(g) {
    for (let i = 0; i < GRID; i++) {
      for (let k = 0; k < 2; k++) {
        g[i * GRID + k] = 1;
        g[i * GRID + GRID - 1 - k] = 1;
        g[k * GRID + i] = 1;
        g[(GRID - 1 - k) * GRID + i] = 1;
      }
    }
  }

  rect(g, x, y, w, h, t) {
    for (let yy = y; yy < y + h; yy++) {
      if (yy < 0 || yy >= GRID) continue;
      for (let xx = x; xx < x + w; xx++) {
        if (xx >= 0 && xx < GRID) g[yy * GRID + xx] = t;
      }
    }
  }
  mirrorRect(g, x, y, w, h, t) {
    this.rect(g, x, y, w, h, t);
    this.rect(g, GRID - x - w, GRID - y - h, w, h, t);
  }

  randomBlocks(g, rng) {
    const c = CENTER;
    const theme = this.theme;
    let placed = 0, tries = 0;
    while (placed < theme.blocks && tries < 600) {
      tries++;
      let w = rng.int(4, 9), h = rng.int(3, 7);
      if (rng.float() < 0.22) [w, h] = [h, w];
      if (theme.id === 'ice') { w = Math.max(3, w - 2); h = Math.max(3, h - 1); }
      if (theme.id === 'desert') { w += 1; h = Math.max(3, h - 1); }
      const x = rng.int(6, c - 12);
      const y = rng.int(6, GRID - 6 - h);
      const cx = x + w / 2, cy = y + h / 2;
      if (Math.abs(cx - c) < 15 || Math.abs(cy - c) < 15) continue;
      if (this.zoneHits(g, x, y, w, h, 3)) continue;
      const t = Math.max(w, h) >= 5 ? 1 : 2;
      this.mirrorRect(g, x, y, w, h, t);
      placed++;
    }
    placed = 0;
    while (placed < theme.energy && tries < 900) {
      tries++;
      const x = rng.int(7, c - 8);
      const y = rng.int(7, GRID - 9);
      if (Math.abs(x - c) < 14 || Math.abs(y - c) < 14) continue;
      if (this.zoneHits(g, x, y, 2, 2, 2)) continue;
      this.mirrorRect(g, x, y, 2, 2, 3);
      placed++;
    }
  }

  zoneHits(g, x, y, w, h, margin = 0) {
    const x0 = Math.max(0, x - margin), y0 = Math.max(0, y - margin);
    const x1 = Math.min(GRID, x + w + margin), y1 = Math.min(GRID, y + h + margin);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) if (g[yy * GRID + xx]) return true;
    }
    return false;
  }

  plaza(g) {
    const c = CENTER;
    this.rect(g, c - 10, c - 10, 20, 20, 0);
    for (const [dx, dy] of [[-10, -10], [8, -10], [-10, 8], [8, 8]]) {
      this.rect(g, c + dx, c + dy, 2, 2, 3);
    }
    for (const [dx, dy] of [[-6, -6], [4, -6], [-6, 4], [4, 4]]) {
      this.rect(g, c + dx, c + dy, 2, 2, 2);
    }
  }

  spawnRooms(g) {
    for (const [tx, ty] of this.spawnTiles) this.rect(g, tx - 4, ty - 4, 9, 9, 0);
  }

  analyze(g) {
    const start = [CENTER, CENTER];
    if (g[start[1] * GRID + start[0]]) return null;
    const seen = new Uint8Array(GRID * GRID);
    const q = [start];
    seen[start[1] * GRID + start[0]] = 1;
    let count = 0;
    for (let qi = 0; qi < q.length; qi++) {
      const [x, y] = q[qi];
      count++;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) continue;
        const idx = ny * GRID + nx;
        if (!seen[idx] && !g[idx]) { seen[idx] = 1; q.push([nx, ny]); }
      }
    }
    for (const [tx, ty] of this.spawnTiles) {
      if (g[ty * GRID + tx] || !seen[ty * GRID + tx]) return null;
    }
    const ratio = count / (GRID * GRID);
    return ratio > 0.34 ? ratio : null;
  }

  fallback() {
    const g = new Uint8Array(GRID * GRID);
    this.border(g);
    for (let y = 6; y < GRID - 6; y += 9) {
      for (let x = 6; x < GRID - 6; x += 9) {
        if (Math.abs(x - CENTER) < 12 && Math.abs(y - CENTER) < 12) continue;
        this.rect(g, x, y, 2, 2, (x + y) % 2 ? 1 : 2);
      }
    }
    this.plaza(g);
    this.spawnRooms(g);
    return g;
  }

  reachable() {
    const seen = new Uint8Array(GRID * GRID);
    const q = [[CENTER, CENTER]];
    if (this.grid[CENTER * GRID + CENTER]) return seen;
    seen[CENTER * GRID + CENTER] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const [x, y] = q[qi];
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) continue;
        const idx = ny * GRID + nx;
        if (!seen[idx] && !this.grid[idx]) { seen[idx] = 1; q.push([nx, ny]); }
      }
    }
    return seen;
  }

  placeHazards(rng) {
    const theme = this.theme;
    if (!theme.hazard || !theme.hazardTiles) return;
    const reach = this.reachable();
    const cands = [];
    for (let ty = 8; ty < GRID - 8; ty += 2) {
      for (let tx = 8; tx < GRID - 8; tx += 2) {
        if (!reach[ty * GRID + tx]) continue;
        if (!this.openNear(tx, ty, 1)) continue;
        if (this.spawnTiles.some(([sx, sy]) => dist2(tx, ty, sx, sy) < 14 * 14)) continue;
        cands.push([tx, ty]);
      }
    }
    rng.shuffle(cands);
    let placed = 0;
    for (const [tx, ty] of cands) {
      if (placed >= theme.hazardTiles) break;
      const size = rng.int(1, 2);
      for (let yy = ty; yy <= ty + size && placed < theme.hazardTiles; yy++) {
        for (let xx = tx; xx <= tx + size && placed < theme.hazardTiles; xx++) {
          if (xx < 4 || yy < 4 || xx >= GRID - 4 || yy >= GRID - 4) continue;
          if (this.grid[yy * GRID + xx] !== 0) continue;
          if (this.spawnTiles.some(([sx, sy]) => dist2(xx, yy, sx, sy) < 12 * 12)) continue;
          this.grid[yy * GRID + xx] = theme.hazard;
          this.hazardTiles.push([xx, yy]);
          placed++;
        }
      }
    }
  }

  placePickups(rng) {
    const reach = this.reachable();
    const cands = [];
    for (let ty = 6; ty < GRID - 6; ty += 2) {
      for (let tx = 6; tx < GRID - 6; tx += 2) {
        if (!reach[ty * GRID + tx]) continue;
        if (!this.openNear(tx, ty, 1)) continue;
        if (Math.abs(tx - CENTER) < 9 && Math.abs(ty - CENTER) < 9) continue;
        const t = this.grid[ty * GRID + tx];
        if (t === 4 || t === 5) continue;
        const dmin = Math.min(...this.spawnTiles.map(([sx, sy]) => dist2(tx, ty, sx, sy)));
        if (dmin < 16 * 16) continue;
        cands.push([tx, ty]);
      }
    }
    rng.shuffle(cands);
    const picked = [];
    for (const [tx, ty] of cands) {
      if (picked.every(([px, py]) => dist2(tx, ty, px, py) >= 13 * 13)) picked.push([tx, ty]);
      if (picked.length >= 7) break;
    }
    this.pickupSpots = [];
    for (const [tx, ty] of picked) {
      this.pickupSpots.push([(tx + 0.5) * TILE, (ty + 0.5) * TILE]);
      const mx = GRID - 1 - tx, my = GRID - 1 - ty;
      this.pickupSpots.push([(mx + 0.5) * TILE, (my + 0.5) * TILE]);
    }
  }
}

export function generateMap(themeId, seed) { return new GameMap(themeId, seed); }
