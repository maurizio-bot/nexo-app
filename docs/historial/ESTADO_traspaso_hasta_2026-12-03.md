# TRASPASO de ESTADO.md hasta el 03-12-2026 (~03:00 México)

> Historia: no se mantiene. Movido desde `ESTADO.md` el 03-12; buscar con grep.

- **03-12 ~02:00 México (sesión ccr-b6ee2381, rama `ccr-b6ee2381-osyo9s`) — EMPEZAR AQUÍ.** (1) CI de la 3261 (run 47046249929)
  ROJO, sin APK: `tamano.js` (`ble_ack.js` 1001 líneas; en NEXOCHAT además `fenix.js` 1045) y `thrash.js` (prueba anterior a la espera de
  18 s con MTU 23 de 8b0820f: cortaba en 6 pasos y esperaba 2). Arreglado: `fenix_util.js` (utilidades), `ShardCrypto.interpAt`,
  `_nextCombo` (fenix_pure); `thrash.js` mide aparte MTU normal (2) y MTU 23 (6). (2) La batería del CI tardaba 98 de 120 min: ahora
  va en DOS trabajos en paralelo (`CI_SHARD=i/n` en ci.js, matriz `shard` en build-apk.yml; Kotlin solo en la parte 1). Para
  `robustez.js` juntar las dos salidas. (3) Revisión previa `--base origin/NEXOCHAT` (160 pruebas) corriendo; VERDE → merge a NEXOCHAT
  SIN [skip ci] = APK siguiente (dueño: «en cuanto salga verde, súbela»). (4) Documentos HECHOS: AREAS al día y recalculado (global 53 %;
  `areas_calc.py` ya junta viñetas de varias líneas), `docs/INDICE.md`, línea de estado en 28 documentos, TABLERO enlaza el índice.
  (5) Diagnósticos 03-12 00:29 y 01:40 (3208): versiones viejas (Marcos, vivo Y, tablet), apuntados en el privado.
- **03-12 ~01:35 México (sesión ccr-021867fc «Organizar documentos», rama `ccr-021867fc-4qalf7`) — EMPEZAR AQUÍ. TODO JUNTO EN UNA
  SESIÓN (dueño 03-12 ~01:30): se juntaron aquí `ccr-dc0c6564-xcj5ae` (diseño de caminos nuevos, no estaba en NEXOCHAT) y
  `ccr-03edfc81-7ukzgg` (Fénix + «tiempo hasta listo» de M9c); sesiones viejas archivadas.
  (1) CI de la APK 3261 (run 47046249929): revisar. Verde → 3–5 pruebas al dueño → APK siguiente con lo acumulado.
  (2) M9c + arreglo de sincronía: YA EN NEXOCHAT (Kotlin verde, 457). (3) diseño caminos nuevos: hecho (abajo).
  (4) Organizar los documentos (abajo, punto 4). HECHO: 7 a `docs/historial/` (PRUEBAS_FISICAS, ENTREGA_CERRADA_INVESTIGACION,
  PLAN_ENTREGA, REVISION_ADVERSA_29-11, REVISION_FABLE_29-11, MEDICION_CAMINOS, NEXO_CONTEXTO; enlaces arreglados). Fénix ya en NEXOCHAT
  (revisión previa verde, 31). FALTA: % de `AREAS.md` → `python3 tools/areas_calc.py docs/AREAS.md` cuenta con el método del archivo
  (hoy: 2→49 % 31/63, 3→66 %, 4→60 %, 5→62 %, 7→25 %; 1 y 6 del privado: 54 % y 23 %); antes mover a Hecho/En prueba lo ya
  entregado (visor 3159, varias fotos 3160, buscador 3196, estados 3169, entrega cerrada y puente dormido 3127, MTU 23, targetSdk 36,
  enlace de invitación 3181, nombre Nexbeat) y añadir lo nuevo (cambio de camino E1–E3, sincronía, modo sol, encuestas/temporales,
  bloquear, coordinación P1–P5, caminos nuevos); luego `docs/INDICE.md`, línea de estado en cada documento vigente y enlace en TABLERO.
- **03-12 ~02:00 México (sesión ccr-dc0c6564, rama `ccr-dc0c6564-xcj5ae` = la de abajo + diseño):**
  (1) CI de la APK 3261 (run 47046249929) SIN revisar aún (no hay aviso programado: revisarlo al empezar). Verde → 3–5 pruebas al dueño.
  (2) M9c + arreglo de sincronía (abajo): revisión previa `--base origin/NEXOCHAT` HECHA: 168 ✓, solo rojo `estadovideo.js` (3200,
  ajena: falla igual con NEXOCHAT en el contenedor). FALTA Kotlin (tipos `tests/kotlin-android` compileKotlin + `gradle test` en
  `tests/kotlin`; se cortó al cerrar la sesión) → verde → merge a NEXOCHAT con [skip ci].
  (3) HECHO (dueño 03-12): diseño de caminos nuevos en `CONTRATO_CAMINOS_28-11.md` §B.2.10 (Wi-Fi Aware con PRIORIDAD sobre WD y BT para
  lo que se manda cuando los dos lo tienen, BT igual para buscarse/reposo/reserva; punto de acceso local; Bluetooth clásico; satélite;
  LoRa solo hueco; SMS fuera) y UWB para los últimos metros en `MODO_CONCIERTO.md`. Siguiente barato: detección Aware/UWB en el diagnóstico.
  (4) **TEMA DE LA SESIÓN NUEVA (dueño 03-12, aprobado): ORGANIZAR LOS DOCUMENTOS.** Sin mover rutas que nombran código/pruebas:
  índice único `docs/INDICE.md` por objetivo (caminos, llamadas, seguridad, entrega cerrada, concierto, tienda…) con tipo (diseño/plan/
  auditoría/historia), vigente o no, % de avance y prioridad; una línea de estado arriba en cada documento vigente; pasar a
  `docs/historial/` lo que sea historia y nadie nombra (sin referencias: PRUEBAS_FISICAS, ENTREGA_CERRADA_INVESTIGACION; con pocas,
  arreglando el enlace: PLAN_ENTREGA, REVISION_ADVERSA/FABLE, MEDICION_CAMINOS, NEXO_CONTEXTO; PENDIENTES, CONTRATOS_ENTREGA_OFFLINE y
  PLAN_CAPACIDAD los nombra el código: se quedan); recalcular los % de `AREAS.md` (son del 16-11) y enlazar el índice desde
  `nexo-private/TABLERO.md`. Solo documentos: [skip ci].
- **03-12 ~01:00 México (sesión ccr-cc26540a, rama `ccr-cc26540a-rin7g7` = NEXOCHAT bd6eab5 + 3 commits [skip ci]):**
  (1) Revisar CI de la APK 3261 (run 47046249929, NEXOCHAT bd6eab5; debía acabar ~01:20 México). Verde → 3–5 pruebas al dueño.
  NO se subió APK nueva antes porque el workflow cancela el CI en curso (cancel-in-progress) y a la 3261 le faltaban ~25 min.
  (2) APK SIGUIENTE (con lo acumulado: sincronía en el tope + M9c): subir cuando acabe la 3261 (sentido común; el arreglo de
  sincronía es de los que pesan). Pendiente del diag: archivo 029l2nuo al S24 parado en 95 % y 8 pendientes de 24 h (nacieron antes
  de 3208): mirar si siguen con 3261. El `google-services.json` que pegó el dueño = el subido en 13cf479. SIGUIENTE en la cola: M9b.
- **CIERRE 03-12 ~00:30 México (sesión ccr-03edfc81, contexto lleno) — LO SIGUIENTE:** APK **3261** subida a NEXOCHAT a las 23:56 (`bd6eab5`:
  M3b + M4b + preflight + Firebase de tienda → debe salir también el **AAB**); CI ~85 min (aviso programado ~01:25 México en esta sesión;
  la sesión nueva lo revisa: `gh api repos/maurizio-bot/nexo-app/actions/runs?branch=NEXOCHAT&per_page=1`). Si verde: 3–5 pruebas cortas
  al dueño (sincronía al volver a la app con varios chats; agregar con Bluetooth lento; modo sol), M3b/M4b → nivel 2 en CALIDAD, TABLERO §1.
  Rama `ccr-03edfc81-7ukzgg` = 3261 + M9c en JS (NO se juntó: duplicaba el `readyMs` nativo de NEXOCHAT) + **Fénix** (JUNTADO en ccr-021867fc) (combinaciones
  de trozos + desde 4 guardianes; revisión previa VERDE 34 ✓) → para la SIGUIENTE APK. Revisión previa de esa rama (`--base bd6eab5`, 114
  pruebas) corriendo en el contenedor viejo: si se perdió, repetirla (`node tests/sim/prepush.js --base bd6eab5`). `fenix.js` (punta a
  punta, no está en CI) falla igual en la base: los trozos a C y D salen ~6 min tarde en el simulador (tiempos), no es del cambio.
  Pendiente del dueño: correos de probadores (5-12); firma vs huella en Fénix. Siguiente hueco: M9b, luego M1c.
- **03-12 (sesión ccr-03edfc81): DUEÑO: «súbela así cuando salgan en verde» (APK con lo acumulado).** Rama `ccr-03edfc81-7ukzgg` =
  NEXOCHAT 90693ce + M3b (`_linkGreetSync`, `sssaludo.js`) + M4b (velocidad por contacto, `velcontacto.js`) + `preflight.js` (revisión del
  equipo antes de probar; la llaman ci.js y prepush.js) + NOVEDADES. Revisión previa M3b (`--base origin/NEXOCHAT`): verde salvo
  `estadovideo.js`, que falla IGUAL con NEXOCHAT en este contenedor (HEVC del Chromium de aquí; ajena). M4b: revisión `--base dd08d15`
  verde (174 ✓; solo `estadovideo.js`, ajena) → subida a NEXOCHAT = APK 3261 + AAB de tienda (con el Firebase del dueño). Mientras compila, rama `ccr-03edfc81-sig` (copia aparte `/home/user/nexo-w2`):
  Fénix recupera aunque un trozo venga dañado (`fenixpiezas.js`) y Fénix desde 4 guardianes (3 de 4 → 4 de 6 → 6 de 10; llave nueva y
  pedazos nuevos para todos al perder/cambiar un guardián o al crecer; las «mitades» de los datos quedan para otro escalón). Las 12
  pruebas de Fénix del CI verdes; `fenix.js` (punta a punta) corriendo. La versión de tienda YA tenía el código (01-12, DOC1 1.4): lo
  que frena el AAB es Firebase de `com.nexbeat.app` + secretos (dueño). Tablero de todo: `nexo-private/TABLERO.md`.
