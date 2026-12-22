# Calidad de los caminos: qué tan definido y autónomo está cada uno (estándar de medición, 03-12-2026)

> **Estado del documento (04-12):** VIGENTE · tipo: estándar + registro · Bluetooth 49 % · Wi-Fi local 47 % · WD 45 % · puente 50 % · `net.gw` 52 % · cambio 62 % · prioridad 🔴 · área: `docs/CAMINOS.md` · índice: `docs/INDICE.md`

**Para qué (dueño 03-12):** que la app decida SOLA en cualquier situación. Si cada camino ya sabe qué hacer en cada momento
(descubrir, conectar, medir, notar que empeora, recuperarse, entregar dormida…), el cambio entre caminos es rápido y fiable:
solo elige entre caminos que ya se cuidan solos. Este documento mide eso casilla por casilla y se actualiza arreglo a arreglo.
Medidos todos los caminos (Bluetooth 03/04-12, internet 04-12, el resto y el cambio 06-12).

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
| 2 | Wi-Fi local | **47 %** (91 / 195) | 7 de 19 | medido 06-12 (§7) |
| 3 | Wi-Fi Direct | **45 %** (97 / 215) | 9 de 21 | medido 06-12 (§8) |
| 4 | Internet | **58 %** (87 / 150) | 0 de 12 | medido 04-12 (§6) |
| 5 | Puente (Jump) | **50 %** (100 / 200) | 5 de 18 | medido 06-12 (§9) |
| 6 | Internet prestado (`net.gw`) | **52 %** (98 / 190) | 4 de 17 | medido 06-12 (§10) |
| 7 | Cambio entre caminos | **62 %** (80 / 130) | 1 de 12 | medido 06-12 (§11) |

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
| **M2a** Conectar con la app viva (un solo reconector, desempate por Nexbeat ID, ceder el paso, medio abierto, servidor que se rehace) | frecuente ×3 | 3 | `LinkDial.kt`, `LinkHost.kt`, `HalfOpenPolicy.kt`, `ServerFlapPolicy.kt`; `linkdialvec`, `gattreabre`, `LinkDialTest`, `HalfOpenPolicyTest`, `ServerFlapPolicyTest` | 4: misión escrita |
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
| **M9b** Error tipificado hacia el enrutador (`ErrorCamino`, causas A.6: `APP_CALLA`, `MTU_MINIMA`, `RADIO_APAGADA`…) | de vez en cuando ×2 | 2 | **03-12 hecho en código**: `motivos.deBluetooth`, `src/ui/bt_fallos.js` (por contacto, 20 / 24 h, evento `nexo:ruta:error`), apuntado en `_linkLost`, `_markBleDead` y el aviso de MTU 23; diagnóstico «fallos BT 24 h»; prueba `btfallos.js` | 3: HECHO 06-12: `elegir()` lo usa (RADIO_APAGADA/SIN_PERMISO cambian ya por `_rutaError`; APP_CALLA/MTU_MINIMA esperan); `mando.js` P6/I4 |
| **M9c** Medidas del diagnóstico §5.7 (reconexiones/min, tiempo hasta listo, cortes innecesarios, enlace repetido) | raro ×1 | 2 (APK 3210) | 03-12: `LinkFsm.stats` (de conectado a listo, reconexiones < 10 min, cortes nuestros de listos por motivo, repetido) + congelados de `LinkDial`; `getLinkStats` → diagnóstico «medido por el nativo» (`ble_base.js linkStatsLines`); `LinkStatsTest`, `linkstats.js`. 03-12 noche: también en el RESUMEN DIARIO (`usageNoteLinkStats`, la última foto del día sin nombres; `usage.js` nativo_en_resumen). Falta: escaneos por 30 s del nativo (va con M1c, ScanPlan) | — |
| **M10a** Archivos medianos por L2CAP y grandes de disco a disco | de vez en cuando ×2 | 3 | `src/ui/l2_fast.js`, `BigFile.kt`, `PluginFiles.kt`; `l2mediano`, `BigFileTest` | 4: misión escrita |
| **M10b** Troceado con reanudación y MTU mínima (no martillar 20 bytes) | de vez en cuando ×2 | 3 | `ble_ack_resume.js`, `ble_ack_bt.js`; `filetinymtu`, `resumeciego`, `xferstuck`, `btcopias`, `colabt` | 4: misión escrita |
| **M10c** Texto largo ENTERO por Bluetooth | de vez en cuando ×2 | 1 | hecho en `9a3b00d`, QUITADO en `c52fd24` (rompió 6 escenarios del CI 3206) | ✅ 03-12: rescate entero solo en el atasco (`_btWholeRescue`) + `bgOnlyIds` nativo (`btlargo.js`) |
| **M10d** Avance y reanudación NATIVOS del L2CAP | raro ×1 | 1 | contrato §A.8 «L2: falta avance nativo; reanudación»; §B.2.2 M4: L2 espera a la app (por diseño). **03-12 noche: REANUDACIÓN hecha** (`PayloadNet.Partials`, `have`/`from`, `L2_CUT`; `l2mediano.js` cortado, `PayloadResumeTest`) | evento de avance |
| **M11a** Lo que ve el enrutador con la app viva (`onContactLink`/`getLinkSnapshot`, vista JS, `cq`, malo → cambio) | de vez en cuando ×2 | 3 | `NexoBlePlugin.kt:617-646`, `src/ui/ble_link_view.js`, `_resolveDeviceIdForNexoId`; `linkvista`, `calidad` Q10–Q11 | faltan en la foto `quality/congested/stats` de §5.6 (hoy en JS) |
| **M11b** Gemelo en Kotlin del cambio de caminos (app dormida) | raro ×1 | 1 | E3 «FALTA (a)»; hoy la bandeja nativa manda por todos a la vez | decisor nativo con el rango del camino |
| **M11c** Un solo decisor `elegir()` (hoy ~10 sitios) | de vez en cuando ×2 | 1 | E3 «FALTA (b)», auditoría F5 | **06-12 HECHO en la rama**: resolvedor, `_lanDegraded`, `upgradeLinks`, `canReach` (`internetCuenta`) y envío piden a `elegir()`; prueba `mando.js`. Falta: `filesOk` como hecho, alternativa del aviso, llamada (E4) |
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
| 12 | **M11c** mando entero a `elegir()` | frecuente (indirecto): dos sitios que deciden distinto = casos sin dueño | grande | `ble_startup.js` (resolvedor), `src/core/ruta/`, `_markBleDead`, `relink`, `upgradeLinks` — **HECHO 06-12 en la rama** (`elegir.js`, `mando.js`) |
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

