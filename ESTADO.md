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

## Dónde estamos (actualizado: 2026-12-03 ~20:30, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior a este bloque, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-01.md`.
- **03-12 ~20:00 ORDEN DEL DUEÑO (manda sobre todo lo de abajo): NO SUBIR APK hasta que él lo diga.** Hacer, sin parar, cada parte con
  su prueba (roja antes / verde después) y [skip ci] en la rama: (1) Bluetooth CHICO: btcopias inestable, M9c (medidas §5.7 en el
  diagnóstico), gemelo Kotlin de P3; (2) Bluetooth MEDIANO (CALIDAD_CAMINOS §4 n.º 5–9: M1c un escáner, M5b prueba de vida app cerrada,
  M10d reanudar L2CAP, M4c calidad nativa dormida, M10c texto largo entero); (3) Wi-Fi Direct chico y mediano; (4) internet; (5) Wi-Fi
  Aware; (6) «modo switcheo»: UN solo sitio decide y mueve el cambio de camino (M11c, `elegir()`), robusto, nada repartido.
  **CI 3215 (los (a)–(f)) ROJO: sin APK.** Solo `lpvida` S8: la prueba saltaba su parte (b) cuando el enlace lo rehacía B y el CI pedía sus
  números igual (mismo rojo que la 3211). Arreglada la PRUEBA (no la app): la parte (b) se mide con quien sea el cliente; 3/3 verde (A y B).
  La APK con todo sale en la próxima subida, cuando el dueño lo diga.
  Avance (marcar aquí al cerrar cada parte):
  · ✅ btcopias inestable: tope de la espera del acuse BT 8→15 s (`ble_ack_bt._btAckWait`); 5/5 verde (antes ~½ roja); btsinack, textdead, colabt, cola3033, btemerg verdes.
  · ✅ M9c: medidas del nativo también en el resumen diario (`usage_stats.usageNoteLinkStats`, `ble_base.linkStatsCompact`; `usage.js`). Escaneos del nativo → con M1c.
  · ✅ P3 gemelo Kotlin: `EstRegla.kt` (regla + lo último que la app supo del otro, 5 min; `setPeerEst` desde `calidad_live._estAlNativo`);
    `BleSinApp.dialStep` no le pide BT al lleno si hay internet. Vectores comunes `tests/vectores/regla_p3.json` (`reglap3vec.js` en ci.js, `EstReglaTest`).
  · 🟡 M1c paso A: `ScanHub.kt` = cupo de escaneos de TODO el proceso (app `startScan` con `who`, bandeja oculta, servicio sin app, búsqueda
    rápida): 4/30 s automáticos, 5.º del usuario, nunca 6.º; fallos 6/2/4 compartidos; «no cabe» → la app espera `retryInMs`
    (`ble_ui`, `find_ui`, `ble_conn_scan`). Escaneos en el diagnóstico (`linkStatsLines` «escaneos (todo el proceso)»; `linkstats.js`). `ScanHubTest`.
    Falta paso B: que `ScanPlan` decida (quitar `_autoScanForKnownContacts`, re-búsqueda y presencia JS, `relay._scan`).
  · ✅ M10d reanudación del L2CAP: quien recibe guarda lo que llegó si el canal se corta (`PayloadNet.Partials`, 10 min) y lo dice en «la»
    (`have`); quien envía, si se cortó YA mandando (`L2_CUT`), reintenta al momento y manda solo el resto (`from`). `l2mediano.js` caso
    `cortado` (roja antes), `PayloadResumeTest`; tipos Android verdes. Falta solo el evento de avance (sin pantalla que lo use aún).
  · ✅ M5b prueba de vida con la app CERRADA: `SinAppVida.kt` (callado 15 s → `lp`; 2 sin respuesta en 6 s/18 s MTU 23 → corta; oír algo o
    `lpa` buena borra fallos) en `SinAppCore.vidaTick`, repaso cada 5 s en `BleSinApp` (corta cliente/servidor). `SinAppVidaTest` 5/5; tipos Android verdes.
  · ✅ M4c: con la app dormida el servicio espacia los reintentos a un BT malo (`OutboxDial.bad/good/heard/retryMs`: enlace que no abre
    o muere por la prueba de vida → 60 s, 3 min, 5 min; señal ≤ −92 → 60 s; algo recibido lo borra). `OutboxDialRachaTest` 4/4; tipos verdes.
  · ✅ M10c texto largo a app DORMIDA: lo normal sigue en trozos; si el otro no confirma ni un trozo en 2 ventanas (BT directo, sin camino
    mejor), va UNA vez entero (`chat_stream_path._btWholeRescue`) y su nativo lo guarda y da ✓✓; sin acuse → ⏳ (no ✗) o a internet/Wi-Fi
    si ya está (`ble_ack_bt._btMoveIfBetter`). Causa raíz nativa: el «solo aviso» de un TROZO tiraba luego el mensaje entero sin ✓✓
    (`PluginBackground.backgroundNotify` + `bgOnlyIds`; gemelo en native_mock). `btlargo.js` (roja antes, en ci.js); los 8 del CI 3206
    verdes (btcopias, textsleep*, textbusy, resendloop, notifghost, resumeciego, gruposadmin, calls2 oferta-vieja) + btsinack*, textdead,
    colabt, btemerg, notify ble. *Pruebas ajustadas: textsleep acepta ✓✓ (mejor que ⏳); btsinack acepta la red de seguridad 3211.
  · ⏸ M1c paso B → DOMINGO 06-12 tras el reinicio de las 2:00 (04-12 ~22:20, sesión ccr-b9ff2805: límite semanal en aviso y es GRANDE,
    no mediano). Lo que da al usuario ya está casi todo con el paso A (cupo de TODO el proceso; nadie pasa de 4+1/30 s). Plan para el domingo:
    (1) `PluginScan.startScan(who)` → `ScanPlan.request(Who)` y el plugin EJECUTA sus acciones (Start/Stop/Extend/WakeAt con un Handler);
    `ScanHub` pasa a envolver ese plan (hoy solo cuenta). (2) JS: `_autoScanForKnownContacts` solo pide (`who`: deseo/presencia/puente) y
    deja de parar a los 6 s y de llevar `_scanStartTimes`/`_scanBlockedUntil`/`_onScanFailed` (lo hace el plan); `ScanCal` sigue eligiendo
    A QUIÉN se busca (o se cambia a DESEO con `cancel`). (3) `BleSinApp`/bandeja oculta → `request(OCULTO, huecoMs=OutboxDial.gapMs)`.
    (4) native_mock: gemelo con `tests/sim/scan_plan.js`. Pruebas: scancupo, scanhold, scancal, btcerca, codedscan, S6/S10/S14/S18, scanplanvec, ScanPlanTest.
  · ✅ 04-12 ~23:30 (revisión externa de la 3213, aprobada por el dueño): (1) enviar a un NEXO ID sin dirección ya no congela 5 s el hilo
    principal (`PluginBleSend.withMacFor`: dirección aprendida al momento; si no, búsqueda en un hilo aparte, en orden); tipos Android verdes.
    (2) `index.html` sin el `styles.css` que no existía. (3) «Agregar» sin nadie: aviso con Reintentar / Invitar por enlace; (4) quien entró
    con «Seguir sin Bluetooth» ve «solo por ID o enlace» + «Activar Bluetooth» (`add_empty.js`, marca `nexo_bt_skipped`). `agregarvacio.js`
    (en ci.js) verde; addlento, agregarfreno, i18n, idiomas5, xss, welcome, primeros, btcerca verdes; `ble_ack.js` a 999 líneas (tamano).
    PENDIENTE de la misma revisión: chats > 2000 mensajes = `docs/PLAN_CAPACIDAD_27-11.md` §1 (YA aprobado 27-11: archivo vivo chico +
    histórico en bloques, tope por tamaño 1 GB, búsqueda en todo) → GRANDE, tras el reinicio; temporizadores en segundo plano → con rendimiento.
  · ✅ 04-12 PROPUESTA de trabajo más rápido — el dueño aprobó (1) CI de la APK en 4 partes (`build-apk.yml` shard 1–4, `CI_SHARD n/4`;
    sale en la próxima subida) y (2) arreglos en paquetes por zona (regla en CLAUDE.md GASTO). (3) «solo si es seguro»: hecho como
    `node tests/sim/preflight.js --base` (compila origin/NEXOCHAT en `builds/base`, carpeta aparte, una vez por commit; ~10 s). (4) script
    de Gradle NO hecho: el entorno es el Default (un script de repo no va ahí) y uno nuevo no tendría la variable NEXO_DIAG_PRIV (no se
    puede copiar su valor): riesgo de sesiones rotas → descartado salvo que el dueño cree el entorno. (5) ayudantes: no aprobado.
  · SIGUIENTE (barato, hasta el domingo): nada grande. Luego (3) Wi-Fi Direct: primero su auditoría de calidad (CALIDAD_CAMINOS §2 fila 3, «pendiente»).
