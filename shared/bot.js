// IA de los minions controlados por la CPU. Compatible con la simulación compartida.
import { PLAYER_RADIUS, ARENA_UNITS } from './constants.js';
import { getChar } from './characters.js';
import { RNG, clamp, dist, dist2, wrapAngle, normalize } from './math.js';

const MOVES = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export const BOT_PROFILES = {
  0: { turn: 1.8, view: 34, range: 28, err: 0.100, react: 0.55, burst: 3, burstCd: 0.95, lead: 0.25, strafe: [1.4, 2.6], sprint: false },
  1: { turn: 2.7, view: 46, range: 40, err: 0.055, react: 0.28, burst: 4, burstCd: 0.55, lead: 0.75, strafe: [0.9, 1.9], sprint: true },
  2: { turn: 3.8, view: 58, range: 50, err: 0.026, react: 0.14, burst: 6, burstCd: 0.28, lead: 1.00, strafe: [0.6, 1.2], sprint: true },
};

export class Bot {
  constructor(player, map, difficulty = 1, seed = 7) {
    this.p = player;
    this.map = map;
    this.difficulty = clamp(Math.round(difficulty), 0, 2);
    this.cfg = BOT_PROFILES[this.difficulty];
    this.rng = new RNG((seed + (player.id || '').length * 17) >>> 0);
    this.t = 0;
    this.seenT = 9;
    this.acquireT = 0;
    this.strafeDir = 1;
    this.strafeT = 0;
    this.detourT = 0;
    this.detourAng = 0;
    this.stuckT = 0;
    this.checkT = 0;
    this.checkX = player.x;
    this.checkY = player.y;
    this.lastEx = player.x;
    this.lastEy = player.y;
    this.evx = 0;
    this.evy = 0;
    this.aimPhase = this.rng.range(0, 6.28);
    this.burstN = 0;
    this.burstCd = 0;
    this.abilityT = this.rng.range(2, 5);
  }