## 7. WI-FI LOCAL (`lan`: LanHub, LanBeacon, NSD) — medido 06-12 (rama ccr-22158a93, 7d969e6)

Fuentes: `docs/WIFI.md`, contrato A.1:104, :167, §A.8 «Wi-Fi local» :287-297, `CAMBIO_CAMINOS_PLAN.md` §2 y E3. Código: `src/ui/lan.js`,
`ble_links.js`, `src/core/ruta/{elegir,calidad}.js`, `calidad_live.js`; `…/ble/LanHub.kt`, `LanBeacon.kt`, `PluginLan.kt`, `OutboxBle.kt`
(`OutboxLan`). `tests/sim/lan.js` NO está en el CI.

| Momento | Peso | Nivel | Evidencia | Hueco para subir de nivel |
|---|---|---|---|---|
| **M1a** Descubrir con la app viva (mDNS con marca del día, UDP cada minuto, barrido de 1022 direcciones cada 5 min y al entrar en una red) | frecuente ×3 | 3 | `lan.js:81-118,388`, `LanBeacon.kt:92-110`, `PluginLan.kt:93-129`; `lanscan`, `LanBeaconTest` | 4: misión escrita (el NSD solo se confirma en teléfonos) |
| **M1b** Descubrir con MI app dormida/cerrada | de vez en cuando ×2 | 0 | piezas sin regla: el nativo contesta y escanea, pero `onPeer` solo avisa a la app (`PluginLan.kt:82`); marcas y `_connect` viven en la app | regla escrita; marcas de contactos en el nativo |
| **M2a** Conectar con la app viva (TCP, saludo, una sola si llaman los dos, red Wi-Fi aunque la de defecto sean datos) | frecuente ×3 | 3 | `LanHub.kt:117,241`, `PluginLan.kt:75`; `LanHubTest`, `wifivuelve` (listo 0,5 s) | 4 |
| **M2b** Conectar/adoptar con MI app dormida | raro ×1 | 0 | acepta entrantes (`knows`) pero sin regla para abrir ni comprobar sin la app | con M1b |
| **M3** «Listo» de verdad (`lv`/`lw` cifrado en los dos sentidos; app del otro dormida: hasta 180 s con toque FCM) | frecuente ×3 | 3 | `lan.js:37-43,273-335`, `LanHub.markVerified`; `lanverify`, `lanvolver`, `LanHubUnverifiedTest` | 4. Ojo: A.1 pide ida y vuelta < 1,5 s y `canReach` no la mira |
| **M4a** Calidad (EWMA del latido nativo, b/i/m, tiempo hasta listo, recuperaciones) | de vez en cuando ×2 | 3 | `LanHub.kt:160,221`, `calidad.js`, `calidad_live.js`; `calidad` Q5, `medidasegundoplano` | velocidad por contacto y fallos con causa en el diagnóstico |
| **M4b** Usar la calidad con la app dormida | raro ×1 | 1 | E3 «FALTA (a)» | gemelo Kotlin |
| **M5** Notar que empeora (latido 4 s, corte a 30 s también dormida, margen al despertar, malo tras 3, bueno tras 8) | frecuente ×3 | 3 | `LanHub.kt:137-147`, `lan.js:364-386`; `LanHubTest`, `lanload`, `idle --wifi` | separar `APP_CALLA` de la caída |
| **M6a** Recuperarse con la app viva (margen 2–5 s por contacto; lo nuevo al otro camino; volver al quedar listo) | frecuente ×3 | 3 | `lan.js:166-270`, `ble_links.js:38-45`; `wificut`, `wifioff`, `wifivuelve`, `upgrade --caso=wifi` | 4 |
| **M6b** Reconectar con MI app dormida/cerrada | de vez en cuando ×2 | 0 | sin regla: el redial es de la app (`lan.js:350`) | regla + redial nativo a la última dirección |
| **M7** Entregar con MI app dormida/cerrada (bandeja nativa `lan:<nx>` tras reto 3A; ✓✓ nativo del que recibe) | frecuente ×3 | 3 | `OutboxBle.kt:525` (`OutboxLan`), `PluginLan.kt:67`; `OutboxBleTest.wifiLocalDormida…`, `lanack`, `notify --via=lan` | 4 pantalla apagada; 5 un decisor dormido |
| **M8a** Topes contra abuso (64 sin saludar, 16 sin comprobar, UDP 256/10 s) | raro ×1 | 3 | `LanHub.kt:52-65`, `LanBeacon.kt:45`; `LanHubAttackTest`, `LanBeaconAttackTest` | 4: campo |
| **M8b** Muchos en la misma red (tope de comprobadas, barridos simultáneos) | raro ×1 | 0 | sin regla ni prueba | regla + tope + prueba N teléfonos |
| **M9a** Causas internas (no volvió, sin comprobar, app del otro no contestó, sin Wi-Fi propio) | de vez en cuando ×2 | 3 | `lan.js:243-355`; `wifioff`, `lanverify`, `wificut` | 4 |
| **M9b** Error tipificado A.6 | de vez en cuando ×2 | 1 | contrato :295; `motivos.js` sin `deLan` | `motivos.deLan` en `_giveUp`/`_lanDown` + prueba |
| **M10** Grandes (trozos 24 KB, 1 GB por `big_file`, corte y reintento, BT→Wi-Fi a mitad) | de vez en cuando ×2 | 3 | `LanHub.kt:52`; `big`, `lanload`, `upgrade --caso=wifi` | evento de avance |
| **M11a** Lo que ve el enrutador (`canReach`, `quality`, hecho `lan` de `elegir()`) | de vez en cuando ×2 | 3 | `lan.js:139-194`, `elegir.js:10-104`; `mando` P2, `calidad` Q11, `rutasombra` | sacar la preferencia de `canReach` (`lan.js:144-152`) a `elegir()` |
| **M11b** Gemelo Kotlin con la app dormida | raro ×1 | 1 | E3 «FALTA (a)» | decisor nativo (el de §3) |
| **M12** Coordinarse (`cq` rango `lan`, alternativa común) | de vez en cuando ×2 | 3 | `calidad.js:87`, `calidad_live.js:74-113`; `calidad` | 4 |

