# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 13:57 México · por `session_011rdCWTtyfQkX7rkhWdkmnr` (cierre por contexto, ~192 000 tokens).

## Ahora
- **rev/8fe4f83 #3303 ROJO** (rama `deslizar`, subida): lleva 1004237 (zona por bloques + caché + inestables 1 reintento + cierre con
  zona viva + B27 + candado revisora) y 8fe4f83 (deslizar P1/P6 + `deslizarigual.js`, H1 se reporta como `pendiente_P2`).
  Única roja: «archivos grandes por Wi-Fi (24 MB, corte y reintento)» → `tras_reintentar_llega=false`, falla también sola
  (job tests (2)). Inestable que reincide (B13 ×2). Medir si es de deslizar (correrla sobre NEXOCHAT e17ec25): si también falla
  allí → arreglo de raíz aparte; si no → causa en deslizar. Rojo = arreglo en ≤ 30 min o revertir deslizar y subir solo 1004237.
- **Contradicción a arreglar:** 1004237 solo (tests/sim) no se puede subir: gancho_bash B2 cuenta tests/sim como código y niega el
  push directo; subir.js B27 niega revisarlo. Arreglo: gancho_bash debe usar `es_app.js` (B5 → modo Default).
## Cola
a) Resolver #3303 (arriba) → publicar → TRASPASO/AREAS `[skip ci]` (B26).
b) **sin ✓✓**: `git stash list` (WIP on sin-palomas, worktree `/home/user/wt-palomas`) o `docs/parches/sin_palomas_11-12.patch`.
c) P4 → P3 → P2 (H1) → P5 de deslizar (`docs/parches/deslizar_sincronia_11-12.md`).
d) Inestable S17 reconecta.js (`pausa_s` negativa enorme = hora 0 restada) salió roja en la zona local 1 vez.
e) P3 de `diag3264_P1-P5.md` + P1/P2/P4/P5 (`diag_cambiocamino_11-12.md`).  f) I4 → I1 (corte 18-12) → I2.
g) Wi-Fi Direct 0/11 en paralelo.  h) Tras el reinicio: d2 (`ci-carriles`), W1–W4, inestables (TIKTOK, 3193, Fase B).
## Esperando al dueño
- Nada nuevo. (Zona: la revisora aplicó propuesta 1 «de raíz» por orden del dueño.)

## Cuidado
- **No mandar a `subir.js revisar` lo que no toca la app** (APK 3302 sobró, dueño 05:4x).
- Zona: run_in_background, timeout 7200000; una a la vez (B20). Nunca tocar el árbol mientras corre.
- `git add` y `git commit` en comandos separados (si el gancho niega el commit, el add del mismo comando no corre).
- B19: cambiar una comprobación pide `-m "Prueba-cambiada: …"` con el porqué medido.
- NOVEDADES cuenta como código (B2). Worktrees: `preflight.js` en cada uno. El nombre NUNCA en el anuncio Bluetooth.
