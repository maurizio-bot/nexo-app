# Cambio de caminos por calidad — plan por escalones (01-12-2026, para el dueño)

> **Estado del documento (03-12):** VIGENTE · tipo: plan · E1–E4 hechos (E4 07-12, sin APK aún), falta el gemelo Kotlin · prioridad 🔴 · área: `docs/CAMINOS.md` · índice: `docs/INDICE.md`

Base: `DECISIONES_30-11.md` §7 (rangos del dueño) y `CONTRATO_CAMINOS_28-11.md` (§A.4 medidas, §B.2 tabla, §B.3 anti-oscilación,
§D.3 fase 5). Lo que YA existe: la tabla `elegir()` en modo sombra (solo anota `[RUTA-SOMBRA]`), el calendario y las causas
(`src/core/ruta/`), el Bluetooth en el nativo con prueba de vida `lp` (fase 2), el Wi-Fi con histéresis 3/8 y la llamada que reelige
camino por trama (`calls.js` `_sendFrame`). Lo que FALTA: medir la calidad (no existe `MedidasCamino`), los rangos, el aviso entre los
dos teléfonos, preparar el camino de reserva y darle el mando a `elegir()`.

Cada escalón = su prueba en `tests/sim`, su APK y una prueba corta del dueño. Costos en % del límite SEMANAL (Opus), aproximados.

| # | Escalón | Qué ve el usuario | Costo | Riesgo |
|---|---|---|---|---|
| E0 | Diseño cerrado en papel: qué se mide en cada camino, umbrales con margen, mensaje «calidad» entre los dos, qué se prepara y cuánto cuesta (escaneo, WD tumba el Wi-Fi) | nada | 2–3 % | bajo |
| E1 | Medir en tiempo real por contacto y camino: Bluetooth (RSSI suavizado, ida y vuelta del `lp`, escrituras repetidas), Wi-Fi (latido), internet (ida y vuelta al relé, tiempo a ✓✓), WD (velocidad). Sale en el diagnóstico | nada (solo diagnóstico) | 6–8 % | bajo |
| E2 | Rangos bueno / intermedio / malo con histéresis; en intermedio, aviso al otro teléfono por el camino que aún va; sin alternativa, aviso a los dos de la mala conexión | aviso de mala conexión | 5–7 % | medio |
| E3 | Preparar la alternativa en intermedio («preparar antes de soltar») y cambiar a ella en malo; `elegir()` sale de la sombra para textos y archivos (fase 5 del contrato, quitando los órdenes viejos uno a uno) | ya no se corta: cambia solo | 12–15 % | ALTO (toca todo lo que reenvía) |
| E4 | Llamada que cambia de camino sin cortarse: prepara en intermedio, cambia en malo (Bluetooth ↔ Wi-Fi ↔ internet; por internet, reconexión WebRTC) | la llamada sigue al alejarse | 8–10 % | alto |

**E4 HECHO 07-12 (sin APK aún):** `calls._link` pasa a `elegir()` los caminos en MALO (el peor de los dos teléfonos), en intermedio prepara otro (y la directa por internet aunque haya Wi-Fi), vuelve al Wi-Fi cuando los dos lo miden bueno y deja «La llamada cambia de camino sin cortarse» en el diagnóstico; prueba `llamadacamino.js` (Wi-Fi malo → Bluetooth en 8 s sin hueco > 0,7 s y regreso en 45 s; roja antes: no regresaba). Falta medirlo en teléfono al alejarse.

Total ≈ 33–43 % de una semana, unos 5–7 días de trabajo de Claude más las pruebas del dueño entre escalones (cada APK ~85 min de CI).

**Decidido por el dueño (01-12 ~14:00 México): opción B** — E0, E1 y E2 ahora; E3 y E4 tras el reinicio del sáb 06-12.

---

## E0 — Diseño (01-12)