**Cuenta:** Σ peso = 39 → máximo 195; Σ nivel×peso = 91 → **47 %**. Casillas < 2: 7 de 19. Con la app viva todo está en 3; los huecos
son app dormida/cerrada, multitud y errores tipificados.
**Huecos, de chico a grande:** (1) `motivos.deLan` (chico); (2) preferencia de `canReach` como hecho de `elegir()` (chico–mediano);
(3) misión Wi-Fi en TIENDA §2 (dueño); (4) regla y tope de multitud en la misma red (mediano); (5) descubrir/conectar/reconectar
desde el nativo con la app dormida, primero la regla (grande); (6) gemelo Kotlin (grande, compartido).

## 8. WI-FI DIRECT (`wd`) — medido 06-12 (rama ccr-22158a93)

Fuentes: contrato §A.2 :111/:119, §A.5.1 :184, §A.6 :232, §A.8 «Wi-Fi Direct» :324-334, :466, B.2.9; `PLAN_CAPACIDAD_27-11.md` §4.
Código: `src/ui/wifi_direct.js` (WD), `big_file.js`, `ble_ack_files.js`, `ble_blobs.js`, `calidad_live.js`, `elegir.js`; `…/ble/`
`PluginWifiDirect.kt`, `WdWarm.kt`, `PayloadNet.kt`, `EstRegla.kt`. **Los parches de WD de la auditoría (`WdDecide`, `WDP_*`) están en
`ccr-242968a6-zd8dal`, aún NO en esta rama** (se integran ahora: al entrar, re-medir M1b, M9b). `wifidirect.js` fuera del CI.

