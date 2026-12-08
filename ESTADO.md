# 📌 ESTADO ACTUAL DE NEXO — LEER ESTO PRIMERO

> **Estado del documento (04-12):** VIGENTE · tipo: estado (bloque TRASPASO = lo inmediato) · índice: `docs/INDICE.md`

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

## Dónde estamos (actualizado: 2026-12-07, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior, con el detalle de cada arreglo: `…_hasta_2026-12-07.md`, `docs/historial/ESTADO_traspaso_hasta_2026-12-06.md` y `…_hasta_2026-12-04.md` (grep, no leer entero).
- **08-12 tarde México — «NEXO nightly 3248 security test» (session_011rdCWXnEir75DPLhAvwuLz): 2.ª prueba destructiva (informe 3248).**
  Dueño 08-12: «sí 1 a 3; sí a A, B y C» (D NO: no bloquear el primer mensaje a contactos viejos sin verificar). En la rama
  `ccr-119e2f4c-yactwx`: **5c97162f** B (una copia v1 de Google sin candado ya no abre la cuenta; sin «wl»; L nueva solo con
  candado; corte del PIN viejo sin fecha: todo PIN no OPRF fuera) · **96e87c82** V1 (puente que da custodia y tira el mensaje:
  `_bridgeWatch` en `ble_jump_send.js`, a los 90 s sin ✓✓ castiga la ruta y reenvía por otro camino; espera creciente hasta 30 min;
  `puentenegro.js` N1–N3) · **f1d82b37** A (ya no se CIFRA con E1 desde 08-12; recibir sigue hasta 15-01-2027: `e1SendRetired`;
  protoretiro P4) · 4.º paquete: C1 (tarjeta «⚠️ Sin firma» en Solicitudes, `req_nosig` 18 idiomas, invitacion I11), presT
  guardado (no se repite un «en línea» viejo; presenciae2e E6), `rndId` sin sesgo (sincifrar C3), la malla ignora enlaces que no
  probaron identidad (`_linkIdFail`; puenteveneno 6). Cada uno con «roja antes».
  **SIGUIENTE (EMPEZAR AQUÍ, mismo contenedor):** el 4.º paquete NO está en commit: `git stash list` → «paquete4 seguridad (zona
  aebc2f3e34)» (copia: `/tmp/claude-0/s/951653882641/scratchpad/paquete4.patch`, S = scratchpad de esta sesión). El candado lo tenía «arreglo puente CI 3250» (gw_link.js,
  sesión «Revisión salida APK»); al soltarlo: `candado.js tomar`, `git stash pop`, commit (la zona ya selló ese árbol) y push.
  **Luego C2 — DECIDIDO por el dueño 08-12 (memoria `enlace-invitacion-es-solicitud`):** «pulsar el enlace de invitación MANDA UNA
  SOLICITUD; no es pase directo; que quede claro; sin huecos». Código hecho y probado en `/tmp/claude-0/s/951653882641/scratchpad/z4/ble_links.js` + `/tmp/claude-0/s/951653882641/scratchpad/z4/invitacion.js`
  (sin invAuto; la bandeja guarda sl/ic; al aceptar a mano se devuelve `ic` y `sealTo`). Falta: (1) 3 textos APROBADOS 08-12, 18
  idiomas: `invite_sub` «Manda un enlace: quien lo toque te manda una solicitud y tú decides si la aceptas. Vale 7 días y para una
  persona.»; `invite_text` «…Toca aquí para mandarme tu solicitud: {link}»; `req_from_invite` «te mandó su solicitud con tu enlace».
  (2) Quitar el aviso «se agregó con tu enlace · Deshacer» (`nexo:invite:joined`). (3) La pantalla «Ana te está esperando» →
  [Hablar con Ana] (`nx-espera`) ya no puede dar «conectados»: tras el toque, decir con un texto EXISTENTE que la solicitud se mandó
  (si hace falta texto nuevo, pedirlo al dueño). (4) primeros.js P3/P4 a lo nuevo (contraprueba: lo viejo agrega solo). (5) Revisar
  que NINGÚN otro camino (código, cerca, internet, grupos) agregue sin aceptar. (6) DOC2 #3 corregido. Zona → commit → juntar
  NEXOCHAT → NOVEDADES (`/tmp/claude-0/s/951653882641/scratchpad/novedades_bloque.txt` + una línea de C2; el bloque actual pasa al historial como APK 3248) →
  prepush completo → `subir.js` → send_later + `ci_aviso.js`.
  **Descartado (con causa):** firmar rt/rp (un nodo real igual miente; V1 cubre el agujero negro); failed→sent en
  `_canUpgradeStatus` (sin carrera vista); forget() al borrar cuenta simple (no hay ese camino nativo; mover cuenta ya llama
  NetBgHome.forget); quitar PBKDF2 (lo usa la vía OPRF de guardianes: regla de dos vías). V3/V4 ya los cubre LinkFsm (lp firmado).
  **CI 3250 rojo** (caminos.js, texto por puente 20,2 s > 20): bimodal también en 3248; causa: en el corte A no tiene BT con B y
  el puente espera a que JUMP se rinda. Lo arregla «Revisión salida APK» (gw_link.js tick) con el candado; luego juntar NEXOCHAT,
  revisión completa y subir lo de seguridad 
