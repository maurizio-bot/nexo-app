# 📌 ESTADO ACTUAL DE NEXO — LEER ESTO PRIMERO

> **Este archivo es el punto de encuentro entre el Claude de la compu (Claude Code) y el Claude del teléfono.**
> Quien entre —sea quien sea— lo PRIMERO que hace es leer este archivo para saber en qué punto está el proyecto.
> Vive en GitHub (rama `NEXOCHAT`), así que los dos lo pueden leer desde donde estén.

## ⭐ Regla del dueño (prioridad SIEMPRE)
**Funcional y robustez primero.** El error que aparece se resuelve **en el momento**, no se dejan cabos sueltos.
No preguntar «¿qué priorizo?» cuando hay un error o algo roto: se corrige. (Monetización/entretenimiento van después de que lo funcional esté firme.)

## 🔄 Cómo usar este archivo (la regla)
- **Claude de la compu (yo, Claude Code):** actualizo este archivo al terminar cada bloque de trabajo y lo subo a GitHub. Es lo primero que leo al empezar.
- **Claude del teléfono:** leé este archivo primero (pedí «traé la última versión de `ESTADO.md` de GitHub»). Si hacés algo nuevo:
  1. Anotalo en el apartado **«⚠️ Trabajo del teléfono sin subir»** de abajo.
  2. **Si podés escribir en GitHub:** commiteá tu trabajo a una rama (p. ej. `monetizacion-telefono`) y anotá acá el nombre de la rama. Así el de la compu lo trae.
  3. **Si solo podés leer GitHub:** avisale al dueño que el trabajo quedó en el teléfono, para que lo pegue en la compu. (Si no se sube a GitHub, el otro Claude NO lo puede ver.)
- **Dueño (Maurizio):** si trabajaste en el teléfono y quedó algo sin subir, decímelo en la compu y lo integro.

---

## Dónde estamos (actualizado: 2026-11-29 tarde, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
- **30-11 01:00 México (Opus, plática con el dueño) — EMPEZAR AQUÍ: leer `docs/DECISIONES_30-11.md` (MANDA sobre el plan de
  Bluetooth donde choquen).** Esta noche, por escalones y cada uno con su APK: verificar paso 3 → paso 5 → reglas de escaneo y texto
  por Bluetooth + vídeo HD doble (causa confirmada, §6.1) → restos. Pruebas al mínimo útil (§2). Rama: `ccr-b364cdd6-89jkty` (= la
  de abajo + estas decisiones). Con el dueño dormido se gasta el límite a fondo; despierto, con cuidado.
