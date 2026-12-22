# TRASPASO de ESTADO.md — entradas del 06-12 y 07-12 (movidas el 07-12 noche; grep, no leer entero)

- **07-12 ~21:30 México — TRASPASO de la sesión «Pendientes y errores» (rama `ccr-96c66c36-hvn3to`).** APK 3236 publicada (verde; 13
  idiomas, 2 copias nativas, M1b, 3 arreglos). Revisión completa sobre ella: 497/497 verde. **El dueño dijo «no subas nada» hasta
  que revise la 3236:** lo siguiente espera en la RAMA (no en NEXOCHAT), sin subir:
  1. `1b9a781` copia de la cuenta con INTERRUPTOR en Ajustes (apagada por defecto, sin ofrecerla sola) y lugar automático
     Documentos/Nexbeat (MediaStore; docs/FENIX.md 07-12). 2. `87ee2aa` deslizar para actualizar también compara los chats (S1).
  3. `adc9f0c` nativo escucha los sobres de grupo (etiquetas públicas) y avisa en el grupo con la app cerrada (`NetBgGrp.kt`).
  4. `55fe12c` NOVEDADES de la próxima APK. Revisión `prepush.js` de 1–2 a medias al cerrar: correrla entera antes de subir.
  Para subir: prepush (sin `--base`) en verde → `git push origin <rama>:NEXOCHAT` cuando el dueño dé el visto bueno.
- **Agentes que quedaron trabajando (sus commits están en worktrees locales `.claude/worktrees/agent-*`, se pierden si se cierra el
  contenedor; si no están, REHACER):** (a) PULPITO de envío: quitar «↻ Reintentar»; reintento automático 30 s→15 min hasta 24 h
  (respeta solo el freno de bucle de arranque 3004); pulpito del tamaño de las ✓✓ con SOLO 2 estados: girando (intentando) o quieto en
  posición normal con ojos ✕ blancos (falló); tocar → explicación + «Intentar ya»; solo anima los visibles; reduce-motion quieto.
  El dueño quiere ver CAPTURAS antes de subir («feo no sirve»). (b) PUNTITO ROJO también dentro de Ajustes (fila «Actualizaciones» /
  diagnóstico nuevo y menús intermedios), coherente con el de la ruedita. (c) SINCRONÍA S2/S3 (archivos y grupos con el comparador
  de S1).
- Decisiones abiertas del dueño: ✓✓ de grupo con la app cerrada (exigiría guardar llaves de remitente en el nativo: recomendé NO);
  texto del mensaje en los avisos; diseño de ✓✓ de grupo juntas. Web publicada en gh-pages (07-12): invitación con «~Nombre»,
  descarga de la APK mientras no haya tienda (`EN_TIENDA=false` en web/i.html), blanco suave y `color-scheme: dark`.
- Diag. 06-12 18:17 (3232) apuntado en el privado: revisar en 3236 «sin cifrar atribuido» al reconectar y archivos de grupo al 95 %.
- Regla nueva (ESTANDAR §5.2b): prepush SIEMPRE sin `--base`; tamano/novedades/undef siempre.
- **06-12 19:08 México: SUBIDO a NEXOCHAT 89b4028** (13 idiomas nuevos —de, id, hi, uk, ru, tr, vi, th, tl, ar, ja, ko, zh— en app y
  avisos nativos; nativo 2 copias + prioridades; M1b; arreglo de undef). **CI run 3235 FALLÓ (sin APK)**, 3 pruebas, las 3 YA rojas en
  17c9747 (base de la integración; el 3234 no llegó a correrlas): (a) `tamano.js`: `ble_ack.js` 1085, `chat_stream.js` 1004 y
  `NexoBlePlugin.kt` 1009 líneas (> 1000; base: 1071/989/1008) → PARTIRLOS (no subir topes); (b) `anondup.js` y (c) `resumeciego.js`
  fallan igual en local sobre 17c9747 (`NEXO_OUT=nexochat build.sh 17c9747`) → causa en la integración, buscarla (roja antes). Arreglar
  las 3, prepush y subir. Traducciones por agentes: dudas (pagos por país, menús de marcas, frases por trozos) → revisar con hablantes.
  Queda: etiqueta de grupo en el nativo; ✓✓ de grupo juntas (sin diseño); S2/S3 de la sincronía; texto en avisos (decisión del dueño).
