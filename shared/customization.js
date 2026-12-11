// Catálogo compartido de apariencia y validación de personalización.
// Lo usan el cliente (inventario y render) y el servidor (validación online).
import { CHARACTERS } from './characters.js';

export const RARITIES = {
  comun: { id: 'comun', name: 'COMÚN', color: [160, 172, 196], weight: 0 },
  raro: { id: 'raro', name: 'RARO', color: [92, 186, 255], weight: 1 },
  epico: { id: 'epico', name: 'ÉPICO', color: [196, 120, 255], weight: 2 },
  legendario: { id: 'legendario', name: 'LEGENDARIO', color: [255, 196, 72], weight: 3 },
};

const item = (id, name, rarity, unlock, extra = {}) => ({ id, name, rarity, unlock, ...extra });

export const BODY_COLORS = [
  item('default', 'Original', 'comun', { type: 'default' }, { value: null }),
  item('amarillo', 'Amarillo Minion', 'comun', { type: 'default' }, { value: [255, 214, 64] }),
  item('azul', 'Azul Arena', 'comun', { type: 'default' }, { value: [82, 150, 255] }),
  item('teal', 'Turquesa', 'comun', { type: 'default' }, { value: [56, 226, 194] }),
  item('magenta', 'Magenta', 'comun', { type: 'default' }, { value: [255, 84, 148] }),
  item('verde', 'Verde Lima', 'comun', { type: 'default' }, { value: [128, 232, 110] }),
  item('naranja', 'Naranja', 'raro', { type: 'matches', n: 3 }, { value: [255, 150, 70] }),
  item('rojo', 'Rojo', 'raro', { type: 'matches', n: 5 }, { value: [255, 88, 98] }),
  item('violeta', 'Violeta', 'raro', { type: 'kills', n: 15 }, { value: [176, 110, 255] }),
  item('blanco', 'Blanco Ártico', 'epico', { type: 'wins', n: 2 }, { value: [247, 241, 228] }),
  item('obsidiana', 'Obsidiana', 'epico', { type: 'kills', n: 40 }, { value: [46, 48, 70] }),
  item('oro', 'Oro Real', 'legendario', { type: 'wins', n: 8 }, { value: [255, 196, 60] }),
];

export const OUTFITS = [
  item('clasico', 'Overol Clásico', 'comun', { type: 'default' }, { desc: 'El uniforme de toda la vida.' }),
  item('agente', 'Traje de Agente', 'comun', { type: 'default' }, { desc: 'Táctico, oscuro y con correas.' }),
  item('cientifico', 'Bata de Laboratorio', 'raro', { type: 'matches', n: 2 }, { desc: 'Ciencia peligrosa.' }),
  item('cyber', 'Traje Cyber', 'raro', { type: 'kills', n: 10 }, { desc: 'Neón en cada costura.' }),
  item('ninja', 'Traje Ninja', 'raro', { type: 'streak', n: 3 }, { desc: 'Silencio y sombra.' }),
  item('rey', 'Manto Real', 'epico', { type: 'wins', n: 2 }, { desc: 'Para quien manda en la arena.' }),
  item('hielo', 'Traje Criogénico', 'epico', { type: 'achievement', id: 'boss' }, { desc: 'Derrota al jefe secreto.' }),
  item('volcan', 'Traje de Magma', 'epico', { type: 'streak', n: 5 }, { desc: 'Racha de 5 bajas.' }),
  item('elite', 'Traje de Élite', 'legendario', { type: 'achievement', id: 'tournament' }, { desc: 'Campeón de torneo.' }),
  item('dorado', 'Armadura Dorada', 'legendario', { type: 'wins', n: 10 }, { desc: 'Diez victorias.' }),
];

export const GLASSES = [
  item('gafas', 'Gafas Minion', 'comun', { type: 'default' }, { desc: 'Doble cristal metálico.' }),
  item('visor', 'Visor Táctico', 'comun', { type: 'default' }, { desc: 'Una sola banda luminosa.' }),
  item('sol', 'Gafas de Sol', 'comun', { type: 'default' }, { desc: 'Estilo sin esfuerzo.' }),
  item('ninguno', 'Sin Gafas', 'comun', { type: 'default' }, { desc: 'Ojos al descubierto.' }),
  item('laser', 'Monóculo Láser', 'raro', { type: 'kills', n: 8 }, { desc: 'Mira roja permanente.' }),
  item('tresd', 'Gafas 3D', 'raro', { type: 'matches', n: 4 }, { desc: 'Rojo y azul.' }),
  item('antifaz', 'Antifaz de Héroe', 'epico', { type: 'wins', n: 3 }, { desc: 'Identidad secreta.' }),
  item('prismatico', 'Visor Prismático', 'legendario', { type: 'achievement', id: 'tournament' }, { desc: 'Campeón de torneo.' }),
];

