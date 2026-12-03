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

## Dónde estamos (actualizado: 2026-12-03 ~11:15, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior a este bloque, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-01.md`.
- **03-12 ~11:05 México — SUBIDA a NEXOCHAT (sesión ccr-f494ae34): REVISAR SU CI (~85 min, 2 shards; Kotlin `NetForAppTest` en shard 1, no compilado aquí).**
  Lleva: NetForApp (✓✓ con app cerrada a disco), _defaultAsk, perdido sin versión, mi red no es cambio de camino (Q14), editor de fotos a la vista,
  diagfenix. Revisión previa en verde (solo `estadovideo.js`, ajena: HEVC). Pruebas para el dueño: forzar cierre con un mensaje llegando por
  internet y abrir (debe estar); cambiar Wi-Fi→datos y ver que no llega aviso de cambio de camino; lápiz en foto de galería y de cámara.
- **03-12 ~13:41 México — SUBIDA a NEXOCHAT (sesión ccr-a301d320): REVISAR SU CI (~85 min).** Lleva: modo sol (colores con significado),
  sin «X» + atrás por gestos, puente que no corta al cambiar de red (gwblip), editor de fotos (dos dedos, stickers, música) y estados con
  «Editar», filtros de avisos de cambio de camino (Q13b/Q13c). Revisiones previas en verde salvo `estadovideo.js` (idéntica a la 3212:
  el Chromium del contenedor no abre esos videos). Pruebas para el dueño: modo sol en concierto; salir de concierto/buscar con el gesto;
  texto con dos dedos + sticker + música en una foto de galería y en un estado; prestar internet y pasar Wi-Fi→datos.
  NO lleva aún: «internet prestado por mi Bluetooth no es otro camino» (gwblip B5, en la rama de trabajo; falta su revisión previa).
- **03-12 ~14:00 (sesión ccr-a301d320): EDITOR DE FOTOS (dueño): texto y stickers con DOS DEDOS** (tamaño + inclinación; el texto se parte
  solo en líneas y no pasa de lo alto: `_wrap`/`_fitText`), **stickers** (pack + propios) y **MÚSICA** (dueño eligió A: la foto sale como video
  webm corto, 15/30 s de una canción del teléfono, grabado en tiempo real; `__nxReady` → `_sendVideo` lo manda tal cual sin recodificar).
  Galería y estados (botón «Editar» en la foto del estado) con música; la cámara sin ella. `fotoeditar.js` E11–E15. Dueño: música y videos
  de OTRAS apps (compartir a NEXO) «lo veremos en otro momento». Revisión previa de todo esto pendiente antes de la APK.
- **03-12 ~12:40 (sesión ccr-a301d320): SIN «X» EN NINGUNA PANTALLA (dueño) y PUENTE que se cortaba (12 diags 11:48–11:57, vivo
  sin red + S24 puente + tablet, modo concierto al sol):** (a) ✕ ocultas por CSS (`nexo_theme.css`, siguen en el DOM) en buscar, selección,
  responder/editar, editor de fotos, hojas, juego, concierto y buscar; el gesto de atrás (`chat_nav.js`) ahora cierra también «¿Dónde
  están todos?», buscar a alguien, la pantalla de luz y las barras de responder/editar; «Cancelar» de los menús con flecha; aviso de
  notificaciones con «Ahora no». Pruebas: `concierto.js` (atrás cierra), `buscarcontactos.js`, `fotoeditar.js` adaptadas. (b) El S24 al
  pasar Wi-Fi→datos cortaba AL MOMENTO el internet prestado al vivo (7–14 s sin camino cada 20–30 s): `gw_link.js` espera 15 s
  (`SRV_BLIP_MS`), avisa «reabre ya» (x r:1) y el vivo reabre en ~1 s; prueba `gwblip.js` (roja antes). Resto de los diags: cuadre con
  pendientes de contactos ausentes (externo) y lo ya arreglado en 3212 (Q14, NetForApp). Todo para la APK siguiente.
