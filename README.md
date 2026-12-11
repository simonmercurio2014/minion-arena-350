# MINION ARENA 350 — v2.0 (web)

Shooter 3D por raycasting jugable en el navegador. Conserva la identidad, los
sprites, el audio y las mecánicas del juego original de Python/Pygame y añade
personajes, armas, mapas, eventos, modos, torneos y multijugador online
autoritativo.

- **Cliente:** HTML5 + CSS3 + JavaScript modular + Canvas 2D. Sin instalación
  para el jugador y sin paso de compilación.
- **Servidor:** Node.js + WebSocket (`ws`). Simula todas las partidas online y
  sirve el frontend estático.
- **Modo local:** funciona sin conexión a Internet, pero el navegador necesita
  que la página se sirva por HTTP (no `file://`). El lanzador incluido arranca
  el servidor y abre el navegador.
- **Respaldo del juego original:** la carpeta `../MinionArena/` y el ZIP
  `../MinionArena_350_Portable.zip` no se han modificado.

## Arranque rápido (Windows)

1. Doble clic en `INICIAR_SERVIDOR.bat`.
2. El navegador se abre en `http://localhost:8080`.
3. Pulsa **JUGAR LOCAL** para jugar sin red, o **JUGAR ONLINE** para salas.

El lanzador busca Node.js en el sistema o en `runtime\node.exe`. Los jugadores
que solo se conectan por LAN o Internet **no instalan nada**: abren la URL del
servidor.

Para LAN, el servidor muestra al arrancar una dirección del tipo
`http://192.168.x.x:8080`. Los demás jugadores abren esa dirección en su
navegador. El anfitrión debe permitir el puerto 8080 en el cortafuegos.

Para una prueba pública sin contratar hosting, `docs/DESPLIEGUE.md` explica cómo
crear una URL HTTPS temporal con Cloudflare Tunnel (incluye WebSocket). Esa URL
solo vive mientras el PC y el túnel sigan encendidos; para una dirección fija
hace falta un servidor o un hosting con proceso Node.

## Contenido

### Luchadores (8)

| Personaje | Rol | Vida | Habilidad |
|---|---|---:|---|
| OJITO | Equilibrado | 100 | FOCO: precisión perfecta 3 s |
| CLÁSICO | Tanque | 115 | FORTALEZA: -55 % daño 4 s |
| SALTARÍN | Velocista | 85 | IMPULSO: esquiva rápida |
| VAMPIRO | Francotirador | 95 | FURIA: +40 % daño 4 s |
| NINJA | Asesino | 78 | PASO SOMBRA: dash |
| TANQUE | Muralla | 150 | BALUARTE: -60 % daño 4 s |
| ELÉCTRICO | Cadena | 100 | CADENA: rayo a 3 enemigos |
| FANTASMA | Espectro | 76 | INVISIBILIDAD: 4 s |

Cada uno tiene pasiva propia (recarga, blindaje, robavida, dispersión…).

### Armas (6)

PISTOLA, ESCOPETA (8 perdigones), AMETRALLADORA, LANZADOR DE PLASMA (área),
CONGELADOR (ralentiza) y ARMA DE REBOTE (3 rebotes). Cambian daño, cadencia,
cargador, recarga, velocidad, dispersión y efecto.

### Recogibles

Vida completa, escudo, munición infinita, súper velocidad, invisibilidad,
turbo y rayo de daño x2. Reaparecen con temporizador.

### Mapas y eventos

NEÓN, DESIERTO, HIELO y VOLCÁN, más generación aleatoria determinista por
semilla. Eventos automáticos con aviso, sonido y duración: lluvia de cajas,
doble daño, minions rápidos, arena oscura y caos total.

### Modos

- Duelo 1 vs 1.
- Todos contra todos (4).
- Supervivencia cooperativa por oleadas.
- Torneo local (cuartos Bo3, semifinal Bo5, final Bo7).
- Torneo online de 8 participantes con bracket autoritativo.
- Modo jefe secreto cooperativo: Minion Gigante con 3 fases, barra de vida,
  ataques especiales y recompensa.

### Online

- Salas privadas con código de 6 caracteres y partida rápida.
- Selección de personaje, arma, mapa, modo y relleno con bots.
- Servidor autoritativo: valida movimiento, disparos, impactos, vida, munición,
  recargas, recogibles, muertes, reapariciones y resultados.
- Snapshots a 20 Hz con interpolación; predicción local del jugador propio.
- Reconexión tras recargar o perder la conexión (token temporal en
  `sessionStorage`, gracia de 90 s).
- Estadísticas online agregadas y clasificación en `/api/leaderboard`.
- LAN por IP reutilizando el mismo servidor.

### Vestidor, inventario y ajustes