- **08-12 11:10 México — «Revisión de sesiones y documento» (session_011rdCWXCr2gTJ4XMaGLa3yb). EMPEZAR AQUÍ.** Todo junto en
  NEXOCHAT: APK **3248** (arreglos 3247, CI verde 07:28) y **b4d091e** = bloqueos B1–B8 (`docs/REVISION.md`, `zona.js`, `subir.js`,
  `candado.js`, `sello_ci.js`) + segunda APK bd30 (a0 + topes (e) + G7) + 4 pruebas inestables arregladas (eran de la PRUEBA, fallaban
  también con NEXOCHAT): FENIX3, RELEVO R4, ENVIO P2, RECONECTA S6 (detalle en el commit 5f3f983). Revisión completa VERDE (315).
  CI #3249 NO generó APK: se paró en «sello» porque `subir.js` escribía la marca con «\n» literal (un solo -m) y `sello_ci.js` no
  hallaba `Sello-revision:` al inicio de línea. Arreglo **33cf97f** (dos -m; autorizado por el dueño, B5), revisión completa VERDE 12:16,
  subido 13:49 como 41d22f1 → CI **#3250** en curso (lo vigila «Revisión salida APK», session_011rdCWTyHrt99mUdvMsYXMJ). Ramas `ccr-7f02a30e-ikw6ns`, `ccr-bd30bd13-wn0s00`, `ccr-c09e7b4b-326us2`: ya dentro.
  **Siguiente tema (dueño: «ya no quiero ver rojas»):** ~150 pruebas «cierran» el chat con `CustomEvent('nexo:ble:closeChat')`, que es
  el AVISO de cierre, no la orden (`grep -l "CustomEvent('nexo:ble:closeChat'" tests/sim/*.js`): el chat sigue abierto y lo siguiente
  puede ir al chat equivocado (así fallaba FENIX3). Cambiarlo por la flecha `chat-back-btn` como en `fenix3.js`, en un paquete, y
  luego correr con carga las sospechosas (ridsecreto, sincro, btcerca, copiacandado, copiacuenta, fenixpin, esperas, anondup,
  resumeciego, solicitudcerca, gruposadmin, big.js) para hallar la causa de cada roja al azar. Ganchos: activarlos en el checkout
  principal (ya están en NEXOCHAT). Lección (memoria): lo listo para usuarios sale PRIMERO; ordenar y herramientas, después.