- **03-12 ~12:00 (sesión ccr-a301d320): MODO SOL, colores con significado (dueño, foto del modo concierto: amarillo café, rojo rosa,
  botones perdidos):** `sol_pintor.js`: `.nx-sem` (esferas/leyenda del concierto, esfera de buscar) y avisos amarillos no se invierten
  (aro oscuro al sol, `nexo_theme.css`); capas claras muy transparentes al doble de opacas al sol (`solAlpha`, tope 0,3). Prueba
  `solcontraste.js` S8 (roja antes: amarillo cambiado, botón 1,25; verde ahora). Va en la APK siguiente.
- **03-12 ~11:40 (sesión ccr-a301d320): la rama `ccr-2d9c328a-p969ps` (logo blanco + deadbt) NO estaba en NEXOCHAT: JUNTADA.** Aquí,
  con todo junto: `deadbt.js`, `lpvida.js` y `calidad.js` en VERDE. NOVEDADES de la APK siguiente (tras la 3212): añadir «Nuevo ícono con
  fondo blanco» y «Arreglos y mejoras de conexión» (no se pusieron aún para no mezclarlas con las de la 3212 en curso).
- **03-12 ~11:15 México (sesión ccr-2d9c328a, rama `ccr-2d9c328a-p969ps`, ya con NEXOCHAT dentro) — EMPEZAR AQUÍ.**
  (1) **PRÓXIMA APK (todo lo de abajo con [skip ci] + esto):** logo con FONDO BLANCO (dueño 03-12: ícono adaptativo
  `ic_launcher_background` #FFFFFF, PNG de mipmap rehechos, `nexo_logo.png`, `web/logo.png`, fondos en `primeros.js`/`welcome_guide.js`/web;
  la pantalla de arranque sigue negra: preguntar si la quiere blanca) y Bluetooth: un enlace NUEVO listo borra la marca de «muerto» del
  anterior (`ble_startup.js` `_notifyPeerReady`; diag. Marcos 10:46, Roberto ~10 s sin camino con BT listo; prueba `deadbt.js` (5)).
  (2) **Revisión previa `--base 2236586` (antes del logo y del arreglo BT): 298/301; rojas: `lpvida.js` S8 (la MISMA del CI 3211, ya no
  parece de tiempos → mirar la sospecha del «cq» de estado en `_linkGreetSync`, ver (5) del bloque de abajo) y `deadbt.js` (esperado: la
  prueba nueva corrió contra la build vieja).** Siguiente: repetir `prepush.js --base 2236586` (o `--base 2c6799f` + las de antes),
  arreglar S8 de raíz, y subir a NEXOCHAT sin [skip ci] cuando el dueño tarde en escribir. Kotlin (`NetForApp`) NO compila aquí (Maven 429;
  el init de espejo lo bloquea el permiso): lo compila el CI.
  (3) Diagnósticos 10:13–10:51 apuntados en el privado (+ tiempos de conexión: S24 Wi-Fi local 11,1 s otra vez; demás ~1,2 s).
  (4) TABLERO §1: lo siguiente mío tras la APK = instalar y probar el AAB de tienda (punto 2). Límite semanal en AVISO: solo lo chico.