- **03-12 ~16:40 México (sesión ccr-b371e581, rama `ccr-b371e581-4v76hg` = la de ccr-a301d320 + esto) — EMPEZAR AQUÍ.**
  (f) **vaivén BT hecho** (diag. S24 14:36): con la 2.ª escritura soltada en < 3 min, recibir ya no borra la marca de muerto
  (`ble_links._clearBleDeadOnRecv`, racha `_bleDeadStrikes`) y la espera crece 20→60→180 s; un enlace nuevo la borra. `deadbt.js` (6): roja antes, verde.
  **03-12 ~19:15: SUBIDA a NEXOCHAT con (a)–(f) = run 3214 (lanzado a mano: un push cuyos commits llevan `[skip ci]` no dispara el CI
  aunque el merge no lo lleve → subir con un commit normal encima o `workflow_dispatch`). REVISAR SU CI (~60 min, 2 partes).** Revisión previa 298/301 + Kotlin verde; rojas:
  `btcopias` (INESTABLE: falla ~½ de las veces también con la base 30e15421 ya publicada; 3/3 verde con la nueva al repetir → mirar su
  causa de tiempos, NO es de estos cambios), `gruposbuzon` y `lpvida` S8 (pasan solas: carga), `estadovideo` (Chromium de aquí).
  Pruebas para el dueño: llamada con la app atrás (aviso con Colgar); modo concierto (barra arriba, grupo ámbar); aviso con varios
  mensajes; prestar internet por Bluetooth. Siguiente: btcopias inestable, gemelo Kotlin de P3, luego P4.