- **08-12 madrugada México — sesión de la página web (cerrada):** gh-pages al día con `web/`: palabras de color en color liso (el modo
  oscuro forzado del navegador las oscurecía), pulpo de fondo en vector (`pulpo.svg`) más claro, Wi-Fi Aware en la tarjeta de Wi-Fi, sin
  «Todos para uno», dos tentáculos (`tentaculo_*.svg`). Pendiente nuevo en AREAS §5 (círculo girando en lugar de «Conectando…»).
  Resumen diario 07-12 (3247) apuntado: sin fallo. Estadística de diagnósticos hecha (solo al dueño, NO publicar: datos privados).
  **Bluetooth «empeoró» (explicado al dueño 08-12, sesión «Bluetooth mensaje velocidad», cerrada): NO empeoró, era mezcla de
  teléfonos.** Mismo teléfono (nx1n36c283) conexión lista BT: 1,2 s (03-12) · 1,2 · 0,8 · 1,2 · 1,1 s (07-12) = estable; el 0,82 del
  03-12 lo bajaban teléfonos de probadores (0,4–0,5 s) que ya no mandan resumen. La baja de <1 s (74,6→56,7 %) es de INTERNET y de la
  misma mezcla (ese teléfono: 71 %→60 % por internet). Real y apuntado: la ENTREGA por BT de ese teléfono nunca baja de 1 s (7 msj
  5,1 s el 03-12; 2 msj 4,3 s el 07-12; otro teléfono 0,4 s): pocos datos, revisar cuando haya más envíos por BT.
  **08-12 México — ARREGLOS DE LA PRUEBA DESTRUCTIVA 3247: YA EN NEXOCHAT (APK 3248).** Gancho traído (merge de `ccr-79da8006-mm5wq0`). Zonas 1–6 con «roja antes» (detalle por zona en los commits y
  en `robustez.json` área auditoria): historial estricto (opaco, nunca pisa); fallido no pasa a ✓; pintado que falla se reintenta;
  A (cifrado de no contacto → solicitudes), firmas atadas al NEXO ID (`nexoIdMatchesPk`), nonces kx persistentes, B PARCIAL (solicitud
  y Fénix sellados a quien van; una `req` por NEXO ID pelado no se puede sellar sin directorio ID→clave); C (sin cifrado no sale:
  `NO_CRYPTO` → pendiente); `rndId`; D (desde 08-12 PIN corto/PBKDF2 solo vía OPRF; sin regla v1; sin K_bt no abre); E (sin PIN ni
  guardianes nada va a Google y se borra la copia abierta); nativo: `RxScan` incremental + candado por MAC, `WifiShared` (un WifiLock
  con dueños), `addKeys.clear()`; voiceRate. Pruebas: chatilegible C7–C9, chatpinta C2–C3, fallidoenviado, identidad3247,
  sincifrar, buscarcontactos S, Kotlin RxScanTest/WifiOwnersTest. **Falta para la APK (siguiente sesión, seguir aquí):** poner
  los 3 textos APROBADOS por el dueño 08-12 (5 idiomas, sin voseo) → NOVEDADES → prepush completo → juntar la rama en NEXOCHAT →
  `subir.js` → aviso programado para el CI. (1) Ajustes → Copia, solo sin PIN ni guardianes (sustituye a `ci_aj_google_abierta`,
  que ya no sale): «Para guardar tu cuenta en Google, primero protégela: pon un PIN de Fénix o elige contactos que la cuiden. Así
  nadie más puede abrirla.» (2) D, PIN de Fénix de antes del corte (PBKDF2 o < 8 cifras): «Tu PIN de Fénix es de la versión
  anterior y ya no basta por sí solo: cámbialo por uno de 8 cifras o más.» (3) Banner en el chat si la clave del contacto llegó sin
  firma (pkNoSig): «⚠️ No se pudo comprobar la llave de este contacto. Verifícala en persona (Info → Verificar) antes de contarle
  algo delicado.» Quedan fuera (dicho al dueño): F (veto 7 días, con el paso 6 de Fénix), salto a mensaje viejo en
  tandas (probado: rompía la búsqueda de chat2000ui; se dejó como estaba), scroll de Contactos (no se reproduce: prueba S verde antes y
  después), respaldo de la DEK de `AtRestKey` (sin revisar). Después: frente 2 (BLE/malla/relés/grupos) en revisión estática nuestra.
  Sigue en la cola tras esto: (a0) de abajo, Fénix (5) retrato/firma vivos y (6) encenderlo (4 textos ya aprobados).
  Apuntado: al agregarse sale un instante «Enlace … no probó ser de ese contacto» (se recupera en ~1 s; ya pasaba); falta la 2.ª ronda
  de ataques en teléfonos reales (`nexo-private/seguridad/PLAN_ATAQUE_07-12.md`).
  Diag. 07-12 17:59 (cambio_camino, build 3239) apuntado en el privado: sin fallo nuevo (cubierto por e581641 y ff3c8a0).
  En la misma APK va lo de la 3246 (9dd89a3, sesión «APK security testing»): `ble_sync` (`sess.done`, `_syncLater`, syncocupado.mjs),
  los 4 de `CAMINOS.md` §6 (lanespera/btotroenlace/lanmalo/auditcaminos A4), SEG-3 «seen de rq» y SEG-3 nativo (`RelayPolicy.escuchaEn`).
  **Cola (orden del dueño, sin ayudantes):** (a0) diag. 3239 16:49 (privado): tras perder TODOS los relés ~50 s, al volver se dio por
  caída a una contacta por un silencio que fue NUESTRO y se reiniciaron 3 envíos troceados: en `net_link.js` «En línea / desconectado»
  margen tras volver los relés (como `_backAt`/BACK_GRACE_MS; `reconnecting()` solo cubre el rato sin relés); prueba roja antes. (b) F1–F4 de la auditoría de caminos (`docs/CAMINOS.md` §6); (c) gemelo Kotlin M11b;
  (d) Aware para textos/llamadas; (e) seguridad: etiquetas de GRUPO en NetBg aún sin repartir, «búferes por msgId» (precisar qué
  es: grep en el privado `seguridad/`); §12 errores tipados LAN/WD/Jump (necesita tocar `elegir`); EDC cambio 6 al final (campo).
  Fénix: solo la sesión «Fenix project completion» (`src/fenix/*`, su Kotlin del Keystore, `tests/sim/fenix*`).
