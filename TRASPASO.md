# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 05:41 México · por `session_011rdCWTtyfQkX7rkhWdkmnr` (al día tras APK 3302; sesión sigue).

## Ahora
- **APK 3302 verde** (e17ec25): 8 permisos del dueño en `.claude/settings.json` + gancho de silencio. **No debía llevar APK** (dueño
  05:4x): lo que no toca la app → `[skip ci]` push directo, sin `subir.js`. Antes de cada `revisar`, ver que el diff toque src/plugins/android.
- candado_areas publicada (1c01b1e, sin APK).
- **deslizar** (rama local `deslizar` en /home/user/nexo-app, sin commit): zona corriendo; 1 fallo en «archivo grande espera el Wi-Fi»
  (inestable conocida; deslizar no toca Wi-Fi) → re-correrla sola antes del commit. Parche de respaldo: `docs/parches/deslizar_paquete_11-12.patch`.
## Cola
a) deslizar → `subir.js revisar` → publicar.  b) **sin ✓✓** (worktree `/home/user/wt-palomas`, en `git stash`; o
   `docs/parches/sin_palomas_11-12.patch`): zona tras la de deslizar (B20), `subir.js revisar`.
c) P4 → P3 → P2 (H1) → P5 del paquete deslizar (`deslizar_sincronia_11-12.md`).
d) P3 de `diag3264_P1-P5.md` + P1/P2/P4/P5 (`diag_cambiocamino_11-12.md`).  e) I4 → I1 (corte 18-12) → I2.
f) Wi-Fi Direct 0/11 en paralelo.  g) Tras el reinicio: d2 (`ci-carriles`), W1–W4, inestables (TIKTOK, 3193, archivos grandes, Fase B).
## Esperando al dueño
- Zona: elegir propuesta 1 (mapa por rama) o 2 (tope en funciones calientes) de `docs/parches/zona_acotar_11-12.md`
  (la de deslizar elige ~337 pruebas y tarda > 1 h).
- Sesión `session_011rdCWVazVWXKAUuVso8f3o` sin archivar (seguía corriendo con trabajo sin subir).

## Cuidado
- Zona: run_in_background, timeout 7200000. **Nunca copiar pruebas al árbol principal mientras corre la zona** (la invalida).
- Commits: comandos simples y separados. Esperar con `espera.js` en fondo (en primer plano se niega).
- Pruebas sueltas: `bash tests/sim/build.sh wip` y `node X.js builds/wip`.
- NOVEDADES cuenta como código (B2). Worktrees: sin enlazar `.deps` ni `node_modules`; `preflight.js` en cada uno.
- `NetBg.kt` 999 líneas; `ble_relay.js` en su tope. El nombre NUNCA en el anuncio Bluetooth.
