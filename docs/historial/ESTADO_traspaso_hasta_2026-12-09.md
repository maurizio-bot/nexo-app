# TRASPASO de ESTADO.md — bloques del 08 y 09-12 (pasados al historial el 09-12)

- **08-12 ~20:00 México — «Revisión salida APK» (session_011rdCWTyHrt99mUdvMsYXMJ). EMPEZAR AQUÍ.** CI **#3250** (41d22f1) ROJA solo por
  `caminos.js` «internet_a_puente_texto_s» 20,2 > 20 (~1 de cada 3). **Causa de raíz (sondas):** tras el paso 6 no hay Bluetooth A–B (se
  conecta a demanda: dueño 30-11/01-12) y, al caerse el internet de A, su enlace por internet con B sigue «listo» 5 s (PEERS_DOWN_GRACE_MS):
  (1) Jump elegía a B de puente por internet → 5 reintentos por camino muerto (~9 s); (2) `relay._connect` daba a B por «ya enlazado» (era
  su enlace por internet) y no abría el Bluetooth; (3) el GW esperaba 8 s + latido para buscar/preguntar. **Arreglo (commit e2001c1, rama ccr-d6377727-pco1dd; zona VERDE 322; aún NO en NEXOCHAT):**
  `ble_relay`: puente por internet solo si `net.canReach` (no toca el directo) y «ya enlazado» = por radio; `gw_link.realLost`: corte nuevo =
  ronda nueva, conecta YA con los Nexbeat cercanos (cuenta como la búsqueda), pregunta al quedar listo (peerReady). Wi-Fi Direct del puente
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

---

## Bloque «Dónde estamos / TRASPASO» de ESTADO.md tal como quedó el 09-12-2026 (pasado aquí al publicar la APK única; el traspaso vive ahora solo en `TRASPASO.md` de NEXOCHAT)

## Dónde estamos (actualizado: 2026-12-07, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-06.md` y `…_hasta_2026-12-04.md` (grep, no leer entero).
- **09-12 madrugada México — «APK única» (session_011rdCWUyMcuy52JZSiRAhFU). EMPEZAR AQUÍ.** Rama `apk-unica-0912`: b963946 = fusión
  de e2001c1 (puente CI 3250 + juegos con pausa/partida guardada); encima, UN paquete (zona propia): seguridad 5c97162/96e87c8/f1d82b3 +
  paquete 4 + puntajes (juntados a mano con la partida guardada: el `runId` viaja en la partida guardada, al continuar se actualiza la
  misma entrada del ranking) + C2 (enlace = SOLICITUD: 3 textos aprobados en 18 idiomas, también `invite_sub2` que es el que se ve; sin
  «se agregó con tu enlace · Deshacer»; «te está esperando» ya no dice «ya están conectados»: tras el toque, «Solicitud enviada a X…»
  (texto existente `near_req_sent`) y se abre el chat cuando X acepta; primeros.js P3/P4 e invitacion.js al día) + diagnósticos:
  adjunto atascado nx1e50c95d (`rec.at[cid]`, la sincronía cede solo < 10 min; `adjatascado.js` roja antes), perdido_recuperado
  nx126df3f4 (Kotlin: `AtRestStore.NATIVE_PLAIN` no se cifra y `ensurePlain` descifra/aparta lo ya cifrado; `AtRestPlainTest` roja antes;
  gradle test y tipos kotlin-android verdes), PUERTA DE LLEGADAS (`src/ui/llegadas.js` + `net_link.arrivalsSettled`: drenado nativo +
  EOSE de relés vivos hace < 10 min + cola + calma 0,5 s, solo en la ventana de arranque/vuelta, tope 6 s; `puertallegadas.js` roja antes
  en vuelta y frío) + FONDO confirmado de verdad (acción oculta `wpok` con la huella; «X aplicó / ya tenía el fondo», «Compartido ✓» en la
  hoja; `fondo3.js` roja antes) + B1 no rige en el privado (`gancho_bash` sale sin `tests/sim/zona.js`; autorizado por el dueño, B5;
  ganchos.test 38/38) + NOVEDADES nuevas (3248 al historial).
  **Rojas encontradas y su causa (para que la revisión salga verde a la primera):** gruposobre falló 1 vez por correr pruebas en paralelo
  en otra copia (verde 2/2 sola: no correr nada pesado mientras corre una zona); `btcopias.js` C4: f1d82b3 (protocolo 2 obligatorio,
  decisión A) sube los acuses por MTU 23 de 6,4 a 10,2–10,4 s → tope 12 s con la causa escrita y pendiente en AREAS §2 (acuses compactos).
  Encargo menor recibido (diag. c283, Wi-Fi local «Connection refused»): apuntado en AREAS §2, no entró.
  **Queda:** revisar en DOC2 #3 (privado) que el enlace ahora es solicitud; grupos: al aceptar un grupo se agregan las tarjetas de los
  miembros sin que ellos acepten (existente, para poder escribirles): decisión del dueño si se cambia. Lo de antes que sigue abierto
  (1.ª llamada Bluetooth que no conecta en 12 s en el puente; ~150 pruebas con el cierre de chat falso): `docs/historial/ESTADO_traspaso_hasta_2026-12-09.md`.