- **07-12 ~16:30 México — FÉNIX ENTORNO FASE 2, PUNTOS 1–4 HECHOS (sesión «Fenix project completion», OCULTO: `feEnabled()` sigue
  apagado).** (1) llave del veto en el Keystore (`FenixVeto.kt`, Android 11+, firma por uso tras huella/cara/PIN del sistema), anunciada
  `fw` y fijada por el contacto (otra solo tras 48 h); con ella fijada, veto/«sí» sin su firma → `no_hw`; (2) el guardián, al dar fe,
  pregunta al teléfono de siempre por Bluetooth e internet (`fc`); «¿Eres tú?» Aceptar → «sí» (`fy`, los contactos aceptan con 1
  atestación, rango 1), Cancelar → veto; (3) la pregunta solo aparece con atestación válida de un guardián propio; (4) en conflicto
  llave vieja/nueva no salen adjuntos/cobros/archivos grandes (`send.js`). Prueba `fenixentorno` E15–E19 (rojas antes). Detalle:
  privado `seguridad/FENIX_ENTORNO.md` §11. **Falta:** (5) retrato + firma vivos (enseñar pantallas al dueño ANTES), fotos/archivos
  en el respaldo (por Wi-Fi), (6) encenderlo (revisar con el dueño los 4 textos nuevos `fe_claim_me`, `fe_yes_auth`, `fe_yes_nolock`,
  `fe_hold_send`) y medir el diálogo del sistema en teléfonos. Kotlin de tipos: si Maven Central da 429, `gradle -I` con el espejo
  `maven-central.storage-download.googleapis.com/maven2/` (funcionó).