- **06-12 ~14:45 México: el dueño pasó EL MANDO a la sesión «Selección de idioma en instalación»** (antes, 14:05, «Tester list
  addition», rama `ccr-7495a0eb-8gdp06`, donde quedó la integración): la que manda es la ÚNICA que sube a
  NEXOCHAT; las demás dejan su trabajo en su rama y le avisan con send_message (rama, commit, pruebas). Antes de archivar una sesión:
  mirar su registro (list_events), no solo su resumen: puede tener un agente con commits sin subir (pasó el 06-12 con «Estatus sesiones anteriores»).
- **06-12 noche: el CI de esa subida (run 3234) FALLÓ** («ImageDecoder sin definir», `undef.js`): NO hubo APK de la integración. Arreglado
  (lista de `undef.js`) y `undef.js` ya va en el prepush. Se sube junto con lo nativo (2 copias) y el M1b.
- **06-12 ~16:10 México: SUBIDA a NEXOCHAT** la integración 18348a2 + 46aef22 (traducciones) + idioma por defecto (el primero de la
  lista del teléfono que tengamos; si ninguno, inglés; app y avisos nativos). Batería completa sobre 18348a2: 475 ✓ / 1 ✗ (arreglada
  en 46aef22). Número de APK y resultado del CI: ver el último run de build-apk. **Sesión siguiente (16:20, dueño):** empezar por los
  PENDIENTES de abajo (1)→(2)→(3)…; los problemas grandes (🔴 de AREAS) se revisan DESPUÉS con el dueño, cuidando el límite.
  Diag. 06-12 15:00/15:46 (S24↔Vivo): cambio de camino correcto; por revisar Fénix por net con la app a la vista (el «primer plano
  nativo» llega hasta 66 s tarde) y un «sin cifrar atribuido» del Vivo al reconectar (privado diagnosticos.json).
- **INTEGRACIÓN DEL 06-12 (91 commits sobre NEXOCHAT 67fa5ab; última APK: 3232).** Lleva, todo junto:
  1. Presencia (b) 2 copias, (d) grupo con un sobre (`net_grp.js`, `group_sobre.js`), (e) cupo con prioridades; chats > 2000
     (`vault_messages.js`); esperas eternas BT (`esperas.js`); MANDO ÚNICO `elegir()` (`src/core/ruta/`, `mando.js`) + diag. v2
     (`diag_v2.js`); pulpo rediseñado. Detalle: `docs/PRESENCIA_RELES.md`.
  2. Multimedia M1 etapas de archivos (líneas ARCH, `etapas_archivo.js`), M2 fotos AVIF en Kotlin (`PluginAvif.kt`, solo a quien anuncia
     `md` bit 1; si no, JPEG), M3 GIF → WebM en bucle (`gif_video.js`). Pendiente M1b: al pasar de BT a Wi-Fi/internet el archivo empieza de cero.
  3. Fénix fase 3 + 19 parches de caminos + diag. 03–05-12 (rama recuperada `ccr-242968a6-zd8dal`); arreglo real del puente y pruebas
     que fallaban en la base (`gruposbuzon`, `puente2`, `blobajeno`); M1c paso B (un escáner; la búsqueda BT calmada PARA a los 30 min,
     decisión del dueño); soltada tardía BT (`deadbt.js`).
  4. Fallo del Vivo al agregar de cerca (diag. 3232), de raíz: claves de «agregado de cerca en curso» (≤ 10 min, solo memoria) que SOLO
     firman/comprueban la prueba de vida (`NexoBlePlugin.addKeys`, `_addKeysList` en `ble_startup.js`); prueba `agregarmedias.js`.
     Corregido el mismo día (eeb16b4; `btcopias` y reconecta S17 salían rojas): esa llave solo sirve para CONTESTAR firmado
     (`linkSignAsk` para preguntar) y una pregunta sin firma se juzga sin clave (`LinkLp.check(askedSigned)`).
  5. Seguridad (aprobada por el dueño 06-12): marca `e2eOk` local en vez de fiarse de `payload.e2e` (`ble_receive.js`) y etiqueta del
     sobre de grupo = HMAC de la llave de remitente.
  6. Medición de todos los caminos: `docs/CALIDAD_CAMINOS.md` §7–§12 (Wi-Fi local 47 %, WD 45 %, puente 50 %, `net.gw` 52 %, cambio 59 %).