- **08-12 11:10 México — «Revisión de sesiones y documento» (session_011rdCWXCr2gTJ4XMaGLa3yb).** Todo junto en
  NEXOCHAT: APK **3248** (arreglos 3247, CI verde 07:28) y **b4d091e** = bloqueos B1–B8 (`docs/REVISION.md`, `zona.js`, `subir.js`,
  `candado.js`, `sello_ci.js`) + segunda APK bd30 (a0 + topes (e) + G7) + 4 pruebas inestables arregladas (eran de la PRUEBA, fallaban
  también con NEXOCHAT): FENIX3, RELEVO R4, ENVIO P2, RECONECTA S6 (detalle en el commit 5f3f983). Revisión completa VERDE (315).
  CI #3249 NO generó APK: se paró en «sello» porque `subir.js` escribía la marca con «\n» literal (un solo -m) y `sello_ci.js` no
  hallaba `Sello-revision:` al inicio de línea. Arreglo **33cf97f** (dos -m; autorizado por el dueño, B5), revisión completa VERDE 12:16,
  subido 13:49 como 41d22f1 → CI **#3250** en curso (lo vigila «Revisión salida APK», session_011rdCWTyHrt99mUdvMsYXMJ). Ramas `ccr-7f02a30e-ikw6ns`, `ccr-bd30bd13-wn0s00`, `ccr-c09e7b4b-326us2`: ya dentro.
  **Siguiente tema (dueño: «ya no quiero ver rojas»):** ~150 pruebas «cierran» el chat con `CustomEvent('nexo:ble:closeChat')`, que es
  el AVISO de cierre, no la orden (`grep -l "CustomEvent('nexo:ble:closeChat'" tests/sim/*.js`): el chat sigue abierto y lo siguiente
  puede ir al chat equivocado (así fallaba FENIX3). Cambiarlo por la flecha `chat-back-btn` como en `fenix3.js`, en un paquete, y
  luego correr con carga las sospechosas (ridsecreto, sincro, btcerca, copiacandado, copiacuenta, fenixpin, esperas, anondup,
  resumeciego, solicitudcerca, gruposadmin, big.js) para hallar la causa de cada roja al azar. Ganchos: activarlos en el checkout
  principal (ya están en NEXOCHAT). Lección (memoria): lo listo para usuarios sale PRIMERO; ordenar y herramientas, después.