- **07-12 ~15:10 México — FÉNIX: orden del dueño «terminar Fénix» (sesión «NEXO strategy review 2027», sin código).** Lo que
  falta según los documentos: **Fénix Entorno fase 2** (`nexo-private/seguridad/FENIX_ENTORNO.md` §8–§10; hoy OCULTO, `feEnabled()`
  apagado): (1) llave del veto en el Keystore con autenticación obligatoria (Kotlin; cierra el límite 2 de §9–§10); (2) pregunta
  activa al teléfono viejo al pedir la recuperación (sí/no con desbloqueo, por Bluetooth e internet); (3) un «reclamo» al teléfono
  viejo exige ≥ 1 atestación válida de un guardián propio; (4) frenar envíos sensibles en conflicto llave vieja/nueva; (5) retrato vivo
  + firma viva (aprobados 16-11, §7) como evidencia `ev` rango 2 — diseño visible: enseñar pantallas al dueño antes; (6) encenderlo.
  Además (`docs/FENIX.md` fase 2): **fotos/vídeos/archivos** en el respaldo (hoy solo cuenta + textos), por Wi-Fi. Empezar por 1–4
  (sin pantallas nuevas), cada uno con su prueba roja antes en `tests/sim/fenixentorno.js`. La APK la lleva «Revisión de sesiones
  anteriores» (prepush en verde a las ~14:35, sube al terminar): no duplicarla. Texto público acordado: «tu copia de seguridad no
  está en ningún servidor ni depende de ninguna empresa» (solo «tu cuenta» mientras no se respalden fotos).
- **07-12 ~14:20 México — sesión de diagnósticos 3239 CERRADA (orden del dueño: sigue solo «Revisión de sesiones anteriores»).** En
  NEXOCHAT [skip ci], entran en la próxima APK: ff3c8a0 (diag. Motorola 13:03: `net→ninguno` por el aviso «me voy» del contacto y su
  vuelta no mandan `cambio_camino`; caminotarde C3) y b66ce0a/7e1cfae (lpvida S8 → S8V A menor ≤ 30 s y S8R A mayor ≤ 5 s, siempre
  los dos en el CI). Antes: copiacandado H1, copiacuenta G1/G2, lpvida S8 (9fd8682, b473638). Nada pendiente de esta sesión.
- **Rojas conocidas solo por carga (pasan solas):** `esperas.js`, «todo NEXO cercano sale al instante en Agregar», `gruposbuzon` COLA 4b.
- **PRUEBAS DEL DUEÑO con la APK de la integración:** agregar de cerca con el Vivo; la misma foto y un GIF lejos (internet) y cerca
  (solo Bluetooth); grupo grande con relés; chat con más de 2000 mensajes; archivo largo y ver «se paró en X % por …» en el diagnóstico.
- **PENDIENTE, en orden:** (1) ~~apuntar el diag. 3232 en el privado~~ HECHO; (2) ~~nativo: 2 copias/prioridades~~ HECHO 06-12 noche (sin APK; `NetBgRelesTest`); falta etiqueta de grupo en
  el nativo (no conoce las llaves de remitente) y ✓✓ de grupo juntas (sin diseño); (3) ~~M1b~~ HECHO 06-12 noche (el archivo SIGUE desde lo
  confirmado al cambiar de camino: `_restartStream` con ro/ra, md bit 3, z:1 = «empieza de cero»; `sigueotrocamino.js` normal/--viejo/--perdido); `elegir()` aún con ~11 sitios fuera (CALIDAD §11 C1); re-medir WD
  M1b/M9b; (4) **idiomas nuevos, todos de una vez** (alemán, indonesio, hindi, ucraniano, ruso, turco, vietnamita, tailandés, filipino,
  árabe RTL, japonés, coreano, chino): antes cargar cada idioma aparte (hoy van todos en el paquete inicial), en agentes por idioma, con
  el dueño dormido; (5) **prueba cerrada (AAB)**: parte del dueño en Play Console; probadores en el privado `negocio/PROBADORES.md`
  (6 correos de 12; uno es Hotmail y sin nombre); (6) lo chico no de caminos: aviso con texto con la app cerrada (`BgInbox.kt`),
  sincronía S2/S3, notas de vídeo; (7) recortar `CONTRATO_CAMINOS`/`PLAN_BLUETOOTH` y archivos > 1000 líneas.
- **Del dueño:** respuestas a la propuesta de cobro §4 (privado `negocio/COBRO_Y_EMPRESAS_2026-12-05.md`); recuerda los correos.
- **Después:** Wi-Fi Direct mediano → internet mediano → Wi-Fi Aware → llamada que cambia de camino. Temporizadores → con rendimiento.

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
