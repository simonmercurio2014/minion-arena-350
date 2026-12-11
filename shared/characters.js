// Los 8 luchadores de MINION ARENA 350 v2.0.
import { COLORS } from './constants.js';

export const CHARACTERS = [
  {
    id: 'ojo', name: 'OJITO', tag: 'EQUILIBRADO', sprite: 'ojo',
    desc: 'Un ojo, cero miedo. Buen daño, buena velocidad y puntería estable.',
    hp: 100, speed: 15.0, damage: 22, rate: 0.32, mag: 6, reload: 1.15,
    projectileSpeed: 46, color: COLORS.teal, accent: [38, 190, 168],
    passive: 'Puntería estable: dispersión reducida un 25 %.',
    ability: { id: 'focus', name: 'FOCO', desc: '3 s de precisión perfecta.', cooldown: 9, duration: 3 },
  },
  {
    id: 'clasico', name: 'CLÁSICO', tag: 'TANQUE', sprite: 'clasico',
    desc: 'Aguanta más golpes y lleva cargador extra. Puro aguante.',
    hp: 115, speed: 13.6, damage: 20, rate: 0.30, mag: 7, reload: 1.20,
    projectileSpeed: 44, color: COLORS.gold, accent: [214, 152, 40],
    passive: 'Armadura natural: recibe un 10 % menos de daño.',
    ability: { id: 'fortress', name: 'FORTALEZA', desc: '4 s con 55 % menos de daño.', cooldown: 14, duration: 4 },
  },
  {
    id: 'saltarin', name: 'SALTARÍN', tag: 'VELOCISTA', sprite: 'saltarin',
    desc: 'El más rápido de la arena. Dispara mucho y pega poco.',
    hp: 85, speed: 17.6, damage: 16, rate: 0.21, mag: 8, reload: 0.95,
    projectileSpeed: 52, color: COLORS.magenta, accent: [206, 46, 110],
    passive: 'Recarga un 15 % más rápido.',
    ability: { id: 'dash', name: 'IMPULSO', desc: 'Esquiva a toda velocidad durante 0,45 s.', cooldown: 7, duration: 0.45 },
  },
  {
    id: 'vampiro', name: 'VAMPIRO', tag: 'FRANCOTIRADOR', sprite: 'vampiro',
    desc: 'Lento pero brutal: dos tiros bien puestos y adiós.',
    hp: 95, speed: 13.8, damage: 32, rate: 0.55, mag: 5, reload: 1.35,
    projectileSpeed: 58, color: COLORS.purple, accent: [122, 68, 196],
    passive: 'Robavida: recupera el 15 % del daño infligido.',
    ability: { id: 'fury', name: 'FURIA', desc: '+40 % de daño durante 4 s.', cooldown: 12, duration: 4 },
  },
  {
    id: 'ninja', name: 'NINJA', tag: 'ASESINO', sprite: 'ojo',
    desc: 'Velocidad extrema y recarga relámpago. Frágil pero letal.',
    hp: 78, speed: 18.8, damage: 18, rate: 0.24, mag: 7, reload: 0.85,
    projectileSpeed: 54, color: [70, 230, 180], accent: [30, 140, 110],
    passive: 'Recarga un 25 % más rápido.',
    ability: { id: 'shadowdash', name: 'PASO SOMBRA', desc: 'Dash instantáneo de 0,35 s.', cooldown: 6, duration: 0.35 },
  },
  {
    id: 'tanque', name: 'TANQUE', tag: 'MURALLA', sprite: 'clasico',
    desc: 'Muchísima vida y resistencia. Se mueve como un camión.',
    hp: 150, speed: 11.6, damage: 24, rate: 0.42, mag: 6, reload: 1.50,
    projectileSpeed: 42, color: [255, 150, 70], accent: [180, 90, 30],
    passive: 'Blindaje: recibe un 18 % menos de daño.',
    ability: { id: 'bulwark', name: 'BALUARTE', desc: '4 s con 60 % menos de daño.', cooldown: 15, duration: 4 },
  },
  {
    id: 'electrico', name: 'ELÉCTRICO', tag: 'CADENA', sprite: 'saltarin',
    desc: 'Velocidad media y descargas que saltan entre enemigos cercanos.',
    hp: 100, speed: 15.2, damage: 19, rate: 0.30, mag: 7, reload: 1.10,
    projectileSpeed: 48, color: [120, 200, 255], accent: [60, 130, 220],
    passive: 'Sus proyectiles tienen un 10 % de daño en área.',
    ability: { id: 'chain', name: 'CADENA ELÉCTRICA', desc: 'Rayo que salta a 3 enemigos cercanos.', cooldown: 8, duration: 0.15 },
  },
  {
    id: 'fantasma', name: 'FANTASMA', tag: 'ESPECTRO', sprite: 'vampiro',
    desc: 'Gran movilidad y vida baja. Se vuelve invisible temporalmente.',
    hp: 76, speed: 17.4, damage: 21, rate: 0.34, mag: 6, reload: 1.00,
    projectileSpeed: 50, color: [190, 170, 255], accent: [120, 100, 210],
    passive: 'Los bots no pueden fijarla mientras es invisible.',
    ability: { id: 'invisibility', name: 'INVISIBILIDAD', desc: '4 s invisible para bots y rivales.', cooldown: 14, duration: 4 },
  },
];

export const CHAR_BY_ID = Object.fromEntries(CHARACTERS.map(c => [c.id, c]));
export function getChar(id) { return CHAR_BY_ID[id] || CHARACTERS[0]; }