## Entradas del 07-12 ~15:25 (pasadas del TRASPASO el 07-12 ~16:30)
- **07-12 ~15:25 México — RAMA `ccr-aa010a79-2lsrva` (Jump directo btcerca K4 + SEG-3 reparto) + NEXOCHAT SUBIDA (add891e, sesión «APK
  security testing»).** Las 3 rojas de su revisión (gruposobre, big 24 MB, reconecta S6) pasan solas en la rama y en la base a306796
  (eran carga); btcerca y radiollamada (rojas del CI 3243) verdes. CI en curso con aviso programado. Siguiente: la cola de «Después»
  de la entrada de abajo, en orden (a)→(e).
- **07-12 ~15:25 México — APK DEL REPARTO + JUMP: LISTA EN LA RAMA `ccr-aa010a79-2lsrva` (en GitHub), AÚN NO EN NEXOCHAT.** Parada
  por el dueño para sesión nueva. 3 commits encima de a306796: **0ce2ff7 + 5bf9b35** (Jump: lo que iba por un puente se reenvía directo
  cuando el puente confirma o falla, sin sondeo; `jumpdirecto.js`, btcerca K4) y **3443c6b** (SEG-3, los 4 huecos de «APK release
  delay»: quien lee deja de anunciar relés caídos > 30 s y lo re-anuncia a todos con freno; quien escribe republica en la lista nueva;
  el «a todos a los 8 s» quitado, REPARTO solo como último recurso —1 vez, ≥ 3 min guardado, contacto oyéndose— y guardado en el
  calendario `a[7]`; gemelo Kotlin `RelayPolicy.LeeVigia` + `NetOutbox.leeNueva`. Pruebas: `repartoultimo.js` (nueva), `datosmoviles`
  F6, `RepartoLeeTest.kt`; rojas en a306796, verdes ahora; Kotlin 20/20 con `gradle --max-workers=1`: Maven da 429 con varios hilos).
  **Revisión previa `prepush.js --base a306796` PARADA en 254 ✓ / 3 ✗:** `gruposobre.js` (ya falló antes solo por carga; sola 3/3),
  archivos grandes por Wi-Fi 24 MB (corte y reintento), `reconecta.js` S6. **SIGUIENTE:** (1) correr esas 3 solas y con `taskset -c 0`,
  en la rama y en la base (a306796): si fallan igual en la base, no son de este cambio; si no, arreglarlas. (2) `git merge origin/NEXOCHAT`
  (trae ff3c8a0, b66ce0a/7e1cfae, da3976e, 2828eb5: solo tests y docs [skip ci]; posible choque en `tests/sim/ci.js`) y subir a
  NEXOCHAT. (3) Vigilar ese CI con un aviso programado (sin sondear); si sale rojo, arreglarlo. (4) Al salir la APK: avisar al dueño y
  pasarle el zip del artefacto (lo pidió). NOVEDADES sin cambios (bloque ya a 463 de 500).
  **Después (orden del dueño vía «APK release delay», UNA sola sesión, sin ayudantes):** (a) los 4 apuntados de `docs/CAMINOS.md` §6
  (`lan.canReach` con todo MALO; `chat_stream._sendFailed` y el orden de archivos; archivo grande que espera el Wi-Fi cada 15 s en vez
  de al quedar listo; `_markBleDead` que no pasa a otro enlace BT listo); (b) F1–F4 de la auditoría de caminos; (c) gemelo Kotlin M11b;
  (d) Aware para textos/llamadas; (e) seguridad pendiente (NetBg con todas las etiquetas, búferes por msgId, `seen` de `rq`); EDC
  cambio 6 al final (necesita campo). Antes de subir: prepush solo `--base` de lo cambiado y reproducir con carga (`taskset`).
  Hecho aquí también: correos de 2 probadores en el privado (b1c4b3d). Fénix lo lleva otra sesión (solo `src/fenix/*`).

## Entradas del 06-12 22:45 al 07-12 10:20 (pasadas del TRASPASO el 07-12 ~16:30)
- **07-12 ~10:20 México — diagnósticos 3239 del S24 (Vivo) revisados:** sin fallo de caminos. Arreglo 1a5516e [skip ci] (va en la
  próxima APK): `cambio_camino` no se manda si el aviso llega >60 s tarde (app detrás) ni si el contacto se actualizó en ese rato (`caminotarde`).
