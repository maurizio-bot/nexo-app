# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 20:02 México · por `session_011rdCWXKBmuFnDToc8zrS5Z` (cierre por contexto ~215k). Sesión de trabajo
de ahora: `session_011rdCWUo2GE5jTXu48YFznz` (auto). Revisora: `session_011rdCWTASoknNQ6EU5TgxnU`.

## Ahora
- **APK 3308 publicada y verde (G, 12-12)**; AREAS al día.
- APK 3302 publicada y verde (solo herramientas; ya en AREAS).
- Los tres paquetes de abajo están como PARCHE en `docs/parches/` (`git apply --check` limpio sobre 5e31d43). Sin zona sellada aún:
  cada uno = worktree desde NEXOCHAT → `git apply` → `zona.js` → commit → push → `subir.js revisar`.
## Cola
a) **CI incremental + 12 partes + fail-fast + mapa solo en NEXOCHAT + zona con tope 5 min (ÓRDENES DEL DUEÑO 19:53 y 20:05)**: `docs/parches/ci_incremental_12-12.patch` (f9739b8, todo en un parche: toca B5 → aplicarlo en modo «Default»). reuso_ci.js: cada parte y
   Kotlin reusan el verde de la revisión rev/* antepasada si lo cambiado no toca lo que prueban (mapa de cobertura, guiones e
   importados, su línea de ci.js); Kotlin antes de Chromium (falla en ~3 min); espera.js avisa «ROJO TEMPRANO». Prueba
   `reusoci.js` (roja antes: no existía). Probado contra la API: 5ab241d→20d11fa, parte 2 reusa. Toca `.github` (B5): si el
   commit se niega en auto, pedir modo «Default» al dueño (revisora). No cancela las demás partes al primer rojo (adrede: su verde
   se reusa en la siguiente).
a2) **Ruta «todos malos»:** `docs/parches/a2_todos_malos_12-12.patch` (elegir regla 3 en tres escalones, h.prueba aparte, causa
   `todos_malos`; prueba mando.js P7/I5 roja antes, verde después). Su zona iba 162/321 sin rojas suyas (1 ✗ «ESTADOS COMO TIKTOK»:
   ver si es inestable).
a3) **Cámara «atrás» → chat:** `docs/parches/a3_camara_atras_12-12.patch` (camera.js; fotocamara.js (c) cambiada: commit con
   `Prueba-cambiada:`). Vídeo con la cámara del teléfono: `docs/parches/camara_a3_12-12.md` parte 2 (diseño del selector → dueño).
b) Raíz de Agregar bimodal (0,5/1,5 s al abrir) ≤ 24 h.  c) #3277 `big.js --l2 --mb=4`: ble→ninguno.
d) deslizar P1/P6 de nuevo, luego P4 → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).
e) sin ✓✓ (`docs/parches/sin_palomas_11-12.patch`).  f) S17 reconecta.js.  g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part se guarda 24 h para reanudar). Modo «Default» para B5 (CI incremental, zona_tope_c8c9).
- Límite semanal ~94 %: ejecutor barato (salidas cortas, sin relecturas).

## Cuidado
- Lo manda la revisora: seguir sus mensajes. Sesión anterior `session_011rdCWWHjBk3LjcVyXQqPej`: archivarla si ya está quieta.
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). El gancho B23 niega cualquier
  orden que contenga el nombre del guion de espera en primer plano (incluso grep/sed): usar Read/Grep.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
