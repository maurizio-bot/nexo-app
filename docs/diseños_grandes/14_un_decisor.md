# 14 · Caminos: un solo decisor — diseño v2 (B, 14-12-2026; revisora + CONFIRMADO del validador: es «caminos»)

Parte de `14.md` (hilo del coordinador, auditado «LISTO con 2 arreglos», 13-12 10:58) y lo pone al día con el código de NEXOCHAT de hoy
(tras APK 3363). Cierra los 2 arreglos de la auditoría: (1) la cuenta real de reintentadores; (2) fuentes con enlace.

## 1. Causa raíz (medida hoy en el código)
- **(a) El orden no es la cascada del dueño 12-12.** `src/core/ruta/elegir.js:44` `ORDEN_ARCHIVO = lan→net→p2p→aware→wd→rf→ble→hs→gw`:
  internet (que puede ser datos móviles) va delante de Aware y Wi-Fi Direct (gratis y más rápidos cerca). `ORDEN_TEXTO` (`:43`) no tiene
  `aware`/`wd` por enlace mantenido (pendiente B.2.10).
- **(b) `elegir()` no conoce el costo.** `_rutaHechos` (`src/ui/ble_startup.js:216-236`) da lan/ble/net/gw, calidad, puente y salto, pero
  no «datos móviles», aunque `net_relays.js:341` ya lo mide (`_metered`, `_cellMode()` `:450`).
- **(c) Ejecutores que deciden solos.** `_armDeliverySafetyNet` (`ble_send.js:542`, buzón a los 10 s siempre); **24 llamadas a
  `_resendPendingMessages(` en 14 archivos** (grep en `src/`, sin la definición `ble_messages.js:132` ni comentarios): 3 son el propio
  reintentador (`ble_messages.js:150,167,192`) y **21 en 13 archivos** son disparadores sueltos (tabla §5 E4). Con la app dormida,
  `OutboxBle.kt`/`NetOutbox.kt` no tienen gemelo Kotlin de `elegir()` (sí existen `EstRegla.kt`, `RutaCalendario.kt`, `RelayPolicy.kt`).
- **(d) La sombra mide algo que ya manda.** Los textos salen por `_rutaElegir` desde M11c (`ble_send.js:402-406`); `_rutaSombra`
  (`:513-531`) sigue anotando «elegiría/se hizo» sobre la misma tabla: ruido en el diagnóstico.
- **(e) Política escondida en un ejecutor.** `src/ui/lan.js:166` `canReach()` devuelve «no» a la Wi-Fi local si internet llega: decide
  camino fuera de `elegir()`.
- **(f) Documento que manda.** `CAMINOS.md §2` pone `DECISIONES_30-11` arriba; la cascada del dueño 12-12 no está en ningún doc que mande.

## 2. Qué hace la competencia / estándares (fuentes)
- **BitChat** — un `MessageRouter` decide (malla BLE primero, Nostr si el par no está cerca) con cola de salida persistente y reenvío al
  reaparecer: https://github.com/permissionlesstech/bitchat (`bitchat/Services/MessageRouter.swift`).
- **Briar** — los transportes solo conectan; la sincronización (acuse + dedup por id) es del protocolo de sync, no del camino:
  BTP https://code.briarproject.org/briar/briar-spec/-/blob/master/protocols/BTP.md · BSP https://code.briarproject.org/briar/briar-spec/-/blob/master/protocols/BSP.md
- **Google Nearby Connections** — arranca por BLE y SUBE de ancho (Wi-Fi LAN/Direct/Aware/hotspot); antes de soltar el viejo,
  `LAST_WRITE_TO_PRIOR_CHANNEL` y `SAFE_TO_CLOSE_PRIOR_CHANNEL` (`BandwidthUpgradeNegotiationFrame`):
  https://github.com/google/nearby/blob/main/connections/implementation/proto/offline_wire_formats.proto · https://developers.google.com/nearby/connections/overview
