# Calidad de los caminos: qué tan definido y autónomo está cada uno (estándar de medición, 03-12-2026)

> **Estado del documento (04-12):** VIGENTE · tipo: estándar + registro · Bluetooth 49 % · prioridad 🔴 · área: `docs/CAMINOS.md` · índice: `docs/INDICE.md`

**Para qué (dueño 03-12):** que la app decida SOLA en cualquier situación. Si cada camino ya sabe qué hacer en cada momento
(descubrir, conectar, medir, notar que empeora, recuperarse, entregar dormida…), el cambio entre caminos es rápido y fiable:
solo elige entre caminos que ya se cuidan solos. Este documento mide eso casilla por casilla y se actualiza arreglo a arreglo.
Hoy se mide SOLO Bluetooth; el resto queda «pendiente».

## 1. Método y escala

**Momentos de cada camino** (las casillas; con sub-casillas cuando cambia el nivel, p. ej. app abierta vs. dormida/cerrada):
M1 descubrir/ver al otro (escaneo: cuándo, cuánto, coordinado) · M2 conectar (incluye emparejar/agregar contacto, papeles GATT
cliente/servidor) · M3 confirmar «listo de verdad» (MTU, suscripción, kx/llaves, verificación) · M4 medir la calidad (RSSI,
pérdida, velocidad, MTU, por contacto) · M5 notar que empeora o que el otro calla (prueba de vida, medio muerto, zombi, app del
otro dormida vs. radio caída) · M6 recuperarse/reconectar (un solo reconector, esperas, memoria) · M7 entregar con la app propia
dormida o cerrada y pantalla apagada · M8 convivir con muchos (cupo de enlaces, multitud) · M9 fallar con causa (errores
tipificados, diagnóstico) · M10 transferencias grandes (L2CAP, troceado, reanudación, texto largo) · M11 lo que se expone al
cambio de caminos (eventos/estado/medidas que usa el enrutador).
M12 se coordina con el otro (comparte su estado `est` y respeta la regla común; dueño 02-12, base en `docs/COORDINACION_CAMINOS.md`;
aún sin medir en Bluetooth). En el cambio entre caminos, la primera fila será C0 «conversación entre los dos».

**Nivel de cada casilla** (se sube de uno en uno; no se salta):
| Nivel | Significa |
|---|---|
| 0 | sin definir: nadie decidió qué hacer |
| 1 | definido: regla escrita (qué hacer y en cuánto tiempo) |
| 2 | hecho en código (app y/o nativo, según corresponda) |
| 3 | probado en el simulador (`tests/sim` o JVM `tests/kotlin`): una prueba lo reproduce |
| 4 | confirmado en real: pruebas del dueño/diagnósticos en ≥ 2 modelos, ESCRITO (p. ej. `docs/TIENDA.md` §2) |
| 5 | autónomo: también con la app dormida/cerrada, un solo lugar decide, tiempo meta cumplido |

**Peso por lo que vive el usuario:** frecuente ×3 · de vez en cuando ×2 · raro ×1.
**% del camino** = Σ(nivel × peso) / Σ(5 × peso).
**Meta del dueño por ahora:** cada casilla al menos en nivel 2 («hecho en código»), y de ahí subir.

Criterio estricto usado: sin regla escrita → 0; escrita sin código → 1; código sin prueba que lo cubra → 2; nivel 4 solo con
evidencia escrita (hoy `docs/TIENDA.md` §2 tiene el registro VACÍO, así que ninguna casilla pasa de 3).

## 2. Resumen por camino

Orden acordado: Bluetooth primero; después, de lo más leve a lo más pesado.
| # | Camino | % | Casillas < 2 | Estado |
|---|---|---|---|---|
| 1 | Bluetooth | **49 %** (142 / 290) | 9 de 31 | medido (§3), al día 04-12 |
| 2 | Wi-Fi local | — | — | pendiente |
| 3 | Wi-Fi Direct | — | — | pendiente |
| 4 | Internet | **58 %** (87 / 150) | 0 de 12 | medido 04-12 (§6) |
| 5 | Puente (Jump) | — | — | pendiente |
| 6 | Internet prestado (`net.gw`) | — | — | pendiente |
| 7 | Cambio entre caminos | — | — | pendiente |