- **07-12 ~09:30 México — SEGURIDAD EN NEXOCHAT (b91e3ee), APK AÚN SIN SALIR: CI EN ROJO solo en el CI.** Subido por orden del dueño
  en paralelo a la revisión previa. CI 47845523979: ✗✗ `lpvida.js S8` (a_corte_s null: A no corta por prueba de vida; antes del paquete
  pasaba), `datosmoviles.js` (F6), `copiacandado.js` (H1_agrega_B), `copiacuenta.js` (G1/G2 agrega_B). **Aquí las 4 pasan** (S8 6/6, también
  4 en paralelo): sospecha de carga/tiempos en el CI que el paquete empeora (kx firmado = más async al agregar; resuscripción por relé,
  `net_relays._subDelta`). Los artefactos del CI no se bajan desde aquí (proxy). SIGUIENTE: reproducir con CPU limitada (`taskset -c 0`
  / varias a la vez) y mirar el agregado de B en esas pruebas. Ya arreglado en esta tanda: tamaño (`ble_relay_rutas.js`,
  `NetBgGrp.signed`), resuscribir solo lo que cambia (`releprop` M4, `resyncrepetido`), RID v2 con sal fija + llave del contacto y mi g
  en la copia (`fenix3` F4, `fenixpin` R3). Aviso visto sin investigar: `[NET] Aviso de presencia … sin su firma` justo tras recuperar.
- **07-12 México — PAQUETE SEGURIDAD (sesión «Plan de ataque NEXO», rama `ccr-fbbd4a5a-np4q8e`).** Plan de ataque (Bridgefy/ToB/bitchat)
  contrastado con el código y TODO aceptado por el dueño: privado `seguridad/PLAN_ATAQUE_07-12.md`. Hecho, cada uno con prueba roja
  antes: bomba de rangos y `ba`/`n` ligados al enlace (`rangobomba`); caché del puente con huella + ack de paso solo por su enlace
  (`puenteveneno`, nativo `OutboxBle`); sello/firma nativos fallan cerrado; cifrado en reposo sin caída a claro + mapa cifrado + borrar
  `nexo_at_rest` con la cuenta; CI falla sin llave; rotación de firma v3 PREPARADA y apagada (`tools/rotar_llave_apk.sh`, la activa el
  dueño); kx firmado (`kxfirma`); Nexbeat ID nuevo derivado de la pk (`nexoidclave`); invitación con huella + secreto 128 bits + «¿Lo
  conoces? Deshacer» (punto 6 del privado; `invitacion`) — **republicar `web/i.html`**; Fénix 1 guardián por OPRF en su Keystore
  (`fenixoprf`), candado de Google (`copiacandado`), `fd` a todos al rotar; toque FCM con boletos por contacto (`fcmwake`; **desplegar el
  worker con el Durable Object `WakeGuard`**; `ONLY_TICKETS` cuando no queden APK viejas); presencia firmada; reparto de etiquetas entre
  relés (`reparto`); retiro del protocolo 1 el 15-01-2027 (`protoretiro`); aviso de grupo nativo solo con firma; RID v2 solo para
  contactos + anuncio rehecho al cambiar (`ridsecreto`), marca LAN 15 min (`lanmarca`), Jump sin hora en ids y metadatos sellados,
  rutas falsas castigadas (`rutafalsa`). **Quedan (DoS, sin pérdida):** búferes/tuberías por msgId, `seen` de `rq`; NetBg aún suscribe
  todas las etiquetas; Fénix: un guardián con root solo se frena (días TEE / meses StrongBox). **Falta la 2.ª ronda en teléfonos reales.**
- **07-12 ~05:40 México — APK 3239 (A + C) VERDE en el CI** (batería entera; la 3238 se canceló al subir C). Revisión previa local
  179 ✓ / 0 ✗ al pararla (el CI ya la cubría). Sesión al tope de contexto: la siguiente arranca de aquí.