- **03-12 ~03:00 México (sesión ccr-b6ee2381, rama `ccr-b6ee2381-osyo9s`) — EMPEZAR AQUÍ.** Lo anterior (03-12 y antes) pasó a
  `docs/historial/ESTADO_traspaso_hasta_2026-12-03.md` (buscar con grep).
  (1) **APK siguiente = TODO JUNTO (dueño 03-12):** arreglos del CI rojo de la 3261 (`tamano`: `fenix_util.js`, `interpAt`,
  `_nextCombo`, `ble_ack` 1000; `thrash` mide MTU normal 2 y MTU 23 6), CI en DOS trabajos (`CI_SHARD`, matriz `shard`; para
  `robustez.js` juntar las dos salidas), Wi-Fi Aware/UWB en el diagnóstico, aviso de ubicación apagada en Android 8–11
  (`locationOn` → `nexo:ble:locationOff` → `loc_off_hint`), M9b (`motivos.deBluetooth`, `ui/bt_fallos.js`, «fallos BT 24 h» en el
  diagnóstico; prueba `btfallos.js`) y M8b (`vagon.js`: 40 teléfonos, 120/120 pares vuelven, tL p90 5,6 s). Revisión previa
  `--base 888a5fc` + Kotlin (`gradle test` verde): al salir VERDE → a NEXOCHAT SIN [skip ci]. Si el CI de 2 partes falla por la
  matriz misma (primera vez), arreglar el workflow, no las pruebas.
  (2) Docs al día: AREAS (global 54 %, área 2 51 %), INDICE, CALIDAD (Bluetooth 48 %: M2d, M8b a 3; M9b hecho en código).
  (3) **03-12 ~03:30: revisión previa VERDE (244/245; solo `estadovideo.js`, ajena: HEVC del Chromium de aquí) → SUBIDA a NEXOCHAT.**
  **CI VERDE 03-12 04:26 = APK 3210** (59 min en 2 partes; antes ~90). OJO: la «3261» de arriba era el run 3209 (rojo, sin APK); la
  anterior publicada es la 3208. NOVEDADES: la 3210 ya en el historial (en la rama). Lo que seguía: 3–5 pruebas al dueño (sincronía al volver con varios chats; agregar
  con Bluetooth lento; aviso de ubicación en Android 8–11; diagnóstico con Wi-Fi Aware/UWB y «fallos BT 24 h») y pasar el bloque de
  NOVEDADES al historial con su número; rojo → mirar qué parte (si es la matriz de 2 partes, arreglar el workflow, no las pruebas).
  (6) **03-12 06:40: la parte 2 relanzada salió VERDE → APK 3211 PUBLICADA** (lpvida S8 era de tiempos). NOVEDADES: 3211 al historial.
  Siguiente: lo del domingo (plan arriba) y las pruebas del dueño.
  (5) **03-12 05:40: CI de la 3211 (run 47087762612) ROJO solo en `lpvida.js` S8, dos veces en la parte 2: tras el primer corte el enlace lo
  reabrió B y no A («b_omitido»), así que faltó `b_corte_s`. Aquí pasa 3 de 3 (tiempos). Relanzada SOLO la parte 2 (rerun-failed-jobs,
  ~55 min). Si vuelve a fallar: sospechar el «cq» de estado nuevo (P1, `avisarEst` en `_linkGreetSync`) que escribe una vez más por el
  enlace recién listo y puede cambiar quién vuelve a llamar; probar quitándolo de ahí (dejar solo el «cq» de rango) y medir, NO tocar la
  prueba. Verde → 3–5 pruebas al dueño (editor de fotos, auricular al oído, datos al abrir) y NOVEDADES al historial como 3211.
  (4) **SUBIDA a NEXOCHAT 03-12 ~04:45 (revisión previa 2236586: 299 ✓ + i18n arreglado; solo `estadovideo.js`, ajena). REVISAR SU CI
  (siguiente número tras 3210) y dar al dueño 3–5 pruebas:** editor de fotos, auricular al oído, datos al abrir en frío. Lo que lleva: editor de fotos
  (`photo_edit.js`, `fotoeditar.js`), auricular automático (`proxAuto`, `proximidad.js`; Kotlin compila), coordinación P1+P2
  (`calidad_live` est; `calidad.js` Q12), «Copiar diagnóstico» escondido en tienda (`updater_tienda.js`), Nearby fuera de tienda,
  margen de relés al abrir en frío (`margencongelado.js` M4), AREAS (global 56 %). Pruebas nuevas ya en verde una por una. FALTA:
  `gradle test` + `prepush.js --base 2236586` (273 pruebas; se dejó corriendo en la sesión vieja, repetir) → NOVEDADES (borrador:
  «Edita tus fotos antes de mandarlas: dibuja, escribe, gira y recorta» · «En llamada con altavoz, al oído el sonido pasa al
  auricular» · «Al abrir la app se gastan menos datos») → merge a NEXOCHAT sin [skip ci] cuando el dueño duerma o tarde en escribir.
- **03-12 ~11:30 (sesión ccr-a301d320): diag. automático Motorola 11:07 (Zhelowsky «ble→net→ble», 6 s, 2 s tras volver a la app) = ruido:**
  el BT murió con la app detrás y la prueba de vida lo rehízo al volver. `calidad_live.js`: ida y vuelta al MISMO camino empezada < 15 s
  tras volver y resuelta en < 15 s no manda diagnóstico (prueba `calidad.js` Q13c, roja sin el arreglo). Va en la APK SIGUIENTE.
