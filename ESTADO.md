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
- **29-11 15:25 México (Fable) — EMPEZAR AQUÍ. Dueño 29-11 mediodía: terminar TODO el Bluetooth (pasos 2–6) y subirlo en UNA APK**
  (cada paso su commit `[skip ci]`; decisiones en `docs/PLAN_BLUETOOTH_28-11.md` §7.0, que MANDAN; P1–P3 = opción A). Rama de
  trabajo `ccr-e5731af9-xnv2hn` (va por delante de NEXOCHAT: NO subirla a NEXOCHAT hasta acabar los pasos y la batería completa).
  - **APK de los pasos 0+1:** la 3183 se CANCELÓ (el Kotlin `linkJson` no mandaba el campo `all`: sin él la app no daba por listo
    ningún enlace Bluetooth en un teléfono real; el simulador no lo veía porque copia la foto entera) y la 3184 falló por una prueba
    que dependía de la hora (`relepausa.js` P6: de 18 a 24 h del reloj el «hasta» de la pausa lleva fecha). Corregido y resubido
    15:18 → **CI 3185** (acaba ~16:55): revisar; si verde, avisar al dueño con el número.
  - **PASO 2 HECHO (29-11 tarde; commits `[skip ci]` en la rama, sin APK propia): la prueba de vida del enlace es del NATIVO y
    «listo» es VERIFICADO.** Pregunta `lp` → respuesta `lpa` (firmadas con la clave de pareja, `LinkLp.kt`); `LinkFsm` con
    `VERIFICANDO`: contacto listo solo con la ida y vuelta, enlace callado 15 s → pregunta, 2 sin OÍR nada → se cortan los dos papeles
    y la app recibe el motivo (`lostWhy`), reloj que salta, `awake` (app del otro dormida = listo, NO se corta), identidad sin probar
    → el enlace deja de ser del contacto sin cortarse. Lo contesta siempre el nativo (`PluginRx`, `SinAppCore`). En la app se quitó
    ENTERO el vigilante de pings (`ble_link_view.js` lee todo del nativo y late con `linkBeat`). Detalle y desvíos: nota «HECHO 29-11»
    del paso 2 en el plan. **Comprobado:** tipos 0, JVM 435/0, `linkvec.js` (21 casos/582 pasos + 46 de `lp`), `lpvida.js` (S2, S3,
    S8, S11, S14, S20, S23, VUELTA, DEDUP; contraprueba con la build y el nativo anteriores: FALLO; 3 corridas seguidas iguales) y 63 escenarios cercanos de `ci.js` en verde (FALTA la batería completa: se corre al acabar los pasos).
    **NO probado en teléfono** (segunda lectura hecha; mirar otra vez al cerrar el paso 5): `PluginLinks.kt` (`linkAct`, `linkSendLp`,
    `linkLpRx`, `linkArm`), `PluginGatt.cutBothRoles`, `PluginBleSend` (`urgent`), `PluginRx`. **Regla nueva:** todo aviso nativo →
    app sale de un mapa puro con prueba JVM (`LinkHost.snapMap`) y `linkvec.js` compara nombres Kotlin/app/simulador (fallo de `all`).
    **Para el paso 3:** `Cut` y `lostWhy` (`medio_muerto`, `sin_respuesta`, `identidad`) son donde entra `LinkMemory`; hoy tras el
    corte reconectan `startAutoReconnect` y `_attemptAutoReconnect`; quitar `_lastPongTime` y el síntoma «zombi» (→ «congelado»).
  - **Piezas puras de los pasos 3 y 4 YA en la rama** (sin usar todavía): `LinkMemory.kt` (fallos, Full Jitter, sin servicio,
    congelado), `LinkCap.kt` (tope) y `ScanPlan.kt` (escáner único), con gemelos `tests/sim/link_memory.js`, `link_cap.js`,
    `scan_plan.js` y vectores comunes; pasan en Node y JVM y ya están en `ci.js` (`linkmemvec.js`,
    `linkcapvec.js`, `scanplanvec.js`). Avisos del que hizo `ScanPlan` para el paso 4: «Agregar» hoy va filtrado (seguir así);
    `PluginRx.quickScanForNexoId` arranca escaneos que nadie cuenta; el deseo a la vista con Full Jitter escanea más que hoy
    (~110/h frente a ~66/h): usar espera entre la mitad y el total; no hay «pausa» para la cámara (cancelar y volver a pedir).
    Del que hizo la memoria: S6 no llega a ≤ 3 intentos con BASE 1 s (caben 4); S13 da 7–8 intentos según el azar.
  - **Siguen:** cerrar el paso 2 → paso 3 (reconector único + memoria + tope + un enlace por contacto + envíos por contacto) →
    paso 4 (escáner) → paso 5 (`ClientGattHub`, app cerrada = misma máquina) → paso 6 (restos, medidas, documentos) → batería
    completa + Kotlin + tipos → `NOVEDADES.md` → UNA subida a NEXOCHAT. Método que funcionó: un ayudante por paso (uno tras otro,
    comparten archivos) y, al cerrar cada paso, una segunda lectura del Kotlin que aquí no se puede probar en un teléfono.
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