- **Android / WhatsApp** — costo por `NET_CAPABILITY_NOT_METERED`; trabajo pesado solo `NetworkType.UNMETERED`; WhatsApp: descarga
  automática por Wi-Fi/datos elegible por el usuario:
  https://developer.android.com/reference/android/net/NetworkCapabilities#NET_CAPABILITY_NOT_METERED ·
  https://developer.android.com/reference/androidx/work/NetworkType#UNMETERED
- Conclusión: **un decisor + un reintentador**, transportes tontos, costo como hecho, subida de ancho con cierre ordenado. Es lo que ya
  dice nuestro contrato (§0/§B): se TOMA, no se inventa; falta cumplirlo.

## 3. Solución
- `elegir()` = ÚNICO decisor; `calendario.js` = ÚNICO reintentador. Solo cambian su tabla y sus hechos:
  hecho nuevo `h.costo` (`net`: 0 en Wi-Fi, 1 en datos, desde `_metered`; `gw` = 1; locales = 0).
- Orden único «gratis primero» (cascada del dueño 12-12): lan → aware → wd → {ble, net/p2p} por calidad medida (`calidad.js`); `net` en
  datos solo si ningún gratis es BUENO o el archivo no cabe en BLE (`etapas_archivo.js`); BLE nunca lleva archivo si hay otro listo.
  Texto: BLE listo y bueno antes que datos (no gasta datos); en Wi-Fi sin costo, igual que hoy.
- Subida de ancho al estilo Nearby: lo en vuelo se MUEVE al camino mejor con último-escrito/seguro-cerrar (no se reenvía por todos).
- «Buzón a la par» (dueño 04-12, `CAMINOS.md:104`) = PASO del calendario, no decisor aparte. Todos los caminos siguen (principio).

## 4. Prueba roja (antes del código)
`tests/sim/cascada_duenio.js` (+ vectores `tests/vectores/elegir.json`, compartidos JS/Kotlin): (i) Wi-Fi común + datos → lan;
(ii) sin Wi-Fi, Aware y datos → archivo por aware (hoy net: ROJA); (iii) solo BLE + datos, archivo 25 MB → net, texto → ble;
(iv) datos y BLE bueno, texto → ble; (v) lo mismo con la app dormida (vector Kotlin) da igual; (vi) `lan.canReach` con internet → sí
(hoy no: ROJA E6). Contrapruebas: `mando.js`, `rutatexto`, llamadas sin cambio.

## 5. Etapas (cada una su APK; rama propia por etapa)
- **E1** doc: `CAMINOS.md §2` con la cascada del dueño 12-12 primero; los otros 6 «subordinados». Sin código.
- **E2** `h.costo` + tabla nueva + rojas (i)–(iv); quitar `_rutaSombra`/`Sombra`.
  **Por escrito (CAMBIOS a38bf0a):** la `Sombra` NO se quita en E2: sigue anotando «[RUTA-SOMBRA] elegiría X / se hizo Y» (no manda
  nada) para medir en el diagnóstico la regla 1d con datos de pago en la APK de E2; se quita en E4, con `rutasombra.js` y las líneas
  de `enlacerele.js`/`rutaerr.js` que la leen, cuando todos los disparadores pasen por el calendario. `h.sinAvance.ble` = lo pendiente
  más viejo sin ✓ de ese enlace (`ackSystem.pendingAcks[].sentAt`; tras un relink cuenta desde el primer envío: sube antes, nunca
  después). `_metered` sale de NOT_METERED también en el aviso de cambio de red (sin esperar al latido) y decide `_cellMode`.