| Momento | Peso | Nivel | Evidencia | Hueco para subir de nivel |
|---|---|---|---|---|
| **M1a** Saber que el otro tiene WD y Wi-Fi (`wd:1`/`wo`, aviso `ws`) | frecuente ×3 | 3 | WD:202-230, :285; `wdavisowifi`, `wdperm`, `wdoff` | 4 |
| **M1b** Negociar por cualquier camino listo (lan/net), no solo BT directo | de vez en cuando ×2 | 1 | contrato :111, :328; exige BT directo (WD:326 `_directReady`) | aceptar `wq`/`wa` por lan/net |
| **M2a** Conectar (`wq`→`wk`→`wa` cifrada, grupo nuevo con 3 reintentos, unirse ≤ 20 s) | frecuente ×3 | 3 | WD:462-512, :598-680; `PluginWifiDirect.kt:142-195`; `wdgrupo`, `wdplan`, `entregaleida` | 4 |
| **M2b** Grupo preparado y reutilizado (sin pagar 4–5 s) | de vez en cuando ×2 | 1 | `WdWarm.kt:12` «nada se activa todavía»; `_setWdReady` sin llamar | activar `WdWarm` y avisar a JS |
| **M3** «Listo» (token en credenciales cifradas, ✓✓ tras descifrar, sin grupo para desconocidos) | frecuente ×3 | 3 | WD:312-324, :606, :740; `entregaleida`, `wdgrupo` | 4 |
| **M4a** Montaje y velocidad (del día y por contacto) | de vez en cuando ×2 | 3 | WD:416-422, `_noteWd`; `velcontacto`, `wdmedidas`, `redesmedidas2` | 4 |
| **M4b** DEGRADADO en vivo (< 50 KB/s 20 s) | raro ×1 | 1 | contrato :119; sin evento de avance | evento de avance nativo + umbral |
| **M5** Notar que el otro calla (acuse 8 s, oferta 25 s, socket 30 s, confirmación 60 s, `wx` libera) | frecuente ×3 | 3 | WD:64-68, :685-702; `wdoff` W6, `wdgrupo` | 5: plazos por avance |
| **M6** Recuperarse (sigue por BT/internet sin perder; castigo 10/2 min; Wi-Fi apagado sin castigo; reintento al encender) | frecuente ×3 | 3 | WD:232-239, :525; `big_file.js:93`; `wdoff`, `wdesperawifi`, `grupoesperawifi`, `wdplan` | 4 |
| **M7** Entregar con la app dormida/cerrada | de vez en cuando ×2 | 1 | contrato :173, :466, :509 (límite aceptado, B.2.9) | nativo WD sin app (grande) |
| **M8a** «Ocupado» del otro sin castigo (pausa 30 s) | de vez en cuando ×2 | 2 | WD:83-87, :235; sin prueba | `wdocupado.js` en el CI |
| **M8b** Varias transferencias / estado por contacto (hoy `busy` global) | raro ×1 | 1 | WD:175, :618 | estado por contacto |
| **M8c** No montar grupo encima del Wi-Fi local que va por WD | raro ×1 | 3 | WD:352; `wdsobregrupo` | caso contrato :331 |
| **M9a** Causas con código de Android y aviso al usuario | de vez en cuando ×2 | 3 | WD:110-165; `WD_GROUP/CONNECT/TIMEOUT/SEND/WIFI_OFF`; `wdgrupo`, `wdmedidas` | 4 |
| **M9b** Error tipificado A.6 (`OCUPADO_REMOTO`, `RADIO_APAGADA`, `SIN_PERMISO`) | de vez en cuando ×2 | 1 | no hay `motivos.deWd` | `deWd` (= `WDP_*` de la auditoría) |
| **M10a** Medianos y grandes (22 MB en memoria; `big_file` hasta 1,1 GB) | de vez en cuando ×2 | 3 | WD:533-584; `bigprep`, `bigpick`, `puente4` | 4 |
| **M10b** Avance y reanudación (hoy un corte empieza de cero) | de vez en cuando ×2 | 1 | `PayloadNet.kt:100` «WD aún no lo pide»; `sendBig` sin `from` | `resume`/`have` como en L2 |
| **M11a** Hechos que expone (`canReach`, `planFor`, `_whyNot`, `carrilReal`) | de vez en cuando ×2 | 3 | WD:334-395, `elegir.js:35`; `wdplan`, `velcontacto` | a `elegir()` |
| **M11b** WD dentro de `elegir()` | de vez en cuando ×2 | 1 | `elegir.js:93-99` solo lan/ble/net; WD se decide en `ble_ack_files.js:94`, `ble_blobs.js:298`, `big_file.js:93` | `wd` como hecho de `elegir(h,'file')` |
| **M12a** Coordinarse (`ws`/`wo`, regla P3 igual en app y nativo) | de vez en cuando ×2 | 3 | WD:203-217, `calidad_live.js:224`, `EstRegla.kt:27`; `reglap3vec`, `EstReglaTest` | 4 |
| **M12b** «WD ocupado» en mi `est` | raro ×1 | 1 | **FALLO**: `calidad_live.js:208` mira `typeof wdx.busy === 'function'` y `busy` es booleano: nunca se marca por el WD propio; nadie lee el `est.wd` del otro | corregir :208 y consultarlo en `eligible`/`planFor` (el pendiente «calidad_live wdx.busy») |