- **29-11 noche México (Fable) — EMPEZAR AQUÍ. Dueño 29-11 mediodía: terminar TODO el Bluetooth (pasos 2–6) y subirlo en UNA APK**
  (cada paso su commit `[skip ci]`; decisiones en `docs/PLAN_BLUETOOTH_28-11.md` §7.0, que MANDAN; P1–P3 = opción A). Rama de
  trabajo `ccr-5c055f41-mtq9tr` (contiene `ccr-6ec70a90-ef3dce`; va por delante de NEXOCHAT: NO subirla a NEXOCHAT hasta acabar los
  pasos y la batería completa). **APK de los pasos 0+1 = 3185 (CI verde, lista en NEXOCHAT).**
  - **PASO 2 HECHO (29-11 tarde):** la prueba de vida del enlace es del NATIVO (`lp`/`lpa` firmadas, `LinkLp.kt`) y «listo» es
    VERIFICADO (`LinkFsm`: callado 15 s → pregunta; 2 sin oír nada → corta los dos papeles con motivo). Detalle: nota «HECHO» del paso 2.
  - **⚠ AL EMPEZAR (30-11): el paso 3 está PROGRAMADO pero SIN VERIFICAR.** El ayudante se cortó por el límite a mitad de las
    comprobaciones: «JVMTOTAL» y «LOTE2» de abajo son marcas sin llenar (nadie corrió la JVM entera ni el lote de `ci.js` tras los
    últimos cambios) y sus últimos cambios (7 archivos: `ble_camera_pause`, `ble_link_view`, `ble_relay`, `ble_relay_anon`, `blobdup`,
    `ci.js`, `native_mock`) se guardaron sin revisar. PRIMERO: `tests/sim/build.sh wip`, tipos (`tests/kotlin-android`), `gradle test`
    en `tests/kotlin`, los vectores y los escenarios de Bluetooth de `ci.js`; arreglar lo que falle; luego la segunda lectura del Kotlin
    y recién entonces el paso 4. Contenedor nuevo: repetir `npm ci` (raíz y `tests/sim`), el enlace de Chromium y `~/.gradle/init.d/repos.gradle`.
  - **PASO 3 PROGRAMADO (29-11 noche; commits `[skip ci]`): UN reconector, en el nativo; la app ya no conecta ni corta.** Puro:
    `LinkDial.kt` (quién llama, cuándo, a quién se corta) + `LinkCore.kt` (`LinkFsm` + `LinkDial`), con `LinkMemory` (fallos, espera con
    azar, CONGELADO 10/20/40/60 min) y `LinkCap` (tope 6 / 4 por cercanía); gemelos `link_dial.js`/`link_core.js`, vectores
    `tests/vectores/link_dial.json`. App: `ble_link_view.js` manda la lista ENTERA de deseos (`setLinkWants`), suelta (`dropLink`) y
    dice a quién ve (`linkSeen`); fuera `connectToDevice`/`disconnectDevice`, `ble_linkmgr.js`, el desempate de repetidos, la
    reconexión y la pausa «sin servicio» de la app, y `startAutoReconnect` del Kotlin. Síntoma «zombi» → «congelado» + una línea
    discreta en el chat (`bt_frozen_note.js`). **Comprobado:** tipos 0; JVM «JVMTOTAL»; vectores (`linkvec` 26 casos/637 pasos,
    `linkdialvec` 20/315 con 6 contrapruebas, `linkmemvec`, `linkcapvec`); `reconecta.js` S3 (+S12, S21, S4), S6, S7, S17 y PURO
    (S13, S24) en verde, con contraprueba (build `5a11e6d` + `NEXO_SIM_KPASO2=1`: FALLO); y de `ci.js`: «LOTE2».
    **NO probado en teléfono (segunda lectura hecha; mirar otra vez al cerrar el paso 5):** `PluginLinks.kt` (`linkConnect`,
    `setLinkWantsImpl`, `dropLinkImpl`, `linkSeenImpl`, `linkTrayWants`, `linkMemSave`, `linkAct` con los motivos nuevos),
    `PluginGatt.kt` (lo que quedó tras quitar la conexión y la reconexión), `PluginBackground.outboxDialStep`.
    **Desvíos a confirmar (nota «HECHO» del paso 3):** «vida corta» NO congela (congelaba a los dos teléfonos a la vez en el borde
    del alcance); T_SETUP vencido cuenta como medio muerto; el NEXO ID mayor espera 9–12 s y llama él; regla nueva «se fue y
    volvió»; S6 da 4 intentos (plan ≤ 3) y S13 8–9 llamadas en 4 h (plan ≤ 7). **NO hecho del paso 3 (queda para el 6):** quitar
    `connectedDevices`/`_deviceStates` de Bluetooth y `_mtuByDevice`; `_bleDeadUntil` → `congested`; `sendToContact` nativo.
  - **Piezas puras del paso 4 YA en la rama** (sin usar): `ScanPlan.kt` + `scan_plan.js` + vectores (`scanplanvec.js`). Avisos de
    quien la hizo: «Agregar» va filtrado (seguir así); `PluginRx.quickScanForNexoId` arranca escaneos que nadie cuenta; el deseo a la
    vista con Full Jitter escanea más que hoy (~110/h frente a ~66/h): usar espera entre la mitad y el total; no hay «pausa» para la
    cámara. **Para el paso 4:** el nativo solo sabe quién está cerca por `linkSeen` (app a la vista) o por la bandeja (oculta).
  - **Siguen:** paso 4 (escáner único) → paso 5 (`ClientGattHub`, app cerrada = misma máquina; hoy cerrada llama la bandeja con
    `outDial.pick`) → paso 6 (restos, medidas, documentos) → batería completa + Kotlin + tipos → `NOVEDADES.md` → UNA subida a
    NEXOCHAT. Método: un ayudante por paso (uno tras otro) y segunda lectura del Kotlin al cerrar cada paso. Contenedor: mientras
    corre la batería NO recompilar `builds/wip` ni tocar `tests/sim` (los lee en vivo).
