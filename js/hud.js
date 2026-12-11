// HUD del juego dibujado en un canvas de alta resolución.
import { PICKUPS } from '../shared/constants.js';
import { clamp, formatTime } from '../shared/math.js';
import { getChar } from '../shared/characters.js';
import { getWeapon, weaponStats } from '../shared/weapons.js';
import { Assets } from './assets.js';

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class HUD {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.settings = settings;
    this.dpr = 1;
    this.w = 1;
    this.h = 1;
  }

  resize(cssW, cssH) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, Math.round(cssW));
    this.h = Math.max(1, Math.round(cssH));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
  }

  draw(view, player, world, extras = {}) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // En pantalla dividida se dibuja un HUD por jugador: limpiar solo la
    // primera vez para no borrar el HUD del jugador anterior.
    if (extras.clear !== false) ctx.clearRect(0, 0, this.w, this.h);
    if (!player || !world) return;
    const s = clamp(view.w / 880, 0.62, 1.12) * clamp(this.settings.get('game.hudScale', 1), 0.8, 1.3);
    const showScores = !!extras.showScores;
    const mode = world.mode || extras.mode || 'duel';

    ctx.save();
    ctx.beginPath(); ctx.rect(view.x, view.y, view.w, view.h); ctx.clip();

    this.drawDamage(ctx, view, player, world);
    this.drawMinimap(ctx, view, player, world, extras, s);
    this.drawScore(ctx, view, player, world, extras, s, mode);
    this.drawKillfeed(ctx, view, world, s);
    this.drawEvent(ctx, view, world, s);
    this.drawVitals(ctx, view, player, s);
    this.drawWeapon(ctx, view, player, s);
    this.drawCrosshair(ctx, view, player, s, extras);
    this.drawBoss(ctx, view, world, s);
    this.drawWave(ctx, view, world, s, mode);
    this.drawToasts(ctx, view, player, world, s);
    this.drawStatus(ctx, view, player, extras, s);
    if (world.countdown > 0) this.drawCountdown(ctx, view, world.countdown, s);
    if (player.dead) this.drawRespawn(ctx, view, player, s);
    if (showScores) this.drawScoreboard(ctx, view, player, world, s);
    if (extras.paused) this.drawPauseHint(ctx, view, s);
    ctx.restore();
  }

  drawDamage(ctx, view, player, world) {
    if (!this.settings.get('game.damageIndicators', true)) return;
    const hpF = player.hp / Math.max(1, player.maxHp);
    const flash = player.flash || 0;
    if (hpF < 0.35) {
      const g = ctx.createRadialGradient(view.x + view.w / 2, view.y + view.h / 2, view.w * 0.2, view.x + view.w / 2, view.y + view.h / 2, view.w * 0.65);
      g.addColorStop(0, 'rgba(255,20,40,0)');
      g.addColorStop(1, `rgba(255,20,40,${(0.35 - hpF * 0.7) * (0.7 + 0.3 * Math.sin(performance.now() / 240))})`);
      ctx.fillStyle = g;
      ctx.fillRect(view.x, view.y, view.w, view.h);
    }
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,30,50,${clamp(flash * 0.32, 0, 0.4)})`;
      ctx.fillRect(view.x, view.y, view.w, view.h);
    }
    if (player.slow) {
      ctx.fillStyle = 'rgba(120,210,255,.06)';
      ctx.fillRect(view.x, view.y, view.w, view.h);
    }
  }

  drawMinimap(ctx, view, player, world, extras, s) {
    if (!this.settings.get('game.minimap', true)) return;
    const size = Math.round(132 * s);
    const x = view.x + 14 * s, y = view.y + 14 * s;
    ctx.save();
    rr(ctx, x - 4, y - 4, size + 8, size + 8, 10);
    ctx.fillStyle = 'rgba(10,6,22,.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(130,105,210,.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();
    if (extras.map) {
      const mm = Assets.minimap(extras.map, size);
      ctx.globalAlpha = 0.92;
      ctx.drawImage(mm, x, y, size, size);
      ctx.globalAlpha = 1;
    }
    const scale = size / 350;
    for (const pk of world.pickups || []) {
      if (!pk.active) continue;
      const c = PICKUPS[pk.kind]?.color || [255, 255, 255];
      ctx.fillStyle = `rgba(${c.join(',')},.9)`;
      ctx.fillRect(x + pk.x * scale - 1.5, y + pk.y * scale - 1.5, 3, 3);
    }
    for (const p of world.players || []) {
      if (p.dead) continue;
      if (p.invisible && p.id !== player.id) continue;
      const px = x + p.x * scale, py = y + p.y * scale;
      if (p.id === player.id) {
        ctx.fillStyle = '#38e2c2';
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(p.ang) * 6, py + Math.sin(p.ang) * 6);
        ctx.lineTo(px + Math.cos(p.ang + 2.5) * 5, py + Math.sin(p.ang + 2.5) * 5);
        ctx.lineTo(px + Math.cos(p.ang - 2.5) * 5, py + Math.sin(p.ang - 2.5) * 5);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = p.team === player.team ? '#6ce48e' : '#ff5494';
        ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (world.boss && world.boss.alive) {
      ctx.fillStyle = '#ff5862';
      ctx.beginPath(); ctx.arc(x + world.boss.x * scale, y + world.boss.y * scale, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.font = `700 ${9 * s}px Segoe UI, sans-serif`;
    ctx.fillStyle = 'rgba(247,241,228,.5)';
    ctx.fillText((world.theme || 'NEON').toUpperCase(), x, y + size + 12 * s);
  }

  drawScore(ctx, view, player, world, extras, s, mode) {
    const cx = view.x + view.w / 2;
    const y = view.y + 16 * s;
    ctx.textAlign = 'center';
    ctx.font = `800 ${11 * s}px Segoe UI, sans-serif`;
    ctx.fillStyle = 'rgba(170,160,205,.85)';
    const t = formatTime(world.timeLeft ?? 0);
    const modeName = (extras.modeName || mode).toUpperCase();
    ctx.fillText(modeName, cx, y);
    ctx.font = `700 ${26 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = world.timeLeft < 30 ? '#ff5862' : '#f7f1e4';
    ctx.fillText(t, cx, y + 26 * s);

    if (mode === 'duel' || mode === 'tournament') {
      const me = world.players.find(p => p.id === player.id);
      const enemy = world.players.find(p => p.id !== player.id && !p.waveEnemy);
      if (me && enemy) {
        if (world.series) {
          const myTeam = me.team === 1 ? 1 : 0;
          const myWins = world.series.wins[myTeam] || 0;
          const otherWins = world.series.wins[1 - myTeam] || 0;
          ctx.font = `800 ${9 * s}px 'Segoe UI', sans-serif`;
          ctx.fillStyle = '#ffc756';
          ctx.textAlign = 'center';
          ctx.fillText(`AL MEJOR DE ${world.series.bestOf} · ASALTO ${world.series.round}`, cx, y + 42 * s);
          ctx.font = `800 ${19 * s}px 'Segoe UI', sans-serif`;
          ctx.fillStyle = '#38e2c2';
          ctx.textAlign = 'right';
          ctx.fillText(String(myWins), cx - 16 * s, y + 26 * s);
          ctx.fillStyle = 'rgba(247,241,228,.4)';
          ctx.textAlign = 'center';
          ctx.fillText('—', cx, y + 26 * s);
          ctx.fillStyle = '#ff5494';
          ctx.textAlign = 'left';
          ctx.fillText(String(otherWins), cx + 16 * s, y + 26 * s);
          ctx.textAlign = 'left';
        } else {
          ctx.font = `800 ${15 * s}px 'Segoe UI', sans-serif`;
          ctx.fillStyle = '#38e2c2';
          ctx.textAlign = 'right';
          ctx.fillText(String(me.kills), cx - 16 * s, y + 26 * s);
          ctx.fillStyle = 'rgba(247,241,228,.4)';
          ctx.fillText(':', cx, y + 26 * s);
          ctx.fillStyle = '#ff5494';
          ctx.textAlign = 'left';
          ctx.fillText(String(enemy.kills), cx + 16 * s, y + 26 * s);
        }
      }
    } else if (mode === 'ffa') {
      const sorted = [...world.players].filter(p => !p.waveEnemy).sort((a, b) => b.kills - a.kills).slice(0, 4);
      ctx.font = `700 ${10 * s}px 'Segoe UI', sans-serif`;
      sorted.forEach((p, i) => {
        const yy = y + (44 + i * 13) * s;
        ctx.textAlign = 'right';
        ctx.fillStyle = p.id === player.id ? '#38e2c2' : 'rgba(247,241,228,.7)';
        ctx.fillText(`${i + 1}. ${p.name}`, cx - 6 * s, yy);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffc756';
        ctx.fillText(String(p.kills), cx + 6 * s, yy);
      });
    }
    ctx.textAlign = 'left';
  }

  drawKillfeed(ctx, view, world, s) {
    const x = view.x + view.w - 14 * s;
    let y = view.y + 16 * s;
    ctx.textAlign = 'right';
    ctx.font = `600 ${10 * s}px Segoe UI, sans-serif`;
    for (const k of (world.killfeed || []).slice(-4)) {
      const alpha = clamp(k.ttl, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(10,6,22,.6)';
      const w = ctx.measureText(k.text).width + 14 * s;
      rr(ctx, x - w, y - 11 * s, w, 16 * s, 5);
      ctx.fill();
      ctx.fillStyle = `rgb(${(k.color || [247, 241, 228]).join(',')})`;
      ctx.fillText(k.text, x - 7 * s, y);
      y += 19 * s;
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
  }

  drawEvent(ctx, view, world, s) {
    const ev = world.event;
    if (!ev) return;
    const cx = view.x + view.w / 2;
    const y = view.y + view.h * 0.16;
    const w = Math.min(view.w * 0.62, 420 * s);
    ctx.save();
    ctx.globalAlpha = clamp(ev.ttl > 1 ? 1 : ev.ttl, 0, 1);
    rr(ctx, cx - w / 2, y - 18 * s, w, 36 * s, 9);
    ctx.fillStyle = 'rgba(10,6,22,.78)';
    ctx.fill();
    ctx.strokeStyle = `rgb(${ev.color.join(',')})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `800 ${13 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = `rgb(${ev.color.join(',')})`;
    ctx.fillText(ev.name, cx, y + 2 * s);
    const frac = clamp(ev.ttl / Math.max(0.1, ev.max), 0, 1);
    ctx.fillStyle = `rgba(${ev.color.join(',')},.3)`;
    ctx.fillRect(cx - w / 2 + 8, y + 10 * s, w - 16, 3 * s);
    ctx.fillStyle = `rgb(${ev.color.join(',')})`;
    ctx.fillRect(cx - w / 2 + 8, y + 10 * s, (w - 16) * frac, 3 * s);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  drawVitals(ctx, view, player, s) {
    const x = view.x + 16 * s;
    const y = view.y + view.h - 30 * s;
    const w = Math.min(view.w * 0.42, 260 * s);
    const hpF = clamp(player.hp / Math.max(1, player.maxHp), 0, 1);
    ctx.font = `800 ${10 * s}px Segoe UI, sans-serif`;
    ctx.fillStyle = 'rgba(170,160,205,.85)';
    ctx.fillText('VIDA', x, y - 22 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = hpF < 0.3 ? '#ff5862' : '#f7f1e4';
    ctx.font = `800 ${15 * s}px 'Segoe UI', sans-serif`;
    ctx.fillText(`${Math.ceil(player.hp)} / ${player.maxHp}`, x + w, y - 21 * s);
    ctx.textAlign = 'left';
    rr(ctx, x, y - 14 * s, w, 12 * s, 6);
    ctx.fillStyle = 'rgba(10,6,22,.7)'; ctx.fill();
    ctx.strokeStyle = 'rgba(130,105,210,.4)'; ctx.stroke();
    ctx.save();
    rr(ctx, x + 1.5, y - 12.5 * s, w - 3, 9 * s, 5);
    ctx.clip();
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    if (hpF > 0.5) { grad.addColorStop(0, '#38e2c2'); grad.addColorStop(1, '#6ce48e'); }
    else if (hpF > 0.25) { grad.addColorStop(0, '#ffc756'); grad.addColorStop(1, '#ff9d4a'); }
    else { grad.addColorStop(0, '#ff5862'); grad.addColorStop(1, '#ff8a6a'); }
    ctx.fillStyle = grad;
    ctx.fillRect(x + 1.5, y - 12.5 * s, (w - 3) * hpF, 9 * s);
    ctx.restore();

    const ch = getChar(player.charId);
    const cd = player.flags?.abilityCd ?? 0;
    const ready = cd <= 0;
    const abW = 120 * s;
    const abY = y + 4 * s;
    rr(ctx, x, abY, abW, 20 * s, 6);
    ctx.fillStyle = ready ? 'rgba(56,226,194,.16)' : 'rgba(10,6,22,.65)';
    ctx.fill();
    ctx.strokeStyle = ready ? 'rgba(56,226,194,.65)' : 'rgba(130,105,210,.3)';
    ctx.stroke();
    if (!ready) {
      const total = ch.ability?.cooldown || 1;
      ctx.save(); rr(ctx, x, abY, abW, 20 * s, 6); ctx.clip();
      ctx.fillStyle = 'rgba(56,226,194,.12)';
      ctx.fillRect(x, abY, abW * (1 - cd / total), 20 * s);
      ctx.restore();
    }
    ctx.font = `800 ${9 * s}px Segoe UI, sans-serif`;
    ctx.fillStyle = ready ? '#38e2c2' : 'rgba(170,160,205,.8)';
    ctx.fillText(`F · ${ch.ability?.name || 'HABILIDAD'}`, x + 8 * s, abY + 13 * s);
    if (!ready) {
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(170,160,205,.8)';
      ctx.fillText(cd.toFixed(1), x + abW - 7 * s, abY + 13 * s);
      ctx.textAlign = 'left';
    }
    // estados activos
    const flags = player.flags || {};
    const chips = [];
    if (flags.boost) chips.push(['DAÑO x2', '#ffc756']);
    if (flags.turbo) chips.push(['TURBO', '#60a0ff']);
    if (flags.shield) chips.push(['ESCUDO', '#78dcff']);
    if (flags.infinite) chips.push(['MUN. ∞', '#ffe678']);
    if (flags.invis) chips.push(['INVISIBLE', '#b4a0ff']);
    if (flags.super) chips.push(['SÚPER', '#ff78f0']);
    if (flags.damage) chips.push(['FURIA', '#ff5494']);
    if (player.slow) chips.push(['LENTO', '#8ce6ff']);
    let cx = x;
    const cy = abY + 27 * s;
    ctx.font = `800 ${8 * s}px Segoe UI, sans-serif`;
    for (const [label, color] of chips) {
      const cw = ctx.measureText(label).width + 12 * s;
      rr(ctx, cx, cy, cw, 14 * s, 4);
      ctx.fillStyle = color + '22';
      ctx.fill();
      ctx.strokeStyle = color + '88';
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(label, cx + 6 * s, cy + 10 * s);
      cx += cw + 5 * s;
    }
  }

  drawWeapon(ctx, view, player, s) {
    const x = view.x + view.w - 16 * s;
    const y = view.y + view.h - 30 * s;
    const ws = weaponStats(getChar(player.charId), player.weaponId);
    const w = getWeapon(player.weaponId);
    ctx.textAlign = 'right';
    ctx.font = `800 ${10 * s}px Segoe UI, sans-serif`;
    ctx.fillStyle = 'rgba(170,160,205,.85)';
    ctx.fillText(w.name, x, y - 38 * s);
    ctx.font = `800 ${34 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = player.ammo <= 1 ? '#ff5862' : '#ffc756';
    const ammoTxt = player.flags?.infinite ? '∞' : String(player.ammo);
    ctx.fillText(ammoTxt, x, y - 8 * s);
    ctx.font = `700 ${13 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = 'rgba(247,241,228,.4)';
    ctx.fillText('/ ' + ws.mag, x, y + 6 * s);

    const bw = Math.min(150 * s, ws.mag * 7 * s);
    const bx = x - bw;
    const by = y + 12 * s;
    const bw2 = bw / ws.mag;
    for (let i = 0; i < ws.mag; i++) {
      ctx.fillStyle = i < player.ammo ? 'rgba(255,199,86,.9)' : 'rgba(255,199,86,.18)';
      ctx.fillRect(bx + i * bw2, by, Math.max(1.5, bw2 - 2), 7 * s);
    }
    if (player.reloading) {
      const t = 1 - clamp((player.reloadT || 0) / ws.reload, 0, 1);
      ctx.fillStyle = 'rgba(10,6,22,.75)';
      ctx.fillRect(bx - 2, by - 2, bw + 4, 11 * s);
      ctx.fillStyle = '#38e2c2';
      ctx.fillRect(bx, by, bw * t, 7 * s);
      ctx.font = `800 ${9 * s}px Segoe UI, sans-serif`;
      ctx.fillStyle = '#38e2c2';
      ctx.fillText('RECARGANDO…', x, y - 52 * s);
    }
    ctx.textAlign = 'left';
  }

  drawCrosshair(ctx, view, player, s, extras) {
    if (!this.settings.get('game.crosshair', true)) return;
    const cx = view.x + view.w / 2;
    const cy = view.y + view.h / 2;
    const style = this.settings.get('game.crosshairStyle', 'dot');
    ctx.save();
    ctx.strokeStyle = 'rgba(247,241,228,.85)';
    ctx.fillStyle = 'rgba(247,241,228,.9)';
    ctx.lineWidth = 1.5;
    if (style === 'dot') {
      ctx.beginPath(); ctx.arc(cx, cy, 2, 0, Math.PI * 2); ctx.fill();
    } else if (style === 'cross') {
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy); ctx.lineTo(cx - 3, cy);
      ctx.moveTo(cx + 3, cy); ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy - 3);
      ctx.moveTo(cx, cy + 3); ctx.lineTo(cx, cy + 10);
      ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    if (player.hitmarker > 0) {
      ctx.globalAlpha = clamp(player.hitmarker / 0.28, 0, 1);
      ctx.strokeStyle = '#ff5862'; ctx.lineWidth = 2;
      const d = 7, l = 5;
      ctx.beginPath();
      ctx.moveTo(cx - d - l, cy - d - l); ctx.lineTo(cx - d, cy - d);
      ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx + d + l, cy - d - l);
      ctx.moveTo(cx - d - l, cy + d + l); ctx.lineTo(cx - d, cy + d);
      ctx.moveTo(cx + d, cy + d); ctx.lineTo(cx + d + l, cy + d + l);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawBoss(ctx, view, world, s) {
    const b = world.boss;
    if (!b) return;
    const cx = view.x + view.w / 2;
    const y = view.y + 72 * s;
    const w = Math.min(view.w * 0.55, 480 * s);
    ctx.textAlign = 'center';
    ctx.font = `800 ${12 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = '#ffc756';
    ctx.fillText(`${b.name} · FASE ${b.phase}`, cx, y - 6 * s);
    rr(ctx, cx - w / 2, y, w, 12 * s, 6);
    ctx.fillStyle = 'rgba(10,6,22,.8)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,88,98,.5)'; ctx.stroke();
    ctx.save();
    rr(ctx, cx - w / 2 + 2, y + 2, w - 4, 8 * s, 4); ctx.clip();
    const frac = clamp(b.hp / b.maxHp, 0, 1);
    const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    g.addColorStop(0, '#ff5862'); g.addColorStop(0.5, '#ff9d4a'); g.addColorStop(1, '#ffc756');
    ctx.fillStyle = g;
    ctx.fillRect(cx - w / 2 + 2, y + 2, (w - 4) * frac, 8 * s);
    ctx.restore();
    ctx.font = `700 ${9 * s}px Segoe UI, sans-serif`;
    ctx.fillStyle = 'rgba(247,241,228,.65)';
    ctx.fillText(`${Math.ceil(b.hp)} / ${b.maxHp}`, cx, y + 26 * s);
    ctx.textAlign = 'left';
  }

  drawWave(ctx, view, world, s, mode) {
    if (mode !== 'survival' || !world.waveTotal) return;
    const cx = view.x + view.w / 2;
    const y = view.y + 112 * s;
    ctx.textAlign = 'center';
    ctx.font = `800 ${11 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = '#ff9d4a';
    ctx.fillText(`OLEADA ${world.wave} / ${world.waveTotal}`, cx, y);
    ctx.textAlign = 'left';
  }

  drawToasts(ctx, view, player, world, s) {
    const cx = view.x + view.w / 2;
    let y = view.y + view.h * 0.68;
    ctx.textAlign = 'center';
    for (const t of (world.toasts || [])) {
      if (t.playerId && t.playerId !== player.id) continue;
      const alpha = clamp(t.ttl, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${13 * s}px 'Segoe UI', sans-serif`;
      const col = t.color || [247, 241, 228];
      ctx.fillStyle = 'rgba(10,6,22,.7)';
      const w = ctx.measureText(t.text).width + 22 * s;
      rr(ctx, cx - w / 2, y - 13 * s, w, 22 * s, 6);
      ctx.fill();
      ctx.fillStyle = `rgb(${col.join(',')})`;
      ctx.fillText(t.text, cx, y + 2 * s);
      y += 27 * s;
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
  }

  drawStatus(ctx, view, player, extras, s) {
    const showFps = this.settings.get('game.showFps', false);
    const showPing = this.settings.get('game.showPing', true) && extras.online;
    if (!showFps && !showPing) return;
    ctx.font = `700 ${9 * s}px monospace`;
    ctx.fillStyle = 'rgba(170,160,205,.6)';
    const parts = [];
    if (showFps) parts.push(`${Math.round(extras.fps || 0)} FPS`);
    if (showPing) parts.push(`${Math.round(extras.ping || 0)} ms`);
    if (extras.online) parts.push(extras.netState || 'ONLINE');
    ctx.fillText(parts.join('  ·  '), view.x + 14 * s, view.y + view.h - 10 * s);
  }

  drawCountdown(ctx, view, countdown, s) {
    const n = Math.ceil(countdown);
    const frac = countdown - Math.floor(countdown);
    const cx = view.x + view.w / 2;
    const cy = view.y + view.h * 0.44;
    ctx.save();
    ctx.globalAlpha = clamp(frac * 1.6, 0, 1);
    ctx.textAlign = 'center';
    ctx.font = `900 ${110 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = '#f7f1e4';
    ctx.shadowColor = '#38e2c2';
    ctx.shadowBlur = 30;
    ctx.fillText(n > 0 ? String(n) : '¡YA!', cx, cy);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  drawRespawn(ctx, view, player, s) {
    ctx.fillStyle = 'rgba(8,4,18,.55)';
    ctx.fillRect(view.x, view.y, view.w, view.h);
    const cx = view.x + view.w / 2;
    const cy = view.y + view.h / 2;
    ctx.textAlign = 'center';
    ctx.font = `900 ${40 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = '#ff5862';
    ctx.fillText('ELIMINADO', cx, cy - 10 * s);
    ctx.font = `700 ${16 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = '#f7f1e4';
    ctx.fillText(`Reapareces en ${Math.max(0, player.respawnT || 0).toFixed(1)} s`, cx, cy + 26 * s);
    ctx.textAlign = 'left';
  }

  drawScoreboard(ctx, view, player, world, s) {
    const w = Math.min(view.w * 0.82, 620 * s);
    const rows = [...world.players].filter(p => !p.waveEnemy);
    const h = 70 * s + rows.length * 28 * s;
    const x = view.x + (view.w - w) / 2;
    const y = view.y + (view.h - h) / 2;
    ctx.fillStyle = 'rgba(6,4,14,.82)';
    rr(ctx, x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(130,105,210,.5)'; ctx.stroke();
    ctx.font = `900 ${18 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = '#f7f1e4';
    ctx.fillText('TABLA DE POSICIONES', x + 18 * s, y + 28 * s);
    ctx.font = `800 ${9 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = 'rgba(170,160,205,.8)';
    ctx.fillText('JUGADOR', x + 18 * s, y + 50 * s);
    ctx.fillText('BAJAS', x + w * 0.55, y + 50 * s);
    ctx.fillText('MUERTES', x + w * 0.7, y + 50 * s);
    ctx.fillText('PRECISIÓN', x + w * 0.84, y + 50 * s);
    const sorted = [...rows].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    sorted.forEach((p, i) => {
      const yy = y + 72 * s + i * 28 * s;
      if (p.id === player.id) {
        ctx.fillStyle = 'rgba(56,226,194,.1)';
        ctx.fillRect(x + 8, yy - 15 * s, w - 16, 24 * s);
      }
      ctx.font = `800 ${11 * s}px 'Segoe UI', sans-serif`;
      ctx.fillStyle = p.id === player.id ? '#38e2c2' : 'rgba(247,241,228,.9)';
      ctx.fillText(`${i + 1}. ${p.name}${p.bot ? ' (BOT)' : ''}`, x + 18 * s, yy);
      ctx.fillStyle = '#ffc756';
      ctx.fillText(String(p.kills), x + w * 0.55, yy);
      ctx.fillStyle = 'rgba(247,241,228,.7)';
      ctx.fillText(String(p.deaths), x + w * 0.7, yy);
      const acc = p.shots ? Math.round((p.hits / p.shots) * 100) : 0;
      ctx.fillText(acc + '%', x + w * 0.84, yy);
    });
  }

  drawPauseHint(ctx, view, s) {
    ctx.fillStyle = 'rgba(6,4,14,.45)';
    ctx.fillRect(view.x, view.y, view.w, view.h);
    ctx.textAlign = 'center';
    ctx.font = `900 ${34 * s}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = '#f7f1e4';
    ctx.fillText('PAUSA', view.x + view.w / 2, view.y + view.h / 2);
    ctx.textAlign = 'left';
  }
}
