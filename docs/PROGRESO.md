# Nexbeat — Estado del proyecto

> **Estado del documento (04-12):** HISTÓRICO (historial de builds; se busca con grep) · índice: `docs/INDICE.md`

Última actualización: 2026-12-04 (último publicado: APK 3219, en CI el 04-12 16:23 México). Lo vivo está en `ESTADO.md` (TRASPASO) y lo de cada APK en `NOVEDADES.md`.

## Construcción y firma
- Push a `NEXOCHAT` → `.github/workflows/build-apk.yml` publica la pre-release `nightly-<run>` (APK debug).
- **No subir a `NEXOCHAT` mientras se construye otra APK** (15-11): el workflow cancela la build en curso de la misma rama
  (`cancel-in-progress`); así se perdieron la 3062 y la 3064 (la 3065 las lleva juntas). Mirar antes que la corrida anterior terminó.
  En otras ramas (lanzado a mano) solo compila, verifica la firma y sube un artifact; no publica.
- Firma fija: secret `DEBUG_KEYSTORE_BASE64` → `NEXO_DEBUG_KEYSTORE` → `android/app/build.gradle`.
  El paso "Verify APK signature" exige SHA-256 `23d86688…9f865e`. Desde la 2691 se actualiza encima
  sin desinstalar. El dueño guarda copia de la llave (no está en el repo).
- Solo entra en la APK lo que importa `src/main.js` (webpack); el resto de `src/` no se usa aún.

## Qué hace la APK
> Descripción de origen (octubre): la app ya creció mucho más allá (internet por relés, Wi-Fi, Wi-Fi Direct, llamadas, grupos,
> servicio nativo); el mapa actual de módulos está en `docs/ESTRUCTURA.md`.

Mensajería P2P por BLE sin servidores. Identidad `NX` + 8 caracteres (`_generateNexoId` en
`ble_interface.js`, guardada en `nexo_advertising_id.json`; mapas `_nexoIdToMac`/`_macToNexoId` con ID en
minúscula y MAC sin ":"). Cada teléfono es servidor GATT (servicio `0000abcd`, RX `abce`, TX `abcf`) y
cliente; anuncia el Nexbeat ID en manufacturer data. Chat con estados (pendiente → enviado → entregado →
leído), cola de reenvío, sincronización por `seq`, adjuntos (foto 480 px, vídeo, archivo ≤ ~2,1 MB, voz,
ubicación) y persistencia JSON (`saveToFile`/`loadFromFile`; adjuntos en `nexo_att_<msgId>.b64`).

Archivos clave: `src/main.js`, `src/ui/ble_interface.js`, `src/ui/ble_ack.js` (protocolo: trozos
`c`/`f`, ack de bloque `ba`, NACK `n`, sync `ss`/`sr`, `sendWithRetry`), `src/vault/vault_manager.js`,
`plugins/nexo-ble/.../NexoBlePlugin.kt`.

## Historial

- **29-11-2026 (Fable, noche; rama de trabajo, sin APK propia):** fase 2 de Bluetooth, paso 3: UN reconector, en el nativo
  (`LinkDial.kt` + `LinkCore.kt`, con la memoria de fallos `LinkMemory` y el tope `LinkCap`). La app ya no conecta ni corta: pide con
  la lista de deseos (`setLinkWants`), suelta (`dropLink`) y dice a quién ve (`linkSeen`); fuera `connectToDevice`/`disconnectDevice`,
  `startAutoReconnect`, `ble_linkmgr.js`, el desempate de repetidos, la reconexión y la pausa «sin servicio» de la app. Contacto
  CONGELADO (3 «no contesta» en 10 min → 10/20/40/60 min) con una línea discreta en su chat; síntoma «zombi» → «congelado».
  Pruebas `reconecta.js` (S3, S4, S6, S7, S12, S13, S17, S21, S24), `linkdialvec.js`; retiradas `bledup`, `reconndedup`,
  `enlacestope`, `dupserver`, `jitter`, `noservice` (sustituidas). Detalle y desvíos: `docs/PLAN_BLUETOOTH_28-11.md` §7 «Paso 3».
- **29-11-2026 (Fable, tarde; rama de trabajo, sin APK propia):** fase 2 de Bluetooth, paso 2: la prueba de vida del enlace es del
  nativo (`lp` → `lpa` firmadas, `LinkLp.kt`) y «listo» es verificado (`LinkFsm` con `VERIFICANDO`, callado 15 s → pregunta, 2 sin oír
  nada → corte de los dos papeles con motivo, reloj que salta, `awake`); fuera el vigilante de pings de la app y el pong nativo.
  Pruebas `lpvida.js` (S2, S3, S8, S11, S14, S20, S23), `linkvista.js` V9–V15, `linkvec.js` (compara también nombres Kotlin/app/simulador).
  Corregido de paso el campo `all` que el plugin no mandaba a la app (paso 1). Detalle: `docs/PLAN_BLUETOOTH_28-11.md` §7 «Paso 2».
- **29-11-2026 (Fable, mañana):** fase 2 de Bluetooth, pasos 0 y 1 (una sola APK). Paso 0: clave única de «última vez que lo oí»
  (`MacMap`) y línea de base «Bluetooth de hoy» en el diagnóstico. Paso 1: el estado del Bluetooth por contacto vive en el nativo
  (`LinkFsm`/`LinkHost`/`PluginLinks.kt`) y la app lo lee con `ble_link_view.js`; fuera los «listo» adivinados (entrada al servidor,
  3 s sin suscripción, «recuperar» al volver). Pruebas `pongclave.js`, `linkvec.js`, `linkvista.js`; vectores comunes Kotlin/JS.