export const HATS = [
  item('ninguno', 'Sin Sombrero', 'comun', { type: 'default' }, { desc: 'Cabeza libre.' }),
  item('banda', 'Banda', 'comun', { type: 'default' }, { desc: 'Cinta de equipo.' }),
  item('casco', 'Casco de Obra', 'comun', { type: 'default' }, { desc: 'Seguridad ante todo.' }),
  item('gorra', 'Gorra', 'comun', { type: 'default' }, { desc: 'Ventaja competitiva.' }),
  item('bombin', 'Bombín', 'raro', { type: 'matches', n: 3 }, { desc: 'Elegancia de otro siglo.' }),
  item('antena', 'Antena', 'raro', { type: 'kills', n: 12 }, { desc: 'Recibe órdenes del laboratorio.' }),
  item('cuernos', 'Cuernos', 'epico', { type: 'streak', n: 4 }, { desc: 'Para asustar rivales.' }),
  item('corona', 'Corona', 'epico', { type: 'wins', n: 3 }, { desc: 'Tres victorias.' }),
  item('aureola', 'Aureola', 'legendario', { type: 'achievement', id: 'boss' }, { desc: 'Derrota al jefe secreto.' }),
];

export const ACCESSORIES = [
  item('ninguno', 'Sin Accesorio', 'comun', { type: 'default' }, { desc: 'Sin complementos.' }),
  item('bufanda', 'Bufanda', 'comun', { type: 'default' }, { desc: 'Abriga y decora.' }),
  item('bigote', 'Bigote', 'comun', { type: 'default' }, { desc: 'Personalidad instantánea.' }),
  item('auriculares', 'Auriculares', 'raro', { type: 'matches', n: 2 }, { desc: 'Música para la batalla.' }),
  item('cadena', 'Cadena Dorada', 'raro', { type: 'kills', n: 20 }, { desc: 'Brilla con cada baja.' }),
  item('capa', 'Capa', 'epico', { type: 'wins', n: 2 }, { desc: 'Ondea al correr.' }),
  item('alas', 'Alas de Energía', 'legendario', { type: 'achievement', id: 'tournament' }, { desc: 'Campeón de torneo.' }),
];

export const BACKPACKS = [
  item('ninguno', 'Sin Mochila', 'comun', { type: 'default' }, { desc: 'Ligero y libre.' }),
  item('mochila', 'Mochila', 'comun', { type: 'default' }, { desc: 'Para llevar recogibles.' }),
  item('herramientas', 'Caja de Herramientas', 'comun', { type: 'default' }, { desc: 'Todo bien atornillado.' }),
  item('radio', 'Radio', 'raro', { type: 'matches', n: 3 }, { desc: 'Contacto con el laboratorio.' }),
  item('tanque', 'Tanque de Energía', 'raro', { type: 'kills', n: 12 }, { desc: 'Combustible para rato.' }),
  item('cohete', 'Propulsor Cohete', 'epico', { type: 'streak', n: 4 }, { desc: 'Racha de 4 bajas.' }),
  item('propulsor', 'Propulsor Cuántico', 'legendario', { type: 'achievement', id: 'boss' }, { desc: 'Derrota al jefe secreto.' }),
];

export const EYES = [
  item('normal', 'Normales', 'comun', { type: 'default' }, { desc: 'Mirada fija.' }),
  item('feliz', 'Felices', 'comun', { type: 'default' }, { desc: 'Siempre de buen humor.' }),
  item('enfadado', 'Enfadados', 'comun', { type: 'default' }, { desc: 'Listos para pelear.' }),
  item('guino', 'Guiño', 'raro', { type: 'matches', n: 2 }, { desc: 'Confianza total.' }),
  item('laser', 'Láser', 'raro', { type: 'kills', n: 10 }, { desc: 'Dos puntos rojos.' }),
  item('estrellas', 'Estrellas', 'epico', { type: 'wins', n: 2 }, { desc: 'Ojos de campeón.' }),
];

export const EFFECTS = [
  item('ninguno', 'Sin Efecto', 'comun', { type: 'default' }, { desc: 'Limpio y directo.' }),
  item('aura', 'Aura', 'comun', { type: 'default' }, { desc: 'Halo de energía.' }),
  item('llamas', 'Llamas', 'raro', { type: 'kills', n: 8 }, { desc: 'Chispas ardientes.' }),
  item('hielo', 'Hielo', 'raro', { type: 'matches', n: 4 }, { desc: 'Cristales flotantes.' }),
  item('chispas', 'Chispas', 'epico', { type: 'streak', n: 4 }, { desc: 'Descarga eléctrica.' }),
  item('estrellas', 'Estrellas', 'epico', { type: 'wins', n: 3 }, { desc: 'Polvo de estrellas.' }),
  item('sombra', 'Sombra', 'legendario', { type: 'achievement', id: 'tournament' }, { desc: 'Aura de campeón.' }),
];

export const CHARACTER_ITEMS = CHARACTERS.map(c => item(c.id, c.name, 'raro', { type: 'default' }, {
  desc: c.desc, tag: c.tag,
}));

