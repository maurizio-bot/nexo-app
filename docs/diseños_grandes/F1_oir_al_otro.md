# F1 — Oír al otro: quién está «en línea» por cada camino (diseño B26, 20-12; #51 crítica + #42 #48 #27 #32 #35 #20 #28 #36 #10 + base #64; CONF caminos)
**Causa raíz (diags 3536 17–18-12, medidos):** el «en línea» de cada camino depende de TIMERS y de la pantalla, y el SO congela los timers en 2.º plano:
LAN = latido nativo 4 s/corte 30 s (LanHub.kt:24-33, sirve en fondo: único bien); NET = presencia firmada cada 100 s, `_presTick` sale si la pestaña está oculta
(net_pres.js `_presTick`: `visibilityState==='hidden'` → return) y «en línea» = oído < 150 s evaluado por timer → en fondo NUNCA vence (5 h «en línea» falsas, #42/#20) y a la
vista vence a ~200–300 s porque la renovación del par (100 s) llega por un relé que ya no leemos o tarde (#27/#32/#35: caídas en bloque al mismo ms); BT sin plazo de silencio
(chat_stream.js:127-129 lo da arriba siempre; #48 34 min). Los cortes de BT/relés en fondo no se entregan a la capa JS hasta volver al frente (#48).
**Competencia/estándar:** XMPP/WhatsApp/Signal no inventan presencia por timers: el transporte tiene keepalive con plazo (WebSocket ping/pong RFC 6455 §5.5; XMPP XEP-0198 ack
de flujo; Matrix sync timeout) y se evalúa contra reloj real; Briar/Bramble usa keepalive por transporte con vencimiento. Cualquier trama autenticada del par cuenta como «oído».
**Cambio, por etapas (cada una conducta de conectividad; JS puro primero, nativo después):**
E1 `presence_clock.js` (puro, sin timers): por contacto y camino `heard[camino]=Date.now()` con CUALQUIER trama autenticada (no solo el aviso); `alive(camino)` se evalúa SIEMPRE al
leer (reloj real) contra plazos por camino (LAN 30 s, NET 3× su intervalo de aviso = 300 s con aviso a 100 s, BT/WL = su latido+2 fallos) → en fondo congelado, al volver vence al instante;
`revalidate()` en visibilitychange/resume antes de rutear y de abortar nada; caída inmediata (un solo evento por camino, no en bloque salvo causa común real).
E2 latido de BT/WL por enlace (nativo, no depende de pantalla): GATT/Wi-Fi keepalive con plazo y el nativo entrega los cortes a JS en cola aunque la app esté detrás (#48); relés cerrados en fondo
cuentan como cerrados en la tabla.
E3 NET en fondo: el aviso de presencia se publica desde el nativo (NetBg ya vive en el FGS) cada 100 s con la app oculta, o —si el nativo no firma— JS lo hace al despertar por el toque;
medir antes el intervalo real de aviso del par vs vencimiento local (#32) y a qué relés va (#27) y corregir lectura de «dónde leo» (relé nuevo = re-suscribir sin caer).
E4 (#28/#36): causa de los EOF/«silencio_31_s» de WL y que el reinicio de ChatStream retome por trozos acusados (no desde 0).
**Amenazas:** presencia = metadato: no se agrega tráfico nuevo identificable por contacto (el aviso NET ya es un sobre para todos); cualquier trama «autenticada» = ya descifrada y verificada
(no se acepta una trama sin autenticar como oído: evita suplantar «en línea»); sin cambio de cifrado.
**Casos límite (FOCO 10):** app cerrada/muerta (sin latido: «sin oír» tras plazo, no «en línea»); fondo 1–5 h con timers congelados (vence al leer); sin red / Wi-Fi apagado en vuelo (LAN/NET caen
al plazo, BT sigue); BT apagado (BT cae al instante por evento del adaptador); relé saturado o caído (NET no cae si otro relé renueva; si ninguno, plazo); cola acumulada (no se aborta ChatStream
al volver: revalida primero); dos caminos a la vez (cada uno su plazo; ruteo elige el vivo; caída de uno no baja al otro).
**Rojas (E1, simulador #64 con reloj falso):** fondo 5 h con timers congelados → al leer, todo vencido y 0 «en línea» falsos; trama autenticada renueva; aviso del par a 100 s no cae a 200–300 s;
caída en bloque solo con causa común; resume revalida antes de abortar; BT sin plazo → cae; sin autenticar no renueva. Cada etapa siguiente suma su caso al simulador.

## E2 nativo (B27, 20-12) — BT cliente GATT: plazo de silencio por enlace (CONF caminos)
**Causa raíz (código):** `startKeepAlive` (PluginGatt.kt:312) lanza `readRemoteRssi` cada 10 s pero NUNCA mira si el par contestó (`onReadRemoteRssi` con status≠OK sale sin anotar); un enlace GATT medio muerto
(par apagado/fuera de alcance sin que el stack lo cierre, supervision timeout largo) queda «conectado» horas → JS lo ve «en línea» (#48, 34 min). Los cortes que SÍ llegan ya se entregan con `evAt` real
(NexoBlePlugin.kt:293) y el nativo los emite aunque el WebView esté detrás: no hace falta cola nueva; falta que el nativo DECLARE el corte.
**Competencia:** WebSocket ping/pong con plazo (RFC 6455 §5.5), XEP-0198 ack: keepalive que no se contesta en plazo = enlace muerto.
**Cambio:** `LinkSilence.kt` (puro, JVM): por mac, `oido(mac, now)` con CUALQUIER lectura RSSI exitosa o trama recibida del par (reloj monotónico `elapsedRealtime`); `vencido(mac, now)` = sin oír > 30 s (3 latidos de 10 s).
El runnable del keepalive, antes de pedir la siguiente lectura, si `vencido` → `remLog`, `notifyListeners("onDeviceDisconnected", reason="silencio_bt")` + limpieza idéntica a la caída normal (stopKeepAlive, gattClients.remove, close) y la máquina LinkDial decide el redial. Reloj que se congela con el teléfono dormido: se mide con elapsedRealtime y, si el hueco entre dos vueltas del runnable > 3 plazos (Doze), NO se corta (se pide lectura y se da 1 vuelta de gracia: evita falsos cortes al despertar).
**Amenazas:** nada de cifrado/identidad; solo cierra un enlace propio (no se puede forzar desde fuera salvo bloqueando radio, igual que hoy). **Casos límite:** app cerrada (el nativo corta igual, closedMode no avisa pero limpia); transferencia grande (RX cuenta como oído, no se corta con datos fluyendo); BT apagado (ya cae por el adaptador); dos caminos (solo toca el enlace BT de esa mac); cola acumulada (no se toca).
**Rojas (JVM `LinkSilenceTest`):** sin oír 31 s → vencido; RSSI ok renueva; RX renueva; hueco Doze (>90 s entre vueltas) da gracia; mac distinta no se mezcla; olvidar al cerrar.
WL (Wi-Fi Direct) y relés quedan para E2b tras ver esto.
**Condición APR revisora:** onCharacteristicWrite OK y onDescriptorWrite OK también cuentan como oído (TX grande sin RX no corta); roja «escritura ok renueva».

## E2 corregido (B27, 20-12 ~10:20 UTC) — ANULA «LinkSilence»: el plazo de silencio YA existe (LinkFsm), lo rompe la gracia por reloj
**Hallazgo:** LinkFsm.kt (gemelo tests/sim/link_fsm.js) ya pregunta `lp` tras T_QUIET 15 s callado y con LP_FAILS=2 corta los dos papeles «medio_muerto» (LinkDial: espera creciente); RX cuenta como oído (LinkHost.heard). LinkSilence duplicaba eso.
**Causa raíz #48 (por código, prueba roja la confirma):** el tick de LinkHost es `mainHandler.postDelayed` (uptime: no corre con la CPU dormida). En fondo/pantalla apagada (Doze) cada plazo vence con > T_JUMP 10 s de retraso → regla 3340 «los congelados fuimos nosotros»: `fails=0` y se pregunta otra vez, SIN TOPE → con el par muerto el enlace nunca se corta mientras la pantalla siga apagada (34 min, y JS lo sigue viendo listo).
**Cambio:** contador `p.jumps` de gracias seguidas por salto SIN oír nada desde la pregunta (aliveAt ≤ lpAt). Gracia solo si `jumps < JUMP_MAX=3`; agotado el tope, ese plazo cuenta como fallo normal (→ corte con LP_FAILS). Oír cualquier cosa o una respuesta pone jumps=0. Por qué basta: la RX de BT despierta la CPU (binder), así que un par vivo se oye aunque nuestro tick llegue tarde; 3 preguntas enviadas en 3 despertares sin oír nada = muerto, no congelados nosotros. Igual en Kotlin y gemelo JS + constante en LinkConf/vectores.
**Competencia:** XEP-0198/WebSocket: el keepalive no contestado cuenta aunque el temporizador se retrase; Android `AlarmManager` vs Handler (Doze): los plazos medidos con uptime no avanzan dormido.
**Casos límite:** pantalla apagada horas con par vivo (contesta → jumps=0, sin cortes); proceso congelado 1 h una vez (S23 intacto: 1 gracia); app cerrada (mismo nativo); dos caminos (solo enlace BT de esa mac); transferencia (RX = oído).
**Rojas (vectores link_fsm.json, corren Kotlin y JS):** S23b par muerto con todos los plazos 60 s tarde → corte «medio_muerto» tras 3 gracias; S23c par vivo que contesta en cada despertar con plazos tarde → nunca corte; S23 intacto.
**k1 (CONF e72e6c2) hecho con matiz:** el camino principal escribe SIN respuesta (PluginBleSend: WRITE_TYPE_NO_RESPONSE), así que `onCharacteristicWrite` OK es acuse de la CAPA DE ENLACE, no del programa del otro (un par con la app congelada y la radio viva lo sigue dando). Por eso NO cuenta como «oído» (rompería la detección de medio muerto, que es para eso): `LinkFsm.txAck` solo pone `jumps=0` (no gasta gracias). Roja S23d.
**Conducta, peor caso (pedido revisora):** el corte necesita 3 gracias + 2 fallos = 5 vencimientos tardíos, y con la CPU dormida un vencimiento solo se evalúa cuando ALGO despierta la CPU (BT del par muerto no la despierta). Con despertares espaciados (Doze ligero ~5–15 min) el peor caso sería ~25–75 min: insuficiente solo con el tope.
**E2b (pide APR + CONF, mismo lote):** al mandar una `lp` con la app en fondo, `PARTIAL_WAKE_LOCK "nexo:lp"` con plazo duro `T_VERIFY_SLOW_MS + 2 s` (≤ 20 s), soltado en cuanto no queda ninguna `lp` en vuelo (respuesta, oído o corte; `LinkFsm.lpInFlight()`). Así, en el MISMO despertar el plazo vence a tiempo (sin salto) y cuenta: par muerto → corte ≈ 12 s tras el primer despertar de CPU (gracia 1 → lp a tiempo → fallo 1 → lp → fallo 2 → corte). Par vivo: lo suelta al llegar la respuesta (~100 ms). Mismo patrón que rxWake (15 s por mensaje, PluginAwake.kt) bajo el tope de Play de 2 h/día: aquí ≤ 20 s por despertar y solo con enlaces BT abiertos. El tope JUMP_MAX queda como red. Roja JVM de la política (cuándo tomar/soltar, puro).
**CAMBIOS 5009bf8 / CONF m1 (hecho):** `txAck` QUITADO (la escritura de la propia `lp` reiniciaba las gracias en cada pregunta); ninguna escritura entra a LinkFsm. Roja S23e = prueba JVM `escrituraNoEntraALinkFsm` (onCharacteristicWrite no toca LinkHost) + S23b. k1 queda residual (envío grande solo de salida con plazos tarde: la CPU está despierta enviando, los plazos no llegan tarde).
**Fuente wakelock en Doze (pedido revisora):** AOSP `PowerManagerService.setWakeLockDisabledStateLocked`: con `mDeviceIdleMode` (Doze ligero y profundo) solo se ignora el PARTIAL_WAKE_LOCK si el uid no está en la lista blanca y `procState > PROCESS_STATE_BOUND_FOREGROUND_SERVICE`; con BleService en primer plano el proceso está en FOREGROUND_SERVICE (menor) → el wakelock VALE en Doze. **Conducta:** sin servicio en primer plano (app cerrada sin BleService) el wakelock se ignora en Doze y queda solo la red JUMP_MAX (5 despertares). Tope `LpWakeTope` 30 tomas/hora móvil (prueba JVM LpWakeTopeTest); medido: resumen en el registro cada ≥ 10 min (tomas/negadas).

## E3 — aviso de presencia NET con la app oculta (B28, 20-12; pide APR + CONF: firma/identidad y caminos)
**Causa raíz (código):** `_presTick` (net_pres.js:135) y el tick de NetLink (net_link.js:291) salen con `visibilityState==='hidden'`: con la app
oculta NADIE publica el aviso (kind 30078, cada 100 s) y a los 300 s (`OIDO_NET_MS`, presence_clock.js:4) el par nos da por «no oído» por NET aunque
NetBg (FGS) siga suscrito y entregando. El nativo no puede publicarlo hoy: no tiene `presK` ni la llave P-256 de identidad que firma `is` (SEG-2;
sin `is` el par con `peerPi` lo rechaza, net_pres.js:147). Exportar la llave de identidad al nativo NO (agranda la superficie de la llave raíz).
**Cambio (patrón «subllave certificada», como el signed prekey de Signal / device keys de Matrix):** JS crea una subllave P-256 de presencia
(no exportable fuera del nativo: Android Keystore, alias `nexo_pres`, generada en Kotlin) y la certifica UNA vez con la identidad:
`cert = e2eSign("nexo-pres-sub|v1|" + subPub + "|" + hasta)` (hasta ≤ 7 días, se renueva al abrir). JS pasa al nativo por `configure()`: `presK`,
ventana, `cert`, `hasta`. NetBg, con la app oculta (y solo entonces: JS avisa visible/oculta), cada 100 s arma el MISMO sobre (cuerpo
`{t,v:1,pv:2,w,sub,cert,hasta}`, AES-GCM con AAD `NEXO-PRES|<ventana>`, Schnorr con la llave de ventana `HMAC(presK,'pres|'+w)`) y `is2` = firma
de la subllave sobre el mismo texto que hoy firma `is`. Receptor (`_presSigOk`): acepta `is` (identidad) como hoy, o `is2` si `cert` verifica con
la llave de identidad del contacto, `hasta` no venció y `is2` verifica con `sub`. Builds viejas lo rechazan como hoy (sin empeorar).
**Amenazas:** robo de la subllave = solo falsificar «presencia» hasta `hasta` (no mensajes, no identidad); dominio separado por prefijo; `t` ±10 min
y ventana como hoy (sin replay nuevo); sin tráfico nuevo identificable (mismo sobre, mismo intervalo). Batería: 1 publicación/100 s solo con
NetBg ya conectado (sin despertar extra; si Doze lo atrasa, se publica en la siguiente ventana de mantenimiento).
**Rojas:** net_pres (JS) «oculta 10 min → el par sigue oyéndonos» (hoy rojo: sin aviso); `is2` con cert de OTRA identidad / vencido / sub ajena →
rechazo; vector común JS/Kotlin del texto firmado y del sobre (byte a byte). **Conducta:** conectividad — con la app oculta el par sigue
contándonos como oídos por NET y no abandona el camino; app muerta (sin FGS) → sin aviso, «no oído» a los 300 s como hoy.

**E3 r1 (APR revisora 9a8e719 con condiciones):** cert/is2 solo en `_presSigOk`; is2 con dominio propio `NEXO-PRES-SUB-v1|` (no el de `is`); cert con `hasta` ≤ 7 días; `presK` nunca a registros; rojas en tests/sim/presoculta.js (P1–P7) en commit solo-tests.

## E4 (#28/#36, B35 20-12 ~19:10 UTC) — WL (socket TCP LAN): «silencio_31_s» de un lado + EOF del otro (CONF caminos)
**Causa raíz (código, LanHub.kt):** (1) el latido es `Thread.sleep(pingMs)` en un hilo sin WakeLock (:101-109): con la pantalla apagada el SO duerme la CPU del teléfono A y A deja de mandar `h:0`;
B (despierto) ve 30 s sin nada y cierra «silencio 31 s» (:145, 31 = deadMs + un tick); A al despertar lee EOF («lectura: EOFException»). La gracia por hueco (:140-144) solo protege al que DURMIÓ, no al
que espera al dormido → la pareja silencio/EOF de #28/#36. (2) `lastRx` solo avanza al completar un marco (:220): un marco grande por Wi-Fi lento no cuenta como vida. (3) `tick` escribe el ping con
`synchronized(out)` (:84): detrás de una escritura grande se bloquea y deja de vigilar las demás conexiones.
**Competencia/estándar:** XMPP CSI (XEP-0352: el cliente avisa «inactive» y el servidor relaja) + XEP-0198; MQTT keepalive 1,5× negociado; TCP keepalive (RFC 1122 §4.2.3.6) para enlaces ociosos; WebSocket ping/pong con plazo.
**Cambio (solo nativo LanHub.kt + gemelo de prueba; JS sin cambios):** (a) CSI propio: al pasar A a pantalla apagada/fondo manda `{"h":3,"z":1}` (y `z:0` al volver); B, para esa conexión, usa plazo
largo `deadDozeMs` = 10 min en vez de 30 s y deja de exigir pong; sin contar con keepalive TCP (en Android sondea a las ~2 h: condición 1 revisora / e2 validador; la protección es e1 + tope 10 min); cualquier escritura de B que falle cierra al instante (como hoy). Un par viejo sin `h:3` = conducta de hoy.
(b) Vida = cualquier byte: `lastRx` se renueva en la lectura por bloques del cuerpo del marco (no solo al terminarlo). (c) El ping usa `tryLock`: si hay escritura en curso no espera (no hace falta: salen bytes)
y el chequeo de plazos de todas las conexiones va antes de cualquier escritura.
**Amenazas:** `h:3` solo cuenta tras el saludo verificado del mismo socket (no se acepta antes: un extraño de la red no puede alargar plazos ajenos); 10 min es el tope duro (un par que miente solo retiene
su propio socket); sin datos nuevos identificables (un marco de 1 byte útil, dentro del TCP ya cifrado de extremo a extremo por la app); sin cambio de cifrado.
**Casos límite (FOCO 10):** app cerrada/muerta (no hay `z:1`: plazo 30 s de hoy, cae y otro camino sigue); A dormido 1–5 h (plazo largo + keepalive TCP: si el Wi-Fi de A cae, B lo ve por escritura fallida o
keepalive; lo pendiente sale por BT/NET, que mandan); sin red/Wi-Fi apagado (socket roto → cae); dos caminos (WL dormido no frena a BT/NET: el ruteo de JS ya no lo usa si el ✓ no llega, Z dormido);
archivo grande (los bytes renuevan: no se corta con datos fluyendo); cola acumulada (al volver, `z:0` y pong; nada se reinicia desde 0).
**Condiciones APR (revisora 7302ff7) y CONF e1–e3 (validador 44cc96d), hechas en el código:** dormido no es camino listo (quality rtt −1 / idle ≥ 30 s, `isReady` en la bandeja nativa; R7); el aviso no es vida y es del socket (R2b, R2c); tryLock no deja sin vigilar (R8).
**Rojas (JVM `LanHubDozeTest`, reloj falso):** R1 par anuncia z:1, 31 s sin nada → NO cae (hoy cae); R2 z:1 y 10 min+1 s → cae; R3 sin z:1 → cae a 31 s (igual que hoy); R4 h:3 antes del saludo → ignorado;
R5 marco de 1 MB que llega en 40 s a trozos → no cae (hoy cae); R6 escritura grande en curso → tick no se bloquea y vigila otra conexión.
**ChatStream (2.ª mitad de E4):** ya retoma archivos desde lo acusado contiguo (`ro`, ble_ack.js:500-512, ble_ack_files.js:455-481); el texto largo empieza de 0 y `_resumeOut` vive en RAM. Va como E4b
aparte tras medir E4a (no se mezcla: otro archivo y otra prueba).

**E3 r1 (APR revisora 9a8e719 con condiciones):** cert/is2 solo en `_presSigOk`; is2 con dominio propio `NEXO-PRES-SUB-v1|` (no el de `is`); cert con `hasta` ≤ 7 días; `presK` nunca a registros; rojas en tests/sim/presoculta.js (P1–P7) en commit solo-tests.