- **08-12 madrugada México — sesión de la página web (cerrada):** gh-pages al día con `web/`: palabras de color en color liso (el modo
  oscuro forzado del navegador las oscurecía), pulpo de fondo en vector (`pulpo.svg`) más claro, Wi-Fi Aware en la tarjeta de Wi-Fi, sin
  «Todos para uno», dos tentáculos (`tentaculo_*.svg`). Pendiente nuevo en AREAS §5 (círculo girando en lugar de «Conectando…»).
  Resumen diario 07-12 (3247) apuntado: sin fallo. Estadística de diagnósticos hecha (solo al dueño, NO publicar: datos privados).
  **Bluetooth «empeoró» (explicado al dueño 08-12, sesión «Bluetooth mensaje velocidad», cerrada): NO empeoró, era mezcla de
  teléfonos.** Mismo teléfono (nx1n36c283) conexión lista BT: 1,2 s (03-12) · 1,2 · 0,8 · 1,2 · 1,1 s (07-12) = estable; el 0,82 del
  03-12 lo bajaban teléfonos de probadores (0,4–0,5 s) que ya no mandan resumen. La baja de <1 s (74,6→56,7 %) es de INTERNET y de la
  misma mezcla (ese teléfono: 71 %→60 % por internet). Real y apuntado: la ENTREGA por BT de ese teléfono nunca baja de 1 s (7 msj
  5,1 s el 03-12; 2 msj 4,3 s el 07-12; otro teléfono 0,4 s): pocos datos, revisar cuando haya más envíos por BT.
- **07-12 ~16:00 México — diag. automático S24 3239 14:58 (Vivo «ble→ninguno»): sin fallo de caminos.** El corte BT era de con la app
  detrás (Vivo con la app dormida) y entró al volver. Arreglo [skip ci] (próxima APK): `calidad_live` no lo cuenta si el corte real
  (evAt) es de antes de volver; el registro dice «cortado hace N s» (caminotarde C4). Apuntado en el privado. Nada pendiente.
