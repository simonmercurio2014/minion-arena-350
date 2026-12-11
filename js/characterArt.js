// Personajes 2D articulados con animación procedural (esqueleto por partes).
// No usa fotografías: dibuja cuerpo, ropa, accesorios y armas en tiempo real.
// El motor es un raycaster 2D, así que los personajes son billboards con 8
// orientaciones y poses animadas (idle, andar, correr, disparar, impacto,
// dash, salto/aterrizaje y celebración).
import { sanitizeCustomization, bodyColor } from '../shared/customization.js';
import { getChar } from '../shared/characters.js';
import { getWeapon } from '../shared/weapons.js';

const H = 140;

const STYLE = {
  ojo: { headW: 52, headH: 50, bodyW: 36, eyes: 1, hair: 3, legs: 1.0, glow: 0 },
  clasico: { headW: 50, headH: 48, bodyW: 42, eyes: 2, hair: 2, legs: 0.94, glow: 0 },
  saltarin: { headW: 47, headH: 46, bodyW: 31, eyes: 2, hair: 4, legs: 1.12, glow: 0 },
  vampiro: { headW: 47, headH: 52, bodyW: 34, eyes: 1, hair: 1, legs: 1.05, glow: 0 },
  ninja: { headW: 46, headH: 44, bodyW: 30, eyes: 1, hair: 0, legs: 1.08, glow: 0 },
  tanque: { headW: 53, headH: 50, bodyW: 52, eyes: 2, hair: 0, legs: 0.9, glow: 0 },
  electrico: { headW: 49, headH: 48, bodyW: 35, eyes: 2, hair: 5, legs: 1.0, glow: 0.55 },
  fantasma: { headW: 48, headH: 53, bodyW: 32, eyes: 1, hair: 2, legs: 1.02, glow: 0.75 },
};

const OUT = 'rgba(8,6,18,.92)';

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
const rgb = c => `rgb(${c.map(v => Math.round(v)).join(',')})`;
const rgba = (c, a) => `rgba(${c.map(v => Math.round(v)).join(',')},${a})`;

function limb(ctx, x1, y1, x2, y2, x3, y3, width, color) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = width + 3.2;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke();
  ctx.strokeStyle = rgb(color);
  ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke();
}

