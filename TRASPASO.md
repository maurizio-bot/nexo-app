# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 13:27 México · por `session_011rdCWVvE8e8Pbb2dnFXEYv` (cierre por contexto).

## Ahora
- APK 3285 (hora en la lista) publicada y verde. (b)8: rama `rafaga-abrir` juntada con NEXOCHAT (NOVEDADES resuelto: bloque solo (b)8,
  historial 3281/3283/3285); su zona corría al cerrar. Si el commit no está en origin/rafaga-abrir: rehacer el merge y la zona.
- **Antes de mandar (b)8 a revisar:** juntar NEXOCHAT otra vez (trae eff83aa, P6 [skip ci]); medir de dónde sale el 4.º sobre de
  `bgcupo.js` C2 (r2=4): si es fallo, arreglo de raíz y `=== 3`; si es otro sobre legítimo, contar solo textos y explicarlo. Compilar
  el Kotlin (`cd tests/kotlin-android && gradle --no-daemon -q compileKotlin`; Maven da 429: reintentar).
- Escritos SIN commit (el gancho pide su zona; no se puede correr otra a la vez), guardados como parche en `docs/parches/`:
  - **P6** `p6_sin_clave_10-12.patch` (ble_ack/ble_keys/ble_messages/autodiag + `tests/sim/p6sinclave.js` + ci.js). Sin correr.
  - **(b)9** `b9_rele_mudo_10-12.patch` (net_publish `_sinOk`: sin OK en OK_MS baja puntos, 3 seguidos → pausa 60 s «no confirma»,
    nunca el último relé; net_relays: OK tardío no cuenta doble; `nostr_relay.js` muteOk; `tests/sim/relemudo.js` + ci.js). Sin correr.
  - **Método B16–B21:** el dueño dijo SÍ (10-12). Aplicar como dice `docs/parches/metodo_10-12.md` (rama claude/serene-maxwell-v4kk0e)
    en una rama `metodo-b16` + CLAUDE.md «Ciclo»: «Esperar solo con espera.js; publicar lo verde ANTES de revisar otra (B17)». Va 1.º
    tras (b)8. **Junto, aprobado por el dueño 10-12 14:00:** zona de un merge = base MERGE_HEAD (lo de la rama + choques, sobre el
    árbol junto; NEXOCHAT ya es verde y `revisar` corre las 551): `zona.js` + prueba en ganchos.test.js (roja antes) + REVISION Paso 2.3.
  Aplicar cada parche: rama desde NEXOCHAT, `git apply docs/parches/<x>.patch`, roja antes con `builds/` anterior, zona, `subir.js revisar`.
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
0. **Relleno primero (dueño 10-12 13:40):** «Nunca parado» `docs/parches/nunca_parado.md` (R1–R6, B22 en gancho_stop.js, 5 pruebas,
   la (a) roja antes; toca B5: permiso en pantalla). Escribirlo en worktree mientras corra una zona; si B16–B21 usan números, el siguiente.
1. (b)8 hasta APK verde. 2. Método B16–B21 (sin APK). 3. P6 → APK. 4. (b)9 → APK (falta: aviso temprano por OK, no por rxAt).
5. P7 (`docs/parches/diag3278_P7_lan_carga.md`): lan `_carga()` solo mira ese enlace → lan=MALO con buena señal.
6. Inestables: medición de caminos ×4, archivo a teléfono apagado ×2, S1 ×2 → esperar el «porque:» del CI.
7. (a)4 1.ª llamada BT que no conecta en 12 s (`link_dial.js`). 8. (b)5 récord del Tetris (dueño SÍ). 9. Documentos C–F, sin APK.
## Esperando al dueño
- Sesión `session_011rdCWVi7cVD9xbP8w1J65Q` («¿Lo autorizas?», borrar copias guardadas como parches): no se archivó.

## Cuidado
- **Dueño 10-12 13:00:** reclamó poca efectividad y parches en vez de arreglos robustos. Ninguna espera de zona/CI sin trabajo en
  paralelo (worktree aparte, sin correr pruebas). Solo se le escribe al EMPEZAR, al TERMINAR y con APK VERDE.
- **OJO zona:** una a la vez; NADA de pruebas sueltas mientras corre. Sin mapa (hasta B16) tarda > 1 h: `setsid nohup`.
  `NetBg.kt` 999 líneas (tope 1000).
- Límite SEMANAL en aviso: solo chicos/medianos hasta el reinicio; comercial SOLO documentos. ESTANDAR §4.0: usuario → seguridad →
  robustez → funcionalidad. El nombre NUNCA en el anuncio Bluetooth. `subir.js publicar <sha>` desde worktree limpio.
