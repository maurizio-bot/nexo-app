# Bloque TRASPASO de ESTADO.md del 29-11-2026 (pasos 0 y 1 de Bluetooth en detalle, FASE 1b, análisis propio y «no va en esta APK»), movido aquí el 29-11 por la tarde por la regla de ≤ 60 líneas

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