Los minions del juego no son imágenes fijas: se dibujan de forma articulada
(cuerpo, cabeza, piernas, brazos, arma, sombra y efectos) con poses de espera,
andar, correr, disparar, saltar, caer, recibir impacto y celebrar. La portada y
el vestidor usan ese mismo renderizador en vivo, no fotos. Cada luchador
tiene silueta propia y las poses se mezclan con transiciones suaves. La pose se
elige según el estado real del jugador y se sincroniza en online (`moving`,
`sprinting`, `bob`, `recoil` y `muzzle` viajan en el snapshot). El detalle del
personaje se ajusta por distancia para mantener el rendimiento.

El vestidor incluye 9 categorías con vista previa central animada (arrastre 360°,
zoom y botones de animación):

- **Personajes**, **Trajes**, **Gafas**, **Sombreros**, **Accesorios**,
  **Mochilas**, **Ojos**, **Efectos** y **Colores**.
- Cada objeto muestra icono/modelo generado, nombre, rareza y estado
  bloqueado/desbloqueado; el botón equipa o quita.
- La equipación se guarda por jugador, admite presets con nombre y se valida en
  el servidor antes de entrar en la partida (IDs desconocidos o heredados se
  sanean; `helmet` se migra a `hat`).
- Cambiar de personaje, traje o accesorio se refleja al instante en la vista
  previa, en la sala de espera y en la partida.

Ajustes por pestañas: cámara, controles, gráficos, audio, juego, red y guardado.
Las teclas de P1 y P2 se reasignan, se detectan conflictos y se pueden restaurar.
Ratón y Gamepad API. Exportación/importación de ajustes y estadísticas.

### Extras

Récord y estadísticas locales, historial de partidas y torneos, captura de
pantalla, pantalla completa, PWA instalable (manifest + service worker) y
actualización centralizada del código.

## Controles por defecto

| Acción | P1 | P2 |
|---|---|---|
| Mover | W A S D | Flechas |
| Girar | Ratón | ← → |
| Disparar | Clic / ESPACIO | CTRL DER |
| Recargar | R | RETROCESO |
| Habilidad | F | / |
| Correr | SHIFT IZQ | SHIFT DER |
| Interactuar | C | — |
| Pausa | ESC | ESC |

Todos los controles se pueden cambiar en **Configuración → Controles**.

## Estructura

```
MinionArenaWeb/
  index.html, manifest.webmanifest, sw.js
  css/style.css
  js/            cliente: menús, render, HUD, entrada, red, audio, partida
                 y characterArt.js (personajes articulados procedurales)
  shared/        lógica pura compartida: constantes, mapas, simulación, bots,
                 customization.js (catálogo y validación del vestidor)
  server/        servidor autoritativo Node.js + pruebas
  assets/        sprites, audio e iconos originales
  docs/          despliegue, administración, seguridad, arquitectura y pruebas
  INICIAR_SERVIDOR.bat
```

## Pruebas

- `cd server && npm test` ejecuta la suite de integración con WebSocket reales:
  HTTP estático, bloqueo de rutas privadas, duelo, validación de anfitrión,
  movimiento, disparo, reconexión, partida rápida y torneo online.
- `test/browser-smoke.mjs` y `test/firefox-smoke.mjs` prueban el juego en Chrome,
  Edge y Firefox reales; `test/rematch-smoke.mjs` verifica la revancha online con
  dos pestañas, `test/customize-smoke.mjs` recorre el vestidor real y
  `test/public-smoke.mjs` valida una URL pública/desplegada (HTTPS + WSS).
- El registro detallado de pruebas manuales y automáticas está en
  [`docs/PRUEBAS.md`](docs/PRUEBAS.md).

## Documentación

- [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md): publicación, HTTPS/WSS, proxy,
  Docker, LAN y PWA.
- [`docs/ADMINISTRACION.md`](docs/ADMINISTRACION.md): variables, datos,
  copias, límites y mantenimiento.
- [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md): modelo de confianza, validación,
  tokens, CSP y recomendaciones.
- [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md): cliente, simulación
  compartida, servidor, snapshots y predicción.
- [`docs/PRUEBAS.md`](docs/PRUEBAS.md): qué se probó, cómo y con qué resultado.

## Limitaciones conocidas

- El motor es raycasting 2D con billboards; no hay cámara en tercera persona.
  La interfaz lo indica y no ofrece una opción falsa.
- Chrome 158, Edge 158 y Firefox 161 (headless) arrancan el juego, renderizan y
  aceptan movimiento sin errores JS. La revancha online se verificó con dos
  pestañas reales. El navegador integrado de desarrollo limita
  `requestAnimationFrame` a ~30 Hz, así que allí no se pueden medir 60 FPS
  reales; las cifras de rendimiento de `docs/PRUEBAS.md` son headless por
  software y no se usan para prometer 60 FPS.
- El despliegue público (dominio, certificado y hosting) requiere
  infraestructura externa; los pasos están documentados, pero no se ha
  publicado una URL pública desde este equipo.