- **E3** `_armDeliverySafetyNet` → paso del calendario.
  **Diseño E3 (B, 14-12, a la revisora antes del código):** causa raíz: la red de seguridad es un `setTimeout` de 10 s POR MENSAJE
  (`ble_send.js:542`) que decide solo (buzón + toque) sin que el calendario lo sepa: no sobrevive a un reinicio de la app (el
  temporizador muere y el mensaje sin ✓✓ no tiene respaldo hasta el próximo `_resendPendingMessages`), no ve el cupo por contacto y
  su salida no queda en el diario que une con el nativo. Competencia: WhatsApp/Signal tienen UNA cola de salida persistente con un
  único programador de reintentos (Signal `JobManager` con restricciones de red; WorkManager en Android): ningún temporizador suelto
  por mensaje. Solución: (1) `Calendario.respaldo(id, now)` (puro): al salir un TEXTO por un carril local (ble/lan/aware/wd) el
  registro guarda `respaldoAt = now + CAL.RESPALDO_MS` (10 000, el mismo plazo de hoy); `respaldos(now)` devuelve UNA vez los ids
  sin ✓✓ con `respaldoAt` vencido y lo apunta en el diario (`ev:'respaldo'`, el nativo no lo repite al unir); `proximo()` lo cuenta
  (sigue siendo el único temporizador). (2) `net_cal.js` lo guarda con lo demás (sobrevive al reinicio) y en su tick ejecuta el
  cuerpo de hoy sin cambio (mismo sobre ya cifrado por el buzón, `_noteWakePending`, nada para ocultos ni ofertas de llamada).
  (3) `_armDeliverySafetyNet` queda en una línea: `net.calRespaldo(nx, msgId, seq, now)`. Roja `tests/sim/cal_respaldo.js`: (a) tras
  «reinicio» (recargar el calendario guardado) el respaldo sale igual a los 10 s (hoy no: ROJA); (b) con ✓✓ antes de 10 s no sale;
  (c) oculto/llamada no se apunta; (d) dos `respaldos()` seguidos dan uno solo; vector nuevo en `tests/vectores/calendario.json` y
  su gemelo en `RutaCalendario.kt`. Seguridad: el mismo sobre y msgId (idempotente, un solo ✓✓); sin campo nuevo en el cable.
  **Diseño E4a (B, 14-12 01:45, a la revisora antes del código; nota de a2cf74b):** causa raíz: el respaldo de E3 solo se apunta en el
  camino de TEXTO (`ble_send.js` `_armDeliverySafetyNet` tras `doSend`); un ARCHIVO (o texto largo por flujo) que sale por Bluetooth va
  por `ackSystem.outgoingStreams` y nadie lo pasa a otro camino si el flujo se queda sin ACK: `hasActiveTransferOn` deja de contarlo
  como «ocupado» a los XFER_STUCK_MS pero no lo reenvía; con la app oculta no hay vuelta de pendientes que lo rescate y queda «A
  MEDIAS» hasta que vuelve el enlace (diag. 11-12 17:23: archivos parados 60 min hasta el Wi-Fi local). Competencia: WorkManager /
  Signal JobManager reintentan la TAREA con restricción de red, no el socket; Telegram reanuda la subida por otro DC desde el último
  trozo confirmado. Solución: el mismo paso `respaldo` del calendario con `tipo:'ARCHIVO'`: al empezar un flujo BLE se apunta con
  `respaldoAt = now + max(sinAckMs(p90), CAL.RESPALDO_MS)` y cada ACK lo corre (`avance`); vencido sin ✓✓ → UNA salida por el buzón de
  archivos (`_sendViaNetMailbox` del adjunto, mismo msgId; el flujo BLE se aborta para no mandar dos veces) respetando el cupo, y con la
  app oculta lo ejecuta el latido del NetBg (gemelo Kotlin en E5). Roja `tests/sim/cal_respaldo.js` R_m: flujo BLE sin ACK 30 s, sin
  texto pendiente → una publicación al buzón de archivos; con ACKs cada 2 s → ninguna; R_n: ✓✓ del archivo → nada.