## 3. BLUETOOTH

Fuentes (no se repiten aquí): `docs/PLAN_BLUETOOTH_28-11.md` (§5 especificación, §5.8 constantes, §6 matriz S1–S24, §7 pasos:
0–5 hechos —el 4 «un solo escáner» el 06-12 (M1c)—; 6 «cierre» NO), `docs/CONTRATO_CAMINOS_28-11.md` §A.8 «Bluetooth (`ble`)» y §B.2.2
(M2 zombi, M3 MTU mínima, M4 app oculta), `docs/CAMBIO_CAMINOS_PLAN.md` (E1–E3 hechos; E4 no), `docs/DECISIONES_30-11.md` §3
(calendario de escaneo), `docs/EDC_LIMITES.md`, `docs/CAMINOS.md` §6. Constantes: `LinkConf.kt` (espejo `tests/sim/linkconf.json`).
Rutas nativas abreviadas: `…/ble/` = `plugins/nexo-ble/android/src/main/java/com/nexo/ble/`.

| Momento | Peso | Nivel | Evidencia | Hueco para subir de nivel |
|---|---|---|---|---|
| **M1a** Escaneo con la app a la vista (calendario por contacto, cupo 4+1/30 s, regla Coded) | frecuente ×3 | 3 | `src/ui/scan_cal.js`, `…/ble/PluginScan.kt`, Coded en `LinkFsm.kt:130`; pruebas `scancal`, `scancupo`, `scanhold`, `codedscan`, `btcerca` | 4: misión escrita en ≥ 2 modelos; 5: un solo escáner (M1c) — **hecho 06-12**; falta la regla Coded nativa |
| **M1b** Escaneo con la app oculta/cerrada | frecuente ×3 | 3 | `OutboxDial.kt` (plan oculto), `PluginBackground.kt`, `BleSinApp.kt` + `OutboxWake`; `OutboxDialTest`, `SinAppDialTest`, `ScanBookTest` | 5: mismo planificador que con la app abierta — **06-12 el mismo escáner** (BANDEJA en `ScanPlan`; el cuándo sigue en `OutboxDial`) |
| **M1c** Un solo escáner (`ScanPlan`: quién pide, cuánto, cupo de todo el proceso, ritmo con transferencia) | de vez en cuando ×2 | 3 | 06-12 paso B: `…/ble/ScanRunner.kt` (UN `startScan`, UN callback que reparte a la app, `BleSinApp` y la búsqueda rápida) + `ScanHub.kt` (puro) + `ScanPlan.kt` (nuevos de una vez: CALENDARIO, BANDEJA, RAPIDA). Piden: la app (`ble_conn_scan.js` calendario/presencia/puente, «Agregar»/«Buscar a…»), `PluginBackground.outboxDialStep`, `BleSinApp.dialStep`, `PluginRx.quickScanForNexoId`. Fuera: la ventana 5/30 s y el freno de 8 s de la app, su reintento tras `onScanFailed`, el aplazado por transferencia (hasta 3 min → ≤ 60 s). **Decisión del dueño 06-12:** la búsqueda calmada (calendario `scan_cal.js` y bandeja nativa `OutboxDial`) PARA a los 30 min (antes, cada 5 min sin fin); vuelve con una ocasión nueva (abrir la app, enviar, red, Bluetooth, seek nuevo); con prisa la bandeja no tiene tope (DECISIONES_30-11 §3.5). Pruebas: `ScanHubTest`, `ScanPlanTest`/`scanplanvec` (caso nuevo), `SinAppDialTest` (tope 30 min), `scancupo` (reescrita: 1 h al azar, nunca un 6.º; contraprueba «cada uno por su cuenta» pasa el límite), `scanfenix`, `vopr`, `scancal`, `scanhold`, `esperas` | 4: regla Coded en el nativo (sigue en la app: `codedscan`); misión escrita en ≥ 2 modelos |
| **M2a** Conectar con la app viva (un solo reconector, desempate por NEXO ID, ceder el paso, medio abierto, servidor que se rehace) | frecuente ×3 | 3 | `LinkDial.kt`, `LinkHost.kt`, `HalfOpenPolicy.kt`, `ServerFlapPolicy.kt`; `linkdialvec`, `gattreabre`, `LinkDialTest`, `HalfOpenPolicyTest`, `ServerFlapPolicyTest` | 4: misión escrita |
| **M2b** Conectar con la app cerrada (`BleSinApp`/`SinAppLinks`) y adopción al abrir | de vez en cuando ×2 | 3 | `BleSinApp.kt:43`, `SinAppLinks.handOver`, `adoptClientLinksFrom`; `clientesigue` (paso 5), `SinAppDialTest` | 5: que `BleSinApp` corra `LinkHost` (hoy otro reconector: `OutboxDial`) |
| **M2c** Emparejar/agregar a un cercano (solicitud por Bluetooth) | raro ×1 | 3 | `src/ui/ble_near_req.js`; `solicitudcerca` | 4: misión escrita |
| **M2d** Emparejar con MTU 23 (kx 60 s, aceptación antes del kx, solicitud repetida al rehacer enlace) | raro ×1 | 3 | commits `8234e1a` y `0aa8b1e`; **03-12: prueba propia en el CI**: `btcopias.js` C0 (agregar con MTU 23 en `native_mock`, a la primera) | 4: medido en teléfonos reales (diagnóstico «enlaces a MTU 23» + agregados que terminan) |
| **M3a** «Listo» verificado (servicios, MTU real, suscripción, `lp` contestado; 18 s con MTU 23) | frecuente ×3 | 3 | `LinkFsm.kt` (`verifyMs` :436), `LinkLp.kt`, `T_SETUP/T_VERIFY(_SLOW)`; `linkvista`, `lpvida` (S8, S14), `link_fsm`, `mtuaviso`, `LinkFsmTest` | 4: misión escrita |
| **M3b** `kx`/`sessionSync` UNA vez por época del enlace (no repetir al volver a la app) | de vez en cuando ×2 | 2 (APK 3210) | plan §5.5; **03-12 hecho en código**: `_linkGreetSync` (una «ss» por vida del enlace; al volver a la app solo `chat_nav` con su calma); el `kx` ya era 1 por época (`_linkEpoch` + 15 s de `_sendKx`); prueba `sssaludo.js` (antes 2 «ss» al reconectar y 1 con el chat igual; ahora 1 y 0) | pasa a 2 cuando salga en una APK funcional |
| **M4a** Calidad con la app viva (RSSI del cliente, ida y vuelta del `lp`, pérdida por NACK, MTU) | de vez en cuando ×2 | 3 | `LinkRssi.kt`, `PluginGatt.kt:159/321`, `src/core/ruta/calidad.js`, `src/ui/calidad_live.js`; `calidad` Q1–Q8, `mtu23`, `LinkRssiTest` | 4: afinar umbrales con `[CALIDAD]` reales (E3 c) |
| **M4b** Velocidad por contacto (hoy L2/WD «del día», no por contacto) | raro ×1 | 2 (APK 3210) | contrato §A.8; **03-12 hecho en código**: `usage_stats.js` guarda la velocidad por contacto (`usagePeerSpeed`, media móvil, 7 días, ≤ 300) y `NEXO_recentSpeed(via, dir, quién)` la usa antes que la del día; `l2_fast.fasterThanWd(deviceId)` y el montaje de Wi-Fi Direct (`_slowSetup`, `planFor`) deciden con ESE contacto; prueba `velcontacto.js` | pasa a 2 con la APK; falta mostrarla en el diagnóstico |
| **M4c** Calidad con la app dormida (rango nativo) | raro ×1 | 1 | `CAMBIO_CAMINOS_PLAN.md` E3: «portar `calidad.js` a Kotlin… se deja» | ✅ 03-12: `OutboxDial` rachas + señal (`OutboxDialRachaTest`) |
| **M5a** Prueba de vida, medio muerto, zombi, «app dormida» (`aw`) vs. radio caída — app viva o en fondo | frecuente ×3 | 3 | `LinkLp.kt`, `LinkFsm.kt`, `SinAppCore.kt:174` (contesta `lpa aw:0`), `T_QUIET/LP_FAILS/T_JUMP`; `lpvida` (S3, S8, S11, S23), `idle`, `link_fsm` (zombi falso app dormida), `xferstuck`, `LinkLpTest` | 4: misión escrita |
| **M5b** Notar que el otro calla con MI app CERRADA (servicio `BleSinApp`) | de vez en cuando ×2 | 1 | plan §5.5 «la misma máquina»; paso 5: «`BleSinApp` no corre `LinkHost`»; solo `HalfOpenPolicy` al montar | ✅ 03-12: `SinAppVida.kt` + `SinAppCore.vidaTick` + repaso 5 s en `BleSinApp` (`SinAppVidaTest`) |
| **M6a** Reconectar: un reconector, Full Jitter, memoria, congelado 10/20/40/60 min, «hasta verlo de nuevo» | frecuente ×3 | 3 | `LinkDial.kt:103`, `LinkMemory.kt:79-94`; `linkmemvec`, `linkdialvec`, `lpvida`, `btonoff`, `deadbt`, `LinkMemoryTest` | 4: misión escrita (casos tablet/Vivo S12–S13) |
| **M6b** Reconectar con la app cerrada | de vez en cuando ×2 | 3 | `OutboxDial.kt`, `BleSinApp.kt`; `SinAppDialTest`, `OutboxDialTest` | 5: un solo reconector (`LinkHost` también ahí) |
| **M7** Entregar con mi app dormida/cerrada y pantalla apagada | frecuente ×3 | 3 | `OutboxBle.kt`, `SinAppCore.kt`, `BleSinApp.kt`, `XferAwake.kt`; `OutboxBleTest`, `SinAppCoreTest`, `clientesigue`, `wakebt`, `resumeciego` | 4: misión escrita (condición «pantalla apagada»); 5: un decisor |
| **M8a** Tope de enlaces (6 / 4 por cercanía, desalojo) | raro ×1 | 3 | `LinkCap.kt` en `PluginLinks.kt`; `linkcapvec`, `multitud`, `LinkCapTest` | 4: medir en campo |
| **M8b** Vagón: 40 se cortan a la vez y vuelven (reintentos repartidos, S24 del plan) | raro ×1 | 3 | `T_REDIAL_MS` con azar en `LinkDial.kt:103`; **03-12: `vagon.js` en el CI** (40 teléfonos × 3 contactos, reconector real): de una en una, 120/120 pares vuelven, tL p90 5,6 s. Medido: el «≤ 3 conexiones en el peor segundo» del plan no aplica contando las que se RECIBEN (4–5) y el azar del reintento casi no cambia nada: reparten «llama el menor» y «de una en una» | 4: un vagón real (dueño) |
| **M8c** Modo multitud/EDC (prioridad de contactos con hueco reservado, «modo multitud» de radio) | raro ×1 | 1 | `EDC_LIMITES.md` cambios 2 y 6 (sin hacer); hechos 4, 5 y 10 (`ScanBook`, `escaneotanda`, buscar a los tuyos) | código de los cambios 2 y 6 |
| **M9a** Causas internas de la máquina (conexión, sin servicio, medio muerto, vida corta, BT apagado) | de vez en cuando ×2 | 3 | `LinkMemory.Fail`, `LinkFsm.Cut(why)`; `btoff`, `btoffsilencio`, `btonoff`, `lpvida` | 4: misión escrita |
| **M9b** Error tipificado hacia el enrutador (`ErrorCamino`, causas A.6: `APP_CALLA`, `MTU_MINIMA`, `RADIO_APAGADA`…) | de vez en cuando ×2 | 2 | **03-12 hecho en código**: `motivos.deBluetooth`, `src/ui/bt_fallos.js` (por contacto, 20 / 24 h, evento `nexo:ruta:error`), apuntado en `_linkLost`, `_markBleDead` y el aviso de MTU 23; diagnóstico «fallos BT 24 h»; prueba `btfallos.js` | 3: que `elegir()` lo use para esperar o cambiar (E3, mando entero) |
| **M9c** Medidas del diagnóstico §5.7 (reconexiones/min, tiempo hasta listo, cortes innecesarios, enlace repetido) | raro ×1 | 2 (APK 3210) | 03-12: `LinkFsm.stats` (de conectado a listo, reconexiones < 10 min, cortes nuestros de listos por motivo, repetido) + congelados de `LinkDial`; `getLinkStats` → diagnóstico «medido por el nativo» (`ble_base.js linkStatsLines`); `LinkStatsTest`, `linkstats.js`. 03-12 noche: también en el RESUMEN DIARIO (`usageNoteLinkStats`, la última foto del día sin nombres; `usage.js` nativo_en_resumen). 06-12 (M1c paso B): escaneos de TODO el proceso por 30 s (máx.), por hora, por quién, peticiones que esperaron su turno (motivo: cupo/transferencia/fallo), quién pide ahora y si hay transferencia (`ScanHub.stats` → `getLinkStats.scan` → `linkStatsLines`; `linkstats.js`) y en el resumen diario | — |
| **M10a** Archivos medianos por L2CAP y grandes de disco a disco | de vez en cuando ×2 | 3 | `src/ui/l2_fast.js`, `BigFile.kt`, `PluginFiles.kt`; `l2mediano`, `BigFileTest` | 4: misión escrita |
| **M10b** Troceado con reanudación y MTU mínima (no martillar 20 bytes) | de vez en cuando ×2 | 3 | `ble_ack_resume.js`, `ble_ack_bt.js`; `filetinymtu`, `resumeciego`, `xferstuck`, `btcopias`, `colabt` | 4: misión escrita |
| **M10c** Texto largo ENTERO por Bluetooth | de vez en cuando ×2 | 1 | hecho en `9a3b00d`, QUITADO en `c52fd24` (rompió 6 escenarios del CI 3206) | ✅ 03-12: rescate entero solo en el atasco (`_btWholeRescue`) + `bgOnlyIds` nativo (`btlargo.js`) |
| **M10d** Avance y reanudación NATIVOS del L2CAP | raro ×1 | 1 | contrato §A.8 «L2: falta avance nativo; reanudación»; §B.2.2 M4: L2 espera a la app (por diseño). **03-12 noche: REANUDACIÓN hecha** (`PayloadNet.Partials`, `have`/`from`, `L2_CUT`; `l2mediano.js` cortado, `PayloadResumeTest`) | evento de avance |
| **M11a** Lo que ve el enrutador con la app viva (`onContactLink`/`getLinkSnapshot`, vista JS, `cq`, malo → cambio) | de vez en cuando ×2 | 3 | `NexoBlePlugin.kt:617-646`, `src/ui/ble_link_view.js`, `_resolveDeviceIdForNexoId`; `linkvista`, `calidad` Q10–Q11 | faltan en la foto `quality/congested/stats` de §5.6 (hoy en JS) |
| **M11b** Gemelo en Kotlin del cambio de caminos (app dormida) | raro ×1 | 1 | E3 «FALTA (a)»; hoy la bandeja nativa manda por todos a la vez | decisor nativo con el rango del camino |
| **M11c** Un solo decisor `elegir()` (hoy ~10 sitios) | de vez en cuando ×2 | 1 | E3 «FALTA (b)», auditoría F5 | quitar los órdenes viejos uno a uno |
| **M11d** Llamada que cambia de camino (E4) | raro ×1 | 1 | `CAMBIO_CAMINOS_PLAN.md:17` (E4, para tras el reinicio) | hacerlo en `calls.js`/`ble_callroute.js` |