**Cuenta:** Σ peso = 43 → máximo 215; Σ nivel×peso = 97 → **45 %**. Casillas < 2: 9 de 21.
**Huecos, de chico a grande:** (1) M12b `wdx.busy` (chico, es un fallo); (2) M8a prueba «ocupado» (chico); (3) M9b `motivos.deWd`
(chico–mediano; llega con los `WDP_*`); (4) M10b reanudación + evento de avance, que sirve también a M4b (mediano); (5) M11b WD en
`elegir()` (mediano–grande); (6) M2b + M1b grupo preparado y negociar por lan/net (grande). M7 queda como límite aceptado.

## 9. PUENTE (JUMP) — medido 06-12 (rama ccr-22158a93)

Fuentes: contrato §A.2, §A.4, §A.8 «Puente», §B.2.4, §B.6, §E4. Código: `src/ui/ble_relay.js`, `ble_relay_conf.js`, `ble_relay_pass.js`,
`ble_jump_send.js`, `elegir.js`; `…/ble/OutboxBle.kt`. `caminos.js` (rojo conocido) no se usa como evidencia.

| Momento | Peso | Nivel | Evidencia | Hueco para subir de nivel |
|---|---|---|---|---|
| **M1a** Rutas por anuncio `rt` (30 s, caducan 95 s, solo a `j:1`) | frecuente ×3 | 3 | `ble_relay.js:155,178`; `jump.js` (2 variantes en el CI) | 4 |
| **M1b** Búsqueda bajo demanda `rq`/`rp` (desconocidos con `dk`) | de vez en cuando ×2 | 2 | `ble_relay.js:798-865`; `jumptopes` solo prueba topes | `jump.js --stranger` al CI |
| **M1c** Búsqueda con la app del puente dormida | raro ×1 | 3 | `OutboxBle.kt:215`; `JumpNativeTest` | 4 |
| **M2** Conectar «de paso» (≤ 3, ≥ −90 dBm, espera 1→15 min) | frecuente ×3 | 3 | `ble_relay_pass.js`, `ble_relay.js:646`; pruebas 3024, 3303/3332 | 4 |
| **M3** «Listo» (vecino listo + ruta < 95 s + custodia `rk` del mismo enlace) | frecuente ×3 | 3 | `ble_relay.js:227,322-358`; `jump.js`, `jumptopes` | 4 |
| **M4** Medir la calidad (B.6: primer salto, encuentro, carga) | de vez en cuando ×2 | 1 | solo saltos; `noteSpeed`/`hopBps` es código muerto | puntuación B.6 mínima |
| **M5** Notar que empeora (ruta caduca, puente atascado → fuera 5 min, batería) | frecuente ×3 | 3 | `ble_relay.js:253,266`; `jumpdead`, `jumpfwd`, `jumpbat` | «cola llena» como DEGRADADO |
| **M6a** Reintentar (3 s, 15 s→10 min, nueva búsqueda, directo al aparecer) | frecuente ×3 | 3 | `ble_relay.js:457`, `ble_jump_send.js:58`; `puentereint`, `puentecola`, `ackpuente` | 4 |
| **M6b** Plan B por otro puente (`SALTO_FALLA` sin `rk` en 20 s, ≤ 2 copias) | de vez en cuando ×2 | 1 | regla B.6; una sola ruta por destino | 2.º candidato en `nextHop` |
| **M7a** Puente con SU app dormida/cerrada (reenvío nativo, tubería, ✓✓ de vuelta) | frecuente ×3 | 3 | `OutboxBle.kt:89,256,433`; `JumpNativeTest`, `JumpPipeTest`, `jumpdormido` | custodia nativa 10 min vs 24 h en la app |
| **M7b** El que MANDA con su app dormida, por Jump | de vez en cuando ×2 | 1 | B.2.4 lo pide; el nativo solo escribe directo | rutas/búsqueda en el nativo del origen |
| **M8** Muchos (cola 200/30 MB, 50 por vecino, 30 `rq`/min) | de vez en cuando ×2 | 3 | `ble_relay_conf.js:12-20`; `jumptopes`, `puentetope`, `JumpNativeTest` | 4: multitud |
| **M9a** Causas en el registro | de vez en cuando ×2 | 3 | `ble_relay.js:788`, `[JUMP]`; `jumpbat` | 4 |
| **M9b** Error tipificado `SALTO_FALLA` | de vez en cuando ×2 | 1 | solo listado (`motivos.js:60`) | emitirlo hacia `elegir()` |
| **M10** Largos y archivos (troceado, tubería, lo grande no va por Jump) | de vez en cuando ×2 | 3 | `ble_relay.js:365`; `jump.js`, `jumpgrande`, `JumpPipeTest` | 4 |
| **M11a** `elegir()` con Jump (directo > Jump > buzón) | de vez en cuando ×2 | 3 | `elegir.js:20-118`; `mando.js` P5 | — |
| **M11b** Gemelo Kotlin | raro ×1 | 1 | E3 «FALTA (a)» | decisor nativo |
| **M12** Coordinarse (`rt` vacío con batería baja, `j:1`, `est.g`) | de vez en cuando ×2 | 3 | `ble_relay.js:163,779`, `calidad_live.js:191`; `jumpbat` | que `est.g` decida |