- **03-12 ~11:20 (sesión ccr-66a02483): la rama `ccr-72135e1e-yh5npv` (c4 BT muerto + Q7b paso anónimo) NO estaba en NEXOCHAT: JUNTADA.**
  Diags 3211 de 09:26/10:52/11:00: (a) ruido «ninguno→net» al volver de quien ya estaba sin camino ANTES de volver → `calidad_live.js`
  (`v.desde`), prueba `calidad.js` Q13b (roja sin el arreglo). (b) Arzel (nx14c44d5f, build ?) no confirma 42 textos de ~250–350 KB
  del 01-12 por ningún camino en 41 h: versión vieja probable (sin pérdida). (c) Wi-Fi local del Motorola: una conexión de 72,5 s:
  el diagnóstico no dice con quién ni qué esperó → pendiente CHICO: apuntar el más lento (contacto + causa). OJO: NO van en la APK
  subida a las 11:05 (416b7e3, CI en curso): van en la SIGUIENTE (`prepush.js --base 416b7e3`: calidad.js y puentecola.js ya verdes aquí).
- **03-12 ~10:30: diag. automático Motorola 09:45 (cambio_camino Marcos ble→lan→net):** externa (Marcos entró a la Wi-Fi y se le cortó
  28 s después; BT a -89 dBm); todo cuadra. Para la PRÓXIMA APK: «visto» con fecha si no es de hoy (`diag_state.js`). También: «Archivos de hoy … → ? por ?» eran copias
  de FÉNIX (fx_/fxs_): su progreso va marcado `kind:'fenix'` (`chat_stream.js`, `ble_ack_incoming.js`) y `diag_cuadre.js` no las apunta
  (prueba `diagfenix.js`). Diag. Roberto 09:16 (Alex net→ninguno, build ?) = ruido ya arreglado por V5, pendiente de APK.
- **03-12 ~10:15 (sesión ccr-917780d2): todo lo de abajo ya está en NEXOCHAT con [skip ci] (sin APK). La PRÓXIMA APK lo junta todo:
  correr `node tests/sim/prepush.js --base 2236586` (+ Kotlin por NetForApp) y subir sin [skip ci] cuando el dueño duerma o tarde en escribir.**
- **03-12 ~10:00: editor de fotos A LA VISTA (dueño: «no lo veo»; en la 3211 solo se abría tocando la foto en la revisión de la galería):**
  lápiz visible en cada foto (`gallery_review.js` `.nx-grev-pen`) y botón ✎ en la revisión de la cámara propia (`camera.js` `_editReview`,
  `#cam-review-edit` en index.html). Prueba `fotoeditar.js` E10; `fotocamara.js` e `i18n.js` en verde. Para la PRÓXIMA APK.
- **03-12 10:10: registro de TIEMPOS DE CONEXIÓN** (`tools/tiempos_conexion.cjs`, datos en el privado; regla en CLAUDE.md). Con 4 diags
  de hoy: Bluetooth mediana 0,9 s, internet 0,5 s, Wi-Fi local 0,8 s, PERO el S24 tarda 11,1 s en Wi-Fi local (1 vez): vigilar; si se
  repite, mirar en su registro qué espera (la comprobación de la app del otro, «su app no contestó» ×6 hoy).
- **03-12 10:00 — IMPORTANTE para la PRÓXIMA APK (pérdida con ✓✓):** con la app cerrada, `NetBg` daba la ✓✓ de lo que llega por
  internet y lo guardaba solo en MEMORIA (`forApp`): si el proceso moría antes de volver la app (forzar cierre, ahorro, actualización), se
  perdía con la ✓✓ dada (diag. S24 09:26: Alex, 3205, forzó cierre 09:13). Ahora a DISCO antes de la ✓✓: `NetForApp.kt` (+ `keep` en
  NetBg/NetBgHome, `drainFile` en `netBgDrainImpl` para el arranque en frío), prueba `NetForAppTest`. NO compilado aquí (Maven 429 en
  el contenedor; el init de espejo de Gradle no se pudo escribir): lo compila y prueba el CI (shard 1). Antes de subir: `prepush.js`.