- **07-12 ~19:15 México — CI 3246 ROJA (`ridsecreto.js`: al agregar un contacto con carga no se intercambiaban las claves) →
  ARREGLADA DE RAÍZ; sesión «Sesiones pendientes y responsabilidades» = ÚNICA responsable** («APK security testing» y «Diagnóstico
  cambio de camino» archivadas sin pendientes; sigue abierta solo «Fenix project completion»). Dos causas: **(1) nativo:** la regla 3059
  del reensamblado tomaba por «mensaje nuevo» el objeto interno `"b2":{"v":2,…}` del saludo (kx) cuando el corte del trozo caía justo
  delante (MTU 247 + nombre de 1 letra: SIEMPRE; en campo según MTU y largo del nombre): tiraba la cabeza del saludo y subía el b2
  suelto (los «Mensaje sin cifrar atribuido… tipo ?, ~2185 car.» de los diagnósticos). Arreglo a los dos lados: `Utf8Split.split` no
  deja que un trozo del medio empiece como un mensaje; `SafeJson.expectsValue` en `PluginRx`/`SinAppCore` (no resincroniza si lo
  pendiente acaba donde toca un valor); igual en `native_mock.js` (`opts.kotlin3246` = como antes). **(2) app:** un JSON sin cifrar y
  SIN id de un no-contacto lo agregaba como contacto SIN clave (`ble_receive.js`: el descarte exigía id; se saltaba la bandeja 7A) y
  `_onNearReq` ya no le ponía la clave («ya es contacto»). Prueba `kxcortado.js` K1–K4 (roja antes: nativo viejo K1/K2, app vieja
  K3/K4); Kotlin `SafeJsonTest`/`BinFrameTest`/`SinAppCoreTest`; `ridsecreto` 4/4 con carga; `trozocortado` verde.
  **CI APK 3247 (e1a647a) VERDE 07-12 21:35 México**, dueño avisado. Fénix Entorno fase 2 puntos 1–4 en NEXOCHAT (0e78151 [skip ci],
  462 verdes; entra en la PRÓXIMA APK); sesión «Fenix project completion» archivada. Falta de Fénix: (5) retrato/firma vivos (pantallas
  al dueño antes), fotos/archivos en el respaldo, (6) encenderlo (4 textos al dueño) y medir en teléfonos reales.
  **Dueño 08-12 ~23:00 México: «sí a todo»:** retrato vivo (cara + voz) Y firma viva, ambos (firma primero; pantallas al dueño
  antes de cada uno); los 4 textos `fe_claim_me`, `fe_yes_auth`, `fe_yes_nolock`, `fe_hold_send` APROBADOS tal cual.
  **08-12 México — ARREGLOS DE LA PRUEBA DESTRUCTIVA 3247: YA EN NEXOCHAT (APK 3248).** Gancho traído (merge de `ccr-79da8006-mm5wq0`). Zonas 1–6 con «roja antes» (detalle por zona en los commits y
  en `robustez.json` área auditoria): historial estricto (opaco, nunca pisa); fallido no pasa a ✓; pintado que falla se reintenta;
  A (cifrado de no contacto → solicitudes), firmas atadas al Nexbeat ID (`nexoIdMatchesPk`), nonces kx persistentes, B PARCIAL (solicitud
  y Fénix sellados a quien van; una `req` por Nexbeat ID pelado no se puede sellar sin directorio ID→clave); C (sin cifrado no sale:
  `NO_CRYPTO` → pendiente); `rndId`; D (desde 08-12 PIN corto/PBKDF2 solo vía OPRF; sin regla v1; sin K_bt no abre); E (sin PIN ni
  guardianes nada va a Google y se borra la copia abierta); nativo: `RxScan` incremental + candado por MAC, `WifiShared` (un WifiLock
  con dueños), `addKeys.clear()`; voiceRate. Pruebas: chatilegible C7–C9, chatpinta C2–C3, fallidoenviado, identidad3247,
  sincifrar, buscarcontactos S, Kotlin RxScanTest/WifiOwnersTest. **Falta para la APK (siguiente sesión, seguir aquí):** poner
  los 3 textos APROBADOS por el dueño 08-12 (5 idiomas, sin voseo) → NOVEDADES → prepush completo → juntar la rama en NEXOCHAT →
  `subir.js` → aviso programado para el CI. (1) Ajustes → Copia, solo sin PIN ni guardianes (sustituye a `ci_aj_google_abierta`,
  que ya no sale): «Para guardar tu cuenta en Google, primero protégela: pon un PIN de Fénix o elige contactos que la cuiden. Así
  nadie más puede abrirla.» (2) D, PIN de Fénix de antes del corte (PBKDF2 o < 8 cifras): «Tu PIN de Fénix es de la versión
  anterior y ya no basta por sí solo: cámbialo por uno de 8 cifras o más.» (3) Banner en el chat si la clave del contacto llegó sin
  firma (pkNoSig): «⚠️ No se pudo comprobar la llave de este contacto. Verifícala en persona (Info → Verificar) antes de contarle
  algo delicado.» Quedan fuera (dicho al dueño): F (veto 7 días, con el paso 6 de Fénix), salto a mensaje viejo en
  tandas (probado: rompía la búsqueda de chat2000ui; se dejó como estaba), scroll de Contactos (no se reproduce: prueba S verde antes y
  después), respaldo de la DEK de `AtRestKey` (sin revisar). Después: frente 2 (BLE/malla/relés/grupos) en revisión estática nuestra.
  Sigue en la cola tras esto: (a0) de abajo, Fénix (5) retrato/firma vivos y (6) encenderlo (4 textos ya aprobados).
  Apuntado: al agregarse sale un instante «Enlace … no probó ser de ese contacto» (se recupera en ~1 s; ya pasaba); falta la 2.ª ronda
  de ataques en teléfonos reales (`nexo-private/seguridad/PLAN_ATAQUE_07-12.md`).
  Diag. 07-12 17:59 (cambio_camino, build 3239) apuntado en el privado: sin fallo nuevo (cubierto por e581641 y ff3c8a0).
  En la misma APK va lo de la 3246 (9dd89a3, sesión «APK security testing»): `ble_sync` (`sess.done`, `_syncLater`, syncocupado.mjs),
  los 4 de `CAMINOS.md` §6 (lanespera/btotroenlace/lanmalo/auditcaminos A4), SEG-3 «seen de rq» y SEG-3 nativo (`RelayPolicy.escuchaEn`).
  **Cola (orden del dueño, sin ayudantes):** (a0) diag. 3239 16:49 (privado): tras perder TODOS los relés ~50 s, al volver se dio por
  caída a una contacta por un silencio que fue NUESTRO y se reiniciaron 3 envíos troceados: en `net_link.js` «En línea / desconectado»
  margen tras volver los relés (como `_backAt`/BACK_GRACE_MS; `reconnecting()` solo cubre el rato sin relés); prueba roja antes. (b) F1–F4 de la auditoría de caminos (`docs/CAMINOS.md` §6); (c) gemelo Kotlin M11b;
  (d) Aware para textos/llamadas; (e) seguridad: etiquetas de GRUPO en NetBg aún sin repartir, «búferes por msgId» (precisar qué
  es: grep en el privado `seguridad/`); §12 errores tipados LAN/WD/Jump (necesita tocar `elegir`); EDC cambio 6 al final (campo).
  Fénix: solo la sesión «Fenix project completion» (`src/fenix/*`, su Kotlin del Keystore, `tests/sim/fenix*`).