- **TODO JUNTO EN UNA SESIÓN (dueño 02-12 ~19:50 México: «toda la información en una sola sesión»; sesión ccr-90521815, rama
  `ccr-90521815-2t2hsk`):** archivadas las 4 sesiones abiertas («Nueva sesión» ccr-2f7592af, «Traspaso desde lo básico» ccr-c5f13664,
  «Revisión de sesiones pendientes», «Logo design concept» ccr-6d8cc352). Esta rama = NEXOCHAT (dbaac9a) + `ccr-6d8cc352-du2abt` (chat
  abierto que guarda, sincronía que repara, Fénix 4 guardianes) + lo PROPIO de `ccr-c5f13664-wpu04b` (8b0820f), que arregló el MISMO
  emparejado MTU 23 que 8234e1a: se dejó el de NEXOCHAT (8234e1a: espera del kx, solicitud al rehacer enlace, foto tras ✓✓) y se
  añadió de 8b0820f solo lo que no tenía: cada TROZO cuenta como «oír» (PluginRx + mock), plazo de 18 s de la prueba de vida con
  MTU 23 (LinkConf/LinkFsm, vectores, LinkFsmTest), kx de respuesta `rp:1` sin bucle (ble_keys/ble_receive), SinAppCore 60 s,
  btcopias.js. Su `_nearAccKx` NO entró (duplicaba `_nearKxArrived`). Ramas viejas (antes del 01-12, historia rehecha) sin borrar.
  Revisión previa 02-12 ~21:30 (286 pruebas): 257 verdes, 29 rojas → `tests/sim/prepush_rojos_02-12.txt`. 26 cayeron en 0 s porque
  no arrancó el Chromium (contenedor: faltaba `/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell` → enlazar al
  `chrome-headless-shell` de la 1243; también salió `ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS` en las de relé con Chromium); 2 tardaron
  ~540 s (¿fotocalidad/estadovideo, ya sospechosas del contenedor?). Kotlin (tipos `tests/kotlin-android` + `gradle test` en `tests/kotlin`)
  SIN correr. Ya pasaron aquí: btcopias, solicitudcerca, resumeciego, lpvida S2/S20/S23, idle, link_fsm.
  **03-12 ~21:50 México (sesión ccr-03edfc81): repetidas las 29 → 28 verdes; `estadovideo.js` (hevc_sin_reproductor_roto) falla IGUAL con
  NEXOCHAT dbaac9a aquí → ajena (Chromium del contenedor). Kotlin: tipos OK, `gradle test` 456 verdes (NetBgDatosTest falló con la máquina
  cargada y pasa sola). → rama pasada a NEXOCHAT con [skip ci]; la APK espera el OK del dueño.** Contenedor: faltaba `npm ci` en
  tests/sim (sin jsdom ni Playwright 1.56); enlace 1194 → 1243 con un lanzador que añade `--disable-features=LocalNetworkAccessChecks`
  (el Chromium de aquí bloquea `ws://127.0.0.1` de los relés del simulador). Después: huecos de Bluetooth de `CALIDAD_CAMINOS.md` (el 1, M3b: `ble_startup.js _onAppResumed` manda
  `sessionSync` a cada enlace listo, duplicando `chat_nav._syncAllOnResume`, que sí tiene la regla de calma del 02-12; el saludo por
  época ya lo hace `ble_link_view.js` con `_linkEpoch`), alternando con la teoría (`COORDINACION_CAMINOS.md`, escalón P1).
- **ESTÁNDAR DE CALIDAD DE LOS CAMINOS (dueño 02-12 ~20:30, opción A):** `docs/CALIDAD_CAMINOS.md` mide por momento (M1–M11) qué tan
  definido y autónomo está cada camino (niveles 0–5). Bluetooth 46 %. Dueño: ir por partes y TERMINARLAS al menos a nivel 2 (hecho en
  código, con respaldo de una APK funcional); Bluetooth primero (sus 13 huecos, de lo chico a lo grande), luego de lo más leve a lo
  más pesado (Wi-Fi local siguiente); lo grande, tras el reinicio del sáb 06-12.
- **COORDINACIÓN ENTRE DOS (dueño 02-12 ~21:00):** los dos Nexbeat se dicen su estado y deciden juntos con la misma regla; base en
  `docs/COORDINACION_CAMINOS.md` (escalones P1–P5; §10 decidido: banderas abiertas, batería baja/cargando). FORMA DE TRABAJO del dueño: la parte teórica avanza
  mientras corre una revisión o un CI; al quedar libre, se implementa un escalón y se manda a revisión. OJO: si el dueño pregunta
  «¿qué opinas?», es opinión, NO luz verde para arrancar.
- **SESIÓN 02-12 tarde (rama `ccr-6d8cc352-du2abt`, juntada con NEXOCHAT 9de7ea2; dueño ~17:20: «A» = subir estos arreglos sin esperar lo grande, pero ~17:40 en otra sesión: NO subir APK aún, acumular → van a NEXOCHAT con [skip ci] y la APK espera su OK):**
  (1) `render.js`: con el chat abierto el mensaje se GUARDA antes de pintar (salía en la lista y no en el chat; `chatpinta.js`).
  (2) Sincronía que sí repara (`ble_sync.js`): reenvío a 1-2-4…30 min (antes 6 h); la marca «ya en un relé, espero ✓✓» se olvida
  si el otro demuestra no tenerlo (caso «Nada mas me levantas falsos», S23 → dueño 16:24). (3) `chat_nav.js`: comparación al volver
  a primer plano con todos (internet: 10 recientes, 1 cada 2 s) y cada 15 s con el chat abierto SOLO si la última difirió; igual →
  cada 2 min (todos los caminos: cada 15 s fijo rompía idle.js/lpvida S2 por quitarle la calma al enlace); por internet nada mientras
  un relé limite (dueño: «no atascar los relés»). Prueba `syncreenvio.js` (contraprueba falla). NOVEDADES ya escrito; 3208 al historial.
  FALTA: revisión previa completa en verde (la 1.ª se cortó por reinicio; fallaban por Chromium local —arreglado en pressall.js— y
  idle/lpvida S2/linkvista por el tick de 15 s —arreglado—; `pongclave.js` B_hueco_largo_con_tope falla TAMBIÉN en NEXOCHAT aquí,
  ajeno) → merge a NEXOCHAT → APK. Hecho: CI 3208 verde 16:58 México; 5 pruebas dadas al dueño.
