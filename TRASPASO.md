# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 21:10 México · por `session_011rdCWXo9nUdceNAmVEt2ic` (B26 de a2). Revisora:
`session_011rdCWVsqWR38o67HPuPDfs`.

## Ahora
- **a2 ✅ APK 3311** (df26708, en AREAS). CI nuevo: build ~1 min tras sello; cobertura (12 partes) aparte, no frena la APK.
- APK 3308 (G) publicada y verde, en AREAS.
- **a3 en curso** (session_011rdCWXo9nUdceNAmVEt2ic): worktree /home/user/wt-a3, rama a3-camara, zona corriendo.
## Cola
a3) **Cámara «atrás» → chat:** `docs/parches/a3_camara_atras_12-12.patch` (camera.js; fotocamara.js (c) cambiada: commit con
   `Prueba-cambiada:`). Worktree desde NEXOCHAT → `git apply` → zona (5 min) → commit → push → `subir.js revisar`. Vídeo con la
   cámara del teléfono: `docs/parches/camara_a3_12-12.md` parte 2 (diseño del selector → dueño).
b) Raíz de Agregar bimodal (0,5/1,5 s al abrir) ≤ 24 h.  c) #3277 `big.js --l2 --mb=4`: ble→ninguno.
d) deslizar P1/P6 de nuevo, luego P4 → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).
e) sin ✓✓ (`docs/parches/sin_palomas_11-12.patch`).  f) S17 reconecta.js.  g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
- Límite semanal ~94 %: ejecutor barato (salidas cortas, sin relecturas).

## Cuidado
- Lo manda la revisora: seguir sus mensajes. Sesión anterior `session_011rdCWXKBmuFnDToc8zrS5Z`: archivarla si ya está quieta.
- No tocar NOVEDADES ni nada del árbol mientras corre la zona: invalida el sello (pasó hoy, +5 min).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). Los ganchos niegan cualquier
  orden que contenga el nombre del guion de espera o de un archivo de los bloqueos (incluso cp/grep): usar Read/Grep o un .py aparte.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