- **07-12 ~04:45 México — PAQUETE C SUBIDO a NEXOCHAT (sesión «Ponte al día»).** Encima de A (APK 3238 = A + arreglo del CI 3237:
  calidad.js —el arranque arrastraba la pantalla, aviso a `toast.js`— y esperas.js —medía con reloj fijo—). C lleva: auditoría de
  caminos A1–A3 + F5 (`wd.eligible` y `big_file.route` ya en `elegir()`; prueba `auditcaminos.js`); multitud EDC cambios 3 y 9
  (`pendidx.js`, `multitudjs.js`); E4 llamada que cambia de camino (`llamadacamino.js`); caminos nuevos Wi-Fi Aware, punto de acceso
  local y Bluetooth clásico para archivos medianos (`caminosnuevos.js`, Kotlin `PluginAware/Hotspot/Rfcomm.kt`, permiso normal
  `CHANGE_NETWORK_STATE`). **Revisión previa a prueba de reinicios** (registro en `tests/sim/builds/`, gancho SessionStart
  `reanudar.js`; probado cortándola: retomó sin repetir). **Seguridad la hace la sesión «Plan de ataque NEXO»** (aprobado por el dueño):
  no duplicarla. **Pendiente del dueño:** aviso de Android al unirse al punto de acceso (diseño visible; hoy activo, si no se acepta
  sigue por Bluetooth y no se repite en 30 min); enlace de invitación; paso GitHub→tienda; ✓✓ de grupo. **Queda:** EDC cambios 6
  (Kotlin, campo) y 7 (lista por partes); apuntados de CAMINOS §6; F1–F4; gemelo Kotlin M11b; Aware para textos/llamadas.
- **07-12 México — PAQUETE A SUBIDO a NEXOCHAT (sesión «Ponte al día», rama `ccr-89306846-8b288q`).** Orden del dueño: A → APK
  (revisión `prepush.js` corriendo A LA PAR de la APK; si algo sale rojo, se arregla y se sube otra) → C → APK → auditoría.
  Lleva: integración de `ccr-02e4cf5d-cfdsea` (S2/S3, puntito, estado de envío SIN pulpo: módulo `envio_estado.js`); pérdida de datos
  A1/A2 + mismo patrón (identidad, ratchet, chats, Nexbeat ID, grupos, ajustes, secuencia, transferencias, no leídos, nombre); A3 + Fénix
  aprobado (PIN 8 cifras con 1 contacto, Argon2id `hash-wasm` y CSP `wasm-unsafe-eval`, esperas crecientes, migración PBKDF2); A4
  (custodia de Jump solo tras guardar) y B5 (`lastSeen` de grupo solo con sobre abierto); MANDO ÚNICO C1 (WD y puente en `elegir()`,
  🔴3 internet prestado al final, gemelo `EstRegla.kt`); buzón: relés del puntero abiertos a la vez (2,7 KB/s); textos honestos (§1.9 b).
  **Pendiente del dueño:** enlace de invitación (punto 6 del privado), paso GitHub→tienda, ✓✓ de grupo. **Queda en C1:** `wd.eligible`
  y `big_file.route` fuera de `elegir()`; E4 (llamada). **Riesgo anotado:** aviso falso de grupo con la app cerrada (el nativo no
  tiene la llave): a la auditoría. **Siguiente: C** (auditoría de caminos F0–F5, multitud EDC, caminos nuevos) y luego seguridad.
  **03:35 México:** la 1.ª revisión previa NO falló por una prueba: la cortó un reinicio del contenedor (72 ✓, ninguna ✗); se corre de
  nuevo (`scratchpad/prepush2.log`). CI 3237 (706dec7) en curso. **C en marcha con 3 ayudantes en ramas locales de ESTE contenedor**
  (`worktree-agent-a8a9e31011e8896e3` caminos F0–F5 + `wd.eligible`/`big_file.route` a `elegir()`; `…a20f98ff696021ca5` multitud EDC
  + E4; `…abf703955106fba81` Wi-Fi Aware/LocalOnlyHotspot/BT clásico): si esta sesión se cierra antes de integrarlos, se pierden.
