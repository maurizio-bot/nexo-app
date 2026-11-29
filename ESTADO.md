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

## Dónde estamos (actualizado: 2026-11-29 mañana, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
- **29-11 15:25 México (Fable) — EMPEZAR AQUÍ. Dueño 29-11 mediodía: terminar TODO el Bluetooth (pasos 2–6) y subirlo en UNA APK**
  (cada paso su commit `[skip ci]`; decisiones en `docs/PLAN_BLUETOOTH_28-11.md` §7.0, que MANDAN; P1–P3 = opción A). Rama de
  trabajo `ccr-e5731af9-xnv2hn` (va por delante de NEXOCHAT: NO subirla a NEXOCHAT hasta acabar los pasos y la batería completa).
  - **APK de los pasos 0+1:** la 3183 se CANCELÓ (el Kotlin `linkJson` no mandaba el campo `all`: sin él la app no daba por listo
    ningún enlace Bluetooth en un teléfono real; el simulador no lo veía porque copia la foto entera) y la 3184 falló por una prueba
    que dependía de la hora (`relepausa.js` P6: de 18 a 24 h del reloj el «hasta» de la pausa lleva fecha). Corregido y resubido
    15:18 → **CI 3185** (acaba ~16:55): revisar; si verde, avisar al dueño con el número.
  - **PASO 2 A MEDIAS** (lo llevaba un ayudante; el límite de uso de 5 h lo cortó a las 14:00; todo está subido como commits «EN
    CURSO»): hecho `LinkLp.kt` (paquete `lp`/`lpa` con firma), `LinkFsm` con `VERIFICANDO`/`T_QUIET`/`LP_FAILS`/reloj que salta, el
    vigilante de pings JS quitado, la vista entiende `VERIFICANDO`, `lpvida.js` (S2, S3, S8, S11, S14, S20, S23 con contrapruebas) y las
    pruebas viejas del ping reescritas. **Sin comprobar el último commit** (pegamento Kotlin de `PluginRx`/`BleSinApp`/`PluginLinks`/
    `OutboxBle`/`HalfOpenPolicy`, gemelo, vectores, nativo simulado): FALTA correr tipos (`tests/kotlin-android`), JVM entera,
    `linkvec.js`, las cercanas (lp/zombi/vuelta/llamadas/archivos por Bluetooth), revisar ese Kotlin línea a línea, la prueba JVM que
    compare los campos de `linkJson` con los que lee la app, y la nota «HECHO» del paso 2 en el plan.
  - **Piezas puras de los pasos 3 y 4 YA en la rama** (sin usar todavía): `LinkMemory.kt` (fallos, Full Jitter, sin servicio,
    congelado), `LinkCap.kt` (tope) y `ScanPlan.kt` (escáner único), con gemelos `tests/sim/link_memory.js`, `link_cap.js`,
    `scan_plan.js` y vectores comunes; pasan en Node y JVM. FALTA añadir a `ci.js` sus tres entradas (`linkmemvec.js`,
    `linkcapvec.js`, `scanplanvec.js`). Avisos del que hizo `ScanPlan` para el paso 4: «Agregar» hoy va filtrado (seguir así);
    `PluginRx.quickScanForNexoId` arranca escaneos que nadie cuenta; el deseo a la vista con Full Jitter escanea más que hoy
    (~110/h frente a ~66/h): usar espera entre la mitad y el total; no hay «pausa» para la cámara (cancelar y volver a pedir).
    Del que hizo la memoria: S6 no llega a ≤ 3 intentos con BASE 1 s (caben 4); S13 da 7–8 intentos según el azar.
  - **Siguen:** cerrar el paso 2 → paso 3 (reconector único + memoria + tope + un enlace por contacto + envíos por contacto) →
    paso 4 (escáner) → paso 5 (`ClientGattHub`, app cerrada = misma máquina) → paso 6 (restos, medidas, documentos) → batería
    completa + Kotlin + tipos → `NOVEDADES.md` → UNA subida a NEXOCHAT. Método que funcionó: un ayudante por paso (uno tras otro,
    comparten archivos) y, al cerrar cada paso, una segunda lectura del Kotlin que aquí no se puede probar en un teléfono.