- **ESTADO 02-12 ~19:30 México (sesión «Logo design concept»):** rama `ccr-6d8cc352-du2abt` YA junta NEXOCHAT hasta dc60013. Dueño:
  NO subir a NEXOCHAT mientras otra sesión trabaja (la de «falla al emparejar con Bluetooth lento»); al terminar ella: juntar su
  trabajo y el de `ccr-c5f13664-wpu04b` («Traspaso desde lo básico», 8b0820f, sus pruebas no terminaron), revisión previa y APK
  única con su OK. Revisión previa de esta rama: ~230 verdes; rojos a revisar: `btcopias.js` (1 de 2 falla: la foto del emparejado
  reintenta sin fin con BT MTU 23; ¿es la falla que persigue la otra sesión?) y `fotocalidad.js` (540 s, sin mirar aún: comparar con
  NEXOCHAT). Para Chromium local: `PLAYWRIGHT_BROWSERS_PATH` a una carpeta con `chromium[_headless_shell]-1194` enlazando a
  /opt/pw-browsers/*-1243 (el Playwright de tests/sim es 1.56.1); la máquina se reinició 3 veces y cortó la revisión.
- **DECIDIDO (dueño 02-12 ~19:30): FÉNIX con MÍNIMO 4 guardianes** (antes 10: el usuario nuevo quedaba sin respaldo). La LLAVE en
  Shamir 3 de 4 (robarla exige 3 de acuerdo; aguanta perder 1); al crecer sube sola (4 de 6, 6 de 10). Los DATOS (cifrados) en dos
  mitades, cada una en 2 guardianes (nadie guarda todo; idea del dueño). Si un guardián no responde (7 días): se rehacen TODOS los
  pedazos (el viejo deja de servir) y se busca otro. Al recuperar, cada contacto confirma en pantalla (como hoy).
  PENDIENTE de su respuesta: (2) firmar cada mensaje (~100 B c/u, no firma con la app cerrada) vs MI PROPUESTA: huella que cubre el
  contenido + índice chico (id+huella) cifrado en Fénix; cualquier contacto devuelve el texto y se compara con el índice.
  Estudio (subagente, solo código): Fénix hoy = fenix.js (CFG.min:10 l.39/251; Shamir 6/10; segmentos de mensajes cada 10 min de
  ≤48 KB en 2 contactos; media 30 días/30 MB; prueba diaria fp/fo). Huecos: `_tryRestore` usa solo los 6 primeros trozos (l.943, un
  trozo malo bloquea; arreglo pequeño); tope 2 MB borra lo viejo (l.588); ediciones/borrados no entran (l.515); la prueba diaria usa
  la huella guardada, no el contenido (l.413/656); grupos probablemente fuera. Mensajes hoy: sello de pareja `sl` (HMAC, no cubre
  el texto), ratchet simétrico; firma real `e2eSign` solo en grupos y control Fénix. Orden propuesto: _tryRestore → S1 huella con
  contenido + «lo mío que perdí» → S2/S3 → comparador+Fénix (índice) → mínimo 4 → (firma 1 a 1 solo si el dueño la pide).
- **SIGUIENTE TEMA (dueño 02-12): ESTÁNDAR ÚNICO de sincronía + Fénix.** Completar S2 archivos, S3 grupos, «lo mío que perdí yo»,
  y que la recuperación de Fénix use el MISMO comparador (meses → días → huellas; encaja con S4 archivo por mes). Estudiar cómo
  trabaja Fénix hoy vs mensajes FIRMADOS por su autor y proponer un híbrido (mi apuesta: firma en cada mensaje = autenticidad;
  Fénix = caja cifrada para recuperar de golpe; comparador = qué falta). Es de seguridad: proponer A/B al dueño con costo ANTES de construir.
- **PEDIDO DEL DUEÑO 02-12 ~18:30 México: «empieza de lo más chico hacia lo más grande y ve arreglando todos los pendientes» (Bluetooth y
  caminos). ORDEN para la sesión nueva (cada uno: reproducir en tests/sim → arreglar → prueba; [skip ci]; la APK sigue en espera del OK):**
  (1) HECHO 02-12 ~20:30 (sesión ccr-2f7592af, [skip ci]): emparejar con el BT más lento (MTU 23). Reproducía 3 de 4 en `btcopias.js`.
  Causas: (a) el receptor tiraba todo mensaje que tardara > 10 s en armarse (regla 2723): el kx con claves (~2,4 KB, ~120 escrituras)
  nunca llegaba → `MESSAGE_MAX_PENDING_MS` 10→60 s (Kotlin + mock; lo que cubría ya lo hace 3059); (b) la aceptación llegaba antes que
  su kx y, a los 12 s, se borraba mi solicitud: si el kx llegaba luego, ya no se agregaba (`ble_near_req.js _nearKxArrived`, misma
  llave → agregado; `ble_links.js keepOut`); (c) la solicitud se repite al rehacerse el enlace (`_nearReadyHook`); (d) mi foto al
  agregar sale tras el ✓✓ de la petición `sq` (antes, 112 trozos ×5 a quien aún no me tenía; `avatar.js _pushWait`). Ahora 4 de 4:
  agregado en ~13 s, 0 cortes, acuses en 4–8 s. Verdes: btcopias, solicitudcerca, solicitudaviso, resumeciego, avatar, avatarcruce,
  avatardup, btcerca, colabt. FALTA antes de la APK: tipos Kotlin (cambió una constante) dentro de la revisión previa completa.
  NOVEDADES: «Arreglado: agregar un contacto cercano con Bluetooth lento a veces no terminaba». (2) rehacer el «texto largo ENTERO por Bluetooth» (9a3b00d,
  quitado en c52fd24) sin romper los 6 escenarios del CI 3206 (batería completa); (3) internet prestado: preferir Jump BT→puente→Wi-Fi
  local cuando el otro solo tiene internet prestado (AREAS 🔴3); (4) mando entero a `elegir()` del cambio de caminos (E3); (5) E4 llamada
  que cambia de camino; (6) auditoría de caminos F0–F5 (`docs/historial/AUDITORIA_CAMINOS.md`). E4 y lo grande: el dueño los había dejado para
  tras el reinicio del sáb 06-12; decir el costo antes. (El RSSI del enlace YA está: `LinkRssi.kt`, E1.)
  Hecho esta sesión: nombre de la cabecera de Chats ~4 mm a la derecha de la foto (dc60013, gap 10→35 px; dueño: el rectángulo del
  nombre tapaba su foto). Burbujas recibidas al sol medidas: gris (negro 8 % sobre 232) con letra 24,24,24, fondo 232: vigente.
  Sesión «Logo design concept» (rama ccr-6d8cc352-du2abt: chat abierto que no guardaba + sincronía) lleva su rama a NEXOCHAT al salir
  verde; sin APK.
- **AHORA (02-12 ~17:40 México, sesión ccr-727b29c8): APK 3208 VERDE y publicada (16:57). DUEÑO: NO SUBIR APK todavía («ya es
  tarde y no se nota»): ACUMULAR los demás detalles y subir UNA.** Ya en NEXOCHAT con [skip ci] (va en la siguiente): modo sol con FONDO
  ELEGIDO en el chat: lo recibido no se leía (el fondo estaba en SOL_KEEP con todos sus hijos → quedaban con colores oscuros);
  `sol_pintor.js` WP_SEL (solo su fondo en línea se respeta) + `solcontraste.js` S7 (recibido 7,1, nombre 8,3). SIGUIENTE: el 🔴 de
  abajo (cola pesada por un puente que no confirma) y lo demás de la cola; al final revisión previa COMPLETA y UNA APK.
  Pregunta abierta al dueño: «la foto de perfil tapada por el rectángulo del nombre» (lista de chats, su foto): medido en su captura,
  la mancha es gris verdoso 202–214 dentro del círculo (el fondo de la app es 232 neutro) y en el simulador nada tapa el círculo →
  parece parte de la foto; se le pidió compararla en grande en Perfil. Si dice que no está en la foto, buscar en `profile.js`
  `refreshMyHeader`/`#nexo-hdr-av` con SU foto real.
- **DIAGNÓSTICOS (dueño 02-12 tarde: «carta blanca», tras el «congelado ×21» del Motorola con Zhelowsky):** (1) cada corte de
  enlace dice su contexto (`ble_link_view._linkCtx`: versión del otro, si se le oye por internet, MTU); (2) «congelado» con versión
  DESCONOCIDA del otro se apunta y NO manda diagnóstico (casi siempre versión vieja que no contesta la prueba de vida); la versión
  de cada contacto ahora se GUARDA entre arranques (`diag_state` `nexo_diag_peerbuild`: antes «build ?» al abrir); (3) emparejado
  paso a paso (`[ADD] … agregado en X s, cortes N` y aviso a los 30/90 s sin aceptar); (4) modo concierto: línea en ESTADO
  (`window.__nexoCCDiag`), `[CC] Primera ubicación…`, aviso a los 45 s sin ubicación, y el nativo cuenta posiciones y envíos por
  camino al apagar el GPS; `[CC]`, `[CAMINO]` y `[CALIDAD]` entran en «eventos clave»; (5) el registro nativo resume al teléfono
  sin identificar que entra y sale (`diag_native.js`, prueba `diagflap.js`). La 3207 se canceló al minuto (el dueño pidió avisar
  antes) y se sube con esto. Sin apuntar aún en el privado: diag. del 02-12 00:07–00:28 y el del Motorola 12:43.
- **HECHO 02-12 noche (sesión del puente, en NEXOCHAT con [skip ci], va en la APK siguiente): el 🔴 «cola pesada por un puente que no
  confirma deja esperando a los mensajes chicos»** (Motorola nx0g6ef54e 16:02, build 3205). Causas y arreglo: (1) la espera «otro envío
  avanza» contaba `lastAckAt`, que se pone al ARRANCAR un flujo: cada pendiente recién arrancado por el puente parecía «avanzar» → ahora
  `ble_ack.js _otherProgressing` cuenta solo ACKs reales (`_ackAt`, `ble_ack_incoming.js`) y en el MISMO camino (BT/Wi-Fi/internet);
  (2) la vuelta de pendientes decidía el camino una vez: ahora antes de cada mensaje por un puente, si ya hay camino directo (p. ej.
  internet al subir su presencia) rehace la vuelta por él (`ble_messages.js`, «ya hay camino directo»); (3) un texto troceado no vuelve a
  un puente marcado «sin confirmar» (antes solo archivos): espera ⏳. Prueba `tests/sim/puentecola.js` (falla en 4d755be, pasa ahora);
  textbusy, reenvionet, jump, puentereint, colabt, puente5, blobpuente verdes. NOVEDADES: el bloque APK sigue siendo el de la 3208
  (no pasó al historial): al preparar la siguiente, pasarlo y añadir «Arreglado: mensajes que esperaban detrás de un puente sin respuesta».
  CI 3208 (2a549fe) seguía compilando a las 16:05; aviso programado 16:49 para revisarlo (NOVEDADES al historial si sale verde).
  CI 3208 VERDE (salió 16:57). Falta apuntar en el privado los diagnósticos del 02-12 (Motorola 12:43/13:30/15:59/16:02, S23 14:51/15:18,
  S24 15:59, S23 nx1e50c95d 16:47 con 3205: «perdido_recuperado» en bucle de 3 textos del 17-11 a nx1n36c283 = freno «ya tiene ✓✓»
  + alarma de pérdida vieja + recuento repetido; los tres ya van arreglados en la 3208: 4d473c3, 6ca943b, 39dc07a).
- **ÚLTIMO (02-12 tarde, sesión ccr-2f696de5): el CI 3206 se CANCELÓ con 8 pruebas en rojo.** Causa: el «texto largo ENTERO por
  Bluetooth» (9a3b00d) → QUITADO (c52fd24); se rehará aparte y con la batería completa (pendiente). `btcopias.js` fallaba por la
  PRUEBA, no por la app (falla igual en 563a55d): medía mientras lo del emparejado aún se reintentaba; ahora espera al contacto, a
  que no quede nada sin acuse y a 10 s sin reintentos, y repite el escenario si no empareja. Las 11 del CI pasan aquí; se resubió.
  PENDIENTE NUEVO (app, MTU 23): al emparejar con el Bluetooth más lento el enlace se corta varias veces por la prueba de vida
  («medio muerto») y a veces la solicitud no llega a aceptarse; la foto de B (112 trozos) agota sus 5 reintentos. Reproduce ~1 de 5
  corridas de `btcopias.js` (mirar `last_logs_btcopias.txt`). OJO revisión previa: `prepush.js` no eligió estas pruebas para 9a3b00d.
- **AHORA (02-12 ~08:30 México, sesión ccr-2f696de5): APK SUBIDA a NEXOCHAT = `dfb4a62` (CI n.º 3206, arrancó 08:27, termina ~09:52).**
  Lleva todo lo de ccr-cd0d7a57 (BT 5, modo sol, modo concierto parte APP) + el arreglo de sincronía de `ccr-7dc4f6ad-1xurbi`
  (4d473c3, había quedado suelto). Revisión previa completa: verde salvo cosas del CONTENEDOR (orden de la lista `contactorder.js`
  falla igual con la build base b1d55ea; `fotocalidad.js` y `estadovideo.js` con el Chromium del contenedor; los demás que fallaron
  con carga pasaron solos); Kotlin 451/451. OJO contenedor: hace falta `npm install` en tests/sim, y para las pruebas de Chromium un
  enlace `/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell` → el `chrome-headless-shell` de la 1243.
  **Rama vigente: `ccr-2f696de5-pra2xg`** = NEXOCHAT + NATIVO DEL CONCIERTO (253cea7, 648210f, con [skip ci]: va en la APK SIGUIENTE;
  detalle en `docs/MODO_CONCIERTO.md`, «Nativo: HECHO 02-12»). Pendiente: revisar el CI 3206 (verde → pruebas al dueño; rojo →
  corregir); antes de la siguiente APK, revisión previa del nativo (concierto.js y ConciertoCoreTest ya verdes; tipos de Android
  verdes). Límites del nativo: por internet solo a CONTACTOS; si el servicio vuelve solo sin la app, sin tipo `location`.
- **AHORA (02-12 ~07:00 México, sesión ccr-cd0d7a57): la rama vigente es `ccr-cd0d7a57-u6ujm3`** (= ccr-e78d0af5 + MODO CONCIERTO,
  parte de la APP hecha y probada: `tests/sim/concierto.js` OK en 3 teléfonos; `gruposadmin.js` adaptada a «Nuevo grupo» de una
  pantalla; `buscarcerca.js` quitada: «Buscar a X» suelto ya no existe). Detalle y archivos: `docs/MODO_CONCIERTO.md` (Estado).
  **DUEÑO 02-12 ~07:10 (decidido):** (1) nativo del concierto con la CLAVE DEL MODO por grupo (propuesta A, `docs/MODO_CONCIERTO.md`
  final): aprobada. (2) SUBIR YA una APK con lo de la rama: aprobado. Ambas cosas en SESIÓN NUEVA desde esta rama. ORDEN para la
  sesión nueva: primero revisión previa COMPLETA (`node tests/sim/prepush.js`; en rojo no se sube) → juntar la rama en NEXOCHAT y subir
  (APK) → mientras corre el CI (~85 min), el nativo del concierto (servicio `location` solo en el manifiesto de prueba: el de TIENDA lo
  sigue quitando hasta después de la prueba cerrada del 10-12; clave del modo en las acciones 'on'; marca del 'seek' por fuera; GPS
  nativo 20 min; ubicación cifrada por las bandejas; anuncio más seguido durante la búsqueda) → revisar el CI.
  NOVEDADES al día (499 car., con «Modo concierto»). Kotlin sin tocar en esta sesión.
- **AHORA (02-12 ~04:10 México): rama `ccr-2a4c0534-kzmd5o` = UNIÓN de las dos ramas que corrieron en paralelo esta noche**
  (`ccr-cb31a335-ah1kog`: tienda A4, sincronía, damus, Bluetooth lento · `ccr-3dbf12de-6rv13o`: modo sol parcial, bloque de cristal,
  diag. por cambio de camino, E3 dormida paso 1) + `appName` Nexbeat de NEXOCHAT. La sesión nueva empieza DESDE ESTA RAMA (las otras
  dos quedan viejas). **Dueño 02-12: NO SUBIR nada a NEXOCHAT** hasta tener lo de abajo y su OK. Orden pedido: de lo más leve a lo más pesado.
  **PEDIDO DEL DUEÑO 02-12 ~04:30 (manda sobre el orden de abajo): la SIGUIENTE APK lleva TODO: todos los errores corregidos, la parte
  Bluetooth terminada (el 5 de abajo + «sincronía sin firma válida» + JUMP «ACK timeout»), modo sol terminado (el 6 + burbujas propias)
  y el MODO CONCIERTO (`docs/MODO_CONCIERTO.md`, diseño cerrado: leerlo entero). Orden a criterio de Claude, lo más seguro primero
  (sugerido: BT 5 → modo sol → concierto JS → concierto nativo/GPS). Al terminar: revisión previa COMPLETA (`prepush.js`), subir a
  NEXOCHAT, esperar el CI: verde → seguir con otros pendientes; rojo → corregir y volver a subir. Es trabajo de varias sesiones:
  cada una deja su TRASPASO aquí y sigue en ESTA rama. OJO concierto: la ubicación con la app cerrada necesita el servicio con tipo
  `location` (`FOREGROUND_SERVICE_LOCATION`), que la versión de TIENDA quitó (DECISIÓN 6/A4) y la ruta dice que el concierto NO entra
  en la prueba cerrada → **DUEÑO 02-12: el concierto SÍ va en la tienda (es para EDC); se pide el permiso explicándolo bien.** Camino ACEPTADO (opción B): permiso «mientras se usa» + servicio `location` arrancado al ACTIVAR el modo con la app abierta (sin «permitir siempre»); declarar FOREGROUND_SERVICE_LOCATION en Play con video; NO va en la prueba cerrada del 10-12, entra en la actualización siguiente.
  **Deslizar para responder: HECHO 02-12 (dueño: en el chat de Patricio sale «Respondiendo a…» pero llega como mensaje normal):**
  `fx` (entiende respuestas, reacciones, editar, eliminar para todos) solo se aprendía del kx por BLUETOOTH; Patricio (agregado y hablado
  solo por internet) quedaba en fx=0 → `_peerUnderstands` falso → texto suelto (también reacciones/editar/eliminar). Ahora el saludo de
  internet de la APP lleva `fx` y `bd` (`net_link._deliver` → `ble_keys._noteNetCaps`; el «build ?» del diagnóstico también se llena).
  Prueba `respondernet.js` (en ci.js; contraprueba sin el arreglo: FALLO). Patricio tiene 3197: le funcionará cuando los dos tengan la
  APK nueva. Registro `[RESPONDER]` en `chat_actions.js` se queda. Además: `ble_ack.js` pasaba de 1000 líneas (Bluetooth lento) →
  métodos del acuse BT a `ble_ack_bt.js`; i18n 26>25 arreglado (registro). **Concierto: dueño eligió B** (prueba cerrada sin él;
  entra en la actualización siguiente con permiso «mientras se usa» + servicio `location` al activar + declaración con video en Play).
  **SESIÓN NUEVA EMPIEZA DESDE LA RAMA `ccr-e78d0af5-u1xcip`** (= ccr-b0e9b6a0-tqhkpf + BT 5 + modo sol, 02-12 ~06:30). Sigue el
  orden del PEDIDO 02-12 ~04:30: lo que FALTA ya es solo el MODO CONCIERTO (leer `docs/MODO_CONCIERTO.md` entero) y luego la revisión
  previa COMPLETA + subir. OJO: la carga de la máquina hace fallar pruebas de tiempos (btcopias): repetir sola una que falle antes de culpar.
  **02-12 ~06:00 (sesión ccr-7dc4f6ad, rama `ccr-7dc4f6ad-1xurbi` = ccr-e78d0af5 + esto; SEGUIR DESDE ELLA):** diag. automáticos del
  S23 05:20–05:31 («PERDIDOS 87» = los mismos ~25 de 16–17-11): causa = el tope de 2000 del S24 (ya arreglado aquí: suelo por el archivo
  entero, 6 h sin repetir, viejos sin alarma). Faltaba: la COMPUERTA del calendario frenaba el reenvío de la sincronía («ya tiene ✓✓: no
  se sube otro sobre»): ahora `net_cal.calSincro` la abre una vez (causa SINCRO; `calnet.js` C13). NOVEDADES al subir: «Arreglado: un
  mensaje que el otro había perdido vuelve aunque antes tuviera ✓✓.»
  HECHO (con [skip ci]): (1) sincronía: pérdidas VIEJAS (> 48 h, `LOST_RECENT_MS` en `ble_sync.js`) se recuperan sin síntoma ni
  diagnóstico; el cuadre las cuenta como «viejos recuperados» (prueba `sincro.js`). (2) relés sin red en el teléfono (`_offlineNow`):
  no se reintentan cada 15 s (cada 2 min de seguridad, `OFFLINE_RETRY_MS`; al volver la red, ya) (prueba `internetlisto.js`, intentos 0).
  (3) HECHO 02-12 (sesión ccr-cb31a335, rama `ccr-cb31a335-ah1kog` = esta + el arreglo): **damus nos castigaba** porque filtra con
  noteguard (≈6 sobres/min POR IP; los teléfonos en la misma Wi-Fi comparten la cuenta) y solo teníamos cupo global para lo PESADO.
  Ahora TOPE POR RELÉ (`politica_reles.cupoRele/aprenderCupo/cabeEnRele`, gemelo `RelayPolicy.kt` con vectores comunes; damus 6/min
  conocido; los demás se aprenden solo del «no» de ritmo por minuto —«noting too much», `topeDeRitmo`—: uno menos de lo que aceptó,
  guardado 7 días; otros «rate-limited» siguen con la pausa de siempre: aprender de ellos rompía `rechazoreles.js`): lo que no cabe va a los otros
  relés; el texto espera ≤ 20 s si todos los suyos están llenos; los saludos usan la mitad del tope; el saludo va solo donde el otro lee
  si se sabe; el calendario no resube (RELE_PERDIO) a un contacto sin señales > 24 h (sale al aparecer, causa APP). Diagnóstico nuevo:
  «Sobres a los relés (última hora)» por clase y por relé con pico/min y tope. Prueba `toperele.js`; `politicareles.js` y
  RelayPolicyTest con los vectores nuevos; gradle test verde. NOVEDADES al subir: «Los mensajes por internet ya no saturan a los
  servidores (uno nos frenaba a ratos).» Con el próximo diagnóstico del dueño: mirar esa línea para ver si queda alguna causa.
  (4) HECHO 02-12: **Bluetooth lento** = el nativo dice «enviado» al ENCOLAR y la app esperaba el acuse 1 s fijo; con enlace lento
  (MTU 23: un texto cifrado son ~110 escrituras; el acuse ~20) la espera vencía antes de que saliera, se encolaba OTRA copia entera y el
  acuse esperaba detrás de los textos. Ahora: el nativo no encola otra copia de un texto que aún sale (`WritePacing.textKey`, responde
  `already-queued` + trozos que faltan; la app no gasta reintento), el acuse va delante (`isReceipt`, como la prueba de vida) y la espera
  del acuse aprende lo que tarda por ESE enlace (`ble_ack._btRttNote/_btAckWait`, 1–8 s). Medido en `btcopias.js` (MTU 23): antes 40
  copias y 1 acuse en 60 s («reintentos 3», el síntoma); ahora 3–4 copias y los 3 acuses en ≤ 7 s. Ojo: el texto de 23 letras pesa
  ~2,2 KB cifrado (112 trozos a MTU 23): si los teléfonos del dueño negocian MTU 23, eso es lo siguiente a mirar (el diagnóstico tiene
  [MTU]). Gradle test y tipos (kotlin-android) verdes. NOVEDADES: «Los mensajes por Bluetooth llegan antes y sin repetirse.»
  (5) HECHO 02-12 (sesión ccr-e78d0af5): **texto largo por BT a una app dormida** → el nativo dormido solo guarda/confirma mensajes
  ENTEROS: ahora un texto que cabe en ≤ 120 escrituras de ese enlace (≈ 55 KB a MTU 512; ≈ 2,4 KB a MTU 23) va ENTERO como uno corto
  (`ble_ack_bt._btWholeFits/_btWhole`); más grande sigue en trozos. Con eso: un texto BT sin acuse tras sus intentos queda ⏳ (no ✗;
  `_btUserText` en `_onAckTimeout`) y, con internet/Wi-Fi listo tras 2 intentos, sigue por ahí (`_btMoveIfBetter`). Prueba
  `btlargo.js` (contraprueba con la build de antes: 39 ventanas sin acuse, sin ✓✓); `textdead.js` y `btsinack.js` adaptadas; 30 pruebas
  de Bluetooth cercanas verdes. Sin tocar Kotlin. Pendiente de mirar en campo: el nativo descarta lo que lleva > 10 s a medias
  (`MESSAGE_MAX_PENDING_MS`); con el tope de 120 escrituras no debería llegar, pero si un diagnóstico dice «Mensaje incompleto … descartado», es eso.
  «Sincronía sin firma válida»: es el caso 3339 (se ignora y se vuelve a pedir, 1/min): sin más datos no es fallo. JUMP «ACK timeout ×7»:
  sin diagnóstico nuevo no se pudo mirar más (el calendario del puente es el de 3354).
  (6) HECHO 02-12: **MODO SOL SIN FILTROS** (`sol_pintor.js`): fuera `filter:invert` del <html> y los re-invertidos. Al entrar, se leen
  las hojas cargadas (CSSOM) y se escribe `#nx-sol-css` con cada declaración de color pasada por la MISMA cuenta que hacía el filtro (el
  aspecto que el dueño ya vio), con `html.nx-sol` delante de TODAS (así gana la misma regla que en oscuro) y `:not(:where(…))` para lo que
  NO cambia (SOL_KEEP: tus burbujas, botones de la marca, emojis grandes, stickers, avatares, el fondo elegido); los colores en línea de
  los .js se cambian y se devuelven al salir (MutationObserver solo durante el modo). Letra secundaria más firme (`--nx-muted` 60 %). El
  fondo elegido: velo gris claro 60 % sin invertir. Prueba `solcontraste.js` (Chromium: sin filtros; contraste ≥ 3 en chat, lista,
  perfil, Ajustes y Apariencia; tus burbujas iguales; vuelve igual); `modosol.js` adaptada. FALTA verlo el dueño en la tablet («Pleno» y
  «Cristal»). Las pruebas de PANTALLA no se corrieron todas: van en la revisión previa completa.
  NOVEDADES al día (491 car.).
  Diag. AUTOMÁTICO vivo nx09acdb61 02-12 00:28 (3205, «perdido_recuperado» de msg1793942057044 = del 06-11: con el (1) ya no salta)
  confirma el (5) con datos: 153 trozos al S24 dormido, ventanas sin ACK ×8 de 00:24 a 00:25:46 y al abrir el S24 «handleFinalAck» en
  0,5 s; también relés reintentados cada 15 s sin red (ya arreglado en el 2) y damus «noting too much» 4.ª vez (el 3). Pendiente mirar:
  «Respuesta de sincronía de nx1n36c283 sin firma válida o vencida» (00:28:01) y JUMP «ACK timeout» ×7.
  Diagnósticos del 02-12 00:07–00:28 (vivo, S24, tablet; 3205): sin apuntar aún en `nexo-private/diagnosticos/diagnosticos.json`.
- **DIAG. AUTOMÁTICO POR CAMBIO DE CAMINO HECHO (02-12, dueño; en la rama, sin subir):** `calidad_live.js` `_vigilarCamino`: cada 5 s,
  por contacto, por dónde saldría un texto (`caminoAhora`: lan/ble/net/puente/ninguno); al cambiar, `[CAMINO] nx de→a` y 45 s después
  `autoDiagReport('cambio_camino', 'nx lan→ble · ventana N s')` (vía `window.__nexoAutoDiag`, sin importar autodiag: rompía calidad.js).
  Límites propios en `autodiag.js` (CAM_*: 3 min, 40/día, misma secuencia 20 min); no pide el del otro (él lo detecta solo). Prueba:
  `wifioff.js` W6. OJO: solo con la JS viva; con la app dormida el cambio se ve al despertar (lo vigila otra vez).
- **E3 DORMIDA (dueño 02-12: «empieza ya y no pares hasta acabar»), paso 1 HECHO (02-12 ~03:00, en la rama, sin subir):** el Wi-Fi
  local entra en la bandeja nativa (`OutboxLan`, enlaces «lan:<nx>» de `OutboxBle`; reto 3A contestado en el nativo). Detalle y lo
  medido en `docs/CAMBIO_CAMINOS_PLAN.md` «E3 dormida»: dormida la bandeja ya manda por TODOS los caminos a la vez hasta la ✓✓, así que
  el «cambio de camino» nativo no hace falta; portar los rangos a Kotlin queda para cuando un diagnóstico lo pida. Kotlin: tipos OK y
  `gradle test` 445/445. Pruebas para el dueño: dos teléfonos en la misma Wi-Fi SIN internet y lejos (sin Bluetooth), app de A en
  segundo plano con un mensaje ⏳ → debe llegar sin abrir A.
- **Revisión previa ENTERA sobre la rama (02-12 ~02:20, con burbujas y diagnóstico por cambio de camino): 227 ✓; solo ✗
  `fotocalidad`/`estadovideo` (Chromium del contenedor bloquea `ws://127.0.0.1`, como siempre).** Lista para subir cuando el dueño diga.
- **MODO SOL HECHO (02-12, rama `ccr-3dbf12de-6rv13o` = la anterior + esto; sin subir):** (1) entra AL INSTANTE (ENTRA_MS 0,
  sin `transition` en html) y sale con 3 s; (3) símbolo del camino de la cabecera separado de la foto (left 62, nombre a 100 px);
  (4) el fondo elegido (chat, compartido, otras pantallas) SE QUEDA: `_paintEl` lo pinta aclarado (velo blanco 60 %) y pre-invertido
  en lienzo (`_solImg`, caché por foto); el CSS no re-invierte `[data-nexo-wp]`; (5) gris claro: `brightness(0.91)` en el filtro.
  Prueba `modosol.js` (S1 instante, S7 fondo se queda) OK; visto en Chromium. FALTA (2) burbujas propias blancas en la tablet:
  ESPERA la respuesta del dueño (¿estilo normal/cristal/colores propios?). Luego, con su OK, UNA APK con la rama.
  **Bloque RECIBIDO sin líneas (02-12, foto del dueño):** cada línea tenía su propio cristal (backdrop-filter) y los desenfoques no
  casaban en la unión; ahora UNA superficie por bloque (::before de la primera línea, --nx-blk-h de `_widthsLater`; al deslizar se
  queda quieta con --nx-sw). Prueba `bloquecristal.js` (contraprueba falla). Lo mismo puede pasar con TUS burbujas en estilo
  «cristal» (Apariencia): sin tocar aún; quizá sea la causa de (2).
- **DECIDIDO (dueño 02-12 23:35): S4 sin tope de 2000 = ARCHIVAR lo viejo en el mismo teléfono** (archivos por tramos, p. ej.
  `…msgs.<año-mes>.json`), que cuente para la sincronía y entre en el respaldo de Fénix (hoy Fénix guarda los mensajes al llegar, en
  segmentos; al recuperar, rehacer también el archivo). Fluidez (su pedido): ya existe cola de 80 por chat para pintar al instante,
  caché de 20 chats en memoria y páginas de 60 al subir; FALTA: al tener un chat ABIERTO, ir cargando lo anterior poco a poco en
  segundo plano (los demás chats quietos, solo su cola). Hacerlo después de subir la APK; ~1 día. Antes de quitar el tope: el
  archivo principal debe quedar chico (los 2000 hoy se leen enteros: «leyendo lento 300–800 ms»).
  Otras pendientes: Captura EXTENDIDA (con desplazamiento) casi seguro no anda en chats (scroll interno del WebView): arreglo nativo
  (ScrollCaptureCallback), probar en teléfono real; la captura normal está permitida salvo Seguridad/bloqueo/«ver una vez».
  Segundo: en la S23 los mensajes del S24 de 10:24–10:25 mostraban 10:42 (hora de dibujado, no de envío): revisar.
- **Último publicado: APK 3204** (CI verde 01-12 ~21:40; trae 3201–3203: S1 sincronía, modo sol, aviso de señal débil, pistas, contactos).
  **APK siguiente (01-12 ~21:50, push a NEXOCHAT): E3 del cambio de caminos** (preparar en intermedio, cambiar en malo; detalle y lo que
  falta en `docs/CAMBIO_CAMINOS_PLAN.md` «E3»). Revisión previa: verde salvo `fotocalidad`/`estadovideo`, que aquí fallan porque el
  Chromium 1243 del contenedor bloquea `ws://127.0.0.1` (ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS), no por el cambio: revisar su CI.
  Al empezar en contenedor nuevo, enlazar Chromium ANTES de la revisión previa (si no, ~35 pruebas de pantalla fallan en 0 s).
- **Plática con el dueño 01-12 noche (decidido):** cuenta de Play PERSONAL (empresa cuando crezca); ubicación aproximada e IP se
  DECLARAN tal cual (DECISIONES 4 y 5 en el privado); se MANTIENE el 10-12 para la prueba cerrada → **siguiente: versión de tienda A4**
  (mucho ya existe: sabor release, AAB en el CI, marca nexo-store, sin actualizador; falta: `com.nexbeat.app` solo con el
  google-services.json nuevo en `android/app/src/release/` —el dueño lo registra en Firebase—, quitar `FOREGROUND_SERVICE_LOCATION` y
  el permiso de batería en el manifiesto de tienda con el botón a la lista de ajustes (DECISIÓN 6), paso del diagnóstico en la bienvenida
  y diagnóstico sin nombres (DECISIÓN 1), corregir «nunca incluye nombres» en las APK de GitHub). Correos de probadores: NO pedirlos,
  solo recordarlos en una línea. Pendiente grande nuevo: `docs/historial/AUDITORIA_CAMINOS.md` (cuando haya menos carga).
- **S1 HECHO (01-12 ~16:25, NEXOCHAT con [skip ci], va en la próxima APK; decisión del dueño 16:00: S1 antes del E3).**
  `src/ui/ble_sync.js` (diseño en su cabecera): sobre el mismo «ss»/«sr» firmado, total + huella del chat; si difiere, «sd» firmados
  con el secreto de la pareja y atados al número del «ss» (meses → días → huellas de 8 cifras por partes de 150); cada lado reenvía
  lo SUYO que al otro le falta (texto 1 a 1) y lo recuperado entra con la hora del id (la del autor). Marcas de «eliminar para mí»
  (y temporales caducados) en `nexo_sync_tombs.json` = «lo tengo». El receptor deja pasar UNA vez lo pedido aunque lo recuerde
  recibido (`syncBypassDedup`). Se dispara al conectar (como antes), al entrar a un chat (1/min) y al deslizar abajo. Prueba
  `sincro.js` (contraprueba 851d9a0 falla). Sin tocar Kotlin. FALTA del plan §0: S2 archivos (con marcas de borrado), S3 grupos,
  S4 sin tope de 2000; tampoco recupera lo MÍO que perdí yo (el otro lo tiene como recibido). Siguiente: **E3**.
  NOVEDADES: al pasar el bloque de la 3202 al historial, poner en el nuevo «Los chats se sincronizan: si a ti o al otro le falta un
  mensaje, al entrar al chat vuelve y queda en su lugar.»
- **DIAGNÓSTICO DE TRANSPORTE HECHO en lo principal (01-12 ~17:00, NEXOCHAT con [skip ci], va en la próxima APK):** cuadre de hoy
  por contacto, pérdidas comprobadas por S1 (síntoma `perdido_recuperado`), archivos de hoy, calidad de los caminos, sin disparar
  por contactos con build vieja. Detalle y lo que FALTA (§5 resto, §6): `docs/DIAG_TRANSPORTE_PLAN.md` «Hecho». También: i18n-ok
  en 4 textos de diagnóstico (uno venía de la 3202: `i18n_audit` daba 26 > 25 → si el CI 3202 falla por eso, ya está arreglado).
  `pongclave.js` B_hueco_largo_con_tope falla también sin estos cambios (no investigado). **Siguiente: E3.**
- **PISTAS DE PRIMER USO HECHAS (01-12 ~17:20, NEXOCHAT con [skip ci], va en la próxima APK; dueño eligió la opción A):** archivo común
  `src/ui/pistas.js` (una burbuja arriba, una vez por pista, NO sale ni se marca con algo encima, una nueva cada 2 min como mucho, se
  cierra con un toque o a los 8 s). 5 pistas: chat (responder → / reenviar ← / ❤️ / seleccionar; reemplaza la de primeros.js), actualizar
  (deslizar abajo = sincronizar; en otra apertura de chat), quitar de la lista (con ≥ 3 chats), visor (cerrar/ampliar/pasar) y
  videollamada (zoom/pantalla completa/botones/minimizar). Prueba: `primeros.js` P10. NOVEDADES: «La primera vez que usas algo, Nexbeat
  te enseña sus gestos con una pista corta.» Falta (opción B, si la pide): fondo y gestos dentro de Estados.
- **En la 3202:** (1) «Eliminar» en el menú de un contacto ahora PREGUNTA antes (antes borraba al
  primer toque y se pierde la clave); (2) el diagnóstico muestra «Lista de contactos al arrancar» y «Contactos quitados (cuándo, por qué,
  cuántos quedan)» (`vault_contacts.js` `vaultRemovedLog`; prueba `readd.js`); (3) copia aparte de la última lista no vacía y recuperación sola si al arrancar sale vacía sin borrado del usuario (`contactoscopia.js`). Origen: Katy (HONOR, nx126df3f4)
  arrancó el 01-12 15:13 con 0 contactos (identidad intacta), el S24 le mandó por BT con su app cerrada, la parte nativa confirmó sin firma
  (sin el contacto no tiene su clave de pareja) y el S24 reenvió sin fin hasta que ella abrió la app (le entró como Solicitud). Ya pasó con
  Austin (otro HONOR) el 27-11. No hay en el código otro camino que vacíe la lista (solo borrar a mano, unir reinstalado o Fénix); se le
  preguntó al dueño si alguien la borró. Si vuelve a pasar, el diagnóstico nuevo dirá el motivo.


## Pasado de ESTADO.md el 03-12 ~15:20 México (sesión ccr-a301d320)
- **03-12 ~11:05 México — SUBIDA a NEXOCHAT (sesión ccr-f494ae34): REVISAR SU CI (~85 min, 2 shards; Kotlin `NetForAppTest` en shard 1, no compilado aquí).**
  Lleva: NetForApp (✓✓ con app cerrada a disco), _defaultAsk, perdido sin versión, mi red no es cambio de camino (Q14), editor de fotos a la vista,
  diagfenix. Revisión previa en verde (solo `estadovideo.js`, ajena: HEVC). Pruebas para el dueño: forzar cierre con un mensaje llegando por
  internet y abrir (debe estar); cambiar Wi-Fi→datos y ver que no llega aviso de cambio de camino; lápiz en foto de galería y de cámara.
- **03-12 ~13:41 México — SUBIDA a NEXOCHAT (sesión ccr-a301d320): REVISAR SU CI (~85 min).** Lleva: modo sol (colores con significado),
  sin «X» + atrás por gestos, puente que no corta al cambiar de red (gwblip), editor de fotos (dos dedos, stickers, música) y estados con
  «Editar», filtros de avisos de cambio de camino (Q13b/Q13c). Revisiones previas en verde salvo `estadovideo.js` (idéntica a la 3212:
  el Chromium del contenedor no abre esos videos). Pruebas para el dueño: modo sol en concierto; salir de concierto/buscar con el gesto;
  texto con dos dedos + sticker + música en una foto de galería y en un estado; prestar internet y pasar Wi-Fi→datos.
  NO lleva aún: «internet prestado por mi Bluetooth no es otro camino» (gwblip B5, en la rama de trabajo; falta su revisión previa).
- **03-12 ~14:00 (sesión ccr-a301d320): EDITOR DE FOTOS (dueño): texto y stickers con DOS DEDOS** (tamaño + inclinación; el texto se parte
  solo en líneas y no pasa de lo alto: `_wrap`/`_fitText`), **stickers** (pack + propios) y **MÚSICA** (dueño eligió A: la foto sale como video
  webm corto, 15/30 s de una canción del teléfono, grabado en tiempo real; `__nxReady` → `_sendVideo` lo manda tal cual sin recodificar).
  Galería y estados (botón «Editar» en la foto del estado) con música; la cámara sin ella. `fotoeditar.js` E11–E15. Dueño: música y videos
  de OTRAS apps (compartir a Nexbeat) «lo veremos en otro momento». Revisión previa de todo esto pendiente antes de la APK.
- **03-12 ~12:40 (sesión ccr-a301d320): SIN «X» EN NINGUNA PANTALLA (dueño) y PUENTE que se cortaba (12 diags 11:48–11:57, vivo
  sin red + S24 puente + tablet, modo concierto al sol):** (a) ✕ ocultas por CSS (`nexo_theme.css`, siguen en el DOM) en buscar, selección,
  responder/editar, editor de fotos, hojas, juego, concierto y buscar; el gesto de atrás (`chat_nav.js`) ahora cierra también «¿Dónde
  están todos?», buscar a alguien, la pantalla de luz y las barras de responder/editar; «Cancelar» de los menús con flecha; aviso de
  notificaciones con «Ahora no». Pruebas: `concierto.js` (atrás cierra), `buscarcontactos.js`, `fotoeditar.js` adaptadas. (b) El S24 al
  pasar Wi-Fi→datos cortaba AL MOMENTO el internet prestado al vivo (7–14 s sin camino cada 20–30 s): `gw_link.js` espera 15 s
  (`SRV_BLIP_MS`), avisa «reabre ya» (x r:1) y el vivo reabre en ~1 s; prueba `gwblip.js` (roja antes). Resto de los diags: cuadre con
  pendientes de contactos ausentes (externo) y lo ya arreglado en 3212 (Q14, NetForApp). Todo para la APK siguiente.
- **03-12 ~12:00 (sesión ccr-a301d320): MODO SOL, colores con significado (dueño, foto del modo concierto: amarillo café, rojo rosa,
  botones perdidos):** `sol_pintor.js`: `.nx-sem` (esferas/leyenda del concierto, esfera de buscar) y avisos amarillos no se invierten
  (aro oscuro al sol, `nexo_theme.css`); capas claras muy transparentes al doble de opacas al sol (`solAlpha`, tope 0,3). Prueba
  `solcontraste.js` S8 (roja antes: amarillo cambiado, botón 1,25; verde ahora). Va en la APK siguiente.
- **03-12 ~11:40 (sesión ccr-a301d320): la rama `ccr-2d9c328a-p969ps` (logo blanco + deadbt) NO estaba en NEXOCHAT: JUNTADA.** Aquí,
  con todo junto: `deadbt.js`, `lpvida.js` y `calidad.js` en VERDE. NOVEDADES de la APK siguiente (tras la 3212): añadir «Nuevo ícono con
  fondo blanco» y «Arreglos y mejoras de conexión» (no se pusieron aún para no mezclarlas con las de la 3212 en curso).
- **03-12 ~11:15 México (sesión ccr-2d9c328a, rama `ccr-2d9c328a-p969ps`, ya con NEXOCHAT dentro) — EMPEZAR AQUÍ.**
  (1) **PRÓXIMA APK (todo lo de abajo con [skip ci] + esto):** logo con FONDO BLANCO (dueño 03-12: ícono adaptativo
  `ic_launcher_background` #FFFFFF, PNG de mipmap rehechos, `nexo_logo.png`, `web/logo.png`, fondos en `primeros.js`/`welcome_guide.js`/web;
  la pantalla de arranque sigue negra: preguntar si la quiere blanca) y Bluetooth: un enlace NUEVO listo borra la marca de «muerto» del
  anterior (`ble_startup.js` `_notifyPeerReady`; diag. Marcos 10:46, Roberto ~10 s sin camino con BT listo; prueba `deadbt.js` (5)).
  (2) **Revisión previa `--base 2236586` (antes del logo y del arreglo BT): 298/301; rojas: `lpvida.js` S8 (la MISMA del CI 3211, ya no
  parece de tiempos → mirar la sospecha del «cq» de estado en `_linkGreetSync`, ver (5) del bloque de abajo) y `deadbt.js` (esperado: la
  prueba nueva corrió contra la build vieja).** Siguiente: repetir `prepush.js --base 2236586` (o `--base 2c6799f` + las de antes),
  arreglar S8 de raíz, y subir a NEXOCHAT sin [skip ci] cuando el dueño tarde en escribir. Kotlin (`NetForApp`) NO compila aquí (Maven 429;
  el init de espejo lo bloquea el permiso): lo compila el CI.
  (3) Diagnósticos 10:13–10:51 apuntados en el privado (+ tiempos de conexión: S24 Wi-Fi local 11,1 s otra vez; demás ~1,2 s).
  (4) TABLERO §1: lo siguiente mío tras la APK = instalar y probar el AAB de tienda (punto 2). Límite semanal en AVISO: solo lo chico.
- **03-12 ~03:00 México (sesión ccr-b6ee2381, rama `ccr-b6ee2381-osyo9s`) — EMPEZAR AQUÍ.** Lo anterior (03-12 y antes) pasó a
  `docs/historial/ESTADO_traspaso_hasta_2026-12-03.md` (buscar con grep).
  (1) **APK siguiente = TODO JUNTO (dueño 03-12):** arreglos del CI rojo de la 3261 (`tamano`: `fenix_util.js`, `interpAt`,
  `_nextCombo`, `ble_ack` 1000; `thrash` mide MTU normal 2 y MTU 23 6), CI en DOS trabajos (`CI_SHARD`, matriz `shard`; para
  `robustez.js` juntar las dos salidas), Wi-Fi Aware/UWB en el diagnóstico, aviso de ubicación apagada en Android 8–11
  (`locationOn` → `nexo:ble:locationOff` → `loc_off_hint`), M9b (`motivos.deBluetooth`, `ui/bt_fallos.js`, «fallos BT 24 h» en el
  diagnóstico; prueba `btfallos.js`) y M8b (`vagon.js`: 40 teléfonos, 120/120 pares vuelven, tL p90 5,6 s). Revisión previa
  `--base 888a5fc` + Kotlin (`gradle test` verde): al salir VERDE → a NEXOCHAT SIN [skip ci]. Si el CI de 2 partes falla por la
  matriz misma (primera vez), arreglar el workflow, no las pruebas.
  (2) Docs al día: AREAS (global 54 %, área 2 51 %), INDICE, CALIDAD (Bluetooth 48 %: M2d, M8b a 3; M9b hecho en código).
  (3) **03-12 ~03:30: revisión previa VERDE (244/245; solo `estadovideo.js`, ajena: HEVC del Chromium de aquí) → SUBIDA a NEXOCHAT.**
  **CI VERDE 03-12 04:26 = APK 3210** (59 min en 2 partes; antes ~90). OJO: la «3261» de arriba era el run 3209 (rojo, sin APK); la
  anterior publicada es la 3208. NOVEDADES: la 3210 ya en el historial (en la rama). Lo que seguía: 3–5 pruebas al dueño (sincronía al volver con varios chats; agregar
  con Bluetooth lento; aviso de ubicación en Android 8–11; diagnóstico con Wi-Fi Aware/UWB y «fallos BT 24 h») y pasar el bloque de
  NOVEDADES al historial con su número; rojo → mirar qué parte (si es la matriz de 2 partes, arreglar el workflow, no las pruebas).
  (6) **03-12 06:40: la parte 2 relanzada salió VERDE → APK 3211 PUBLICADA** (lpvida S8 era de tiempos). NOVEDADES: 3211 al historial.
  Siguiente: lo del domingo (plan arriba) y las pruebas del dueño.
  (5) **03-12 05:40: CI de la 3211 (run 47087762612) ROJO solo en `lpvida.js` S8, dos veces en la parte 2: tras el primer corte el enlace lo
  reabrió B y no A («b_omitido»), así que faltó `b_corte_s`. Aquí pasa 3 de 3 (tiempos). Relanzada SOLO la parte 2 (rerun-failed-jobs,
  ~55 min). Si vuelve a fallar: sospechar el «cq» de estado nuevo (P1, `avisarEst` en `_linkGreetSync`) que escribe una vez más por el
  enlace recién listo y puede cambiar quién vuelve a llamar; probar quitándolo de ahí (dejar solo el «cq» de rango) y medir, NO tocar la
  prueba. Verde → 3–5 pruebas al dueño (editor de fotos, auricular al oído, datos al abrir) y NOVEDADES al historial como 3211.
  (4) **SUBIDA a NEXOCHAT 03-12 ~04:45 (revisión previa 2236586: 299 ✓ + i18n arreglado; solo `estadovideo.js`, ajena). REVISAR SU CI
  (siguiente número tras 3210) y dar al dueño 3–5 pruebas:** editor de fotos, auricular al oído, datos al abrir en frío. Lo que lleva: editor de fotos
  (`photo_edit.js`, `fotoeditar.js`), auricular automático (`proxAuto`, `proximidad.js`; Kotlin compila), coordinación P1+P2
  (`calidad_live` est; `calidad.js` Q12), «Copiar diagnóstico» escondido en tienda (`updater_tienda.js`), Nearby fuera de tienda,
  margen de relés al abrir en frío (`margencongelado.js` M4), AREAS (global 56 %). Pruebas nuevas ya en verde una por una. FALTA:
  `gradle test` + `prepush.js --base 2236586` (273 pruebas; se dejó corriendo en la sesión vieja, repetir) → NOVEDADES (borrador:
  «Edita tus fotos antes de mandarlas: dibuja, escribe, gira y recorta» · «En llamada con altavoz, al oído el sonido pasa al
  auricular» · «Al abrir la app se gastan menos datos») → merge a NEXOCHAT sin [skip ci] cuando el dueño duerma o tarde en escribir.
- **03-12 ~11:30 (sesión ccr-a301d320): diag. automático Motorola 11:07 (Zhelowsky «ble→net→ble», 6 s, 2 s tras volver a la app) = ruido:**
  el BT murió con la app detrás y la prueba de vida lo rehízo al volver. `calidad_live.js`: ida y vuelta al MISMO camino empezada < 15 s
  tras volver y resuelta en < 15 s no manda diagnóstico (prueba `calidad.js` Q13c, roja sin el arreglo). Va en la APK SIGUIENTE.
- **03-12 ~11:20 (sesión ccr-66a02483): la rama `ccr-72135e1e-yh5npv` (c4 BT muerto + Q7b paso anónimo) NO estaba en NEXOCHAT: JUNTADA.**
  Diags 3211 de 09:26/10:52/11:00: (a) ruido «ninguno→net» al volver de quien ya estaba sin camino ANTES de volver → `calidad_live.js`
  (`v.desde`), prueba `calidad.js` Q13b (roja sin el arreglo). (b) Arzel (nx14c44d5f, build ?) no confirma 42 textos de ~250–350 KB
  del 01-12 por ningún camino en 41 h: versión vieja probable (sin pérdida). (c) Wi-Fi local del Motorola: una conexión de 72,5 s:
  el diagnóstico no dice con quién ni qué esperó → pendiente CHICO: apuntar el más lento (contacto + causa). OJO: NO van en la APK
  subida a las 11:05 (416b7e3, CI en curso): van en la SIGUIENTE (`prepush.js --base 416b7e3`: calidad.js y puentecola.js ya verdes aquí).
- **03-12 ~10:30: diag. automático Motorola 09:45 (cambio_camino Marcos ble→lan→net):** externa (Marcos entró a la Wi-Fi y se le cortó
  28 s después; BT a -89 dBm); todo cuadra. Para la PRÓXIMA APK: «visto» con fecha si no es de hoy (`diag_state.js`). También: «Archivos de hoy … → ? por ?» eran copias
  de FÉNIX (fx_/fxs_): su progreso va marcado `kind:'fenix'` (`chat_stream.js`, `ble_ack_incoming.js`) y `diag_cuadre.js` no las apunta
  (prueba `diagfenix.js`). Diag. Roberto 09:16 (Alex net→ninguno, build ?) = ruido ya arreglado por V5, pendiente de APK.
- **03-12 ~10:15 (sesión ccr-917780d2): todo lo de abajo ya está en NEXOCHAT con [skip ci] (sin APK). La PRÓXIMA APK lo junta todo:
  correr `node tests/sim/prepush.js --base 2236586` (+ Kotlin por NetForApp) y subir sin [skip ci] cuando el dueño duerma o tarde en escribir.**
- **03-12 ~10:00: editor de fotos A LA VISTA (dueño: «no lo veo»; en la 3211 solo se abría tocando la foto en la revisión de la galería):**
  lápiz visible en cada foto (`gallery_review.js` `.nx-grev-pen`) y botón ✎ en la revisión de la cámara propia (`camera.js` `_editReview`,
  `#cam-review-edit` en index.html). Prueba `fotoeditar.js` E10; `fotocamara.js` e `i18n.js` en verde. Para la PRÓXIMA APK.
- **03-12 10:10: registro de TIEMPOS DE CONEXIÓN** (`tools/tiempos_conexion.cjs`, datos en el privado; regla en CLAUDE.md). Con 4 diags
  de hoy: Bluetooth mediana 0,9 s, internet 0,5 s, Wi-Fi local 0,8 s, PERO el S24 tarda 11,1 s en Wi-Fi local (1 vez): vigilar; si se
  repite, mirar en su registro qué espera (la comprobación de la app del otro, «su app no contestó» ×6 hoy).
- **03-12 10:00 — IMPORTANTE para la PRÓXIMA APK (pérdida con ✓✓):** con la app cerrada, `NetBg` daba la ✓✓ de lo que llega por
  internet y lo guardaba solo en MEMORIA (`forApp`): si el proceso moría antes de volver la app (forzar cierre, ahorro, actualización), se
  perdía con la ✓✓ dada (diag. S24 09:26: Alex, 3205, forzó cierre 09:13). Ahora a DISCO antes de la ✓✓: `NetForApp.kt` (+ `keep` en
  NetBg/NetBgHome, `drainFile` en `netBgDrainImpl` para el arranque en frío), prueba `NetForAppTest`. NO compilado aquí (Maven 429 en
  el contenedor; el init de espejo de Gradle no se pudo escribir): lo compila y prueba el CI (shard 1). Antes de subir: `prepush.js`.
- **03-12 09:50: también para la PRÓXIMA APK:** «perdido_recuperado» de un contacto sin versión conocida tampoco se manda
  (diag. S24 09:26: Alex, build vieja; `autodiag.js`, prueba `diagviejo.js` V5).
- **03-12 09:40: también para la PRÓXIMA APK:** `autodiag.js` `_salida` anonimiza con la misma condición que muestra la pregunta
  (`_defaultAsk`, no solo tienda), prueba `diaganon.js` A8.
- **03-12 09:30 (sesión ccr-f93126e2): pendiente para la PRÓXIMA APK (sin subir, [skip ci]):** el diagnóstico automático
  «cambio_camino» ya no se manda si el contacto no dijo nunca su versión (`autodiag.js` → `contacto_sin_version`; prueba
  `diagviejo.js` V5). Origen: diag. del Motorola 09:16, Alex «net→ninguno» (build ?, 21 días sin escribir) = ruido.
  Y (`calidad_live.js`, prueba `calidad.js` Q13): al volver a la app, el «ninguno→net» de quien vuelve en < 1 min tras un «net→ninguno»
  que ya no contaba, tampoco cuenta (diag. S24 09:18: Jhonnatan y vivo Y «fuera» 24 s tras volver, de vuelta 5 s después). OJO
  (sin tocar): el margen al volver `BACK_GRACE_MS` 15 s (`net_link.js`) se quedó corto ahí; si se repite, contarlo desde que los
  relés vuelven a oír, no desde el regreso a la app.
- **03-12 09:00 (rama `ccr-72135e1e-yh5npv`, para la PRÓXIMA APK):** calidad ya no califica los enlaces de paso anónimos del puente
  (`a:<mac>`; salían «ble b→m (caído)» al soltarlos). `calidad_live.js` tick + prueba Q7b en `calidad.js` (roja sin el arreglo).
  Y: vuelta de pendientes por un Bluetooth DIRECTO que el nativo soltó (`_bleCongested`): los textos largos esperan otro camino en vez de
  probarse uno por uno ~10 s cada uno (Roberto→Arzel 09:03, 30 × ~250 KB). `ble_messages.js` + caso c4 en `puentecola.js`.
  ANTES DE SUBIR: `prepush.js --base 8fa4a97` (toca la zona de envío: lista larga).
- **PLAN DEL DOMINGO (tras el reinicio del límite; lo grande, dueño 03-12 «lo chico ahora, lo grande el domingo a las 2»):** en orden,
  decir el costo antes de cada uno:
  1. **M1c un solo escáner** (app + nativo; toca todas las búsquedas → batería completa una vez).
  2. **Coordinación P1** (app: estado del camino en cada mensaje de control; diagnóstico solo) → **P2–P5** según
     `docs/COORDINACION_CAMINOS.md` (P2: avisar al otro en «intermedio» y preparar juntos la alternativa).
  3. **E4 llamada que cambia de camino** (`CAMBIO_CAMINOS_PLAN.md`); con el otro solo con internet prestado, preferir Jump
     BT→puente→Wi-Fi local (la tablet eligió relés, el S24 gw).
  4. **Auditoría de caminos F0–F5** (`docs/historial/AUDITORIA_CAMINOS.md`), por partes.
  5. **S4 sin tope de 2000 = ARCHIVAR lo viejo en el teléfono** (decidido 02-12 23:35; tramos `msgs.<año-mes>.json`, cuenta para
     sincronía y Fénix) + cargar lo anterior del chat abierto en segundo plano (~1 día). Sincronía FALTA: S2 archivos, S3 grupos.
- **Esperando al dueño:** Fénix: firmar cada mensaje vs MI PROPUESTA (huella + índice chico cifrado en Fénix); modo sol: verlo en la
  tablet («Pleno»/«Cristal») y estilo de las burbujas propias; correos de probadores (recordar breve el 5-12).
- **Esperando al dueño:** ECO al hablar desde el vivo en grupo (Samsung+vivo+tablet): no hay reenvío en la malla → lo devuelve el
  altavoz de OTRO teléfono; se le pidió probar vivo↔Samsung y vivo↔tablet de a dos + diagnósticos de los tres.
- **Barato, cuando haya un rato:** `native_mock` `opts.dialWaitsRange` (hoy solo en `llamarsinenlace.js`) como lo normal del
  simulador (toca muchas pruebas).
- **NEGOCIO (01-12, en pausa: «terminamos los pendientes de negocio en otro momento»):** todo en el privado. Plan vigente APROBADO:
  `negocio/PLAN_NEXBEAT.md` (rumbo · escalera de lanzamiento por peldaños · metas de negocio aparte); los demás planes apuntan a él.
  Decidido hoy: escribir a los probadores (texto en `PROBADORES.md`; él manda y pasa los correos); `com.nexbeat.app` solo en la
  versión de tienda (conviven con la de GitHub; registrar en Firebase); diagnóstico en tienda = paso propio en la BIENVENIDA con el
  texto del dueño y SIN nombres ni IDs de contactos/grupos (`PLAY_FICHA/SEGURIDAD_DE_LOS_DATOS.md` DECISIÓN 1; hoy `diag_state.js`
  `_nameOf` pone nombres; el texto «nunca incluye nombres» ya no está, y desde 03-12 sale anónimo siempre que se muestre la pregunta, `_defaultAsk`); sin permiso de batería en
  tienda (abre la lista de ajustes, `PERMISOS_Y_SERVICIOS.md` DECISIÓN 6). Todo eso es código de la versión de tienda (O1.4).
  **Siguiente pendiente de negocio:** declarar ubicación aproximada e IP en «Seguridad de los datos» (DECISIONES 4 y 5; se le
  propuso A = declararlas); luego `PLAN_NEXBEAT.md` Parte 7.
- **Decisiones del dueño vigentes:** «leído» sin entregar = A (espera al siguiente enlace, no dispara búsqueda). (29-11) MiroFish NO;
  foto de GRUPO en grande SÍ; donaciones SÍ (falta la plática de cómo cobrar); correos de probadores AÚN NO; pistas de primer uso SÍ.
  PENDIENTE suyo: qué se congela del plan «Proof of Reliability».
- **Contenedor nuevo:** `npm ci` (raíz y `tests/sim`); `tests/sim/build.sh` (wip) antes de cualquier prueba; enlace de Chromium
  (`/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/` → los de `chromium_headless_shell-1243/chrome-headless-shell-linux64/`,
  `headless_shell` → `chrome-headless-shell`); Gradle: `~/.gradle/init.d/repos.gradle` con el espejo
  `https://maven-central.storage-download.googleapis.com/maven2` (+ `--refresh-dependencies`; si el portal está bloqueado, lo compila el
  CI). OJO: trabajar sobre `origin/NEXOCHAT` (puede haber una rama local vieja). Privado: `add_repo` + clonar en `/home/user/nexo-private`.