### 1. Qué se mide en cada camino (por contacto) — lo que ya hay y lo que se añade en E1
| Camino | Señal | Hoy | E1 |
|---|---|---|---|
| Bluetooth | RSSI con el enlace abierto | se LEE cada 10 s (`PluginGatt.kt` `startKeepAlive` → `readRemoteRssi`) pero el valor se TIRA (no hay `onReadRemoteRssi`); solo hay el RSSI del escaneo (`LinkFsm` `c.rssi`), que con enlace abierto casi no se actualiza | guardar el RSSI del enlace en `LinkFsm` (media móvil α 0,3 + pendiente en dB/10 s) y sacarlo en la foto de enlaces |
| Bluetooth | ida y vuelta del `lp` | mediana de 5 (`LinkFsm` `rtts`, `rttMs` en la foto); el `lp` solo sale con el enlace callado 15 s | además, ida y vuelta de los acuses de bloque `ba` con tráfico (app, `ble_ack.js`) |
| Bluetooth | pérdida | no se cuenta | % de bloques con NACK `n` o reescritos en los últimos 60 s |
| Bluetooth | silencio | `lp` sin respuesta ×2 = medio muerto | igual + «callado con algo pendiente» |
| Wi-Fi local | ida y vuelta del latido + tiempo sin oír nada | sí (`LanHub` `rtt` EWMA, `quality()` → `nx, rtt, idle`) | leerlo cada 5 s en la app (ya está expuesto) |
| Internet (relés) | tiempo al OK del relé | sí por relé (`reles_puntos.js` `tOk`) | por contacto: el mejor relé donde el otro lee + tiempo a ✓✓ |
| Internet directo (WebRTC, llamadas) | rtt, paquetes perdidos, jitter | no | `getStats()` cada 2 s durante la llamada |
| Wi-Fi Direct | montaje y velocidad | sí (`usage_stats` `usageRecentConnect`/`usageNoteSpeed`) | igual |
| Llamada (cualquier camino) | hueco sin recibir audio | sí (`calls.js` `lastRx`, «Reconectando…» a 4 s) | igual, como señal de rango |

Diagnóstico: línea `[CALIDAD] nx carril rango señales` en cada cambio de rango y un resumen por minuto con enlace abierto.

### 2. Rangos (valores de PARTIDA; se afinan con los datos de E1 antes de E2)
| Camino | Bueno | Intermedio | Malo |
|---|---|---|---|
| Bluetooth | RSSI ≥ −80, `lp`/`ba` ≤ 1,5 s, pérdida < 10 % | RSSI −80…−90 o cayendo > 3 dB/10 s, ida y vuelta 1,5–4 s, pérdida 10–40 % | RSSI < −92, 1 `lp` sin respuesta, > 8 s callado con algo pendiente o pérdida > 40 % |
| Wi-Fi local | rtt < 300 ms y oído en el último latido | rtt 0,3–1,5 s o 1 latido sin oír | 2 latidos sin oír (el margen de hoy) |
| Internet | OK del relé < 2 s | 2–8 s o el relé del otro castigado | ningún OK en 15 s o sin red |
| Llamada | hueco < 1,5 s; WebRTC pérdida < 5 % | hueco 1,5–4 s; pérdida 5–15 % | hueco > 4 s (hoy «Reconectando…») |
Anti-brincos (contrato B.3): 3 lecturas seguidas para BAJAR de rango y 8 para SUBIR; el rango es por (contacto, camino).
PORQUÉ de la pendiente del RSSI: es lo que deja «verlo venir» (alejarse) antes de que el enlace se caiga, que es lo que pidió el dueño.

### 3. Aviso entre los dos teléfonos (E2)
- Mensaje de control `q` por el camino que aún va (y copia por internet si lo hay): `{c: carril, r: 'b'|'i'|'m', alt: [caminos que
  YO tengo ahora: lan, net, p2p, wd, gw, jump]}`, firmado como el `lp`. Se manda al cambiar de rango (tras la histéresis), no periódico.
- El otro contesta con su `q` (sus rangos y sus `alt`). Los dos calculan la MISMA alternativa con `elegir()` sobre los hechos de los
  dos; si empatan, decide el Nexbeat ID menor (la regla de la llamada de grupo).
- Sin alternativa: aviso a los dos de la mala conexión (ver la pregunta al dueño, abajo).
- E2 vive en la app (avisa con la app abierta y en llamada); el gemelo en Kotlin para la app dormida va con E3.

### 4. Preparar (E3, solo diseño aquí) — coste de cada alternativa
Wi-Fi local: comprobación cifrada (barata). Internet: abrir el relé donde el otro lee + saludo (barato, datos). Directo WebRTC: abrirlo
en la llamada al pasar a intermedio. Bluetooth: marcar (radio, 2–10 s). Wi-Fi Direct: montar el grupo TUMBA el Wi-Fi normal → solo sin
Wi-Fi ni internet útil y con batería > 30 % (E8). Puente: `rq` (barato).

### 5. Dónde vive y cómo se prueba
`src/core/ruta/calidad.js` PURO (señales → rango con histéresis; sin reloj ni red), vectores JSON para el gemelo Kotlin de E3.
Pruebas: `tests/sim/calidad.js` (rangos, histéresis, pendiente) y, en E2, un escenario de `tests/sim/mundo` «alejarse» (RSSI que baja
→ intermedio → `q` al otro → los dos eligen la misma alternativa).

### 6. Pregunta para el dueño (visual, suya)
Dónde se ve el aviso de mala conexión. Propuesta: una línea discreta bajo el nombre en la cabecera del chat («Señal débil · preparando
otro camino» / «Señal débil · sin otro camino») y, en llamada, la misma frase junto a «Reconectando…»; nada en la lista de chats.

