# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 20:42 México · por `session_011rdCWUiV9oXtjSDU1cRvin` (al día; sesión en curso).

## Ahora
- **Método B16–B26 publicado** en NEXOCHAT (e17cc4a, #3292 verde, sin APK). APK 3290 publicada y verde (= P6). Candado: session_011rdCWUiV9oXtjSDU1cRvin (paquete a).
- `cobertura_baja.js` no ve el mapa: la red de la sesión niega `productionresultssa*.blob.core.windows.net` (descarga de artefactos).
- **`puente-espera`** (sobre `rele-mudo-b9`): arreglo diag. 3290 — la espera del puente (`ble_relay.js` _hopFail) no subía con
  tandas intercaladas («otra vez en −3566 s», ACK timeout ×106/día a Stefany). Roja antes medida (`puentereint` intercaladas=false).
  Estado de su zona: ver el último commit de la rama (si no está, la zona no terminó: correrla y subir).
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
a) **(b)9** `rele-mudo-b9` + `puente-espera` (ya contiene (b)9): juntar NEXOCHAT → zona → NOVEDADES (una línea más: «el puente ya
   no reintenta cada 9 s a un contacto dormido») → `subir.js revisar` → publicar.
b) **`addlento` NO es inestable** (revisora; C último en #3261/3262/3269/3291): arreglo de raíz. Propuesta (no obligatoria):
   `docs/parches/agregar_senal_11-12.patch` en `claude/beautiful-euler-d72j4u` (3faed77): «Agregar» conecta primero al de mejor
   señal; medido 7,7→FALLO / 1,1,1,1→OK. Paquete con APK; NOVEDADES «Agregar: quien está a tu lado sale primero».
c) **P7** (`docs/parches/p7_chicos_10-12.patch`; ya hay rama remota `p7-chicos` 677b4e8: revisar qué tiene antes de rehacerla).
d) ✅ Revisora: `docs/REVISORA.md` + REVISION «Sesiones» (0db11bd).
d2) **CI en dos carriles (dueño CONFIRMÓ 11-12 21:45; B5)** tras b) y c), junto con `zona_mapa_inocuos_11-12.patch` (a0b5ede): rev/* = mapa +
   núcleo ~25–30 + Kotlin si cambió + APK (~10–15 min); las 515 cada noche 02:00 México sobre NEXOCHAT verde (roja = primera en cola).
   Detalle: `docs/parches/ci_mapa_propuesta.md` (rama `claude/beautiful-euler-d72j4u`).
e) Inestables: BIG, LPVIDA, `estadovideo`, TIKTOK, videollamada con carga → «porque:» del CI.
f) (a)4 1.ª llamada BT 12 s. g) (b)5 Tetris. h) Documentos C–F.
## Esperando al dueño
- Sesiones `session_011rdCWTHM36QLZjb723xWwZ`, `session_011rdCWVi7cVD9xbP8w1J65Q` y `session_011rdCWX13dFGXPuYK8qKceF`: sin
  archivar (`unpushed_work` true).

## Cuidado
- **La zona completa tarda > 10 min:** correrla con run_in_background + Monitor, nunca en primer plano (se corta a los 10 min).
- Pruebas sueltas: `node tests/sim/X.js` necesita `builds/wip` (lo arma zona.js); con `.` falla por `@noble`.
- **Esperas: `espera.js` SOLO con run_in_background y cerrar el turno** (B23). Una zona a la vez (B20).
- **NOVEDADES cuenta como código (B2)**; el bloque se reemplaza (tope 500; B24). Último commit a `revisar` SIN `[skip ci]`.
- Worktrees: no enlazar `tests/sim/.deps` ni `node_modules`; `preflight.js` en cada worktree.
- `NetBg.kt` 999 líneas; `ble_relay.js` en su tope (la prueba TAMAÑO niega crecerlo: comentarios en la misma línea).
- El nombre NUNCA en el anuncio Bluetooth. Límite semanal en aviso: solo chicos/medianos.
- Diagnósticos: Ivan …31cb pendiente = P6 (app vieja, espera que actualice); no reabrir.