**Cuenta:** Σ peso = 40 → máximo 200; Σ nivel×peso = 100 → **50 %**. Casillas < 2: 5 de 18.
**Huecos:** (1) `jump.js --stranger` al CI; (2) emitir `SALTO_FALLA`; (3) puntuación B.6 mínima y `noteSpeed`; (4) plan B con 2.º
puente (≤ 2 copias); (5) custodia nativa 24 h y Jump desde el nativo del que manda.

## 10. INTERNET PRESTADO (`net.gw`) — medido 06-12 (rama ccr-22158a93)

Fuentes: contrato §A.2, §A.4, §B.2.3 S7, F5/G.3; `docs/historial/PUENTE_INTERNET.md`; AREAS 🔴3. Código: `src/net/gw_link.js`,
`gw_helpers.js`, `net_link.js:289-343`, `elegir.js`; `…/ble/GwServe.kt`, `GwServeHome.kt`. `puente2` en **rojo conocido**; `gwblip`
fuera del CI.

| Momento | Peso | Nivel | Evidencia | Hueco para subir de nivel |
|---|---|---|---|---|
| **M1** Buscar quién presta (`q` a 1,5 s / 8 s; cadena de 5 s; desconocidos de paso) | frecuente ×3 | 3 | `gw_link.js:37-54,302,382,424`; `puente5`, `puenterele`, `puente` | 4 (coche 16-11: un modelo, sin escribir) |
| **M2** Conectar (oferta con relés, sesión 10 s, relé por puntos) | frecuente ×3 | 3 | `gw_link.js:467-538`; `puenterele`, `puenteoferta`, `gwrelebueno`, `GwServeTest` | 4 |
| **M3** «Listo» (sesión con cupo confirmado; oferta 90 s) | frecuente ×3 | 3 | `gw_link.js:55,538-561`; `puente`, `GwServeTest` | 4 |
| **M4a** Calidad del relé usado por el puente | de vez en cuando ×2 | 3 | `gw_link.js:487`; `gwrelebueno` | 4 |
| **M4b** Calidad del puente mismo | raro ×1 | 1 | solo se ordena por señal (`:388`) | medida por puente |
| **M5** Notar que empeora (lejos 8 s, sesión que muere 2×, corte del que presta 15 s) | frecuente ×3 | 3 | `gw_link.js:64,294,330-345,509`; `puente`, `puenterele` | `gwblip` al CI; 15 s también en `GwServe` nativo |
| **M6a** Recuperarse (reabrir ~1 s, hasta 3 puentes, soltar al volver mi internet) | frecuente ×3 | 3 | `gw_link.js:450-531`; `blobpuente`, `puente` | 4 |
| **M6b** Regreso cuando el puente de ida se fue | de vez en cuando ×2 | 2 | `gw_link.js:42-46,366`; **`puente2` en rojo** | `puente2` verde (causa raíz) |
| **M7a** El que PRESTA dormido/cerrado (`GwServe` nativo) | frecuente ×3 | 3 | `GwServe.kt`, `OutboxBle.kt:203`; `GwServeTest` (15) | 5: regla de 15 s igual |
| **M7b** El que PIDE dormido/cerrado | de vez en cuando ×2 | 0 | sin regla (§A.4 «parcial») ni cliente nativo | regla + cliente nativo |
| **M8** Muchos (4 sesiones, 40 ev/min, topes por quien pide, ≤ 3 puentes) | de vez en cuando ×2 | 3 | `gw_link.js:58-103`, `GwServe.kt:39-55`; `GwServeTest`, `puente3` | 4 |
| **M9a** Causas en el registro (`[GW]`, `summary().stats`) | de vez en cuando ×2 | 3 | `gw_link.js:432-587`; `puente5` | 4 |
| **M9b** Error tipificado `SALTO_FALLA` | de vez en cuando ×2 | 1 | escrito en F5/G.3; no se emite | emitirlo |
| **M10** Grandes (≤ 300 KB por BT, ≤ 5 MB con WD; reciprocidad) | de vez en cuando ×2 | 3 | `gw_link.js:75-92`; `puente3`, `puente4`, `gwreciproco` | 4 |
| **M11a** Lo que ve el enrutador (S7, `gwOnly`, `internetCuenta`) | de vez en cuando ×2 | 3 | `elegir.js:19-38,130`; `mando.js` P4 | — |
| **M11b** Gemelo Kotlin | raro ×1 | 1 | E3 «FALTA (a)» | decisor nativo |
| **M12** Coordinarse (`w`/`f`/`wd`, `g:1`, `est.i='p'`) | de vez en cuando ×2 | 3 | `gw_link.js:477`, `net_link.js:647`; `gwreciproco`, `mando.js` P4 | AREAS 🔴3: preferir Jump BT → puente → Wi-Fi local si el otro solo tiene prestado |