- **E4** los 21 disparadores → `calendario.avisar(nx, motivo)`, lotes de ≤ 5 archivos:
  L1 `ble_keys` (5) · `ble_blobs` (2) · `ble_links` (2) · `ble_send` (2) — L2 `ble_jump_send` · `ble_startup` · `ble_native_events` ·
  `ble_link_view` · `ble_interface` — L3 `ble_ack` · `ble_connections` · `ble_callroute` · `ble_messages:41` · `main_chats`.
  Al final, `_resendPendingMessages` solo lo llama el calendario.
  **E4 L1 (B, 14-12 04:50, tabla rehecha con el grep real: hoy 36 llamadas en 23 archivos; cond. revisora ae0c1b6 aplicadas):** la causa
  es estructural: 14 disparadores de L1 despiertan el reintentador cada uno a su manera, sin causa anotada (no se puede medir quién
  reintenta ni por qué). Solución: UNA entrada `_avisar(nx, motivo, retrasoMs)` en `ble_messages.js` (junto al reintentador; pasa al
  calendario en el lote final, como dice E4): anota `AVIS nx motivo` en el diagnóstico (el valor medible) y llama `_resendPendingMessages`
  con el MISMO retraso de cada sitio (setTimeout 0/500/2500/15000 con try/catch). NO junta avisos (sería conducta nueva sin caso medido)
  ni salta las esperas `_e1Wait`/`_kxWaitOf`/backoff del reintentador. Sin cambio de conducta. L1 = `ble_keys.js:80,447,
  473,564,582` · `ble_blobs.js:210,211` · `ble_links.js:32,153,168,210,247` (5, no 2) · `ble_send.js:64,157` (14 sitios, 4 archivos).
  Competencia: Android WorkManager `enqueueUniqueWork` (una cola por clave, avisos juntados) y Signal JobManager (cola por destinatario,
  `queueKey`): un solo punto que decide cuándo reintentar. Roja `tests/sim/avisar.js`: (i) fuente: ningún archivo de L1 llama
  `_resendPendingMessages(` directo; (ii) dos avisos al mismo nx en el mismo instante → dos reintentos y dos líneas AVIS; (iii)
  avisos a 2,5 s y 15 s → dos reintentos; (iv) con `_e1Wait`/`_kxWaitOf`/backoff activos un aviso no los salta. L2 y L3 iguales después (L3 suma `ble_ack_incoming.js:711` y los 9 de fuera de la tabla).
  **E4 L2 (B, 14-12 06:15; L1 publicada 3514007):** mismo patrón y mismas condiciones (solo anotar causa, cada sitio conserva su
  retraso, sin juntar, por `_resendPendingMessages`): `ble_jump_send.js:44` (en el acto, 'salto_listo') · `ble_startup.js:537`
  (en el acto, 'arranque') · `ble_native_events.js:164` (en el acto, 'nativo_enlace') · `ble_link_view.js:248` (retraso 0/500 según
  `seeded`, 'vista_enlace') · `ble_interface.js:357` (en el acto, 'interfaz'). Roja: avisar.js (i) suma los 5 archivos de L2;
  falsos de pruebas que copian estos métodos reciben `_avisar` (subagente revisa hermanos antes de subir).
  **E4 L3 (B, 14-12 06:35; L2 en CI rev/9147cde):** los 14 sitios que quedan (git grep 14-12), mismo patrón y condiciones (solo anotar
  causa; cada sitio conserva su retraso, su try/catch y su objeto `self`/`bi`/`ble`; sin juntar; por `_resendPendingMessages`):
  `ble_ack.js:854` (setTimeout 300, 'ack_recibido') · `ble_ack_incoming.js:711` ('sync_sesion') · `ble_callroute.js:89` (1500, 'fin_llamada')
  · `ble_connections.js:242` ('kick_par') · `ble_contacts.js:313` ('contacto_unido') · `ble_messages.js:41` ('vaciar_todo') ·
  `calidad_live.js:144` ('cambio_camino') · `chat_nav.js:351` ('tirar_refrescar') · `chat_stream.js:750` (500, 'puente_sin_ok') ·
  `envio_estado.js:255` ('reintento_manual') · `resync.js:165` ('resync') · `main_chats.js:294` ('peer_listo') · `net_tor.js:178`
  (0, 'tor_caido') · `fenix_entorno.js:581` ('fenix_registro'). Los que llaman sobre otro objeto (`bi`, `ble`, `window.NEXO.app.bleInterface`)
  usan `typeof x._avisar === 'function' ? x._avisar(nx, m) : x._resendPendingMessages(nx)` (falsos de pruebas sin `_avisar` siguen igual).
  Roja: avisar.js (i) — en todo `src/` solo `ble_messages.js` (definición y `_avisar`) nombra `_resendPendingMessages(` fuera de esa guarda;
  cada motivo aparece una vez. Con L3, E4 queda cerrada (un solo punto de entrada con causa anotada).
