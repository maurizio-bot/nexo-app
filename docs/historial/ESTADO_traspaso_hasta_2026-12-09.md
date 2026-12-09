# TRASPASO de ESTADO.md — bloques del 08 y 09-12 (pasados al historial el 09-12)

- **08-12 ~20:00 México — «Revisión salida APK» (session_011rdCWTyHrt99mUdvMsYXMJ). EMPEZAR AQUÍ.** CI **#3250** (41d22f1) ROJA solo por
  `caminos.js` «internet_a_puente_texto_s» 20,2 > 20 (~1 de cada 3). **Causa de raíz (sondas):** tras el paso 6 no hay Bluetooth A–B (se
  conecta a demanda: dueño 30-11/01-12) y, al caerse el internet de A, su enlace por internet con B sigue «listo» 5 s (PEERS_DOWN_GRACE_MS):
  (1) Jump elegía a B de puente por internet → 5 reintentos por camino muerto (~9 s); (2) `relay._connect` daba a B por «ya enlazado» (era
  su enlace por internet) y no abría el Bluetooth; (3) el GW esperaba 8 s + latido para buscar/preguntar. **Arreglo (commit e2001c1, rama ccr-d6377727-pco1dd; zona VERDE 322; aún NO en NEXOCHAT):**
  `ble_relay`: puente por internet solo si `net.canReach` (no toca el directo) y «ya enlazado» = por radio; `gw_link.realLost`: corte nuevo =
  ronda nueva, conecta YA con los NEXO cercanos (cuenta como la búsqueda), pregunta al quedar listo (peerReady). Wi-Fi Direct del puente
  partido a `gw_wd.js` (gw_link pasaba de 1.000). Medido: 4,3–15,4 s (antes 16–24 las lentas). **QUEDA (siguiente tema):** ~1 de 2 corridas
  ~14–15 s porque la PRIMERA llamada Bluetooth a B no conecta en 12 s (LinkDial corta «conexion» a T_CONNECT_MS y la 2.ª entra al momento):
  mirar en `link_dial.js`/`native_mock.js` por qué esa llamada no llega a B (¿una a la vez y la de C, lejos, ocupa el turno?). Ojo de la
  PRUEBA: `re.bluetooth_vuelve_s` mide el enlace por internet (siempre 0), no el Bluetooth.
  **Juegos (dueño 08-12):** Tetris solo con ⏸ (pausa · «Guardar y salir»; guarda al cerrar/atrás/salir de la app; al reabrir «Continuar» con
  el mismo tablero/puntaje o «Nueva partida»); nave con ⏸; Conecta 4, Tres en raya y Tetris versus siguen tras reiniciar la app
  (`game_saves.js`); claves nuevas en `*_b.js`. Prueba nueva `juego_guardar.js` (roja antes). NOVEDADES al día (496 car.).
  **+ Dueño 08-12 ~20:10, ANTES de mandar la APK:** (a) incluir y REVISAR el arreglo de los diagnósticos encargados (abajo: perdido_recuperado
  nx126df3f4 + puerta de llegadas, y adjunto atascado nx1e50c95d), con «roja antes»; (b) FONDO DE PANTALLA compartido (`src/ui/wallpaper.js`):
  cuando el otro YA lo tiene aplicado en su teléfono, a mí me tiene que avisar «ya está compartido/aplicado», y que sea REAL (lo confirma
  el teléfono del otro al aplicarlo o al ver que ya lo tiene; nada de suponerlo por haberlo mandado). Prueba sim roja antes.
  **CANDADO SUELTO (08-12 ~20:00 México). SIGUIENTE SESIÓN, UNA SOLA APK con todo:** candado → juntar `ccr-d6377727-pco1dd` (e2001c1) → seguir el
  bloque «Seguridad paquete 4 y CI» de abajo (rama `ccr-a2878c90-9ogvrm`: paquete 4 → `wip/juegos_puntajes.patch` → C2). OJO: los puntajes
  tocan tetris.js / tetris_versus.js / nexo_game.js igual que e2001c1 (guardar partida): juntarlos a mano (la partida guardada NO es una
  partida terminada: no sumar al ranking al guardar; al cerrar a medias, lo de los puntajes). Luego los encargos de abajo (adjunto atascado,
  perdido_recuperado Kotlin, puerta de llegadas, B1 en el privado) según quepan → NOVEDADES (tope 500, va en 496: resumir) → prepush → subir.js.