- **29-11 ~10:30 México (Fable) — FASE 2 DE BLUETOOTH: PASOS 0 Y 1 HECHOS (detalle)** (`docs/PLAN_BLUETOOTH_28-11.md`
  §7: comprobación `lp` / estado VERIFICANDO). **APK 3181** (fase 1b) salió bien a las 08:00. Los pasos 0 y 1 van JUNTOS en la APK
  siguiente (dueño 29-11: «no quiero que lo subas a cachos»).
  **CI 3182 (subida 09:41) FALLÓ por 2 pruebas inestables, no por el paso 1; corregidas y resubido a las 12:00 (CI 3183, acaba ~13:35):**
  `callwait.js` tocaba «llamar» a los 0,6 s de abrir un chat con el enlace rehaciéndose (fallaba 1 de 3–4 también con la 3181; ahora
  espera al enlace) y `caminos.js` sumaba la reapertura del relé a «soltar el puente» (ahora desde que abre el internet propio).
  **Pendiente de la app:** tocar «llamar» con el enlace Bluetooth aún rehaciéndose no hace nada (ni aviso): revisarlo aparte.
  **Paso 0 (JS):** `_lastPongTime` es un `MacMap` (clave normalizada; antes el tope y el desempate leían «nunca oído») y línea de
  base en el diagnóstico, bloque **«Bluetooth de hoy:»** (`src/ui/ble_base.js`; reconexiones, cortes nuestros, repetido, escaneos).
  **Paso 1 (nativo + JS): el estado del Bluetooth por contacto vive en el nativo y la app solo lo lee.** Kotlin: `LinkConf.kt`
  (constantes de todos los pasos), `LinkFsm.kt` (pura), `LinkHost.kt` (uno por proceso), `PluginLinks.kt` (tras cada aviso de enlace
  el plugin pasa sus tablas ENTERAS a `LinkFsm.sync`, 40 ms de agrupado; lo que no viene, cayó; avisa `onContactLink`; métodos
  `getLinkSnapshot` y `setLinkIdentity`). JS: `src/ui/ble_link_view.js` es lo ÚNICO que marca «listo» un enlace Bluetooth (vida
  por enlace = `link`+`since`; ganancias al momento, pérdidas con repaso a 150 ms; foto entera al arrancar y al volver). Se quitaron:
  «listo» al entrar alguien a nuestro servidor, «listo a los 3 s» sin suscripción, `_seedNativeConnections` y `_cleanupStaleStates`.
  Al cargar la foto todo enlace listo queda «sin comprobar» (3330: un ping ya, y con uno sin respuesta se rehace).
  Gemelo y vectores comunes: `tests/sim/link_fsm.js` + `tests/vectores/link_fsm.json` (Kotlin `LinkFsmTest` y `linkvec.js` leen los
  mismos 9 casos). Pruebas nuevas `linkvec.js`, `linkvista.js` (V1–V8, contraprueba con la build anterior falla).
  **Del plan del paso 1 queda para el paso 3** (tocan ~20 archivos y van con «enviar por contacto»): quitar `connectedDevices` /
  `_deviceStates` de Bluetooth (hoy siguen, con la vista como único escritor de «listo»), `_mtuByDevice` (lo alimenta la vista) y
  `_bleDeadUntil` → `congested`. Con la app CERRADA el nativo no sincroniza las tablas (`closedMode`): paso 5.
  **Gradle en el contenedor:** Maven Central da 404 por el proxy; `~/.gradle/init.d/repos.gradle` con el espejo
  `https://maven-central.storage-download.googleapis.com/maven2` y `--refresh-dependencies` la primera vez. Typecheck de Android:
  faltaba el stub de `installreferrer` (añadido en `tests/kotlin-android/stubs`).
  **Al comparar pasos:** pedir al dueño un diagnóstico tras un día de uso con la APK de los pasos 0+1 y guardar su bloque
  «Bluetooth de hoy» (no hubo APK con el paso 0 solo: la referencia es esta).
- **FASE 1b (dueño 29-11 03:10: «cierra primero la 1b y luego Bluetooth; termina una cosa y pasa a la siguiente; las pruebas físicas las
  hago después; los horarios de los documentos son aproximados»).** Programado y con prueba + contraprueba cada cosa (rama de arriba):
  (a) el nativo lee CADA paquete de un sobre juntado (`NetBg.partsOf`); (b) **juntar** textos y confirmaciones en un sobre si la app
  del otro lo anunció (`jv` en el saludo; `net_link.js` `_joinSend`; prueba `juntar.js`); (c) **el calendario manda en internet**
  (`src/net/net_cal.js`: compuerta en `net.send`; un mensaje ya guardado donde él lee no se vuelve a subir salvo causa APP / LISTA_NUEVA
  / RELE_PERDIO —se pide por id a los 10 min, 1 h, 6 h— / CADUCA / USUARIO; sobrevive al reinicio; une lo que subió el nativo;
  línea «Calendario de internet» en el diagnóstico; prueba `calnet.js`: de 7 sobres a 1); (d) **testigo** app/nativo: el nativo espera
  a la app si ella está subiendo ese texto (`h` en la bandeja, `NetOutbox.graceMs`); (e) el nativo anuncia solo los relés que escucha
  (`NetBg.myReadsOf`); (f) abrir uno de los relés del contacto si no tengo ninguno abierto (`abresuyos.js`); (g) **dormido**: espera
  creciente con tope de 30 min en el calendario (`dormido.js`: de 480 intentos en 8 h a 20). Kotlin: en una copia sin `builds/wip`
  fallan las pruebas que necesitan esa compilación (no es un fallo real): correr `tests/sim/build.sh wip` antes de `gradle test`.
  **Queda de la 1b (opciones, no bloquean):** tope diario de sobres por relé; avisar «lee también en X» por Bluetooth/Wi-Fi si todos
  sus relés niegan lo ligero; plazo de textos por p90 (hoy fijo). **Después: fase 2 Bluetooth** (`docs/PLAN_BLUETOOTH_28-11.md` §7,
  pasos 0–6, un paso = una APK; empezar por el paso 0, solo JS). Preguntas P1–P4 del plan sin contestar: usar las opciones A
  (las que el plan prefiere) salvo que el dueño diga otra cosa.
- **Análisis propio pedido por el dueño:** `docs/REVISION_FABLE_29-11.md` (los 5 fallos del 28-11 paso a paso, qué confirmo y qué
  rebato de la revisión adversaria, lo que no vio, 10 problemas con su prueba) y **decisiones en la sección G** de
  `docs/CONTRATO_CAMINOS_28-11.md`. Hallazgo propio: la pausa de un relé era ciega a QUÉ evento se rechazó (raíz de 2 de los 5 fallos).
- **NO va en esta APK:** (a) MTU 23 → otro carril y un enlace por contacto: fase 2 de Bluetooth. (b) con todos sus relés negando
  lo ligero, decirle «lee también en X» por Bluetooth/Wi-Fi/puente. (c) el nativo no manda `lv`. (d) del DOC2: #5 corregir el nombre
  una vez en 7 días, Bluetooth pedido «cuando hace falta», símbolo del camino en la cabecera, pistas de llamada; `web/i.html` nueva
  sin publicar (espera la ficha de Play).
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
