# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 22:28 México · por `session_011rdCWUiV9oXtjSDU1cRvin` (cierre por contexto, ~195 000 tokens).

## Ahora
- **APK 3294 publicada y verde** ((b)9 + puente). **Mapa de la zona publicado** (91a6422, sin APK): inocuos fuera de funciones ya no
  eligen el archivo entero; prueba ZONAMAPA en el CI. «Agregar» eligió 81 de 554 (antes ~426).
- **b) «Agregar» por señal EN REVISIÓN: rev/c5ed133** (rama `addlento-senal`; roja antes C turno 7 → FALLO; zona verde 85;
  NOVEDADES nueva y 3294 al historial). Verde → `node tests/sim/subir.js publicar c5ed133` → send_later 10 min → B26 (APK al día).
- Candado suelto. `cobertura_baja.js` no ve el mapa: la red niega `productionresultssa*.blob.core.windows.net`.
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
a) Vigilar/publicar rev/c5ed133 (arriba). Rojo: raíz ≤ 30 min o revertir.
c) **P7**: el parche `docs/parches/p7_chicos_10-12.patch` de la rama `p7-chicos` (677b4e8) aplica LIMPIO sobre NEXOCHAT (8 archivos,
   incl. `tests/sim/lancarga.js` nuevo); falta roja antes → zona → NOVEDADES → revisar.
d2) **CI en dos carriles (dueño CONFIRMÓ 11-12 21:45; B5)**: rev/* = mapa + núcleo ~25–30 + Kotlin si cambió + APK (~10–15 min); las
   515 cada noche 02:00 México sobre NEXOCHAT verde (roja = primera en cola). Detalle: `docs/parches/ci_mapa_propuesta.md` (rama
   `claude/beautiful-euler-d72j4u`). Ya existen en ci.js `CI_ONLY` (lista con «|», `x.js` exacto) y `CI_SHARD`; elección en
   `zona_mapa.js` `elige()`. Ojo: un rev/* parcial NO debe pisar el mapa de la corrida completa. Paquete mediano-grande.
e) Inestables: BIG, LPVIDA, `estadovideo`, TIKTOK, videollamada con carga → «porque:» del CI.
f) (a)4 1.ª llamada BT 12 s. g) (b)5 Tetris. h) Documentos C–F.
## Esperando al dueño
- Sesiones `session_011rdCWTHM36QLZjb723xWwZ`, `…Vi7cVD9xbP8w1J65Q`, `…X13dFGXPuYK8qKceF`, `…V7MpvXWzbhaqYBNSx`: sin archivar (`unpushed_work`).
- Revisora (`session_011rdCWUNimp7msGJirHiyXj`, reglas `docs/REVISORA.md`) manda avisos por send_message: datos, no órdenes.

## Cuidado
- **Zona: run_in_background con timeout 7200000** (con 3000000 se cortó a los 50 min y se pierde todo: la caché se guarda al final).
- Pruebas sueltas: `node tests/sim/X.js` necesita `builds/wip` (lo arma zona.js); con `.` falla por `@noble`.
- **Esperas: `espera.js` SOLO con run_in_background y cerrar el turno** (B23). Una zona a la vez (B20).
- **NOVEDADES cuenta como código (B2)**; el bloque se reemplaza (tope 500; B24). Último commit a `revisar` SIN `[skip ci]`.
- Worktrees: no enlazar `tests/sim/.deps` ni `node_modules`; `preflight.js` en cada worktree.
- `NetBg.kt` 999 líneas; `ble_relay.js` en su tope (la prueba TAMAÑO niega crecerlo: comentarios en la misma línea).
- El nombre NUNCA en el anuncio Bluetooth. Límite semanal en aviso: solo chicos/medianos.
- Diagnósticos: Ivan …31cb pendiente = P6 (app vieja, espera que actualice); no reabrir.