- **08-12 19:36 México — «Diagnóstico automático nx1e50c95d» (S24 c283 ↔ S23 c95d, 3248, «ble→lan» = cambio normal a mejor):
  CAUSA RAÍZ hallada; ENCARGADA a «Revisión salida APK» (send_message) para la siguiente APK.** Un adjunto con el puntero en el buzón
  de archivos del otro nunca se reenvía directo: `ble_sync._syncSendAtt` cede («ya está en su buzón») sin límite de tiempo; S24→S23
  5155gxqc lleva 71 h esperando aun con Wi-Fi local entre los dos. Arreglo: hora del puntero (`rec.at[cid]`) y la sincronía solo cede
  < ~10 min; prueba roja antes + contraprueba `blobdup`. Abierto: por qué S23 no bajó el puntero en 71 h (el diag no lo muestra).
  Menores encargados: «Archivos de hoy» sin fecha para lo viejo; reenvíos de la sincronía «→ ? por ?»; `_allCoolingErr` al cambiar de red.
  + Dueño 09-12 autorizó (B5): B1 no se aplica al repo privado (`gancho_bash.revisarCommit` sale si no hay `tests/sim/zona.js`); encargado a
  «Revisión salida APK» (hasta que lo suba, guardar en el privado choca con B1). Diagnósticos 08-12 ya guardados en el privado (dbada16).
- **09-12 ~18:30 México — «Diagnóstico nx126df3f4» (diag. Honor 3248 18:12, perdido_recuperado): CAUSA RAÍZ hallada; METER EN LA
  SIGUIENTE APK (encargado por send_message a «Revisión salida APK»).** Al abrir la app, `atRest().migrateAll()` (hilo de load(),
  `migrateOnly` = todo «nexo_», `skip` = solo el registro) CIFRA `nexo_netbg_forapp.jsonl`; `NetForApp.drain()` lo lee como texto, no
  halla líneas «{» y BORRA el archivo: el mensaje recibido por internet con la app cerrada (✓✓ ya dada) se pierde; solo lo rescata la
  sincronía (Honor: «me faltaban 8»). Hermanos: `nexo_bg_inbox.jsonl` (BgInbox) y `nexo_last_crash.txt` (ExitReasons). Arreglo: excluir
  esos archivos de la migración (constante compartida), descifrar los que ya estén cifrados («NXE1») en vez de borrarlos, prueba Kotlin
  roja antes (add → migrateAll → drain devuelve el evento) + contraprueba. NOVEDADES: los mensajes que llegaban por internet con la app
  cerrada ya no se pierden al abrirla.
  **+ Orden del dueño 09-12: «la prioridad son los mensajes de llegada; la sincronía arranca DESPUÉS de que hayan llegado».** Hoy
  no se cumple (frío y al volver): `chat_nav._syncWith` (abrir chat desde el aviso, `_syncAllOnResume`), `_linkGreetSync` y el «sr» de
  `_handleSessionSync` salen antes de que `_drainBg` (dentro de tick) y la cola `_payloadChain` metan lo recibido → «PÉRDIDA» falsa y
  reenvíos. Arreglo: «puerta de llegadas» (drain de esa entrada hecho + `_payloadChain` asentada + primer EOSE de los relés, tope ~5–6 s)
  antes de `sendSessionSync` y `_handleSessionSync`; prueba sim roja antes (frío y vuelta). También encargado a «Revisión salida APK».
- **08-12 ~18:00 México — «Seguridad paquete 4 y CI» (session_011rdCWTnXUTzNqQxCEE6XVt, cerrada sin candado). Paso 2 del bloque
  de arriba (el candado ya está suelto).** Todo está en la rama **`ccr-a2878c90-9ogvrm`** (= rama
  `ccr-119e2f4c-yactwx` de «NEXO nightly 3248 security test», archivada): commits de seguridad 5c97162, 96e87c8, f1d82b3 + TRASPASO
  c2ddfe4 (plan de C2 y los 3 textos aprobados, leerlo ahí: `git show c2ddfe4:ESTADO.md`) + carpeta `wip/` (borrarla al juntar):
  (1) `wip/paquete4.patch` = 4.º paquete de seguridad, zona ya verde (aebc2f3e34), `git apply` sobre f1d82b3 → zona → commit;
  (2) `wip/juegos_puntajes.patch` = **puntajes que no se pierden** (dueño 08-12: cerró una partida a medias y no se guardó):
  Tetris solo/Defensor guardan al cerrar a medias y en segundo plano (sin duplicar, id por partida); Tetris versus guarda mi puntaje
  (`recordMyScore`) sin contar ganada/perdida; `game_stats.js` ya no pisa la clasificación si la lectura falló al arrancar (antes la
  borraba). Prueba nueva `puntajes.js` (en ci.js, tag PUNTAJES): roja antes, verde después; tetris/juego/tetvs/connect4/ttt verdes;
  (3) `wip/z4/*.txt` + `wip/novedades_bloque.txt` = C2 (enlace de invitación = SOLICITUD, memoria `enlace-invitacion-es-solicitud`).
  Orden: candado → paquete 4 → puntajes → C2 → juntar NEXOCHAT → NOVEDADES (añadir línea de puntajes) → prepush → `subir.js` → CI.