function shadow(ctx, y = 0, w = 44) {
  const g = ctx.createRadialGradient(0, y, 2, 0, y, w * 0.8);
  g.addColorStop(0, 'rgba(0,0,0,.55)');
  g.addColorStop(0.7, 'rgba(0,0,0,.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, y, w * 0.78, w * 0.24, 0, 0, Math.PI * 2); ctx.fill();
}

function eye(ctx, x, y, r, expression, glow) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#f7f3e6';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  const look = expression === 'guino' ? 1 : 0;
  if (expression === 'feliz') {
    ctx.strokeStyle = '#1a1426'; ctx.lineWidth = Math.max(2, r * 0.34); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y + r * 0.2, r * 0.55, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  } else if (expression === 'dormido') {
    ctx.strokeStyle = '#1a1426'; ctx.lineWidth = Math.max(2, r * 0.3);
    ctx.beginPath(); ctx.moveTo(x - r * 0.6, y); ctx.lineTo(x + r * 0.6, y); ctx.stroke();
  } else {
    const px = x + look * r * 0.25;
    ctx.fillStyle = expression === 'laser' ? '#ff304e' : (expression === 'estrellas' ? '#6a4a00' : '#1a1426');
    ctx.beginPath(); ctx.arc(px, y + r * 0.06, r * 0.46, 0, Math.PI * 2); ctx.fill();
    if (expression === 'estrellas') {
      ctx.fillStyle = '#ffd75a';
      star(ctx, px, y, r * 0.28, 5);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.arc(px - r * 0.16, y - r * 0.18, r * 0.12, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (glow > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,60,90,${glow})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
}

function star(ctx, x, y, r, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / n;
    const rr2 = i % 2 ? r * 0.46 : r;
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
  }
  ctx.closePath(); ctx.fill();
}

// Posa completa por estado. Separada para poder mezclar dos poses y que las
// transiciones (idle→andar→correr→disparar) no salten de golpe.
function poseFor(state, t, recoil, phaseOverride = null) {
  const phase = t * 2.2;
  const pose = {
    bodyBob: Math.sin(phase) * 1.1, lean: 0,
    legA: Math.sin(phase) * 0.06, legB: -Math.sin(phase) * 0.06,
    armA: Math.sin(phase * 0.8) * 0.06, armB: -Math.sin(phase * 0.8) * 0.06,
    hop: 0, headTilt: 0, armsUp: false,
  };
  if (state === 'walk') {
    const p = phaseOverride ?? t * 8.4;
    pose.legA = Math.sin(p) * 0.62; pose.legB = -pose.legA;
    pose.armA = -pose.legA * 0.75; pose.armB = -pose.armA;
    pose.bodyBob = Math.abs(Math.sin(p)) * 2.2;
    pose.lean = 2.2;
  } else if (state === 'run') {
    const p = phaseOverride ?? t * 13.5;
    pose.legA = Math.sin(p) * 0.98; pose.legB = -pose.legA;
    pose.armA = -pose.legA * 0.8; pose.armB = -pose.armA;
    pose.bodyBob = Math.abs(Math.sin(p)) * 3.3;
    pose.lean = 7.5;
  } else if (state === 'shoot') {
    pose.legA = 0.17; pose.legB = -0.14;
    pose.bodyBob = Math.sin(phase) * 0.6 - recoil * 1.6;
    pose.lean = -1.5 - recoil * 2.2;
    pose.armA = -1.32 + recoil * 0.12; pose.armB = -1.06;
  } else if (state === 'hit') {
    pose.lean = -9; pose.headTilt = -0.16;
    pose.bodyBob = Math.sin(phase * 4) * 0.8;
    pose.legA = 0.34; pose.legB = -0.22; pose.armA = 0.55; pose.armB = -0.4;
  } else if (state === 'dash') {
    pose.lean = 16; pose.bodyBob = -3;
    pose.legA = 0.95; pose.legB = -0.8; pose.armA = -0.45; pose.armB = 0.7;
  } else if (state === 'jump') {
    pose.hop = 16; pose.bodyBob = -3; pose.lean = 4;
    pose.legA = -0.55; pose.legB = 0.42; pose.armA = -1.35; pose.armB = -1.1;
  } else if (state === 'fall') {
    pose.lean = -3; pose.bodyBob = 1.5;
    pose.legA = 0.38; pose.legB = -0.32; pose.armA = 0.95; pose.armB = -0.85;
  } else if (state === 'celebrate') {
    pose.hop = Math.abs(Math.sin(t * 5.5)) * 12;
    pose.bodyBob = Math.sin(t * 5.5) * 1.5;
    pose.legA = 0.3; pose.legB = -0.25; pose.armsUp = true;
    pose.armA = -2.55; pose.armB = -2.35;
  }
  return pose;
}

export function drawCharacter(ctx, opts = {}) {
  const {
    x = 0, y = 0, height = 120, view = 0, charId = 'ojo', customization = {},
    state = 'idle', t = 0, recoil = 0, flash = 0, weaponId = 'pistola',
    alpha = 1, shadowOn = false, aim = 0, phase: phaseOverride = null,
    prevState = null, blend = 1,
  } = opts;
  const cu = sanitizeCustomization(customization);
  const ch = getChar(charId);
  const st = STYLE[ch.id] || STYLE.ojo;
  const skin = mix(bodyColor(cu, ch), [255, 255, 255], Math.min(0.85, flash * 0.9));
  const accent = ch.accent || ch.color;
  const dark = mix(skin, [16, 12, 30], 0.56);
  const rel = ((Math.round(view) % 8) + 8) % 8;
  const front = Math.cos(rel * Math.PI / 4);
  const side = Math.sin(rel * Math.PI / 4);
  const frontAmt = Math.max(0, front);
  const backAmt = Math.max(0, -front);
  const sideAmt = Math.abs(side);
  const mirror = side < -0.02 ? -1 : 1;
  const ghost = ch.id === 'fantasma';

  ctx.save();
  ctx.translate(x, y);
  const s = height / H;
  ctx.scale(s * mirror, s);
  ctx.globalAlpha *= alpha * (ghost ? 0.88 : 1);

  if (shadowOn) shadow(ctx, 1, st.bodyW * 1.3);

  const phase = t * 2.2;
  let pose = poseFor(state, t, recoil, phaseOverride);
  if (prevState && prevState !== state && blend < 1) {
    const from = poseFor(prevState, t, recoil, phaseOverride);
    const m = blend * blend * (3 - 2 * blend); // suavizado
    pose = {
      bodyBob: from.bodyBob + (pose.bodyBob - from.bodyBob) * m,
      lean: from.lean + (pose.lean - from.lean) * m,
      legA: from.legA + (pose.legA - from.legA) * m,
      legB: from.legB + (pose.legB - from.legB) * m,
      armA: from.armA + (pose.armA - from.armA) * m,
      armB: from.armB + (pose.armB - from.armB) * m,
      hop: from.hop + (pose.hop - from.hop) * m,
      headTilt: from.headTilt + (pose.headTilt - from.headTilt) * m,
      armsUp: m < 0.5 ? from.armsUp : pose.armsUp,
    };
  }
  const { bodyBob, lean, legA, legB, armA, armB, hop, headTilt, armsUp } = pose;

  ctx.translate(0, -hop);

  // Sombra de contacto cuando salta.
  if (hop > 1) {
    ctx.save(); ctx.globalAlpha *= Math.max(0.15, 0.5 - hop * 0.03);
    shadow(ctx, 1 + hop, st.bodyW * 1.1); ctx.restore();
  }

  drawBack(ctx, cu, ch, st, skin, dark, accent, backAmt, sideAmt, side, t, state, hop, mirror);

  const hipY = -54;
  const bodyTop = -94;
  const bodyW = st.bodyW;
  const shoulderY = bodyTop + 7;
  const torsoCx = side * 2.2;
  const headCx = side * 4.5;
  const headCy = -114 + Math.sin(phase) * 0.8;

  // piernas (lejana primero)
  const legY = 0;
  const spread = 6.5 * st.legs;
  drawLeg(ctx, torsoCx - spread, hipY, legB, dark, cu, ch);
  drawLeg(ctx, torsoCx + spread, hipY, legA, skin, cu, ch);

  // brazos lejanos
  const farShoulder = { x: torsoCx - bodyW * 0.46, y: shoulderY + 3 };
  const farHand = handFor(false, armB, torsoCx, shoulderY, bodyW, state, armsUp);
  drawArm(ctx, farShoulder.x, farShoulder.y, farHand.x, farHand.y, dark, false, cu);

  // torso / traje
  drawTorso(ctx, torsoCx, bodyTop, hipY, bodyW, skin, accent, cu, ch, lean);

  // cabeza
  drawHead(ctx, headCx, headCy, st, skin, accent, cu, ch, headTilt, frontAmt, backAmt, sideAmt, side, t);

  // brazo cercano + arma
  const nearShoulder = { x: torsoCx + bodyW * 0.46, y: shoulderY + 3 };
  const nearHand = handFor(true, armA, torsoCx, shoulderY, bodyW, state, armsUp);
  drawArm(ctx, nearShoulder.x, nearShoulder.y, nearHand.x, nearHand.y, skin, true, cu);
  drawWeapon(ctx, nearHand.x, nearHand.y, weaponId, accent, state, recoil, frontAmt, side);

  // accesorios delanteros
  drawFrontAccessory(ctx, cu, torsoCx, shoulderY, bodyTop, hipY, accent, t, state);

  // efecto ambiental delantero
  drawEffectFront(ctx, cu.effect, accent, t, state, st);

  ctx.restore();
}

function drawLeg(ctx, x, hipY, angle, color, cu, ch) {
  const kneeX = x + Math.sin(angle) * 14;
  const kneeY = hipY + 25;
  const footX = x + Math.sin(angle) * 27;
  const lifted = Math.max(0, Math.sin(angle + Math.PI / 2)) * 4;
  const footY = -lifted - 1;
  limb(ctx, x, hipY, kneeX, kneeY, footX, footY, 13, color);
  // bota con suela y puntera
  const boot = mix(color, [20, 14, 28], 0.58);
  ctx.fillStyle = rgb(boot);
  rr(ctx, footX - 9, footY - 5, 19, 9, 4.5); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.16)';
  rr(ctx, footX - 6.5, footY - 3.5, 7, 2.4, 1.2); ctx.fill();
  ctx.fillStyle = rgb(mix(boot, [255, 255, 255], 0.1));
  rr(ctx, footX - 9, footY + 1.4, 19, 2.6, 1.3); ctx.fill();
  // detalle del traje en la pierna
  if (cu.outfit === 'ninja' || cu.outfit === 'elite' || cu.outfit === 'cyber') {
    ctx.strokeStyle = rgba(ch.accent, 0.75); ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(kneeX - 3, kneeY); ctx.lineTo(kneeX + 3, kneeY + 9); ctx.stroke();
  }
}

function handFor(near, angle, cx, shoulderY, bodyW, state, armsUp) {
  if (armsUp) return { x: cx + (near ? 24 : -22), y: shoulderY - 33 };
  if (state === 'shoot') return { x: cx + (near ? 28 : 20), y: shoulderY + 5 };
  if (state === 'hit') return { x: cx + (near ? 26 : -18), y: shoulderY + 15 };
  if (state === 'jump') return { x: cx + (near ? 16 : -15), y: shoulderY - 24 };
  if (state === 'fall') return { x: cx + (near ? 28 : -26), y: shoulderY + 9 };
  // El brazo se abre hacia fuera y sube/baja alternando: evita que el arma
  // cruce el pecho al caminar y mantiene una silueta clara de perfil.
  const out = near ? 1 : -1;
  return {
    x: cx + out * (bodyW * 0.64 + Math.abs(angle) * 9),
    y: shoulderY + 23 - out * angle * 12,
  };
}

function drawArm(ctx, sx, sy, hx, hy, color, near, cu) {
  const ex = (sx + hx) / 2 + (near ? 3 : -3);
  const ey = (sy + hy) / 2 + 5;
  limb(ctx, sx, sy, ex, ey, hx, hy, near ? 10.5 : 9.5, color);
  // guante
  ctx.fillStyle = rgb(mix(color, [20, 14, 28], 0.6));
  ctx.beginPath(); ctx.arc(hx, hy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
  if (cu.outfit === 'agente' || cu.outfit === 'elite') {
    ctx.fillStyle = 'rgba(255,199,86,.65)';
    ctx.fillRect(hx - 2, hy - 1, 4, 3);
  }
}

function drawTorso(ctx, cx, top, hipY, w, skin, accent, cu, ch, lean) {
  ctx.save();
  ctx.translate(cx, 0);
  ctx.rotate(lean * 0.006);
  const h = hipY - top;
  // peto / camiseta base
  const base = outfitBase(cu.outfit, skin, accent);
  const grad = ctx.createLinearGradient(-w / 2, top, w / 2, hipY);
  grad.addColorStop(0, rgb(mix(base.light, [255, 255, 255], 0.12)));
  grad.addColorStop(0.55, rgb(base.main));
  grad.addColorStop(1, rgb(mix(base.main, [10, 8, 20], 0.28)));
  ctx.fillStyle = grad;
  rr(ctx, -w / 2, top, w, h + 8, 13); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 3; ctx.stroke();

  // hombros
  ctx.fillStyle = rgb(base.main);
  ctx.beginPath(); ctx.ellipse(-w / 2 + 3, top + 9, 8, 9, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(w / 2 - 3, top + 9, 8, 9, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.stroke();

  // camiseta visible arriba
  ctx.fillStyle = rgb(mix(skin, [255, 255, 255], 0.12));
  rr(ctx, -w * 0.3, top + 2, w * 0.6, 14, 6); ctx.fill();

  switch (cu.outfit) {
    case 'clasico':
      // tirantes del overol
      ctx.strokeStyle = rgb(mix(base.main, [0, 0, 0], 0.15)); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-w * 0.28, top + 1); ctx.lineTo(-w * 0.22, top + 26); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w * 0.28, top + 1); ctx.lineTo(w * 0.22, top + 26); ctx.stroke();
      ctx.fillStyle = 'rgba(255,199,86,.9)';
      ctx.beginPath(); ctx.arc(0, top + 22, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.fillRect(-w * 0.18, top + 30, w * 0.36, 4);
      break;
    case 'agente':
      ctx.fillStyle = 'rgba(20,24,36,.85)';
      rr(ctx, -w * 0.46, top + 12, w * 0.92, h - 8, 5); ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.9); ctx.lineWidth = 2;
      ctx.strokeRect(-w * 0.34, top + 20, w * 0.24, 12);
      ctx.fillStyle = rgba(accent, 0.8);
      ctx.fillRect(-w * 0.3, top + 24, w * 0.16, 3);
      break;
    case 'cientifico':
      ctx.fillStyle = 'rgba(240,246,255,.94)';
      rr(ctx, -w * 0.54, top + 6, w * 1.08, h + 12, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(150,170,200,.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, top + 10); ctx.lineTo(0, hipY + 8); ctx.stroke();
      ctx.fillStyle = rgba(accent, 0.9);
      ctx.fillRect(-w * 0.3, top + 20, 7, 9);
      break;
    case 'cyber':
      ctx.strokeStyle = rgba(accent, 0.95); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-w * 0.3, top + 8); ctx.lineTo(-w * 0.12, top + 26); ctx.lineTo(w * 0.2, top + 18); ctx.stroke();
      ctx.fillStyle = rgba(accent, 0.75);
      ctx.fillRect(-w * 0.08, top + 30, w * 0.5, 2.5);
      break;
    case 'ninja':
      ctx.fillStyle = 'rgba(18,22,34,.9)';
      rr(ctx, -w * 0.5, top + 10, w, h - 6, 6); ctx.fill();
      ctx.fillStyle = '#b3243e';
      ctx.fillRect(-w * 0.52, top + 30, w * 1.04, 6);
      ctx.beginPath(); ctx.moveTo(w * 0.1, top + 36); ctx.lineTo(w * 0.34, top + 48); ctx.lineTo(w * 0.06, top + 50); ctx.closePath(); ctx.fill();
      break;
    case 'rey':
      ctx.fillStyle = 'rgba(86,38,130,.92)';
      rr(ctx, -w * 0.56, top + 12, w * 1.12, h + 8, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255,199,86,.95)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, top + 16); ctx.lineTo(0, hipY + 8); ctx.stroke();
      ctx.fillStyle = 'rgba(255,199,86,.9)';
      ctx.beginPath(); ctx.arc(0, top + 16, 5, 0, Math.PI * 2); ctx.fill();
      break;
    case 'hielo':
      ctx.fillStyle = 'rgba(188,226,255,.9)';
      rr(ctx, -w * 0.48, top + 10, w * 0.96, h - 4, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-w * 0.34, top + 22); ctx.lineTo(-w * 0.1, top + 36); ctx.lineTo(w * 0.26, top + 28); ctx.stroke();
      ctx.fillStyle = 'rgba(120,220,255,.55)';
      ctx.fillRect(-w * 0.3, top + 42, w * 0.6, 3);
      break;
    case 'volcan':
      ctx.fillStyle = 'rgba(40,24,22,.94)';
      rr(ctx, -w * 0.5, top + 8, w, h - 2, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,110,40,.95)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-w * 0.3, top + 18); ctx.lineTo(-w * 0.08, top + 30); ctx.lineTo(w * 0.16, top + 24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w * 0.24, top + 38); ctx.lineTo(w * 0.06, top + 50); ctx.stroke();
      break;
    case 'elite':
      ctx.fillStyle = 'rgba(12,14,24,.95)';
      rr(ctx, -w * 0.5, top + 8, w, h, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,199,86,.85)'; ctx.lineWidth = 2.2;
      ctx.strokeRect(-w * 0.32, top + 20, w * 0.64, 14);
      ctx.fillStyle = 'rgba(255,199,86,.9)';
      ctx.beginPath(); star(ctx, 0, top + 27, 5); ctx.fill();
      break;
    case 'dorado':
      ctx.fillStyle = 'rgba(214,164,54,.95)';
      rr(ctx, -w * 0.5, top + 8, w, h, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,238,170,.95)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-w * 0.34, top + 20); ctx.lineTo(w * 0.34, top + 20); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-w * 0.3, top + 44); ctx.lineTo(w * 0.3, top + 44); ctx.stroke();
      break;
    default:
      break;
  }

  // cinturón
  ctx.fillStyle = 'rgba(18,14,30,.85)';
  ctx.fillRect(-w / 2 + 1, hipY - 9, w - 2, 7);
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
  ctx.strokeRect(-w / 2 + 1, hipY - 9, w - 2, 7);
  ctx.fillStyle = rgba(accent, 0.9);
  ctx.fillRect(-3, hipY - 9, 6, 7);
  ctx.restore();
}