- **E5** gemelo Kotlin `RutaElegir.kt` con `tests/vectores/elegir.json` (como `RelayPolicy.kt`); `OutboxBle`/`NetOutbox` ejecutan su plan.
  **E5 detalle (B, 14-12 07:05).** Causa raíz: con la app dormida el plugin decide solo y con reglas propias que no son las de JS —
  `NetOutbox.kt:112-129` (`retryMs` 20 s→5 min / 15 min–6 h y `bleRetryMs` 8→300 s, calendario distinto de `RutaCalendario.kt`),
  `OutboxBle.kt:330-358` (`sendVia`/`pump` mandan por BLE a todo enlace listo sin decisor) y `:485-538` («BLE único camino»); ni
  `RutaCalendario` ni `RelayPolicy` se usan ahí (grep vacío). Dos decisores = el mismo mensaje sale distinto con la app abierta o cerrada.
  Competencia: Signal/WhatsApp tienen UN planificador de reenvío compartido por proceso; Briar fija la política en una sola clase
  (`TransportPropertyManager` + `Poller`) que usan primer y segundo plano. En tres lotes, uno por APK:
  - **E5a** (sin cambio de conducta): `RutaElegir.kt` puro, copia línea a línea de `src/core/ruta/elegir.js:197` y sus piezas (`ORDEN_*` :44-46,
    `situacion`, `reglaP3`, `wdPlan`, `wdSlowSetup`, `wdContraBt`, `l2BeatsWd`, `tiempoCamino`, `costoDeRed`, `errorDecide`); vector
    `tests/vectores/elegir.json` generado por `tests/vectores/elegir.gen.cjs` desde el JS (casos: cada tipo × situación × sin/malo × est ×
    archivo grande/pago); `tests/sim/elegirvectores.js` (en ci.js) + `RutaElegirTest.kt` (en build.gradle.kts). Roja: vector + prueba JVM sin el .kt.
  - **E5b** (rehecho tras CAMBIOS 13:02): el calendario común NO equivale hoy a `retryMs`/`bleRetryMs` (TOPE_HORA, TECHO 600 s, sin la
    rama «aceptado sin ✓✓» 15 min/1 h/6 h). Por eso E5b primero AÑADE a `src/core/ruta/calendario.js` y `RutaCalendario.kt` (con vector en
    `calendario.json`) `esperaNet(tries, accepted, r)` y `esperaBle(tries, r)` con los valores ACTUALES de NetOutbox.kt:112-129, sin TOPE_HORA;
    regla fija: ningún caso más lento que hoy. `r` ∈ [0,1) inyectado (vector determinista): azar ±10 % sobre la espera (evita que dos
    teléfonos reintenten a la vez; r=0 da −10 %, nunca 0 ms; mínimo 1 s). Luego NetOutbox.kt:272/:285/:310 llaman a esas funciones en vez de
    `retryMs`/`bleRetryMs`. Roja: `OutboxBleTest.kt:56` y una prueba JVM de NetOutbox que fija los valores por intento contra el vector.
  - **E5c** (rehecho): `OutboxBle.pump` (:351-358) y `sendVia` (:330-341) piden a `RutaElegir` SOLO el orden de los nx/caminos con los
    hechos que el plugin tiene (enlace BLE, Wi-Fi local, red); `sendVia` conserva el reto 3A (:331-332) y el orden «enlace más reciente
    primero» para empates; la rama urgente (~:483-486) y la bandeja `OutboxLan` (desde ~:538) no cambian de conducta, solo anotan el plan.
    RutaElegir solo ordena: NUNCA cierra caminos ni suprime el respaldo. Plan vacío o excepción de RutaElegir → `pump` sale por BLE como hoy
    (prueba roja de ese caso + prueba de app dormida: mismo orden que JS para los mismos hechos).
  Validador: CONFIRMADO en E5b y E5c (caminos); E5a es puro.