**Cuenta:** Σ peso = 38 → máximo 190; Σ nivel×peso = 98 → **52 %**. Casillas < 2: 4 de 17.
**Huecos:** (1) `gwblip` al CI; (2) `puente2` verde (ya en curso en la otra sesión); (3) 15 s de corte en `GwServe` y `SALTO_FALLA`;
(4) calidad por puente; (5) regla y cliente nativo del que pide dormido (grande).

## 11. CAMBIO ENTRE CAMINOS — medido 06-12 (rama ccr-22158a93, con el mando único)

Fuentes: `CAMBIO_CAMINOS_PLAN.md` (E0–E4), `COORDINACION_CAMINOS.md` §3–§5, §9, `CAMINOS.md` §3/§5, `DECISIONES_30-11.md` §4/§7,
`DIAGNOSTICO.md` §2.2. Código: `src/core/ruta/` (`elegir.js`, `calidad.js`, `diag_v2.js`, `contacto_ruta.js`, `motivos.js`), `ble_startup.js`,
`ble_links.js`, `calidad_live.js`, `ble_ack.js`, `calls.js`.

| Casilla | Peso | Nivel | Evidencia | Hueco para subir de nivel |
|---|---|---|---|---|
| **C0** Conversación entre los dos (`cq`, `est`, misma alternativa, P3) | de vez en cuando ×2 | 3 | `calidad_live.js:160,222,268`, `calidad.js:88`, `EstRegla.kt`; `calidad` Q10/Q12/Q15, `EstReglaTest` | empate «manda el NEXO ID menor» (COORDINACION §5) sin código; `alternativa()` con orden propio (`ORDEN_ALT`) ≠ `elegir()`; faltan P4, P5 y rondas `DLG` |
| **C1** Un solo decisor `elegir()` | frecuente ×3 | 3 | `elegir.js` (caminos lan/ble/p2p/net/wd/gw, orden de llamada, `reglaP3`, `wdPlan`, `l2BeatsWd`, `internetLlevaArchivo`, `subirArchivo`); 07-12 los ~11 sitios (`calls._link`, `calidad.alternativa`, `_linkWants`, `planFor`, `fasterThanWd`, «¿lleva internet el archivo?» ×6, velocidad de `upgradeLinks`) preguntan a `elegir()`; `mando.js`, `mandounico.js` | 07-12 (auditoría F5): `wd.eligible` (`wdContraBt`) y `big_file.route` también preguntan (`auditcaminos.js`); queda la preferencia de `lan.canReach` y la llamada sin el hecho `malo` (E4) |
| **C2** Rangos b/i/m por camino | de vez en cuando ×2 | 3 | `calidad.js:9,17`; Q1–Q9 | sin rango para WD, Jump, `net.gw`; umbrales sin afinar con datos reales |
| **C3** Notar que empeora y cambiar | frecuente ×3 | 3 | `calidad_live.js:108`, `_rutaError`, `_markBleDead`; Q11, `mando` I4, `caminos`, `wifioff` | sin tiempo meta escrito (calculado ~10 s, no medido) |
| **C4** Preparar el siguiente antes (E3) | de vez en cuando ×2 | 3 | `calidad_live.js:86`; Q11 prepara | lo decide `calidad_live`, no `elegir()`; WD y puente nunca se preparan |
| **C5** Volver al mejor sin brincar | de vez en cuando ×2 | 3 | subir pide 8 lecturas; `upgradeLinks`; Q4, Q11, `upgrade` | permanencia 60 s / freno / MEJOR_ESTABLE (`contacto_ruta.js:13-63`) sin conectar a `_rutaElegir` |
| **C6** No perder ni duplicar al cambiar | frecuente ×3 | 3 | `ble_ack.js:413` relink + `_resendPendingMessages`; `caminos`, `lanack`, Q11 | el diagnóstico no cuenta en vuelo ni duplicados |
| **C7** Con la app dormida/cerrada (regla: por TODOS hasta ✓✓) | frecuente ×3 | 3 | `OutboxBle`/`OutboxLan`, `NetOutbox`, `EstRegla.kt`; `OutboxBleTest`, `bandeja`, `bandejabt` | 5: mismo decisor dormido; WD y Jump no salen dormidos |
| **C8** Llamada que cambia de camino (E4) | raro ×1 | 1 | regla escrita; solo respaldo (`calls.js:144`, `callrecon`, `cambiored`) | E4 por `elegir()` |
| **C9** Archivos a mitad que cambian | de vez en cuando ×2 | 3 | `ble_ack.js:143` (destino por `elegir`), `keepTooBig`; `upgrade`, `mando` P3 | L2CAP/WD a mitad no cambian; `filesOk` fuera del mando |
| **C10** Causa del cambio en el diagnóstico | raro ×1 | 3 | `diag_v2.js:24` `causaCambio`; `mando` D1, D2 | campos §2.2 (yo/él, hueco ms, en vuelo), CAL/DLG/SYNC/ANOM; CAMB en relink con `sin` |
| **C11** Lo que ve el usuario («Señal débil · preparando otro camino») | de vez en cuando ×2 | 2 | `main.js:345`, `calls_ui.js:733`; lógica en Q10 | prueba de UI del texto |