- **07-12 ~16:30 México — FÉNIX ENTORNO FASE 2, PUNTOS 1–4 HECHOS (sesión «Fenix project completion», OCULTO: `feEnabled()` sigue
  apagado).** (1) llave del veto en el Keystore (`FenixVeto.kt`, Android 11+, firma por uso tras huella/cara/PIN del sistema), anunciada
  `fw` y fijada por el contacto (otra solo tras 48 h); con ella fijada, veto/«sí» sin su firma → `no_hw`; (2) el guardián, al dar fe,
  pregunta al teléfono de siempre por Bluetooth e internet (`fc`); «¿Eres tú?» Aceptar → «sí» (`fy`, los contactos aceptan con 1
  atestación, rango 1), Cancelar → veto; (3) la pregunta solo aparece con atestación válida de un guardián propio; (4) en conflicto
  llave vieja/nueva no salen adjuntos/cobros/archivos grandes (`send.js`). Prueba `fenixentorno` E15–E19 (rojas antes). Detalle:
  privado `seguridad/FENIX_ENTORNO.md` §11. **Falta:** (5) retrato + firma vivos (enseñar pantallas al dueño ANTES), fotos/archivos
  en el respaldo (por Wi-Fi), (6) encenderlo (revisar con el dueño los 4 textos nuevos `fe_claim_me`, `fe_yes_auth`, `fe_yes_nolock`,
  `fe_hold_send`) y medir el diálogo del sistema en teléfonos. Kotlin de tipos: si Maven Central da 429, `gradle -I` con el espejo
  `maven-central.storage-download.googleapis.com/maven2/` (funcionó).