- **07-12 ~01:30 México — CIERRE de la sesión «Nueva sesión» (rama `ccr-02e4cf5d-cfdsea`, en GitHub, NO en NEXOCHAT).** Encima del
  paso (1): **estado de envío decidido por el dueño** (b95237e): palomitas ✓/✓✓, círculo girando mientras se manda, ✕ si no se pudo (el
  pulpito se descartó; reintento automático y «Intentar ya» al tocar siguen). **Prepush entero AÚN NO corrido sobre b95237e** (se paró
  dos veces por cambios): correrlo primero (`node tests/sim/prepush.js`, ~3 h, 1 sola cosa a la vez para no frenarlo).
  **Análisis externo verificado** → privado `seguridad/VERIFICACION_ANALISIS_07-12.md` (detalle, archivos y líneas). SIGUIENTE, en orden,
  cada uno con prueba roja antes/verde después: (A1) identidad E2E y ratchet no se rehacen si falla la LECTURA; (A2) chat ilegible no se
  pinta vacío ni se escribe sobre `[]` (puede borrar el historial); (A3) estado de Fénix corrupto no empieza de cero; (A4) Jump: custodia
  solo tras guardar y registro en disco; (B5) `lastSeen` de grupo solo tras abrir el sobre. Luego **Fénix (APROBADO por el dueño 07-12):**
  PIN + tiempos crecientes por fallo (15 min, 30, 1 h, 2 h…) + KDF pesado (Argon2id) + 8 cifras mínimo con 1 contacto (migración de
  copias viejas). **Pendiente del dueño:** enlace de invitación (punto 6 del informe; recomendación dada). Después: (2) MANDO ÚNICO de
  caminos con esfuerzo xhigh.
- **07-12 00:45 México (madrugada, tras el plan de la noche) — paso (1) del plan HECHO en la rama `ccr-02e4cf5d-cfdsea` (en GitHub; NO en NEXOCHAT hasta el visto bueno
  del dueño a la 3236).** Fusionada `ccr-96c66c36-hvn3to` sobre NEXOCHAT + los 3 parches de agentes (S2/S3, puntito en Ajustes,
  pulpito); `wip_agentes/` borrado. Arreglos encima (7fc03aa): SEGURIDAD de S3 (cada pareja se pasa solo lo que escribió cada uno;
  antes un miembro podía meter mensajes con el nombre de otro o con el MÍO), historial para los nuevos solo si lo pedí y nunca
  «míos», sin punteros locales en adjuntos recibidos, historial con partes desordenadas; S2 no reenvía lo que ya va por el buzón
  (blobdup estaba roja por S2). Rojas antes/verdes después: sincro2 (5), blobdup. Prepush entero relanzado sobre 7fc03aa+docs:
  ver su resultado antes de subir. **Pulpito: capturas en `capturas_pulpito/` (fuera de git) — a tamaño real casi no se ve
  (azul sobre la burbuja azul); propuesta B (blanco como ✓✓, fallido rojo con ✕ blancos) en `comparacion.png`: DECIDE EL DUEÑO.**
  Siguiente: (2) MANDO ÚNICO de caminos (con esfuerzo xhigh, dicho al dueño). Entradas viejas: `docs/historial/ESTADO_traspaso_hasta_2026-12-07.md`.
- **07-12 ~22:45 México — PLAN APROBADO por el dueño (sesión «Sesiones abiertas pendientes»; todas las demás sesiones ARCHIVADAS).**
  Meta: UNA APK con todos los pendientes grandes y luego auditoría extrema. Orden: (1) integrar la rama `ccr-96c66c36-hvn3to`
  (1b9a781, 87ee2aa, adc9f0c, 55fe12c) + los 3 parches de `wip_agentes/` (pulpito A MEDIAS, puntito en Ajustes A MEDIAS, sincronía
  S2/S3 sin contraprueba; ver su LEEME.md; borrar `wip_agentes/` antes de NEXOCHAT) + fusionar NEXOCHAT; prepush entero. El dueño AÚN
  NO prueba la 3236: no subir a NEXOCHAT hasta su visto bueno (dejar en la rama y en GitHub). Pulpito: capturas al dueño antes.
  (2) MANDO ÚNICO de caminos: hoy ~11 sitios en 9 archivos deciden fuera de `elegir()` (CALIDAD_CAMINOS §11 C1: calls.js, calidad.js,
  `reglaP3` wifi_direct/ble_link_view, `planFor`, `fasterThanWd`, `filesOk` ×5, velocidad de `upgradeLinks`); meter WD y puente como
  caminos de `elegir()`; gemelo Kotlin; preferir Jump BT→puente antes del internet prestado (🔴 3). Guardar en GitHub a cada paso.
  (3) Con el límite semanal renovado (sáb 12-12 ~22:00 México): auditoría de caminos (🔴 1b) y de seguridad extrema (🔴 9) sobre la
  APK completa. Decisiones del dueño 07-12: ✓✓ de grupo con app cerrada NO; aviso de grupo con app cerrada sin texto (el nativo no
  tiene la llave del grupo; las llaves no salen de la parte protegida). Regla nueva ESTANDAR §4.14 (recorrido + preguntas explicadas).