- **03-12 09:50: también para la PRÓXIMA APK:** «perdido_recuperado» de un contacto sin versión conocida tampoco se manda
  (diag. S24 09:26: Alex, build vieja; `autodiag.js`, prueba `diagviejo.js` V5).
- **03-12 09:40: también para la PRÓXIMA APK:** `autodiag.js` `_salida` anonimiza con la misma condición que muestra la pregunta
  (`_defaultAsk`, no solo tienda), prueba `diaganon.js` A8.
- **03-12 09:30 (sesión ccr-f93126e2): pendiente para la PRÓXIMA APK (sin subir, [skip ci]):** el diagnóstico automático
  «cambio_camino» ya no se manda si el contacto no dijo nunca su versión (`autodiag.js` → `contacto_sin_version`; prueba
  `diagviejo.js` V5). Origen: diag. del Motorola 09:16, Alex «net→ninguno» (build ?, 21 días sin escribir) = ruido.
  Y (`calidad_live.js`, prueba `calidad.js` Q13): al volver a la app, el «ninguno→net» de quien vuelve en < 1 min tras un «net→ninguno»
  que ya no contaba, tampoco cuenta (diag. S24 09:18: Jhonnatan y vivo Y «fuera» 24 s tras volver, de vuelta 5 s después). OJO
  (sin tocar): el margen al volver `BACK_GRACE_MS` 15 s (`net_link.js`) se quedó corto ahí; si se repite, contarlo desde que los
  relés vuelven a oír, no desde el regreso a la app.
- **03-12 09:00 (rama `ccr-72135e1e-yh5npv`, para la PRÓXIMA APK):** calidad ya no califica los enlaces de paso anónimos del puente
  (`a:<mac>`; salían «ble b→m (caído)» al soltarlos). `calidad_live.js` tick + prueba Q7b en `calidad.js` (roja sin el arreglo).
  Y: vuelta de pendientes por un Bluetooth DIRECTO que el nativo soltó (`_bleCongested`): los textos largos esperan otro camino en vez de
  probarse uno por uno ~10 s cada uno (Roberto→Arzel 09:03, 30 × ~250 KB). `ble_messages.js` + caso c4 en `puentecola.js`.
  ANTES DE SUBIR: `prepush.js --base 8fa4a97` (toca la zona de envío: lista larga).
- **PLAN DEL DOMINGO (tras el reinicio del límite; lo grande, dueño 03-12 «lo chico ahora, lo grande el domingo a las 2»):** en orden,
  decir el costo antes de cada uno:
  1. **M1c un solo escáner** (app + nativo; toca todas las búsquedas → batería completa una vez).
  2. **Coordinación P1** (app: estado del camino en cada mensaje de control; diagnóstico solo) → **P2–P5** según
     `docs/COORDINACION_CAMINOS.md` (P2: avisar al otro en «intermedio» y preparar juntos la alternativa).
  3. **E4 llamada que cambia de camino** (`CAMBIO_CAMINOS_PLAN.md`); con el otro solo con internet prestado, preferir Jump
     BT→puente→Wi-Fi local (la tablet eligió relés, el S24 gw).
  4. **Auditoría de caminos F0–F5** (`docs/AUDITORIA_CAMINOS.md`), por partes.
  5. **S4 sin tope de 2000 = ARCHIVAR lo viejo en el teléfono** (decidido 02-12 23:35; tramos `msgs.<año-mes>.json`, cuenta para
     sincronía y Fénix) + cargar lo anterior del chat abierto en segundo plano (~1 día). Sincronía FALTA: S2 archivos, S3 grupos.
- **Esperando al dueño:** Fénix: firmar cada mensaje vs MI PROPUESTA (huella + índice chico cifrado en Fénix); modo sol: verlo en la
  tablet («Pleno»/«Cristal») y estilo de las burbujas propias; correos de probadores (recordar breve el 5-12).
- **Esperando al dueño:** ECO al hablar desde el vivo en grupo (Samsung+vivo+tablet): no hay reenvío en la malla → lo devuelve el
  altavoz de OTRO teléfono; se le pidió probar vivo↔Samsung y vivo↔tablet de a dos + diagnósticos de los tres.