export const CUSTOM_CATEGORIES = {
  character: { key: 'character', name: 'PERSONAJES', icon: '◉', items: CHARACTER_ITEMS },
  outfit: { key: 'outfit', name: 'TRAJES', icon: '▣', items: OUTFITS },
  glasses: { key: 'glasses', name: 'GAFAS', icon: '◎', items: GLASSES },
  hat: { key: 'hat', name: 'SOMBREROS', icon: '⌂', items: HATS },
  accessory: { key: 'accessory', name: 'ACCESORIOS', icon: '✦', items: ACCESSORIES },
  backpack: { key: 'backpack', name: 'MOCHILAS', icon: '▤', items: BACKPACKS },
  eyes: { key: 'eyes', name: 'OJOS', icon: '◉', items: EYES },
  effect: { key: 'effect', name: 'EFECTOS', icon: '✧', items: EFFECTS },
  color: { key: 'color', name: 'COLORES', icon: '◐', items: BODY_COLORS },
};

export const DEFAULT_CUSTOMIZATION = Object.freeze({
  color: null,
  outfit: 'clasico',
  glasses: 'gafas',
  hat: 'ninguno',
  backpack: 'ninguno',
  accessory: 'ninguno',
  eyes: 'normal',
  effect: 'ninguno',
});

const IDS = {
  outfit: new Set(OUTFITS.map(i => i.id)),
  glasses: new Set(GLASSES.map(i => i.id)),
  hat: new Set(HATS.map(i => i.id)),
  accessory: new Set(ACCESSORIES.map(i => i.id)),
  backpack: new Set(BACKPACKS.map(i => i.id)),
  eyes: new Set(EYES.map(i => i.id)),
  effect: new Set(EFFECTS.map(i => i.id)),
};

// Compatibilidad con la personalización antigua (v2.0.0): helmet -> hat,
// accessory=gafas -> glasses. Rellena los campos nuevos con los valores por
// defecto para que cliente y servidor trabajen con la misma forma.
export function sanitizeCustomization(raw) {
  const out = { ...DEFAULT_CUSTOMIZATION };
  if (!raw || typeof raw !== 'object') return out;
  if (Array.isArray(raw.color) && raw.color.length === 3) {
    out.color = raw.color.map(v => Math.max(0, Math.min(255, Math.round(Number(v) || 0))));
  } else if (raw.color === null) {
    out.color = null;
  }
  for (const key of ['outfit', 'glasses', 'hat', 'accessory', 'backpack', 'eyes', 'effect']) {
    if (typeof raw[key] === 'string' && IDS[key].has(raw[key])) out[key] = raw[key];
  }
  if (!raw.hat && typeof raw.helmet === 'string') {
    const legacy = { none: 'ninguno', banda: 'banda', casco: 'casco', corona: 'corona' }[raw.helmet];
    if (legacy && IDS.hat.has(legacy)) out.hat = legacy;
  }
  if (!raw.glasses && raw.accessory === 'gafas') {
    out.glasses = 'gafas';
    out.accessory = 'ninguno';
  }
  if (raw.eyes === 'normal' || raw.eyes === 'feliz' || raw.eyes === 'laser') out.eyes = raw.eyes;
  return out;
}

export function bodyColor(customization, char) {
  return (customization && Array.isArray(customization.color) ? customization.color : null) || char.color;
}

export function findItem(category, id) {
  const cat = CUSTOM_CATEGORIES[category];
  if (!cat) return null;
  return cat.items.find(i => i.id === id) || null;
}

// Estado de desbloqueo local. data es el objeto completo de Stats.data.
export function isUnlocked(entry, data) {
  if (!entry) return false;
  const u = entry.unlock || { type: 'default' };
  const overall = data?.overall || {};
  const records = data?.records || {};
  const ach = data?.achievements || {};
  switch (u.type) {
    case 'default': return true;
    case 'wins': return (overall.wins || 0) >= u.n;
    case 'onlineWins': return (overall.onlineWins || 0) >= u.n;
    case 'kills': return (overall.kills || 0) >= u.n;
    case 'matches': return (overall.matches || 0) >= u.n;
    case 'streak': return Math.max(overall.bestStreak || 0, records.bestStreak || 0) >= u.n;
    case 'accuracy': return (records.bestAccuracy || 0) >= u.n;
    case 'playTime': return (overall.playTime || 0) >= u.n;
    case 'achievement': return !!ach[u.id];
    default: return true;
  }
}

export function unlockText(entry, data) {
  if (!entry || isUnlocked(entry, data)) return '';
  const u = entry.unlock || {};
  switch (u.type) {
    case 'wins': return `Gana ${u.n} ${u.n === 1 ? 'partida' : 'partidas'}`;
    case 'onlineWins': return `Gana ${u.n} online`;
    case 'kills': return `${u.n} bajas totales`;
    case 'matches': return `Juega ${u.n} partidas`;
    case 'streak': return `Racha de ${u.n} bajas`;
    case 'accuracy': return `Precisión ${Math.round(u.n * 100)} %`;
    case 'playTime': return `${Math.ceil(u.n / 60)} min jugados`;
    case 'achievement':
      return { boss: 'Derrota al jefe secreto', tournament: 'Gana un torneo' }[u.id] || 'Logro especial';
    default: return 'Bloqueado';
  }
}
