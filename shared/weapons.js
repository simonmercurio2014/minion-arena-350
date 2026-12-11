// Armas de MINION ARENA 350 v2.0. Los multiplicadores se aplican al luchador.
export const WEAPONS = [
  {
    id: 'pistola', name: 'PISTOLA', tag: 'EQUILIBRADA', icon: 'pistol',
    desc: 'El arma fiable de siempre. Buen equilibrio entre daño, cadencia y munición.',
    dmg: 1.0, rate: 1.0, mag: 1.0, reload: 1.0, speed: 1.0, spread: 0.013,
    pellets: 1, life: 2.6, splash: 0, bounces: 0, slow: 0, color: [255, 245, 220],
    sound: 'disparo',
  },
  {
    id: 'escopeta', name: 'ESCOPETA', tag: 'CORTA DISTANCIA', icon: 'shotgun',
    desc: 'Ocho perdigones por disparo. Devastadora de cerca, inútil de lejos.',
    dmg: 0.55, rate: 1.65, mag: 0.6, reload: 1.35, speed: 1.1, spread: 0.095,
    pellets: 8, life: 1.35, splash: 0, bounces: 0, slow: 0, color: [255, 190, 110],
    sound: 'disparo',
  },
  {
    id: 'ametralladora', name: 'AMETRALLADORA', tag: 'SUPRESIÓN', icon: 'mg',
    desc: 'Cadencia altísima y cargador enorme. Menos daño por bala.',
    dmg: 0.62, rate: 0.52, mag: 1.9, reload: 1.55, speed: 1.15, spread: 0.038,
    pellets: 1, life: 2.4, splash: 0, bounces: 0, slow: 0, color: [255, 230, 140],
    sound: 'disparo',
  },
  {
    id: 'plasma', name: 'LANZADOR DE PLASMA', tag: 'ÁREA', icon: 'plasma',
    desc: 'Orbes de plasma que explotan al impactar y dañan a varios rivales.',
    dmg: 1.65, rate: 1.55, mag: 0.6, reload: 1.65, speed: 0.72, spread: 0.02,
    pellets: 1, life: 3.0, splash: 2.4, bounces: 0, slow: 0, color: [120, 240, 255],
    sound: 'disparo',
  },
  {
    id: 'congelador', name: 'CONGELADOR', tag: 'CONTROL', icon: 'freeze',
    desc: 'Proyectiles criogénicos que ralentizan al enemigo durante 2,5 s.',
    dmg: 0.55, rate: 0.9, mag: 1.25, reload: 1.1, speed: 1.0, spread: 0.03,
    pellets: 1, life: 2.6, splash: 0, bounces: 0, slow: 2.5, color: [140, 230, 255],
    sound: 'disparo',
  },
  {
    id: 'rebote', name: 'ARMA DE REBOTE', tag: 'TRUCOS', icon: 'bounce',
    desc: 'Rebota hasta 3 veces en las paredes. Ideal para ángulos imposibles.',
    dmg: 0.9, rate: 1.1, mag: 1.0, reload: 1.2, speed: 0.95, spread: 0.018,
    pellets: 1, life: 4.0, splash: 0, bounces: 3, slow: 0, color: [255, 110, 220],
    sound: 'disparo',
  },
];

export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map(w => [w.id, w]));
export function getWeapon(id) { return WEAPON_BY_ID[id] || WEAPONS[0]; }

export function weaponStats(char, weapon) {
  const w = getWeapon(weapon);
  return {
    damage: char.damage * w.dmg,
    rate: char.rate * w.rate,
    mag: Math.max(1, Math.round(char.mag * w.mag)),
    reload: char.reload * w.reload,
    speed: char.projectileSpeed * w.speed,
    spread: w.spread,
    pellets: w.pellets,
    life: w.life,
    splash: w.splash,
    bounces: w.bounces,
    slow: w.slow,
    color: w.color,
    sound: w.sound,
    id: w.id,
  };
}