**Cuenta (04-12, APK 3219):** Σ peso = 58 → máximo 290; Σ nivel×peso = 142 → **49 %**. En nivel ≥ 2: 22 de 31 casillas. Ninguna en 4 ni en 5.

## 4. Huecos de Bluetooth para llevar todo a nivel 2 (de lo más chico a lo más grande)

| # | Hueco (casilla) | Por qué importa (qué vive el usuario) | Tamaño | Archivos probables |
|---|---|---|---|---|
| 1 | **M3b** `kx` una vez por época | de vez en cuando (cada vuelta a la app): se repite el intercambio de llaves (tráfico y espera en enlaces lentos) | chico | **HECHO en código 03-12** (`ble_native_events.js _linkGreetSync`, `ble_startup.js`, `chat_nav.js`; `sssaludo.js`); en la APK 3210 |
| 2 | **M4b** velocidad por contacto | de vez en cuando: elegir L2/WD con la velocidad de ESE teléfono, no la del día | chico | **HECHO en código 03-12** (`usage_stats.js`, `l2_fast.js`, `wifi_direct.js`; `velcontacto.js`); en la APK 3210 |
| 3 | **M9c** medidas §5.7 en el diagnóstico | de vez en cuando (para nosotros): sin ellas no se sabe si reconecta de más ni cuánto tarda en estar listo | chico–mediano | `LinkFsm.kt`, `LinkDial.kt`, `NexoBlePlugin.kt`, `diag_state.js` — **HECHO 03-12** (resumen diario y diagnóstico) |
| 4 | **M9b** errores tipificados A.6 desde Bluetooth | de vez en cuando: el enrutador sabe si esperar o cambiar ya (MTU mínima, app que calla, radio apagada) | mediano | `src/core/ruta/motivos.js`, `ble_send.js`, `ble_ack_bt.js`, `LinkMemory.Fail` — **HECHO 03-12** (`motivos.js`, `bt_fallos.js`) |
| 5 | **M1c** un solo escáner (paso 4) | frecuente: menos escaneos repetidos y nada de «Android nos tacha»; base para multitud | mediano | `ScanPlan.kt`, `PluginScan.kt`, `BleSinApp.kt`, `ble_conn_scan.js`, `scan_cal.js` — **HECHO 06-12** (paso A 03-12: `ScanHub.kt`, cupo; paso B: `ScanRunner.kt`, `ScanPlan` decide todos los escaneos) |
| 6 | **M5b** prueba de vida con la app cerrada | de vez en cuando: con mi app cerrada, un enlace zombi retiene lo pendiente hasta que el sistema lo tumba | mediano | `BleSinApp.kt`, `SinAppLinks`, `LinkLp.kt` (o `LinkHost` en el servicio: paso 5 restante) — **HECHO 03-12** (`SinAppVida.kt`) |
| 7 | **M10d** avance/reanudación nativos del L2CAP | de vez en cuando: un archivo mediano cortado a la mitad vuelve a empezar | mediano | `l2_fast.js`, `PluginFiles.kt`, `BigFile.kt` — **HECHO 03-12** (`PayloadNet.Partials`, reanuda el resto); falta solo el evento de avance (sin pantalla que lo use) |
| 8 | **M4c** calidad nativa con la app dormida | raro: espaciar reintentos de un Bluetooth malo con la app dormida | mediano | `calidad.js` → Kotlin, `OutboxBle.kt` — **HECHO 03-12** (`OutboxDial` espacia 60 s/3 min/5 min) |
| 9 | **M10c** texto largo ENTERO por Bluetooth | de vez en cuando: textos largos lentos y con reanudaciones en enlaces lentos | mediano–grande | `ble_ack.js`, `ble_ack_bt.js` (rehacer `9a3b00d` con los 6 escenarios del CI 3206 en verde) — **HECHO 03-12** (entero una vez si no avanza, `_btWholeRescue`) |
| 10 | **M8c** multitud/EDC | raro hoy, central en EDC/transporte: no quedarse sin hueco para los propios | grande | `LinkCap.kt`, `ScanPlan.kt`, `EDC_LIMITES.md` cambios 2 y 6 |
| 11 | **M11b** gemelo Kotlin del cambio de caminos | de vez en cuando: con la app dormida decide la bandeja «por todos», sin rango | grande | `OutboxBle.kt`, nuevo `Calidad.kt`, `NetOutbox.kt` |
| 12 | **M11c** mando entero a `elegir()` | frecuente (indirecto): dos sitios que deciden distinto = casos sin dueño | grande | `ble_startup.js` (resolvedor), `src/core/ruta/`, `_markBleDead`, `relink`, `upgradeLinks` |
| 13 | **M11d** llamada que cambia de camino (E4) | de vez en cuando: la llamada se corta al alejarse | grande | `calls.js`, `ble_callroute.js`, `call_p2p` |