- **07-12 ~15:10 México — FÉNIX: orden del dueño «terminar Fénix» (sesión «NEXO strategy review 2027», sin código).** Lo que
  falta según los documentos: **Fénix Entorno fase 2** (`nexo-private/seguridad/FENIX_ENTORNO.md` §8–§10; hoy OCULTO, `feEnabled()`
  apagado): (1) llave del veto en el Keystore con autenticación obligatoria (Kotlin; cierra el límite 2 de §9–§10); (2) pregunta
  activa al teléfono viejo al pedir la recuperación (sí/no con desbloqueo, por Bluetooth e internet); (3) un «reclamo» al teléfono
  viejo exige ≥ 1 atestación válida de un guardián propio; (4) frenar envíos sensibles en conflicto llave vieja/nueva; (5) retrato vivo
  + firma viva (aprobados 16-11, §7) como evidencia `ev` rango 2 — diseño visible: enseñar pantallas al dueño antes; (6) encenderlo.
  Además (`docs/FENIX.md` fase 2): **fotos/vídeos/archivos** en el respaldo (hoy solo cuenta + textos), por Wi-Fi. Empezar por 1–4
  (sin pantallas nuevas), cada uno con su prueba roja antes en `tests/sim/fenixentorno.js`. La APK la lleva «Revisión de sesiones
  anteriores» (prepush en verde a las ~14:35, sube al terminar): no duplicarla. Texto público acordado: «tu copia de seguridad no
  está en ningún servidor ni depende de ninguna empresa» (solo «tu cuenta» mientras no se respalden fotos).
- **07-12 ~14:20 México — sesión de diagnósticos 3239 CERRADA (orden del dueño: sigue solo «Revisión de sesiones anteriores»).** En
  NEXOCHAT [skip ci], entran en la próxima APK: ff3c8a0 (diag. Motorola 13:03: `net→ninguno` por el aviso «me voy» del contacto y su
  vuelta no mandan `cambio_camino`; caminotarde C3) y b66ce0a/7e1cfae (lpvida S8 → S8V A menor ≤ 30 s y S8R A mayor ≤ 5 s, siempre
  los dos en el CI). Antes: copiacandado H1, copiacuenta G1/G2, lpvida S8 (9fd8682, b473638). Nada pendiente de esta sesión.
- **Rojas conocidas solo por carga (pasan solas):** `esperas.js`, «todo NEXO cercano sale al instante en Agregar», `gruposbuzon` COLA 4b.
- **PRUEBAS DEL DUEÑO con la APK de la integración:** agregar de cerca con el Vivo; la misma foto y un GIF lejos (internet) y cerca
  (solo Bluetooth); grupo grande con relés; chat con más de 2000 mensajes; archivo largo y ver «se paró en X % por …» en el diagnóstico.
- **PENDIENTE, en orden:** (1) ~~apuntar el diag. 3232 en el privado~~ HECHO; (2) ~~nativo: 2 copias/prioridades~~ HECHO 06-12 noche (sin APK; `NetBgRelesTest`); falta etiqueta de grupo en
  el nativo (no conoce las llaves de remitente) y ✓✓ de grupo juntas (sin diseño); (3) ~~M1b~~ HECHO 06-12 noche (el archivo SIGUE desde lo
  confirmado al cambiar de camino: `_restartStream` con ro/ra, md bit 3, z:1 = «empieza de cero»; `sigueotrocamino.js` normal/--viejo/--perdido); `elegir()` aún con ~11 sitios fuera (CALIDAD §11 C1); re-medir WD
  M1b/M9b; (4) **idiomas nuevos, todos de una vez** (alemán, indonesio, hindi, ucraniano, ruso, turco, vietnamita, tailandés, filipino,
  árabe RTL, japonés, coreano, chino): antes cargar cada idioma aparte (hoy van todos en el paquete inicial), en agentes por idioma, con
  el dueño dormido; (5) **prueba cerrada (AAB)**: parte del dueño en Play Console; probadores en el privado `negocio/PROBADORES.md`
  (6 correos de 12; uno es Hotmail y sin nombre); (6) lo chico no de caminos: aviso con texto con la app cerrada (`BgInbox.kt`),
  sincronía S2/S3, notas de vídeo; (7) recortar `CONTRATO_CAMINOS`/`PLAN_BLUETOOTH` y archivos > 1000 líneas.
- **Del dueño:** respuestas a la propuesta de cobro §4 (privado `negocio/COBRO_Y_EMPRESAS_2026-12-05.md`); recuerda los correos.
- **Después:** Wi-Fi Direct mediano → internet mediano → Wi-Fi Aware → llamada que cambia de camino. Temporizadores → con rendimiento.