## E1 — HECHO (01-12, sin APK propia: va en la siguiente)
- Nativo: `LinkRssi.kt` (media α 0,3 + pendiente dB/10 s, ≤ 8 lecturas en 60 s) y `onReadRemoteRssi` en el cliente GATT → evento
  `onLinkRssi` (`pend10` en décimas). Solo el papel CLIENTE lee el RSSI (Android no deja leerlo desde el servidor): el otro lado lo
  sabrá por el aviso `q` de E2. Prueba JVM `LinkRssiTest` (4).
- App: `src/core/ruta/calidad.js` (puro: rangos ble/lan/net/p2p/llamada + anti-brincos 3/2/8) y `src/ui/calidad_live.js` (cada 5 s:
  Bluetooth con la foto de enlaces + RSSI, Wi-Fi local con `lan.quality()`, llamada por su hueco y WebRTC por `call_p2p.rtt()`).
  Diagnóstico: `[CALIDAD] <nx> <camino> <de>→<a> (señales)` y `[CALIDAD] resumen` por minuto. Prueba `tests/sim/calidad.js` (Q1–Q8).
- E1b HECHO: internet por relés POR CONTACTO (mejor OK del relé donde el otro lee) y pérdida del Bluetooth (huecos del NACK al recibir).

## E2 — HECHO (01-12, va en la APK 3201)
- `cq` (control, `{type, v, ts, from, c, r, alt, re}`) al cambiar de rango ble/lan/net/p2p, por todos los caminos que haya (Wi-Fi,
  Bluetooth, internet con TTL corto como las partes de llamada); como mucho uno cada 10 s por camino salvo al caer a malo. Seguridad:
  solo vale si el camino por el que llega es de quien dice ser (enlace comprobado, Wi-Fi comprobado, internet cifrado) y si no es
  viejo (> 5 min). El otro guarda su rango (el peor de los dos manda) y contesta UNA vez con sus caminos.
- `alternativa()` (orden fijo lan > ble > p2p > net > wd > gw sobre lo que tienen los dos) = la misma en los dos teléfonos.
- Aviso al usuario SOLO si ningún camino medido con él está bueno: subtítulo del chat «⚠ Señal débil · preparando otro camino» /
  «· sin otro camino» y lo mismo en la llamada cuando está floja. Diagnóstico: `[CALIDAD] aviso a…`, `… me dice:`, `mala conexión por…`.
- Prueba `calidad.js` Q10. En E2 NO se cambia de camino (E3).

## E3 — HECHO la parte principal (01-12 noche, va en la APK siguiente a la 3204)
- **Malo → cambiar:** el resolvedor de caminos (`ble_startup.js` `_resolveDeviceIdForNexoId`, el que usan textos, archivos, Jump y
  demás) arma los caminos LISTOS en el orden de siempre (Wi-Fi local > [texto: Bluetooth] > internet > Bluetooth) y salta el que está en
  rango MALO (el peor entre lo mío y lo que me dijo él con `cq`) mientras haya otro listo que no lo esté; todos malos → el de siempre.
  Al caer a malo, lo que iba por ese camino (textos esperando ✓ y archivos que caben) pasa al nuevo con `ackSystem.relink`
  (`keepTooBig`: lo que no cabe se queda) y se reenvía lo pendiente. Al volver de malo, lo nuevo vuelve solo y los archivos pasan al
  camino rápido (`upgradeLinks`). Diagnóstico: `[CALIDAD] <nx> <camino> MALO: cambio a X`, `… en MALO, sale por X` y «cambios de camino N».
- **Intermedio → preparar** (los dos teléfonos, porque los dos se enteran por el `cq`): internet = saludo cifrado (`net.probe`);
  Bluetooth = deseo de enlace con prisa «preparar» 60 s (`_linkPrepare`, el nativo llama si está cerca); sin ninguno = búsqueda de
  ruta Jump. Nada de Wi-Fi Direct (tumba el Wi-Fi normal; va aparte). `[CALIDAD] <nx> <camino> flojo: preparo …`.
- Un «malo» que me dijo él de un enlace que después se cayó y volvió ya no cuenta (si no, saltaba el enlace nuevo hasta 2 min).
- Prueba: `tests/sim/calidad.js` Q11 (prepara en intermedio, cambia en malo, todos malos, vuelve, prepara Bluetooth, el otro dice malo).
- **FALTA de E3:** (a) el gemelo en Kotlin para la app DORMIDA (hoy decide la app abierta o en segundo plano con la app viva);
  (b) darle el mando entero a `elegir()` — **HECHO 06-12 (rama, sin subir; ver abajo)**; (c) afinar los umbrales con los `[CALIDAD]`
  reales. Luego E4 (llamada).
