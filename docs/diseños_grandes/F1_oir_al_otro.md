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