- **29-11-2026 (Fable, noche):** APK siguiente a la 3179. DOC2 «primeros 10 minutos», avance de la carga de estados, pausa de relés por
  clase (un «no» a un archivo ya no calla los textos; política sondeada a los 15 min), diagnóstico con pausas de relés y señal, «dónde
  leo» con versión, puente que acepta lo que ofreció, foto de perfil en grande. Análisis propio: `docs/historial/REVISION_FABLE_29-11.md`.
  Pruebas nuevas: `relepausa.js`, `leoversion.js`, `puenteoferta.js`, `fotogrande.js`, `primeros.js`; Kotlin 408.
- **Desde la APK 3190 (30-11)** lo de cada APK está en `NOVEDADES.md` (Historial) y el detalle técnico en los commits y en
  `docs/historial/ESTADO_traspaso_hasta_*.md`. La tabla de builds 2679→3189 y las rondas de octubre/noviembre:
  `docs/historial/PROGRESO_hasta_2026-12-01.md` (buscar con grep).

## Base estable (actual): build 2882
Fijada por el dueño el **02-11-2026** (rama **`base-estable-2882`**, release `nightly-2882` = `7a69bea9`). Trae la llamada del
sistema (Telecom / ConnectionService, entrante y saliente) sobre la 2858. Para la entrega con app cerrada + pantalla apagada, la
referencia sigue siendo la **2823**.
- Volver a la base (genera una build nueva con el código de la 2882, sin reescribir la historia):
  ```
  git checkout NEXOCHAT && git pull
  git restore --source=base-estable-2882 --staged --worktree -- src plugins android index.html package.json package-lock.json
  git commit -m "Volver a la base estable 2882" && git push origin NEXOCHAT
  ```
- Desde entonces cambió mucho (Bluetooth en el nativo, fase 2): antes de volver a ella, comprobar en `tests/sim` que se entiende
  con la build vigente.

## Base estable: build 2858
El dueño la guardó como base el **31-10-2026** tras probar en los teléfonos: la llamada/videollamada de grupo es «lo
menos peor hasta ahora» (el vídeo de grupo ya se ve tras el arreglo del `.media`), con detalles de UX por pulir
(igualar la pantalla de grupo a la 1-a-1, el eco, proximidad) que se harán en otro momento.
- Código: rama **`base-estable-2858`** (commit `c9fd751e`). Incluye todo lo de hoy (2853–2858): silenciar/agregar/cámara
  en grupo, vídeo de grupo, nombre por defecto «Grupo N», escaneo lento (#129) arreglado, audio en modo llamada.
- APK: release `nightly-2858`. Misma llave y `versionCode 1` que todas: se instala encima sin desinstalar.
- Es reciente (mismo cifrado en reposo y protocolo 2 que NEXOCHAT), así que volver a ella NO tiene los avisos del
  cifrado/at-rest de las bases viejas; es un `git restore` directo.
- Para la ENTREGA con app cerrada + pantalla apagada, la base probada a fondo sigue siendo la **2823**
  (`base-estable-2823`, dueño 28-10; abajo). La 2858 no re-verificó ese escenario concreto.
- Volver a la base (genera una build nueva con el código de la 2858, sin reescribir la historia):
  ```
  git checkout NEXOCHAT && git pull
  git restore --source=base-estable-2858 --staged --worktree -- src plugins android index.html package.json package-lock.json
  git commit -m "Volver a la base estable 2858" && git push origin NEXOCHAT
  ```

## Base estable: build 2823
Probada por el dueño en los teléfonos el **28-10-2026**: ENTREGA con la app cerrada + la pantalla apagada ✓ (el
escenario grave que se perseguía). Rama **`base-estable-2823`**. No modificarla. Es la referencia para ese escenario
de entrega aunque la base «actual» de trabajo sea la 2882.

## Base estable: build 2713
Probada por el dueño en teléfonos reales ("funciona como esperado", Wi-Fi Direct incluido), fijada el
22-10-2026. Anteriores: 2699 (rama `base-estable-2699`, commit `d563355`) y 2698 (`base-estable-2698`).
- Código: rama **`base-estable-2713`** (commit `4a33565`). No se toca; el proxy no deja subir etiquetas.
- APK: release `nightly-2713`. Misma llave y mismo `versionCode 1` que todas las builds: se instala
  encima de cualquier build posterior sin desinstalar (el workflow no borra releases antiguas).
- Ojo: volver a una base anterior a la 2712 deja el cifrado en el protocolo 1; los teléfonos con 2712+ no
  vuelven al 1 con un contacto que ya usa el 2 (pasadas 26 h descartan lo que llegue con el 1). Por eso
  la base es la 2713: no conviene bajar de la 2712.
- **Ojo desde la 2720:** los teléfonos con 2720+ tienen los datos cifrados en disco y la 2713 no sabe leerlos
  (vería contactos y chats vacíos y podría sobrescribirlos). Si hay que volver a la base, conservar el
  cifrado: tras el `git restore` de abajo, recuperar de NEXOCHAT `AtRestStore.kt`, los cambios de
  `saveToFile` / `loadFromFile` / `deleteFile` / `atRestDataKey` en `NexoBlePlugin.kt` y la dependencia de
  `build.gradle` del plugin. Lo mejor: fijar una base nueva ≥ 2720 cuando el dueño la confirme.
- Volver a la base (sin reescribir la historia, genera una build nueva con el código de la 2713):
  ```
  git checkout NEXOCHAT && git pull
  git restore --source=base-estable-2713 --staged --worktree -- src plugins android index.html package.json package-lock.json
  git commit -m "Volver a la base estable 2713" && git push origin NEXOCHAT
  ```