- **E3 (b) HECHO (06-12, rama sin subir): `elegir()` (`src/core/ruta/elegir.js`) es el ÚNICO que ordena los caminos.** Los sitios dan
  hechos y ejecutan: resolvedor (`ble_startup` `_rutaHechos`/`_rutaElegir`; por él pasan textos, archivos, `_markBleDead`, `_lanDown`,
  `_lanSoftDown`, `_netDown`, `calidad_live.cambiar`, Jump `nextHop`, Wi-Fi Direct, archivos grandes), `_lanDegraded`, `upgradeLinks`,
  `net_link.canReach` (reglas de doble salto → `internetCuenta`) y el envío de textos (directo > Jump > buzón > cola). Error tipificado
  (M9b): RADIO_APAGADA/SIN_PERMISO = cambiar ya (`_rutaError` por `nexo:ruta:error`); APP_CALLA/MTU_MINIMA/OCUPADO = esperar; el resto
  lo lleva el estado del enlace. Prueba `tests/sim/mando.js` (copia literal de cada orden viejo frente a `elegir()` en las 64 × 3
  combinaciones). Diferencias, todas con causa medida (calidad): no se manda lo del Wi-Fi degradado a un internet en MALO si el Bluetooth
  está bien; no se sube un archivo a un camino en MALO (Wi-Fi malo → internet; destino malo y Bluetooth bueno → se queda). Jump antes que
  buzón (como siempre; la tabla del contrato decía lo contrario: Jump = el otro vivo y cerca → ✓✓ ahora; buzón solo guarda).
  Diagnóstico v2: línea `CAMB` desde el mando. Pendiente: el «internet admite archivos» (`filesOk`) como hecho de `elegir()` (hoy lo
  aplican aparte `ble_relay.nextHop` y `ble_blobs`); la alternativa del aviso (`calidad.alternativa`, solo la etiqueta) con el orden de
  `elegir()`; la llamada (E4); el gemelo Kotlin dormido no ordena (manda por todos a la vez), nada que portar.
  - **Fusión con la auditoría (06-12, hallazgo 5):** la lista de orden vive en `ORDEN_TEXTO`/`ORDEN_ARCHIVO`/`ordenCaminos` (elegir.js) y
    `elegir()` saca su orden de ahí; `elegirCamino` (el segundo decisor de la auditoría) se quitó. El relevo de lo que va en vuelo
    (`ble_links._relinkPorTipo`: `_lanDegraded` con `sin:'lan'`, `_lanDown`, `calidad_live.cambiar`; `_lanSoftDown`) pregunta a
    `_rutaElegir` por tipo: un texto en vuelo va al mismo camino que un texto nuevo y nunca a la dirección vieja sin comprobar. Tabla de la
    sombra S3 = `ble.gatt`; `ORDEN_ALT = ORDEN_TEXTO`. Pruebas `mando.js` y `rutasombra.js` bloque O. Falta, de la auditoría: situación
    con puente/Jump y tipo/tamaño de archivo (L2CAP, Wi-Fi Direct: `big_file.route`, `wifi_direct.planFor`, `_sendFileBest`).
- **E3 dormida, paso 1 HECHO (02-12 madrugada, en la rama, sin subir): el Wi-Fi local en la bandeja nativa.** Dormida, lo pendiente
  salía por Bluetooth (`OutboxBle`) e internet (`NetOutbox`) a la vez, pero NO por la conexión Wi-Fi local, que `LanHub` sigue
  sosteniendo en el nativo. Caso: misma Wi-Fi sin internet (red de evento saturada, router sin salida) y fuera del alcance Bluetooth
  → ⏳ hasta abrir la app. Ahora cada conexión Wi-Fi es un enlace más de `OutboxBle` («lan:<nx>», `OutboxLan`): si la app la
  comprobó, lista; si no, reto 3A (el otro lo contesta en su nativo: `outboxLanHeard`); misma ✓✓ firmada para retirarlo; escribe en
  `lanSendExec`. Prueba `OutboxBleTest.wifiLocalDormidaSaleLoPendienteTrasElReto`; tipos OK.
  Lo que queda de la app dormida (medido leyendo el código): no hay que «cambiar de camino» porque la bandeja ya manda por TODOS a la
  vez hasta la ✓✓; el rango de calidad nativo (portar `calidad.js` a Kotlin) solo serviría para espaciar los reintentos de un
  Bluetooth malo: poco valor para el usuario, se deja para cuando un diagnóstico lo pida. El enlace Bluetooth dormido ya se rehace
  (`OutboxDial`/máquina del enlace).