- **Barato, cuando haya un rato:** `native_mock` `opts.dialWaitsRange` (hoy solo en `llamarsinenlace.js`) como lo normal del
  simulador (toca muchas pruebas).
- **NEGOCIO (01-12, en pausa: «terminamos los pendientes de negocio en otro momento»):** todo en el privado. Plan vigente APROBADO:
  `negocio/PLAN_NEXBEAT.md` (rumbo · escalera de lanzamiento por peldaños · metas de negocio aparte); los demás planes apuntan a él.
  Decidido hoy: escribir a los probadores (texto en `PROBADORES.md`; él manda y pasa los correos); `com.nexbeat.app` solo en la
  versión de tienda (conviven con la de GitHub; registrar en Firebase); diagnóstico en tienda = paso propio en la BIENVENIDA con el
  texto del dueño y SIN nombres ni IDs de contactos/grupos (`PLAY_FICHA/SEGURIDAD_DE_LOS_DATOS.md` DECISIÓN 1; hoy `diag_state.js`
  `_nameOf` pone nombres; el texto «nunca incluye nombres» ya no está, y desde 03-12 sale anónimo siempre que se muestre la pregunta, `_defaultAsk`); sin permiso de batería en
  tienda (abre la lista de ajustes, `PERMISOS_Y_SERVICIOS.md` DECISIÓN 6). Todo eso es código de la versión de tienda (O1.4).
  **Siguiente pendiente de negocio:** declarar ubicación aproximada e IP en «Seguridad de los datos» (DECISIONES 4 y 5; se le
  propuso A = declararlas); luego `PLAN_NEXBEAT.md` Parte 7.
- **Decisiones del dueño vigentes:** «leído» sin entregar = A (espera al siguiente enlace, no dispara búsqueda). (29-11) MiroFish NO;
  foto de GRUPO en grande SÍ; donaciones SÍ (falta la plática de cómo cobrar); correos de probadores AÚN NO; pistas de primer uso SÍ.
  PENDIENTE suyo: qué se congela del plan «Proof of Reliability».
- **Contenedor nuevo:** `npm ci` (raíz y `tests/sim`); `tests/sim/build.sh` (wip) antes de cualquier prueba; enlace de Chromium
  (`/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/` → los de `chromium_headless_shell-1243/chrome-headless-shell-linux64/`,
  `headless_shell` → `chrome-headless-shell`); Gradle: `~/.gradle/init.d/repos.gradle` con el espejo
  `https://maven-central.storage-download.googleapis.com/maven2` (+ `--refresh-dependencies`; si el portal está bloqueado, lo compila el
  CI). OJO: trabajar sobre `origin/NEXOCHAT` (puede haber una rama local vieja). Privado: `add_repo` + clonar en `/home/user/nexo-private`.

## ✅ Trabajo del teléfono — YA INTEGRADO
> Acá se anota lo que se hizo en el teléfono y se trajo al repo.

- **[✅ 04-11] Monetización + entretenimiento** — el dueño avanzó el plan en el teléfono; se integró a `nexo-private/negocio/MONETIZACION_Y_ENTRETENIMIENTO.md`. Tiene las fuentes de ingreso (Fundador 199 MXN, Negocios, etc.), el modo entretenimiento para el **15-nov** (sala de juegos: Conecta 4 + piedra-papel-tijera) y una **checklist de decisiones del dueño**.

---

## Documentos de referencia (el detalle largo)
- `docs/AREAS.md` — lo que falta, por área (lista 🔴 al día).
- `NOVEDADES.md` / `docs/PROGRESO.md` — lo de cada APK; bases estables y cómo volver.
- `docs/historial/` — lo viejo (traspasos, PENDIENTES y PROGRESO completos hasta el 01-12).
- `docs/ROBUSTEZ.md` — índice de robustez, mediciones y rutina diaria.
- `nexo-private/seguridad/AUDITORIA_FINAL_2026-11-23.md` — última auditoría completa (anterior: `AUDITORIA_COMPLETA_03-11.md`).
- `CLAUDE.md` — instrucciones del proyecto.
