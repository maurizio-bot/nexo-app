# Esperas de los caminos: primero los hechos, el tiempo solo como red

> **Estado (11-12-2026):** VIGENTE; 22-12: W6 ya pasa el motivo, W5 y W13 siguen igual, las demás sin comprobar (W1–W13 en `docs/PLAN_TOP3.md` filas 4 y 7; comprobación en §Aceptación). Origen: dueño 09-12 (sesión «Diagnóstico automático NEXO», diag. c283 3248
> lan→ble con c95d): «en lugar de por tiempo, por acciones; si conecta, bien; si no, se cambia, sin tiempo de espera».
> Inventario hecho sobre NEXOCHAT fc767c5. Índice: `docs/INDICE.md`.

## Regla
1. **Si hay un hecho que dice que el camino no sirve, se cambia en ese momento.** Hechos: conexión rechazada, sin ruta, mi Wi-Fi/BT
   apagado, el otro cerró el socket o el enlace (con su código), el otro avisó «me voy» / «apagué el Wi-Fi», cambio de red mío.
2. **Si el camino vuelve, se regresa a él en ese momento** (anuncio, enlace listo, relé abierto). Así no hace falta «margen por si vuelve».
3. **El tiempo solo cuando no llega ningún hecho** (corte mudo). Y no un tiempo fijo: un **latido a demanda** cuyo plazo sale de lo
   medido en ese camino (ida y vuelta real), no de una constante.
4. Nada de esto cierra caminos (ESTANDAR §1): solo cambia antes y vuelve antes.

## Parte 1 — Hechos que hoy ya existen y se ignoran (se espera el tiempo completo)
Orden = impacto para el usuario. Archivo:línea sobre fc767c5.

| # | Camino | Hecho que se pierde | Hoy | Propuesta |
|---|---|---|---|---|
| 1 | BT | `status` de `onConnectionStateChange` no llega a `LinkFsm.sync` (solo conectado sí/no, LinkFsm.kt:341) ni a JS (ble_native_events.js ~206; el servidor ni lo manda) | 8 (fuera de alcance), 19 (el otro cerró), 22, 133 se tratan igual: «caída» → rellamar | Pasar el código. 19 = cerró a propósito → no rellamar a ciegas; 8 = fuera de alcance → cambiar ya y esperar anuncio; 133 = fallo de pila → rellamar |
| 2 | BT | Lo que iba en vuelo por un enlace que se desconecta (ble_native_events.js:179-238) | Espera a que venza la ventana (3–8 s o más) | Al desconectarse, mover YA los flujos de esa dirección a otro enlace o a Wi-Fi/internet |
| 3 | BT | Cola de escritura tras una caída natural (solo `cutBothRoles` la vacía, PluginGatt.kt:364); `sendSingleChunk` trata «no conectado» como 201 (PluginBleSend.kt:272) | ~6 s por mensaje en cola; ~12 s hasta `closeStuckLink` | Vaciar la cola en la desconexión; «no conectado» = fallo inmediato, 201 = reintento |
| 4 | BT | `onDescriptorWrite` con status≠0 (PluginGatt.kt:184) | T_SETUP 6 s entero | Fallo de suscripción = corte «a_medias» al momento |
| 5 | Wi-Fi | `LanHub.connect` con ECONNREFUSED/ENETUNREACH/EHOSTUNREACH: solo WARN (LanHub.kt:126); `lanConnect` ya resolvió (PluginLan.kt:167) y lan.js:245 traga el error | Margen 2–5 s entero, reintentando cada 4 s la MISMA dirección | Evento de fallo con causa → ceder ya, borrar `addr[nx]`, barrido (start(true)) para saber la dirección nueva (el puerto es aleatorio) |
| 6 | Wi-Fi | `onLanDown` sin motivo (PluginLan.kt:68; LanHub.kt:227 solo registra) | EOF limpio (el otro cerró Nexbeat o salió de la red) = mismo trato que silencio | Pasar el motivo: EOF/RST = ceder ya |
| 7 | Wi-Fi | El otro apaga el Wi-Fi: no llega FIN; su aviso `ws` por BT (wifi_direct.js:263, :704) no lo usa lan.js; mi `onWifiStateChanged` (PluginBtState.kt:120) y `lanWatchWifi.onLost` (PluginLan.kt:251) no avisan | deadMs 30 s + margen | Escuchar el aviso `ws` del otro y mi propio Wi-Fi caído → ceder ya |
| 8 | Internet | Red `none` (net_relays.js:314) no cierra relés ni acorta PEERS_DOWN_GRACE; WebSocket JS sin plazo de conexión y `onerror` vacío (net_relays.js:119) | Relés «abiertos» y contactos «en línea» hasta `onclose`, prueba de 120 s o un envío fallido; un connect colgado bloquea el reintento | `none` = relés caídos ya (y vuelta inmediata al volver la red); plazo de conexión como el nativo (HANDSHAKE 15 s) y `onerror` = fallo |
| 9 | Puente | La caída BLE del vecino puente no avisa a gw_link; su regla de 8 s solo se mira en `gw.tick` (~15 s) (gw_link.js:368) | 15–30 s con el relé virtual «abierto» | `onLinkChange` del vecino → `_drop` al momento y buscar otro puente |
| 10 | Wi-Fi Direct | Aviso P2P de desconexión/fallo durante JOIN se ignora (PluginWifiDirect.kt:105) | 20 s | Fallo = WD_FAIL al momento → otro camino |
| 11 | Jump | Cae el enlace del siguiente salto y el `pendingAck` no se rechaza (ble_relay.js:524) | 3 s×2 (u 8 s) | Caída del salto = `_hopFail` al momento |
| 12 | BT | Keepalive: `onReadRemoteRssi` con status≠0 se descarta (PluginGatt.kt:161) | No decide nada | Fallo de RSSI = señal para lanzar el latido (Parte 2), no corte directo |
| 13 | Calidad | `calladoMalo` (BT) y `sinOkMalo` (internet) sin productor (core/ruta/calidad.js:10, :12) | Nunca dan «malo» | Alimentarlos o quitarlos |