function outfitBase(outfit, skin, accent) {
  switch (outfit) {
    case 'clasico': return { main: [44, 78, 150], light: [80, 120, 200] };
    case 'agente': return { main: [40, 46, 62], light: [72, 82, 104] };
    case 'cientifico': return { main: [220, 230, 246], light: [255, 255, 255] };
    case 'cyber': return { main: [26, 30, 54], light: [48, 58, 92] };
    case 'ninja': return { main: [26, 30, 42], light: [48, 54, 72] };
    case 'rey': return { main: [92, 44, 142], light: [132, 76, 186] };
    case 'hielo': return { main: [142, 206, 244], light: [210, 242, 255] };
    case 'volcan': return { main: [58, 34, 30], light: [96, 54, 42] };
    case 'elite': return { main: [18, 20, 30], light: [44, 48, 66] };
    case 'dorado': return { main: [196, 146, 42], light: [255, 214, 92] };
    default: return { main: mix(skin, [20, 24, 54], 0.45), light: mix(skin, [255, 255, 255], 0.2) };
  }
}

function drawHead(ctx, cx, cy, st, skin, accent, cu, ch, tilt, frontAmt, backAmt, sideAmt, side, t) {
  const hw = st.headW;
  const hh = st.headH;
  const x = cx + side * 4 * sideAmt;
  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(tilt);

  // cabello / mechones (detrás)
  if (st.hair > 0 && backAmt < 0.6) {
    ctx.fillStyle = rgb(mix(skin, [12, 10, 20], 0.7));
    for (let i = 0; i < st.hair; i++) {
      const a = -1.9 + i * (1.1 / Math.max(1, st.hair - 1));
      const hx = Math.cos(a) * hw * 0.34;
      const hy = -hh * 0.44 + Math.sin(a) * 3;
      ctx.beginPath(); ctx.ellipse(hx, hy, 3.2, 8, a + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // cápsula de la cabeza
  const grad = ctx.createLinearGradient(-hw / 2, -hh / 2, hw / 2, hh / 2);
  grad.addColorStop(0, rgb(mix(skin, [255, 255, 255], 0.22)));
  grad.addColorStop(0.55, rgb(skin));
  grad.addColorStop(1, rgb(mix(skin, [30, 18, 40], 0.3)));
  ctx.fillStyle = grad;
  rr(ctx, -hw / 2, -hh / 2, hw, hh, hw * 0.45); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 3; ctx.stroke();

  // brillo lateral
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(-hw * 0.12, -hh * 0.1, hw * 0.3, Math.PI * 1.1, Math.PI * 1.55); ctx.stroke();

  if (backAmt > 0.55) {
    // parte trasera: correa de las gafas y remache
    ctx.strokeStyle = 'rgba(20,18,30,.9)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-hw * 0.44, -2); ctx.lineTo(hw * 0.44, -2); ctx.stroke();
    ctx.fillStyle = rgba(accent, 0.9);
    ctx.beginPath(); ctx.arc(0, 6, 3.5, 0, Math.PI * 2); ctx.fill();
    drawHat(ctx, cu.hat, hw, hh, accent, backAmt);
    ctx.restore();
    return;
  }

  // gafas / ojos
  drawFace(ctx, cu, ch, st, hw, hh, accent, frontAmt, sideAmt, side, t);
  drawHat(ctx, cu.hat, hw, hh, accent, backAmt);
  ctx.restore();
}

function drawFace(ctx, cu, ch, st, hw, hh, accent, frontAmt, sideAmt, side, t) {
  const eyeY = -2;
  const blink = (Math.sin(t * 1.7 + ch.id.length) > 0.985) ? 0.15 : 1;
  const lensR = st.eyes === 1 ? 10.5 : 8.6;
  const sep = st.eyes === 1 ? 0 : 11.5;
  const offset = side * 3.5 * sideAmt;
  const glass = cu.glasses;

  const drawLens = (x, r, kind = 0) => {
    // armadura metálica
    ctx.fillStyle = 'rgba(38,42,58,.95)';
    ctx.beginPath(); ctx.arc(x, eyeY, r + 2.6, 0, Math.PI * 2); ctx.fill();
    const lg = ctx.createRadialGradient(x - r * 0.3, eyeY - r * 0.4, 1, x, eyeY, r + 1);
    if (glass === 'tresd') {
      lg.addColorStop(0, kind === 0 ? 'rgba(255,90,110,.9)' : 'rgba(90,200,255,.9)');
      lg.addColorStop(1, kind === 0 ? 'rgba(160,20,40,.8)' : 'rgba(20,80,160,.8)');
    } else if (glass === 'prismatico') {
      const pg = ctx.createLinearGradient(x - r, eyeY - r, x + r, eyeY + r);
      pg.addColorStop(0, '#ff5f7e'); pg.addColorStop(0.4, '#8f6bff'); pg.addColorStop(0.7, '#3fe0ff'); pg.addColorStop(1, '#8dff9e');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(x, eyeY, r + 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, eyeY, r - 1.5, 0, Math.PI * 2); ctx.stroke();
      return;
    } else {
      lg.addColorStop(0, 'rgba(210,240,255,.85)');
      lg.addColorStop(0.55, 'rgba(120,170,205,.66)');
      lg.addColorStop(1, 'rgba(40,60,90,.86)');
    }
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(x, eyeY, r + 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(230,240,255,.45)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x - r * 0.2, eyeY - r * 0.25, r * 0.55, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
  };

  if (glass === 'visor' || glass === 'prismatico') {
    ctx.save();
    const w = hw * 0.78;
    const h = 13;
    ctx.fillStyle = 'rgba(30,34,50,.96)';
    rr(ctx, -w / 2 - 2, eyeY - h / 2 - 2, w + 4, h + 4, 6); ctx.fill();
    const vg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    if (glass === 'prismatico') {
      vg.addColorStop(0, '#ff5f7e'); vg.addColorStop(0.35, '#8f6bff'); vg.addColorStop(0.7, '#3fe0ff'); vg.addColorStop(1, '#8dff9e');
    } else {
      vg.addColorStop(0, rgba(accent, 0.4)); vg.addColorStop(0.5, 'rgba(120,230,255,.85)'); vg.addColorStop(1, rgba(accent, 0.35));
    }
    ctx.fillStyle = vg;
    rr(ctx, -w / 2, eyeY - h / 2, w, h, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(240,250,255,.8)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-w * 0.3, eyeY - 2); ctx.lineTo(w * 0.25, eyeY - 2); ctx.stroke();
    ctx.restore();
  } else if (glass === 'gafas' || glass === 'sol' || glass === 'laser' || glass === 'tresd') {
    if (glass === 'sol') {
      ctx.fillStyle = 'rgba(14,16,24,.96)';
      rr(ctx, -hw * 0.38, eyeY - 8, hw * 0.34, 13, 4); ctx.fill();
      rr(ctx, hw * 0.04, eyeY - 8, hw * 0.34, 13, 4); ctx.fill();
      ctx.fillStyle = rgba(accent, 0.65);
      ctx.fillRect(-hw * 0.3, eyeY - 4, hw * 0.2, 2);
      ctx.strokeStyle = 'rgba(230,240,255,.25)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-hw * 0.06, eyeY - 3); ctx.lineTo(hw * 0.04, eyeY - 3); ctx.stroke();
    } else {
      for (let i = 0; i < st.eyes; i++) {
        const ex = (i - (st.eyes - 1) / 2) * sep + offset;
        drawLens(ex, lensR, i);
        eye(ctx, ex, eyeY, lensR * 0.56, cu.eyes, cu.eyes === 'laser' ? 0.8 : 0);
      }
      // puente y patillas
      ctx.strokeStyle = 'rgba(40,44,60,.95)'; ctx.lineWidth = 3;
      if (st.eyes === 2) { ctx.beginPath(); ctx.moveTo(-sep + lensR, eyeY); ctx.lineTo(sep - lensR, eyeY); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-hw * 0.48, eyeY); ctx.lineTo(-hw * 0.36, eyeY - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hw * 0.48, eyeY); ctx.lineTo(hw * 0.36, eyeY - 2); ctx.stroke();
    }
  } else if (glass === 'antifaz') {
    ctx.fillStyle = 'rgba(12,16,28,.95)';
    rr(ctx, -hw * 0.48, eyeY - 9, hw * 0.96, 16, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.15)';
    ctx.fillRect(-hw * 0.3, eyeY - 6, hw * 0.18, 2);
    eye(ctx, -sep + offset, eyeY, 3.2, cu.eyes, 0);
    eye(ctx, sep + offset, eyeY, 3.2, cu.eyes, 0);
  } else {
    // sin gafas: ojos grandes de minion
    const eyes = st.eyes;
    for (let i = 0; i < eyes; i++) {
      const ex = (i - (eyes - 1) / 2) * 13 + offset;
      eye(ctx, ex, eyeY, 5.4, cu.eyes, cu.eyes === 'laser' ? 0.7 : 0);
    }
    // cejas según expresión
    ctx.strokeStyle = 'rgba(26,20,36,.9)'; ctx.lineWidth = 2;
    const browY = eyeY - 9;
    if (cu.eyes === 'enfadado') {
      ctx.beginPath(); ctx.moveTo(-12, browY); ctx.lineTo(-3, browY + 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(12, browY); ctx.lineTo(3, browY + 3); ctx.stroke();
    } else if (cu.eyes === 'feliz' || cu.eyes === 'estrellas') {
      ctx.beginPath(); ctx.arc(-8, browY + 2, 4, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(8, browY + 2, 4, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    }
  }

  // boca
  ctx.strokeStyle = 'rgba(30,20,38,.85)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(offset, eyeY + 15, 5.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
}

function drawHat(ctx, hat, hw, hh, accent, backAmt) {
  const top = -hh / 2;
  switch (hat) {
    case 'banda':
      ctx.fillStyle = rgb(accent);
      ctx.fillRect(-hw / 2 - 1, top + hh * 0.28, hw + 2, hh * 0.13);
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
      ctx.strokeRect(-hw / 2 - 1, top + hh * 0.28, hw + 2, hh * 0.13);
      break;
    case 'casco': {
      ctx.fillStyle = '#ffc756';
      ctx.beginPath(); ctx.arc(0, top + hh * 0.3, hw * 0.58, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#e5a92f';
      ctx.fillRect(-hw * 0.6, top + hh * 0.28, hw * 1.2, 5);
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.fillRect(-hw * 0.28, top + hh * 0.12, hw * 0.18, 3);
      break;
    }
    case 'gorra':
      ctx.fillStyle = '#24304c';
      ctx.beginPath(); ctx.arc(0, top + hh * 0.32, hw * 0.52, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#182238';
      rr(ctx, -hw * 0.62, top + hh * 0.3, hw * 0.9, 6, 3); ctx.fill();
      ctx.fillStyle = rgb(accent);
      ctx.beginPath(); ctx.arc(0, top + hh * 0.16, 3, 0, Math.PI * 2); ctx.fill();
      break;
    case 'bombin':
      ctx.fillStyle = '#1a1a22';
      rr(ctx, -hw * 0.32, top + 1, hw * 0.64, hh * 0.3, 5); ctx.fill();
      ctx.fillStyle = '#26262f';
      rr(ctx, -hw * 0.56, top + hh * 0.27, hw * 1.12, 6, 3); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke();
      break;
    case 'antena':
      ctx.strokeStyle = 'rgba(220,230,255,.9)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(0, top + 6); ctx.lineTo(0, top - 14); ctx.stroke();
      ctx.fillStyle = rgb(accent);
      ctx.beginPath(); ctx.arc(0, top - 16, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha *= 0.45;
      ctx.beginPath(); ctx.arc(0, top - 16, 8, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha /= 0.45;
      break;
    case 'cuernos':
      ctx.strokeStyle = '#e8e0d0'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-hw * 0.3, top + 6); ctx.quadraticCurveTo(-hw * 0.55, top - 14, -hw * 0.64, top - 20); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hw * 0.3, top + 6); ctx.quadraticCurveTo(hw * 0.55, top - 14, hw * 0.64, top - 20); ctx.stroke();
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-hw * 0.3, top + 6); ctx.quadraticCurveTo(-hw * 0.55, top - 14, -hw * 0.64, top - 20); ctx.stroke();
      break;
    case 'corona':
      ctx.fillStyle = '#ffc756';
      ctx.beginPath();
      ctx.moveTo(-hw * 0.42, top + 4);
      ctx.lineTo(-hw * 0.3, top - 14); ctx.lineTo(-hw * 0.12, top + 1);
      ctx.lineTo(0, top - 18); ctx.lineTo(hw * 0.12, top + 1);
      ctx.lineTo(hw * 0.3, top - 14); ctx.lineTo(hw * 0.42, top + 4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8c6414'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#ff3b5c'; ctx.beginPath(); ctx.arc(0, top - 7, 2.4, 0, Math.PI * 2); ctx.fill();
      break;
    case 'aureola':
      ctx.save();
      ctx.strokeStyle = 'rgba(255,215,90,.95)'; ctx.lineWidth = 3;
      ctx.shadowColor = '#ffd75a'; ctx.shadowBlur = 9;
      ctx.beginPath(); ctx.ellipse(0, top - 10 - Math.sin(performance.now() / 500) * 1.4, hw * 0.34, 4.4, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      break;
    default:
      break;
  }
}

function drawBack(ctx, cu, ch, st, skin, dark, accent, backAmt, sideAmt, side, t, state, hop, mirror) {
  // capa
  if (cu.accessory === 'capa') {
    ctx.save();
    const wave = Math.sin(t * 5 + state.length) * 5 + Math.sin(t * 2.3) * 3;
    const g = ctx.createLinearGradient(0, -90, 0, -8);
    g.addColorStop(0, rgba(accent, 0.95));
    g.addColorStop(1, rgba(mix(accent, [10, 8, 20], 0.5), 0.9));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-st.bodyW * 0.48, -92);
    ctx.quadraticCurveTo(-st.bodyW * 1.1 - wave, -52, -st.bodyW * 0.7 + wave, -4);
    ctx.quadraticCurveTo(0, 8, st.bodyW * 0.7 + wave * 0.6, -4);
    ctx.quadraticCurveTo(st.bodyW * 1.05 - wave, -54, st.bodyW * 0.48, -92);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.restore();
  }

  // alas de energía
  if (cu.accessory === 'alas') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1]) {
      const flap = Math.sin(t * 3.2) * 0.16;
      ctx.save();
      ctx.translate(s * st.bodyW * 0.4, -82);
      ctx.rotate(s * (0.5 + flap));
      const g = ctx.createLinearGradient(0, 0, s * 34, 30);
      g.addColorStop(0, rgba(accent, 0.85));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(s * 18, 12, 24, 10, s * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // mochila
  if (cu.backpack !== 'ninguno') {
    const bx = -side * 7;
    const by = -82;
    ctx.save();
    ctx.translate(bx, by);
    const vis = 0.55 + backAmt * 0.45;
    ctx.globalAlpha *= vis;
    if (cu.backpack === 'tanque') {
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#6f7d94';
        rr(ctx, s * 9 - 5, -6, 10, 30, 5); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = rgba(accent, 0.85);
        rr(ctx, s * 9 - 3, -4, 6, 8, 3); ctx.fill();
      }
    } else if (cu.backpack === 'cohete') {
      ctx.fillStyle = '#3a4054';
      rr(ctx, -9, -8, 18, 30, 6); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ff7a3c';
      ctx.beginPath(); ctx.moveTo(-5, 22); ctx.lineTo(0, 32 + Math.sin(t * 18) * 3); ctx.lineTo(5, 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,215,90,.9)';
      ctx.beginPath(); ctx.moveTo(-2.5, 22); ctx.lineTo(0, 28 + Math.sin(t * 22) * 2); ctx.lineTo(2.5, 22); ctx.closePath(); ctx.fill();
    } else if (cu.backpack === 'radio') {
      ctx.fillStyle = '#2e3548';
      rr(ctx, -10, -5, 20, 24, 4); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#c7d4e8'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(5, -5); ctx.lineTo(10, -22); ctx.stroke();
      ctx.fillStyle = '#7dff9a';
      ctx.beginPath(); ctx.arc(-4, 2, 2, 0, Math.PI * 2); ctx.fill();
    } else if (cu.backpack === 'herramientas') {
      ctx.fillStyle = '#b67834';
      rr(ctx, -11, -6, 22, 24, 3); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#e0b070'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(6, 6); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -6, 4, Math.PI, 0); ctx.stroke();
    } else if (cu.backpack === 'propulsor') {
      ctx.fillStyle = '#262c44';
      rr(ctx, -12, -6, 24, 22, 7); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of [-1, 1]) {
        const g = ctx.createRadialGradient(s * 7, 20, 1, s * 7, 20, 9);
        g.addColorStop(0, rgba(accent, 0.95));
        g.addColorStop(1, rgba(accent, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(s * 7, 20, 9 + Math.sin(t * 12) * 2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.fillStyle = '#4a5270';
      rr(ctx, -9, -6, 18, 22, 6); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = rgba(accent, 0.7);
      rr(ctx, -5, 0, 10, 7, 2); ctx.fill();
    }
    ctx.restore();
  }

  // efecto trasero
  drawEffectBack(ctx, cu.effect, accent, t, state, st);
}

function drawEffectBack(ctx, effect, accent, t, state, st) {
  if (effect === 'ninguno') return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (effect === 'aura' || effect === 'sombra') {
    const c = effect === 'sombra' ? [110, 70, 180] : accent;
    const g = ctx.createRadialGradient(0, -70, 6, 0, -70, st.bodyW * 1.9);
    g.addColorStop(0, rgba(c, 0.28 + 0.06 * Math.sin(t * 2)));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, -70, st.bodyW * 1.9, 72, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (effect === 'llamas') {
    for (let i = 0; i < 7; i++) {
      const a = t * 3 + i * 0.9;
      const x = Math.sin(a) * st.bodyW * 0.7;
      const y = -10 - ((t * 26 + i * 17) % 70);
      const r = 4 + (i % 3) * 2;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
      g.addColorStop(0, 'rgba(255,220,120,.85)');
      g.addColorStop(0.5, 'rgba(255,120,40,.55)');
      g.addColorStop(1, 'rgba(255,60,30,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r * 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (effect === 'hielo') {
    for (let i = 0; i < 6; i++) {
      const a = t * 0.9 + i * 1.1;
      const x = Math.cos(a) * st.bodyW * 0.9;
      const y = -30 - ((t * 8 + i * 21) % 70);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.fillStyle = 'rgba(170,235,255,.85)';
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(3.4, 0); ctx.lineTo(0, 6); ctx.lineTo(-3.4, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  if (effect === 'chispas') {
    ctx.strokeStyle = rgba(accent, 0.8); ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a = t * 7 + i * 1.7;
      const x = Math.sin(a) * st.bodyW * 0.8;
      const y = -40 - ((t * 18 + i * 23) % 62);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.sin(a * 3) * 7, y - 5);
      ctx.lineTo(x + Math.cos(a * 2) * 5, y - 11);
      ctx.stroke();
    }
  }
  if (effect === 'estrellas') {
    for (let i = 0; i < 6; i++) {
      const a = t * 1.3 + i * 1.2;
      const x = Math.cos(a) * st.bodyW * 0.8;
      const y = -35 - ((t * 9 + i * 19) % 66);
      ctx.fillStyle = `rgba(255,235,140,${0.45 + 0.4 * Math.sin(a * 3)})`;
      star(ctx, x, y, 2.8 + (i % 2) * 1.2);
    }
  }
  ctx.restore();
}

function drawEffectFront(ctx, effect, accent, t, state, st) {
  if (effect === 'aura' || effect === 'sombra' || effect === 'ninguno') return;
  // pequeñas partículas delante para dar profundidad
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const color = effect === 'llamas' ? [255, 160, 70]
    : effect === 'hielo' ? [170, 235, 255]
      : effect === 'chispas' ? accent
        : [255, 235, 140];
  for (let i = 0; i < 3; i++) {
    const a = t * 1.8 + i * 2.1;
    const x = Math.sin(a) * st.bodyW * 0.5;
    const y = -20 - ((t * 14 + i * 29) % 86);
    ctx.fillStyle = rgba(color, 0.35);
    ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawFrontAccessory(ctx, cu, cx, shoulderY, bodyTop, hipY, accent, t, state) {
  if (cu.accessory === 'bufanda') {
    ctx.save();
    ctx.translate(cx, shoulderY - 1);
    ctx.fillStyle = '#d94a6a';
    rr(ctx, -13, -3, 26, 7, 3); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6, 1);
    ctx.quadraticCurveTo(16 + Math.sin(t * 4) * 2, 12, 14 + Math.sin(t * 4) * 4, 24);
    ctx.lineTo(5, 22);
    ctx.quadraticCurveTo(8, 10, 2, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (cu.accessory === 'cadena') {
    ctx.strokeStyle = '#ffd45a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, bodyTop + 18, 11, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.fillStyle = '#ffe89a';
    ctx.beginPath(); ctx.arc(cx, bodyTop + 28, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  if (cu.accessory === 'auriculares') {
    ctx.strokeStyle = '#20243a'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx, bodyTop - 12, 24, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = '#2c3450';
    ctx.beginPath(); ctx.ellipse(cx - 24, bodyTop - 8, 5, 8, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 24, bodyTop - 8, 5, 8, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgba(accent, 0.9);
    ctx.beginPath(); ctx.arc(cx - 24, bodyTop - 8, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 24, bodyTop - 8, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  if (cu.accessory === 'bigote') {
    ctx.fillStyle = 'rgba(18,14,26,.92)';
    ctx.beginPath(); ctx.ellipse(cx, bodyTop - 19, 8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx - 6, bodyTop - 19, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 6, bodyTop - 19, 2.4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawWeapon(ctx, hx, hy, weaponId, accent, state, recoil, frontAmt, side) {
  const w = getWeapon(weaponId);
  const c = w.color || [220, 220, 230];
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(state === 'shoot' ? -0.08 + recoil * 0.06 : state === 'celebrate' ? -0.6 : -0.15);
  const kick = state === 'shoot' ? recoil * 2.4 : 0;
  ctx.translate(-kick, 0);
  const dark = mix(c, [10, 10, 18], 0.55);
  const drawBox = (x, y, ww, hh, col, r = 2) => {
    ctx.fillStyle = rgb(col);
    rr(ctx, x, y, ww, hh, r); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
  };
  switch (weaponId) {
    case 'escopeta':
      drawBox(-4, -3, 28, 6, dark, 2);
      drawBox(6, -5, 20, 3, c, 1);
      drawBox(6, -1, 20, 3, c, 1);
      drawBox(-8, -4, 8, 9, [90, 60, 40], 2);
      break;
    case 'ametralladora':
      drawBox(-8, -4, 30, 8, dark, 2);
      drawBox(4, -6, 20, 4, c, 1);
      drawBox(-2, 4, 6, 9, [60, 64, 80], 2);
      drawBox(-14, -3, 8, 6, [90, 70, 48], 2);
      break;
    case 'plasma':
      drawBox(-6, -4, 22, 8, dark, 3);
      ctx.fillStyle = rgba(c, 0.85);
      ctx.beginPath(); ctx.arc(18, 0, 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(c, 0.4);
      ctx.beginPath(); ctx.arc(18, 0, 8 + Math.sin(performance.now() / 120) * 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      break;
    case 'congelador':
      drawBox(-8, -4, 26, 9, [150, 200, 220], 3);
      drawBox(2, -6, 16, 4, [200, 240, 255], 2);
      ctx.fillStyle = 'rgba(190,240,255,.8)';
      ctx.beginPath(); ctx.arc(20, 0, 3.4, 0, Math.PI * 2); ctx.fill();
      break;
    case 'rebote':
      drawBox(-8, -5, 22, 10, dark, 4);
      ctx.strokeStyle = rgb(c); ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(18, 0, 5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(18, 0, 2, 0, Math.PI * 2); ctx.stroke();
      break;
    default:
      drawBox(-5, -3, 16, 6, dark, 2);
      drawBox(6, -2, 10, 4, c, 1);
      drawBox(-8, -2, 7, 5, [80, 80, 96], 2);
      break;
  }
  // mira / detalle
  if (frontAmt > 0.3) {
    ctx.fillStyle = rgba(accent, 0.9);
    ctx.fillRect(2, -1, 2, 2);
  }
  ctx.restore();
}

// Retrato/avatar estático generado (sustituye a las imágenes fijas).
export function drawPortrait(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const ch = getChar(opts.charId || 'ojo');
  const accent = ch.accent || ch.color;
  const g = ctx.createRadialGradient(w / 2, h * 0.5, 4, w / 2, h * 0.55, w * 0.7);
  g.addColorStop(0, `rgba(${accent.join(',')},.22)`);
  g.addColorStop(1, `rgba(${accent.join(',')},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // suelo
  ctx.save();
  ctx.strokeStyle = `rgba(${accent.join(',')},.28)`;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.89, w * 0.3, h * 0.05, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  drawCharacter(ctx, {
    x: w / 2, y: h * 0.9, height: h * 0.8,
    view: opts.view ?? 0, charId: opts.charId, customization: opts.customization || {},
    state: opts.state || 'idle', t: opts.t ?? 0.7, weaponId: opts.weaponId || 'pistola',
    shadowOn: opts.shadowOn !== false,
    recoil: opts.recoil || 0,
  });
}
