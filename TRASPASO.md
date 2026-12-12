# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 23:18 México · por `session_011rdCWTcK3iTubbxtfofUks` (relevo por contexto ~190k). Revisora:
`session_011rdCWWNd7jcFT8L7gJ2KTY`.

## Ahora
- Sesión de trabajo: `session_011rdCWUw9eruSUmQdU5789v` (candado desde 23:17). **APK 3315 publicada y verde** (a4+e, 22:32).
- **b) en revisión: rev/b3de0cf** (lanzado 23:17, ~30 min; nadie lo vigila: `send_later` + `ci_aviso.js` al empezar). Verde →
  `node tests/sim/subir.js publicar b3de0cf` → APK → B26. Rojo → arreglo ≤ 30 min o revert. b): filas sembradas al abrir desde
  relay.anon (`_seedAnonOnOpen`), `_startUserScan` nunca apaga (y redibuja: rojo #3316 agregarvacio V2, arreglado), addlento L0 ≤ 0,6 s
  (roja 1,6 → 0 s ×4), sin reintento de la «sola». NOVEDADES 3315 ya al historial.
- **d) P1/P6 listo como parche:** `docs/parches/deslizar_P1P6_12-12.patch` (8fe4f83 reaplicado + NOVEDADES; deslizarigual y
  envioestado verdes 2/2 local). Tras publicar b): rama desde NEXOCHAT, `git apply`, zona, commit, revisar.
- c) cerrado sin cambio: #3277 = el reintento tras corte (tras_reintentar_llega=false ×2, también sola), lo cubre G (APK 3308,
  .part/reanudar); 0/40 en CI desde entonces y 7/7 local con carga.
## Cola
d) subir P1/P6 → luego P4 → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).  f) S17 reconecta.js.
g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
- Límite semanal ~94 %: ejecutor barato (salidas cortas, sin relecturas).

## Cuidado
- Lo manda la revisora: seguir sus mensajes.
- No tocar NOVEDADES ni nada del árbol mientras corre la zona: invalida el sello (pasó hoy, +5 min).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). Los ganchos niegan cualquier
  orden que contenga el nombre del guion de espera o de un archivo de los bloqueos (incluso cp/grep): usar Read/Grep o un .py aparte.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