- **E6** sacar política de `lan.canReach()` (`lan.js:166`) y de `net_link.canReach`: solo dicen «llego/no llego».
  Causa raíz: dos decisores fuera de `elegir()` (recheck, margen de corte y degradado vivían dentro de `canReach`). Modelo ICE/libp2p:
  candidato vivo ≠ nominado. APROBADO ac28173 (cond. 1–4) + CONFIRMADO fc3dad4 (cond. 9 y 10).
  - **E6a1** (A): `lan.llego(nx)` = `routable` (cond. 9: `up` sin comprobar es «no llego»); `lan.estado(nx)` → {recheck, gracia,
    degradado}; `_rutaHechos` usa llego y pasa recheck/gracia a `h.prueba.lan` y degradado a `h.malo.lan`; `_caminoListo(nx, camino)`
    (ble_startup.js) es EL decisor de «¿sirve ya?»: no si no llego; sí si es el único camino (cond. 2); en prueba cede a cualquier otro;
    MALO cede solo a otro no MALO (regla E3). CAMBIOS c166ab7: los llamadores conservan la conducta vieja EXACTA (`lan.canReach` sin
    tocar, vía `ble._lanLlego(nx)`, barato, sin `_rutaHechos`); el cambio de conducta (calidad «m» sin `degraded`, BLE en prueba con
    `sinPrueba`) entra en E6a2, medido. Rojas: `lanhechos.js` (E6r1–r5, vi, E6c a/b). `_lanLlego` y `_netLlego` (E6b) viven junto a
    `_caminoListo`; quien publique segundo junta.
  - **E6a2…** (A): los ~40 llamadores a `_caminoListo` en lotes de ≤ 5 archivos; llamadas (calls.js, call_merge.js, group_call.js) en
    lote propio con su prueba; `_otherPath` se quita solo con la prueba del ciclo lan↔net en verde (cond. 3); guarda en CI: en src/ solo
    `_rutaHechos`/`_caminoListo` llaman `canReach(` de lan y net (cond. 10).
  - **E6b** (B): `net_link.canReach` solo hecho; `internetCuenta` en `_rutaHechos` para TODOS los llamadores (cond. 10).

## 6. Casos hermanos
Llamadas (`ORDEN_LLAMADA`, `calls.js`), grupos por miembro, `big_file.js`, `caminos_nuevos.js`, puente `gw`, `_lanDegraded`
(`ble_links.js`), acuses de `ble_ack.js`.

## 7. Seguridad
Versiones mezcladas (par sin Aware/`est` nuevo cae al orden viejo; ningún campo nuevo en el cable) · repetición (mismo msgId por dos
caminos = idempotente; un solo ✓✓) · falsificación (calidad del otro `cq`/`est` solo de contacto con firma, si no se ignora) · caída a
mitad del cambio (lo en vuelo vuelve a la cola del calendario; nunca se pierde ni sale doble).