- **03-12 ~15:20 México (sesión ccr-a301d320, rama `ccr-a301d320-6vd8k0`) — EMPEZAR AQUÍ.** Lo anterior: `docs/historial/ESTADO_traspaso_hasta_2026-12-03.md`.
  **APK 3213 VERDE** (subida 13:41, CI terminó 14:41; pruebas dadas al dueño). **Dueño 15:10: NO SUBIR todavía si hay pocos arreglos;
  seguir con Bluetooth y luego otra red (Wi-Fi) o lo más urgente.** En la rama (todo con [skip ci], aún NO en NEXOCHAT), para la APK siguiente:
  (a) puente: internet prestado por MI Bluetooth no es otro camino (`net_link.canReach`, `gw_link.servingBt`, `gwblip.js` B5);
  (b) llamada fuera de la app: aviso CallStyle «en curso» con nombre, cronómetro y Colgar (`BleService.callNotification`, `CallHangupReceiver`,
      `PluginCalls` who/since/video); si Android lo rechaza, se repite con el aviso normal SIN perder el micrófono (`builtCall`/`callStyleOff`);
  (c) modo concierto: barra ámbar arriba (`concierto_ui.renderCcTop`) y grupo ámbar en la lista (`markCcRow`), apiladas con la barra de
      llamada en cualquier orden (`llamadamini.js` caso cc, `concierto.js` barra_arriba/fila_ambar);
  (d) aviso de mensajes con los últimos 10 del chat (MessagingStyle; `UnreadBook.recent`, `UnreadBookTest`);
  (e) P3 de `COORDINACION_CAMINOS.md`: él lleno + internet → no se le pide BT; batería baja + internet → sin Wi-Fi Direct (`reglaP3`, `calidad.js` Q15).
  NOVEDADES (bloque APK) ya escritas para (a)–(d); la 3213 pasó al historial.
  **Revisión previa** `prepush.js --base 30e15421` (log `/tmp/claude-0/sp/prepush5.log`, con la build ANTES de (c)-apilado, (d) y (e)):
  rojas `lpvida` S8 (pasa 2/2 a mano: carga), `llamadamini` (prueba nueva contra build vieja; con la nueva VERDE), `estadovideo` (Chromium del
  contenedor, ajena). Kotlin: `compileKotlin` y `gradle test` VERDES (Maven da 429: reintentar en bucle). Antes de subir: otra revisión
  `--base 30e15421` con todo y, en verde, a NEXOCHAT cuando haya suficiente junto (decisión del dueño de arriba).
  **Siguiente (Bluetooth):** vaivén del diag. S24 14:36 (enlace BT a medias con el S23 3210: escrituras soltadas → net 20 s → vuelve a ble sin
  comprobar; recibir algo por el enlace borra la marca de «muerto» aunque lo que falla es MI escritura: `ble_receive._prePayload` →
  `_clearBleDead`). Idea: con 2.ª soltada en < 3 min, el recibir ya no borra la marca y la espera crece (20→60→180 s); un enlace nuevo sí borra.
  Luego: gemelo Kotlin de P3, P4 (banderas en el anuncio). Diagnósticos 13:15 y 14:36 ya apuntados en el privado.
  Contexto de esta sesión ~62 % (ventana 400 000): cerrar y abrir sesión nueva.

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