03-12: **M2d** y **M8b** subieron a 3 (`btcopias.js` C0 y `vagon.js` en el CI).

## 6. INTERNET (`net`: relés, Tor, toque FCM, escucha nativa) — medido 04-12

Fuentes: `docs/INTERNET.md`, `docs/CONTRATO_CAMINOS_28-11.md` §A «Internet — fase 1» y §B.5, `docs/FCM.md`. Código: `src/net/`
(`net_link.js`, `net_publish.js`, `net_relays.js`, `net_cal.js`, `net_wake.js`, `net_tor.js`), `src/core/ruta/` (`calendario.js`,
`reles_puntos.js`, `motivos.js`, `contacto_ruta.js`) y en Kotlin `NetBg*.kt`, `NetOutbox.kt`, `RelayPolicy.kt`, `FcmWakePolicy.kt`, `Tor*.kt`.
La fase 1 del contrato (B.5.1–B.5.6) está HECHA en código: anuncio de dónde leo (`lr`/`lv` en el saludo), publicar donde lee el otro,
puntos por relé, cupo por relé, escucha de todos también en el nativo (`CELL_READ_RELAYS = 99`), castigo del relé respetado en Kotlin,
toque FCM degradado (`td`). El calendario (`net_cal.js`) manda en lo que se vuelve a subir.