  target(sim) {
    const me = this.p;
    if (sim.boss && sim.boss.alive && me.team === 0) {
      return { x: sim.boss.x, y: sim.boss.y, boss: true, dead: false, invuln: 0, invisT: 0, id: 'boss' };
    }
    let best = null, bestD = Infinity;
    for (const o of sim.players) {
      if (o === me || o.dead || o.team === me.team) continue;
      if (o.invisT > 0) continue;
      const d = dist2(me.x, me.y, o.x, o.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  pickupTarget(sim, kinds, maxDist) {
    const me = this.p;
    let best = null, bestD = maxDist * maxDist;
    for (const pk of sim.pickups) {
      if (!pk.active || !kinds.includes(pk.kind)) continue;
      const d = dist2(pk.x, pk.y, me.x, me.y);
      if (d < bestD) { bestD = d; best = pk; }
    }
    return best;
  }

  update(dt, sim) {
    const me = this.p;
    if (!this.map) this.map = sim.map;
    if (me.dead) {
      me.input = { ...me.input, fwd: false, back: false, left: false, right: false, strafeL: false, strafeR: false, fire: false, reload: false, sprint: false, ability: false, ang: null };
      return;
    }
    this.t += dt;
    const enemy = this.target(sim);
    let distTo = Infinity;
    let dx = 0, dy = 0;
    if (enemy) {
      dx = enemy.x - me.x; dy = enemy.y - me.y;
      distTo = Math.hypot(dx, dy);
    }

    // velocidad estimada del rival
    if (enemy && dt > 0) {
      const ivx = (enemy.x - this.lastEx) / dt;
      const ivy = (enemy.y - this.lastEy) / dt;
      if (Math.abs(ivx) < 120 && Math.abs(ivy) < 120) {
        this.evx += (ivx - this.evx) * Math.min(1, dt * 8);
        this.evy += (ivy - this.evy) * Math.min(1, dt * 8);
      } else {
        this.evx = 0; this.evy = 0;
      }
    }
    if (enemy) { this.lastEx = enemy.x; this.lastEy = enemy.y; }

    const canSee = !!(enemy && !enemy.dead && distTo < this.cfg.view
      && losClear(this.map, me.x, me.y, enemy.x, enemy.y));
    if (canSee) { this.seenT = 0; this.acquireT = Math.min(1, this.acquireT + dt); }
    else { this.seenT += dt; this.acquireT = 0; }

    let waypoint = null;
    const combat = canSee && distTo < this.cfg.view;
    if (me.hp < me.maxHp * 0.55) waypoint = this.pickupTarget(sim, ['vida', 'full'], 70);
    if (!waypoint && !combat) waypoint = this.pickupTarget(sim, ['rayo', 'turbo', 'vida', 'escudo', 'municion', 'super', 'invis', 'full'], 55);

    let wx = 0, wy = 0;
    if (combat && enemy) {
      if (distTo > 13) { wx = dx; wy = dy; }
      else if (distTo < 5.0) { wx = -dx; wy = -dy; }
      else {
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeT = this.rng.range(this.cfg.strafe[0], this.cfg.strafe[1]);
          this.strafeDir = -this.strafeDir;
        }
        wx = -dy * this.strafeDir; wy = dx * this.strafeDir;
      }
    } else if (waypoint) {
      wx = waypoint.x - me.x; wy = waypoint.y - me.y;
    } else if (enemy) {
      wx = dx; wy = dy;
    } else {
      wx = ARENA_UNITS / 2 - me.x; wy = ARENA_UNITS / 2 - me.y;
    }

    [wx, wy] = normalize(wx, wy);
    if (wx === 0 && wy === 0) { wx = Math.cos(me.ang); wy = Math.sin(me.ang); }

    if (this.detourT > 0) {
      this.detourT -= dt;
      const ca = Math.cos(this.detourAng), sa = Math.sin(this.detourAng);
      [wx, wy] = [wx * ca - wy * sa, wx * sa + wy * ca];
    }

    const ca = Math.cos(me.ang), sa = Math.sin(me.ang);
    let bestScore = -9e9, bestFwd = 0, bestStr = 0;
    for (const [fwd, strafe] of MOVES) {
      let vx = ca * fwd - sa * strafe;
      let vy = sa * fwd + ca * strafe;
      const ln = Math.hypot(vx, vy);
      if (ln < 0.001) continue;
      vx /= ln; vy /= ln;
      let score = vx * wx + vy * wy;
      if (!this.map.free(me.x + vx * 1.45, me.y + vy * 1.45, PLAYER_RADIUS * 0.85)) score -= 2.2;
      else if (!this.map.free(me.x + vx * 0.75, me.y + vy * 0.75, PLAYER_RADIUS)) score -= 1.1;
      if (this.map.hazardAt(me.x + vx * 1.2, me.y + vy * 1.2)) score -= 2.5;
      if (score > bestScore) { bestScore = score; bestFwd = fwd; bestStr = strafe; }
    }

    this.checkT += dt;
    if (this.checkT >= 0.55) {
      const moved = Math.hypot(me.x - this.checkX, me.y - this.checkY);
      if (moved < 0.35 && (bestFwd || bestStr)) this.stuckT += 0.55;
      else this.stuckT = Math.max(0, this.stuckT - 0.55);
      this.checkT = 0;
      this.checkX = me.x; this.checkY = me.y;
    }
    if (this.stuckT >= 0.9 && this.detourT <= 0) {
      this.detourT = 0.75;
      this.detourAng = this.rng.choice([-1.15, 1.15]);
      this.stuckT = 0;
    }

    if (enemy) {
      const speed = Math.max(1, getChar(me.charId).projectileSpeed);
      const lead = distTo / speed * this.cfg.lead;
      const tx = enemy.x + this.evx * lead;
      const ty = enemy.y + this.evy * lead;
      let target = Math.atan2(ty - me.y, tx - me.x);
      const e = this.cfg.err;
      const err = e * 0.82 * Math.sin(this.t * 1.9 + this.aimPhase)
        + e * 0.58 * Math.sin(this.t * 0.63 + this.aimPhase * 2.1)
        + this.rng.range(-e * 0.55, e * 0.55);
      target += err;
      const diff = wrapAngle(target - me.ang);
      const step = this.cfg.turn * dt;
      me.ang = wrapAngle(me.ang + clamp(diff, -step, step));
    }

    let fire = false;
    if (this.burstCd > 0) this.burstCd -= dt;
    if (!canSee) this.burstN = 0;
    const align = Math.max(0.055, this.cfg.err * 1.4);
    const enemyInvuln = enemy && enemy.invuln > 0;
    if (canSee && !enemyInvuln && distTo < this.cfg.range
      && this.acquireT > this.cfg.react && Math.abs(wrapAngle(Math.atan2(dy, dx) - me.ang)) < align
      && me.ammo > 0 && this.burstCd <= 0) {
      fire = true;
      this.burstN++;
      if (this.burstN >= this.cfg.burst) { this.burstN = 0; this.burstCd = this.cfg.burstCd; }
    }

    if (!canSee && !me.reloading && me.ammo < me.mag * 0.6) {
      me.input = { ...me.input, reload: true };
    }

    const sprint = this.cfg.sprint && !canSee && (bestFwd || bestStr) && me.ammo >= me.mag;
    const useAbility = me.abilityCd <= 0 && (
      (canSee && distTo < 16 && this.rng.float() < dt * 1.5)
      || (me.hp < me.maxHp * 0.45 && this.rng.float() < dt * 2)
    );

    me.input = {
      fwd: bestFwd > 0, back: bestFwd < 0,
      strafeL: bestStr < 0, strafeR: bestStr > 0,
      left: false, right: false,
      fire, reload: me.reloading || (!canSee && me.ammo < me.mag * 0.6),
      sprint, ability: useAbility, use: false,
      ang: null, pitch: null, mouseLook: false,
    };
  }
}

export function losClear(map, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  if (d < 0.2) return true;
  const n = Math.floor(d / 0.5) + 1;
  const sx = dx / n, sy = dy / n;
  let x = x1, y = y1;
  for (let i = 0; i < n; i++) {
    x += sx; y += sy;
    if (map.solidAt(x, y)) return false;
  }
  return true;
}