**Cuenta:** Σ peso = 26 → máximo 130; Σ nivel×peso = 80 → **62 %**. Casillas < 2: 1 de 12 (C8).
**Huecos, de chico a grande:** (1) C11 prueba de UI del aviso; (2) C0 empate por Nexbeat ID menor y `alternativa()` con el orden de
`elegir()`; (3) C5 conectar `puedeCambiar`/`anotarCambio` en `_rutaElegir`; (4) C10 campos de CAMB; (5) ✅ 07-12 C1 `wd.eligible` y
`big_file.route` en `elegir()`; (6) C8 E4 (grande).

## 12. Lo que se repite en todos los caminos (06-12)

- **Error tipificado hacia el enrutador** solo existe en Bluetooth: falta `motivos.deLan`, `deWd`, y emitir `SALTO_FALLA` en Jump y `net.gw`
  (todos chicos; juntos, un paquete).
- **Gemelo Kotlin (decidir con la app dormida)**: nivel 1 en todos; es UN trabajo grande compartido.
- **Nivel 4** en ningún camino: el registro de misiones de `docs/TIENDA.md` §2 sigue vacío.
- **Pruebas fuera del CI** que bajan casillas: `lan.js`, `wifidirect.js`, `jump.js --stranger`, `gwblip.js`; y `puente2` en rojo.

## 5. Cómo se actualiza

Al cerrar cada arreglo: subir el nivel de su casilla (con la evidencia: archivo y prueba), recalcular el % del camino y la fila del §2.