| Momento | Peso | Nivel | Evidencia | Hueco para subir de nivel |
|---|---|---|---|---|
| **M1** Ver al otro (saludo al abrir y cada minuto, «en línea» < 150 s, anuncio de dónde lee) | frecuente ×3 | 3 | `net_link.js` (`UP_MS`, `myReads`); `saludonuevo`, `sssaludo`, `saludoreparto`, `leeen`, `leoversion`, `internetlisto`, `NetBgSaludoTest` | 4: misión escrita |
| **M2** Conectar (relés con NIP-42, reservas en segundos, Tor directo) | frecuente ×3 | 3 | `net_relays.js`, `net_tor.js`, `TorRoute.kt`; `netconn`, `relaytls`, `tordefault`, `torsiempre`, `torkeep`, `LanHubTorTest`, `TorRouteTest` | 4 |
| **M3** «Listo» de verdad con ESE contacto | frecuente ×3 | 2 | `canReach` = saludo < 150 s + algún relé abierto (`net_link.js:276`) | **04-12 HECHO** (`net_link.canReach`: con su anuncio, listo solo con ≥ 1 de SUS relés abierto y sin pausa; si no, abre uno suyo; `leeen` E7) |
| **M4** Medir la calidad (puntos por relé: % OK, tiempo hasta OK, castigos 24 h) | de vez en cuando ×2 | 3 | `reles_puntos.js`, `net_publish._relayScore`; `calvectores`, `cuporele` | por contacto: ✅ 04-12 en el cuadre (`diag_cuadre.js` `tv`); 4 tras misión |
| **M5** Notar que empeora (relé mudo, trabado, que pierde, el otro calla) | frecuente ×3 | 3 | `relaymudo`, `relaytrabado`, `silenciorele`, `netsilence`, `relayflap`, `textoatorado` | 4 |
| **M6** Recuperarse (pausas 20 s→10 min, castigo, política 6 h, reservas) | frecuente ×3 | 3 | `net_publish.js`, `RelayPolicy.kt`; `relepausa`, `relelimita`, `politicareles`, `rechazoreles`, `NetBgBackoffTest`, `RelayPolicyTest` | 4 |
| **M7** Entregar con la app dormida/cerrada (escucha nativa, bandeja nativa, toque FCM) | frecuente ×3 | 3 | `NetBg.kt`, `NetOutbox.kt`, `net_wake.js`; `fcmwake`, `wakesched`, `wakeopen`, `bigwake`, `NetBgSinAppTest`, `NetOutboxTest` | 5: un solo decisor también dormido (M11b de §3) |
| **M8** Muchos contactos / relés que limitan (cupo por relé, saludos repartidos) | de vez en cuando ×2 | 3 | `cupoPorMin`, `_quotaWait`; `cuporele`, `toperele`, `saludoreparto`, `resumestorm` | 4 |
| **M9** Fallar con causa (`motivos.deRele`, por qué falló el nativo) | de vez en cuando ×2 | 3 | `motivos.js:45`; `relepausa`, `NetBgFailWhyTest` | 4 |
| **M10** Grandes (trozos 16 KB, buzón 5 MB, Tor, archivos solo con Wi-Fi) | de vez en cuando ×2 | 3 | `blob_mailbox.js`, `NetChunkSpool.kt`; `bignet`, `bigtor`, `netfileauto`, `NetOutboxFilesTest` | **grande**: archivos 1–2 GB directo por WebRTC (`PLAN_CAPACIDAD_27-11.md` §2) |
| **M11** Lo que ve el enrutador (`canReach`, `filesOk`, `gwOnly`, prestar por BT ≠ internet) | de vez en cuando ×2 | 3 | `net_link.js:275-293`; `calnet`, `gwrelebueno`, `puente*` | un solo `elegir()` (M11c de §3, grande) |
| **M12** Coordinarse (`est` y avisos en el saludo: `td` toques degradados, `lm` ahorro de batería, `lr` lecturas) | de vez en cuando ×2 | 3 | `net_link.js:434/602`, `net_wake.js:36-62`; **04-12: `tocadeg`** (D1–D4) | 4: misión escrita |

**Cuenta:** Σ peso = 30 → máximo 150; Σ nivel×peso = 87 → **58 %**. Todas las casillas en nivel ≥ 2 (11 en 3); ninguna en 4 ni 5 (sin misiones escritas).

**Huecos de internet, de chico a grande:** (1) ✅ 04-12 prueba de `td` (`tocadeg`); (2) ✅ 04-12 M3 «listo» según los relés que lee él (`leeen` E7);
(3) ✅ 04-12 calidad por contacto en el diagnóstico (cuadre: «texto hasta ✓✓ (media)» por contacto y camino, sin el tiempo con la app atrás; `sincro`); (4) archivos grandes directos por WebRTC (grande, §2 del plan de capacidad);
(5) relé propio / TURN (espera ingresos, decisión del dueño 16-11).

## 5. Cómo se actualiza

Al cerrar cada arreglo: subir el nivel de su casilla (con la evidencia: archivo y prueba), recalcular el % del camino y la fila del §2.