- **Pasos 0 y 1 (APK 3185 si salió verde):** `_lastPongTime` con clave única, línea de base «Bluetooth de hoy» en el diagnóstico
  y el estado del Bluetooth por contacto en el nativo (`LinkHost`/`LinkFsm`; la app lo lee en `ble_link_view.js`). Queda del paso 1
  para el paso 3: quitar `connectedDevices`/`_deviceStates` de Bluetooth, `_mtuByDevice` y `_bleDeadUntil` → `congested`. Detalle,
  FASE 1b, análisis del 29-11 y «no va en esta APK»: `docs/historial/ESTADO_traspaso_hasta_2026-11-29b.md`.
  **Gradle aquí:** espejo de Maven en `~/.gradle/init.d/repos.gradle` (+ `--refresh-dependencies` la primera vez); antes de
  `gradle test`, `tests/sim/build.sh wip`.
- **PRUEBAS PARA EL DUEÑO (APK de los pasos 0+1 en los dos teléfonos, Bluetooth, sin Wi-Fi ni datos):** (1) juntos, manda un
  texto y una foto en cada sentido: llegan con ✓✓. (2) Sal de la app 1 min y vuelve, 3 veces: el contacto sigue «conectado» sin
  parpadear y un texto sale al momento. (3) Apaga y prende el Bluetooth de uno: en ≤ 30 s vuelven a verse y el texto pendiente llega.
  (4) Cierra del todo la app del otro, mándale un texto, ábrela: llega una sola vez. (5) Tras un día de uso, manda el diagnóstico
  (trae «Bluetooth de hoy:»). Siguen pendientes de probar las 6 de la APK 3181 (foto de perfil grande, portada, estados con %,
  «Relés (n):», internet del amigo, «Calendario de internet»).
- **DECISIONES DEL DUEÑO (29-11 ~07:00, contestadas):** MiroFish para Nexbeat: **NO**. Foto de GRUPO en grande: **SÍ** (hacerla
  igual que la de perfil: `avatar_crop.js` `renderCropBig`, acción `avg`, archivo oculto `avbig`; prueba `fotogrande.js`). Donaciones
  («Apoya a Nexbeat», DOC1 6.5): **SÍ** (sigue faltando la plática de cómo cobrar y la contadora antes de programarlo). Correos de
  los probadores (`negocio/PROBADORES.md`): **AÚN NO**. Pistas de primer uso: **SÍ** (idea mínima en el historial del 29-11 ~00:00;
  medido el 28-11: no es barato, hacerlo con el límite fresco). Orden: Bluetooth fase 2 primero («arranca con fase 2»); estas tres
  van en sesiones propias (un tema por sesión) y pueden viajar en la APK del paso 1.
- **Para la sesión que siga:** contenedor nuevo → `npm ci` en la raíz y en `tests/sim`; Chromium: crear
  `/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/` con enlaces a `chromium_headless_shell-1243/chrome-headless-shell-linux64/*`
  y `headless_shell` → `chrome-headless-shell`. Batería: ~85 min con 4 núcleos; mientras corre NO recompilar `builds/wip` NI editar
  archivos de `tests/sim` (los lee en vivo: la batería base de esta noche se contaminó así). Privado clonado en
  `/home/user/nexo-private` (diagnósticos y negocio). Commits sueltos fuera de NEXOCHAT por revisar: `6dc5c341` (rama
  `ccr-cca1a24c-2c3nqi`: envío por Bluetooth que no confirma se rehace por internet/Wi-Fi) y `b0192ffd` (`ccr-578f057f-h662uj`:
  `docs/PLAN_ENTREGA_27-11.md`). Lo anterior al 29-11 02:15: `docs/historial/ESTADO_traspaso_hasta_2026-11-29.md`.

## ✅ Trabajo del teléfono — YA INTEGRADO
> Acá se anota lo que se hizo en el teléfono y se trajo al repo.

- **[✅ 04-11] Monetización + entretenimiento** — el dueño avanzó el plan en el teléfono; se integró a `nexo-private/negocio/MONETIZACION_Y_ENTRETENIMIENTO.md`. Tiene las fuentes de ingreso (Fundador 199 MXN, Negocios, etc.), el modo entretenimiento para el **15-nov** (sala de juegos: Conecta 4 + piedra-papel-tijera) y una **checklist de decisiones del dueño**.

---

## Documentos de referencia (el detalle largo)
- `docs/PROGRESO.md` — historial completo de builds.
- `docs/PENDIENTES.md` — todo lo que falta + reglas del dueño.
- `docs/ROBUSTEZ.md` — índice de robustez, mediciones y rutina diaria.
- `nexo-private/seguridad/AUDITORIA_FINAL_2026-11-23.md` — última auditoría completa (anterior: `AUDITORIA_COMPLETA_03-11.md`).
- `CLAUDE.md` — instrucciones del proyecto.