> **#8 (internet), re-verificar antes de tocar:** el (b)9 de la APK 3294 cambió la sonda de relés (`net_relays.js`: vivo = contestó la
> pregunta o un OK).

## Parte 2 — Cortes mudos: cuándo pasan y cuándo latir
Un corte mudo no avisa. Solo se descubre preguntando («¿sigues ahí?») y viendo que no contesta. La clave es **cuándo** preguntar
(por contexto, no cada X segundos a ciegas) y **cuánto** esperar la respuesta (lo medido, no una constante).

**Cuánto esperar:** cada camino ya mide su ida y vuelta (`calidad_live`: BT `lp` ~80 ms, Wi-Fi `rtt`, relés ms por relé). Plazo del
latido = max(piso del camino, 4 × ida y vuelta típica). Ej.: BT 80 ms → ~0,5–1 s (2 fallos por las retransmisiones de la radio); Wi-Fi
local ~10–50 ms → ~0,3 s; relé de 200 ms → ~1 s. Hoy: BT 15 s callado + 6 s × 2 (peor 27 s, 51 s con MTU 23); Wi-Fi 30 s de silencio.
**Cualquier cosa que llegue del otro cuenta como latido** (ya es así): con tráfico no hace falta latir.

| Contexto (cuándo se pierde sin aviso) | Señal que lo anuncia | Latido |
|---|---|---|
| **Se aleja** (BT) | La señal baja (`pend` dB/10s negativo, RSSI cerca del límite) o falla la lectura de RSSI (#12) | Latido en ese momento; si no contesta en el plazo medido → cambiar |
| **Voy a enviar** y llevo rato sin oírle | El envío mismo | El envío es el latido: el primer ACK lo confirma. Plazo de la ventana derivado de lo medido, no 3–8 s fijos. Antes de algo pesado, latido corto primero |
| **Vuelvo a la app** (estuve en segundo plano) | `resume` (hecho mío) | Latir a la vez todos los enlaces abiertos; el que no conteste en su plazo, fuera. Hoy BACK_GRACE 15 s |
| **El otro se apaga, se queda sin batería o sale de la Wi-Fi sin avisar** | Ninguna | Solo el latido de fondo (abajo) o el siguiente envío |
| **El sistema congela la app del otro** (Doze/fabricante) | Su nativo contesta, su JS no | Latido NATIVO (Kotlin) = camino vivo; «app dormida» se maneja aparte (toque FCM), sin dar el camino por caído |
| **El router o el operador cortan** (NAT, Wi-Fi que deja de pasar datos) | Ninguna | Latido de fondo del camino; relés: prueba al enviar (ya: 3 s + 2 s) |
| **Cambio de red mío** | Evento de red (hecho) | No hace falta latir: cerrar lo de la red vieja y abrir en la nueva al momento (#8) |

**Latido de fondo** (solo para lo que ninguna señal anuncia): solo con el enlace callado y algo pendiente o el chat abierto; periodo
según el camino (BT y Wi-Fi local baratos: segundos; relés: el aviso de presencia de 100 s ya existe). Sin nada pendiente y con la app
oculta, no se late: no hay nadie esperando y se ahorra batería.

## Orden de trabajo propuesto (cuando haya candado)
1. BT #1–#4 (lo que más se usa; los 13 s–27 s de espera se notan en cada corte).
2. Wi-Fi #5–#7 (el caso del diagnóstico).
3. Internet #8 y puente #9.
4. Wi-Fi Direct #10, Jump #11, calidad #12–#13.
5. Parte 2: plazo del latido por lo medido + latido al volver a la app y al bajar la señal.
Cada uno con prueba sim «roja antes» que mida el tiempo hasta el cambio (hoy vs. después) y contraprueba de que el camino vuelve solo.

## Aceptación (plan externo de redes 3294, revisado 11-12)
> Revisado por la revisora (11-12): no son pendientes nuevos; es la lista de comprobación de los paquetes de arriba (AREAS «Orden de
> trabajo 1»). Del plan NO se adopta: 2 teléfonos físicos por bloque, 30 repeticiones por caso, CI completo antes de empezar (lo cubre
> la nocturna de 02:00) ni el bloque de 10–20 teléfonos (solo en simulación).

### A. Tiempos de aceptación por evento
| Evento | Objetivo |
|---|---|
| Error explícito de socket o enlace (con código) | Decisión ≤ 1 s |
| Camino alternativo ya listo | El envío sigue ≤ 2 s |
| Aparece un camino nuevo o vuelve uno mejor | Se reconsidera ≤ 2 s; para subir de rango hacen falta 8 lecturas (histéresis), para bajar 3; un fallo explícito no espera la histéresis |
| Archivo grande esperando un camino que aparece | Empieza ≤ 2 s |
| WebSocket que no completa la conexión | Tiempo de espera definido; no bloquea intentos siguientes |
| Reinicio con mensaje pendiente | Se reanuda sin duplicado ni pérdida |
| Jump | Custodia confirmada solo después de guardar en disco |

Estos tiempos valen para hechos explícitos y caminos ya listos, no para descubrir o montar un camino que aún no existe.

### B. Arreglos que NO se aceptan
- Bajar todos los tiempos de espera sin distinguir la causa.
- Desactivar un camino para que no falle.
- Reintentar más veces el mismo camino sin un hecho nuevo.
- Confirmar un mensaje antes de guardarlo.
- Marcar en línea a un contacto por tener su id de internet guardado.
- Duplicar la política en Kotlin y JS, o cambiar el orden de caminos dentro de un transporte (manda `elegir()`).
- `catch` vacío donde el decisor necesita el error.
- Tratar «conectado» como «entregado».
- Dar algo por arreglado solo porque se acortó un tiempo de espera.

### C. Códigos de causa (ampliación de `src/core/ruta/motivos.js`, no un catálogo nuevo)
LOCAL_RADIO_OFF, NETWORK_NONE, CONNECTION_REFUSED, NO_ROUTE, HOST_UNREACHABLE, REMOTE_CLOSED, REMOTE_OUT_OF_RANGE, GATT_STACK_FAILURE,
GATT_SUBSCRIPTION_FAILED, WIFI_DIRECT_JOIN_FAILED, SOCKET_TIMEOUT, ACK_TIMEOUT, REMOTE_APP_UNAVAILABLE, RATE_LIMITED, RELAY_REJECTED,
BRIDGE_HOP_LOST, STORAGE_COMMIT_FAILED. Cada código con su acción: abandonar el camino, reintentar el montaje, conservar el mensaje,
cambiar de camino o esperar un hecho nuevo. «App remota dormida» NO equivale a «camino caído». Al pasarlos al código: reutilizar los
motivos que ya existan con otro nombre en vez de duplicarlos.

### Registro
Si se amplía `[RUTA]` con clave=valor, que siga siendo compatible con el formato actual y con `tools/tiempos_conexion.cjs`; sin
contenido de mensajes, claves ni direcciones completas.
