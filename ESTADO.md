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

## Dónde estamos (actualizado: 2026-12-06, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-06.md` y `…_hasta_2026-12-04.md` (grep, no leer entero).
- **07-12 ~16:00 México — diag. automático S24 3239 14:58 (Vivo «ble→ninguno»): sin fallo de caminos.** El corte BT era de con la app
  detrás (Vivo con la app dormida) y entró al volver. Arreglo [skip ci] (próxima APK): `calidad_live` no lo cuenta si el corte real
  (evAt) es de antes de volver; el registro dice «cortado hace N s» (caminotarde C4). Apuntado en el privado. Nada pendiente.
- **07-12 ~15:25 México — RAMA `ccr-aa010a79-2lsrva` (Jump directo btcerca K4 + SEG-3 reparto) + NEXOCHAT SUBIDA (add891e, sesión «APK
  security testing»).** Las 3 rojas de su revisión (gruposobre, big 24 MB, reconecta S6) pasan solas en la rama y en la base a306796
  (eran carga); btcerca y radiollamada (rojas del CI 3243) verdes. CI en curso con aviso programado. Siguiente: la cola de «Después»
  de la entrada de abajo, en orden (a)→(e).
- **07-12 ~15:25 México — APK DEL REPARTO + JUMP: LISTA EN LA RAMA `ccr-aa010a79-2lsrva` (en GitHub), AÚN NO EN NEXOCHAT.** Parada
  por el dueño para sesión nueva. 3 commits encima de a306796: **0ce2ff7 + 5bf9b35** (Jump: lo que iba por un puente se reenvía directo
  cuando el puente confirma o falla, sin sondeo; `jumpdirecto.js`, btcerca K4) y **3443c6b** (SEG-3, los 4 huecos de «APK release
  delay»: quien lee deja de anunciar relés caídos > 30 s y lo re-anuncia a todos con freno; quien escribe republica en la lista nueva;
  el «a todos a los 8 s» quitado, REPARTO solo como último recurso —1 vez, ≥ 3 min guardado, contacto oyéndose— y guardado en el
  calendario `a[7]`; gemelo Kotlin `RelayPolicy.LeeVigia` + `NetOutbox.leeNueva`. Pruebas: `repartoultimo.js` (nueva), `datosmoviles`
  F6, `RepartoLeeTest.kt`; rojas en a306796, verdes ahora; Kotlin 20/20 con `gradle --max-workers=1`: Maven da 429 con varios hilos).
  **Revisión previa `prepush.js --base a306796` PARADA en 254 ✓ / 3 ✗:** `gruposobre.js` (ya falló antes solo por carga; sola 3/3),
  archivos grandes por Wi-Fi 24 MB (corte y reintento), `reconecta.js` S6. **SIGUIENTE:** (1) correr esas 3 solas y con `taskset -c 0`,
  en la rama y en la base (a306796): si fallan igual en la base, no son de este cambio; si no, arreglarlas. (2) `git merge origin/NEXOCHAT`
  (trae ff3c8a0, b66ce0a/7e1cfae, da3976e, 2828eb5: solo tests y docs [skip ci]; posible choque en `tests/sim/ci.js`) y subir a
  NEXOCHAT. (3) Vigilar ese CI con un aviso programado (sin sondear); si sale rojo, arreglarlo. (4) Al salir la APK: avisar al dueño y
  pasarle el zip del artefacto (lo pidió). NOVEDADES sin cambios (bloque ya a 463 de 500).
  **Después (orden del dueño vía «APK release delay», UNA sola sesión, sin ayudantes):** (a) los 4 apuntados de `docs/CAMINOS.md` §6
  (`lan.canReach` con todo MALO; `chat_stream._sendFailed` y el orden de archivos; archivo grande que espera el Wi-Fi cada 15 s en vez
  de al quedar listo; `_markBleDead` que no pasa a otro enlace BT listo); (b) F1–F4 de la auditoría de caminos; (c) gemelo Kotlin M11b;
  (d) Aware para textos/llamadas; (e) seguridad pendiente (NetBg con todas las etiquetas, búferes por msgId, `seen` de `rq`); EDC
  cambio 6 al final (necesita campo). Antes de subir: prepush solo `--base` de lo cambiado y reproducir con carga (`taskset`).
  Hecho aquí también: correos de 2 probadores en el privado (b1c4b3d). Fénix lo lleva otra sesión (solo `src/fenix/*`).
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
- **07-12 ~10:20 México — diagnósticos 3239 del S24 (Vivo) revisados:** sin fallo de caminos. Arreglo 1a5516e [skip ci] (va en la
  próxima APK): `cambio_camino` no se manda si el aviso llega >60 s tarde (app detrás) ni si el contacto se actualizó en ese rato (`caminotarde`).
- **07-12 ~09:30 México — SEGURIDAD EN NEXOCHAT (b91e3ee), APK AÚN SIN SALIR: CI EN ROJO solo en el CI.** Subido por orden del dueño
  en paralelo a la revisión previa. CI 47845523979: ✗✗ `lpvida.js S8` (a_corte_s null: A no corta por prueba de vida; antes del paquete
  pasaba), `datosmoviles.js` (F6), `copiacandado.js` (H1_agrega_B), `copiacuenta.js` (G1/G2 agrega_B). **Aquí las 4 pasan** (S8 6/6, también
  4 en paralelo): sospecha de carga/tiempos en el CI que el paquete empeora (kx firmado = más async al agregar; resuscripción por relé,
  `net_relays._subDelta`). Los artefactos del CI no se bajan desde aquí (proxy). SIGUIENTE: reproducir con CPU limitada (`taskset -c 0`
  / varias a la vez) y mirar el agregado de B en esas pruebas. Ya arreglado en esta tanda: tamaño (`ble_relay_rutas.js`,
  `NetBgGrp.signed`), resuscribir solo lo que cambia (`releprop` M4, `resyncrepetido`), RID v2 con sal fija + llave del contacto y mi g
  en la copia (`fenix3` F4, `fenixpin` R3). Aviso visto sin investigar: `[NET] Aviso de presencia … sin su firma` justo tras recuperar.
- **07-12 México — PAQUETE SEGURIDAD (sesión «Plan de ataque NEXO», rama `ccr-fbbd4a5a-np4q8e`).** Plan de ataque (Bridgefy/ToB/bitchat)
  contrastado con el código y TODO aceptado por el dueño: privado `seguridad/PLAN_ATAQUE_07-12.md`. Hecho, cada uno con prueba roja
  antes: bomba de rangos y `ba`/`n` ligados al enlace (`rangobomba`); caché del puente con huella + ack de paso solo por su enlace
  (`puenteveneno`, nativo `OutboxBle`); sello/firma nativos fallan cerrado; cifrado en reposo sin caída a claro + mapa cifrado + borrar
  `nexo_at_rest` con la cuenta; CI falla sin llave; rotación de firma v3 PREPARADA y apagada (`tools/rotar_llave_apk.sh`, la activa el
  dueño); kx firmado (`kxfirma`); NEXO ID nuevo derivado de la pk (`nexoidclave`); invitación con huella + secreto 128 bits + «¿Lo
  conoces? Deshacer» (punto 6 del privado; `invitacion`) — **republicar `web/i.html`**; Fénix 1 guardián por OPRF en su Keystore
  (`fenixoprf`), candado de Google (`copiacandado`), `fd` a todos al rotar; toque FCM con boletos por contacto (`fcmwake`; **desplegar el
  worker con el Durable Object `WakeGuard`**; `ONLY_TICKETS` cuando no queden APK viejas); presencia firmada; reparto de etiquetas entre
  relés (`reparto`); retiro del protocolo 1 el 15-01-2027 (`protoretiro`); aviso de grupo nativo solo con firma; RID v2 solo para
  contactos + anuncio rehecho al cambiar (`ridsecreto`), marca LAN 15 min (`lanmarca`), Jump sin hora en ids y metadatos sellados,
  rutas falsas castigadas (`rutafalsa`). **Quedan (DoS, sin pérdida):** búferes/tuberías por msgId, `seen` de `rq`; NetBg aún suscribe
  todas las etiquetas; Fénix: un guardián con root solo se frena (días TEE / meses StrongBox). **Falta la 2.ª ronda en teléfonos reales.**
- **07-12 ~05:40 México — APK 3239 (A + C) VERDE en el CI** (batería entera; la 3238 se canceló al subir C). Revisión previa local
  179 ✓ / 0 ✗ al pararla (el CI ya la cubría). Sesión al tope de contexto: la siguiente arranca de aquí.
- **07-12 ~04:45 México — PAQUETE C SUBIDO a NEXOCHAT (sesión «Ponte al día»).** Encima de A (APK 3238 = A + arreglo del CI 3237:
  calidad.js —el arranque arrastraba la pantalla, aviso a `toast.js`— y esperas.js —medía con reloj fijo—). C lleva: auditoría de
  caminos A1–A3 + F5 (`wd.eligible` y `big_file.route` ya en `elegir()`; prueba `auditcaminos.js`); multitud EDC cambios 3 y 9
  (`pendidx.js`, `multitudjs.js`); E4 llamada que cambia de camino (`llamadacamino.js`); caminos nuevos Wi-Fi Aware, punto de acceso
  local y Bluetooth clásico para archivos medianos (`caminosnuevos.js`, Kotlin `PluginAware/Hotspot/Rfcomm.kt`, permiso normal
  `CHANGE_NETWORK_STATE`). **Revisión previa a prueba de reinicios** (registro en `tests/sim/builds/`, gancho SessionStart
  `reanudar.js`; probado cortándola: retomó sin repetir). **Seguridad la hace la sesión «Plan de ataque NEXO»** (aprobado por el dueño):
  no duplicarla. **Pendiente del dueño:** aviso de Android al unirse al punto de acceso (diseño visible; hoy activo, si no se acepta
  sigue por Bluetooth y no se repite en 30 min); enlace de invitación; paso GitHub→tienda; ✓✓ de grupo. **Queda:** EDC cambios 6
  (Kotlin, campo) y 7 (lista por partes); apuntados de CAMINOS §6; F1–F4; gemelo Kotlin M11b; Aware para textos/llamadas.
- **07-12 México — PAQUETE A SUBIDO a NEXOCHAT (sesión «Ponte al día», rama `ccr-89306846-8b288q`).** Orden del dueño: A → APK
  (revisión `prepush.js` corriendo A LA PAR de la APK; si algo sale rojo, se arregla y se sube otra) → C → APK → auditoría.
  Lleva: integración de `ccr-02e4cf5d-cfdsea` (S2/S3, puntito, estado de envío SIN pulpo: módulo `envio_estado.js`); pérdida de datos
  A1/A2 + mismo patrón (identidad, ratchet, chats, NEXO ID, grupos, ajustes, secuencia, transferencias, no leídos, nombre); A3 + Fénix
  aprobado (PIN 8 cifras con 1 contacto, Argon2id `hash-wasm` y CSP `wasm-unsafe-eval`, esperas crecientes, migración PBKDF2); A4
  (custodia de Jump solo tras guardar) y B5 (`lastSeen` de grupo solo con sobre abierto); MANDO ÚNICO C1 (WD y puente en `elegir()`,
  🔴3 internet prestado al final, gemelo `EstRegla.kt`); buzón: relés del puntero abiertos a la vez (2,7 KB/s); textos honestos (§1.9 b).
  **Pendiente del dueño:** enlace de invitación (punto 6 del privado), paso GitHub→tienda, ✓✓ de grupo. **Queda en C1:** `wd.eligible`
  y `big_file.route` fuera de `elegir()`; E4 (llamada). **Riesgo anotado:** aviso falso de grupo con la app cerrada (el nativo no
  tiene la llave): a la auditoría. **Siguiente: C** (auditoría de caminos F0–F5, multitud EDC, caminos nuevos) y luego seguridad.
  **03:35 México:** la 1.ª revisión previa NO falló por una prueba: la cortó un reinicio del contenedor (72 ✓, ninguna ✗); se corre de
  nuevo (`scratchpad/prepush2.log`). CI 3237 (706dec7) en curso. **C en marcha con 3 ayudantes en ramas locales de ESTE contenedor**
  (`worktree-agent-a8a9e31011e8896e3` caminos F0–F5 + `wd.eligible`/`big_file.route` a `elegir()`; `…a20f98ff696021ca5` multitud EDC
  + E4; `…abf703955106fba81` Wi-Fi Aware/LocalOnlyHotspot/BT clásico): si esta sesión se cierra antes de integrarlos, se pierden.
- **07-12 ~01:30 México — CIERRE de la sesión «Nueva sesión» (rama `ccr-02e4cf5d-cfdsea`, en GitHub, NO en NEXOCHAT).** Encima del
  paso (1): **estado de envío decidido por el dueño** (b95237e): palomitas ✓/✓✓, círculo girando mientras se manda, ✕ si no se pudo (el
  pulpito se descartó; reintento automático y «Intentar ya» al tocar siguen). **Prepush entero AÚN NO corrido sobre b95237e** (se paró
  dos veces por cambios): correrlo primero (`node tests/sim/prepush.js`, ~3 h, 1 sola cosa a la vez para no frenarlo).
  **Análisis externo verificado** → privado `seguridad/VERIFICACION_ANALISIS_07-12.md` (detalle, archivos y líneas). SIGUIENTE, en orden,
  cada uno con prueba roja antes/verde después: (A1) identidad E2E y ratchet no se rehacen si falla la LECTURA; (A2) chat ilegible no se
  pinta vacío ni se escribe sobre `[]` (puede borrar el historial); (A3) estado de Fénix corrupto no empieza de cero; (A4) Jump: custodia
  solo tras guardar y registro en disco; (B5) `lastSeen` de grupo solo tras abrir el sobre. Luego **Fénix (APROBADO por el dueño 07-12):**
  PIN + tiempos crecientes por fallo (15 min, 30, 1 h, 2 h…) + KDF pesado (Argon2id) + 8 cifras mínimo con 1 contacto (migración de
  copias viejas). **Pendiente del dueño:** enlace de invitación (punto 6 del informe; recomendación dada). Después: (2) MANDO ÚNICO de
  caminos con esfuerzo xhigh.
- **07-12 00:45 México (madrugada, tras el plan de la noche) — paso (1) del plan HECHO en la rama `ccr-02e4cf5d-cfdsea` (en GitHub; NO en NEXOCHAT hasta el visto bueno
  del dueño a la 3236).** Fusionada `ccr-96c66c36-hvn3to` sobre NEXOCHAT + los 3 parches de agentes (S2/S3, puntito en Ajustes,
  pulpito); `wip_agentes/` borrado. Arreglos encima (7fc03aa): SEGURIDAD de S3 (cada pareja se pasa solo lo que escribió cada uno;
  antes un miembro podía meter mensajes con el nombre de otro o con el MÍO), historial para los nuevos solo si lo pedí y nunca
  «míos», sin punteros locales en adjuntos recibidos, historial con partes desordenadas; S2 no reenvía lo que ya va por el buzón
  (blobdup estaba roja por S2). Rojas antes/verdes después: sincro2 (5), blobdup. Prepush entero relanzado sobre 7fc03aa+docs:
  ver su resultado antes de subir. **Pulpito: capturas en `capturas_pulpito/` (fuera de git) — a tamaño real casi no se ve
  (azul sobre la burbuja azul); propuesta B (blanco como ✓✓, fallido rojo con ✕ blancos) en `comparacion.png`: DECIDE EL DUEÑO.**
  Siguiente: (2) MANDO ÚNICO de caminos (con esfuerzo xhigh, dicho al dueño). Entradas viejas: `docs/historial/ESTADO_traspaso_hasta_2026-12-07.md`.
- **07-12 ~22:45 México — PLAN APROBADO por el dueño (sesión «Sesiones abiertas pendientes»; todas las demás sesiones ARCHIVADAS).**
  Meta: UNA APK con todos los pendientes grandes y luego auditoría extrema. Orden: (1) integrar la rama `ccr-96c66c36-hvn3to`
  (1b9a781, 87ee2aa, adc9f0c, 55fe12c) + los 3 parches de `wip_agentes/` (pulpito A MEDIAS, puntito en Ajustes A MEDIAS, sincronía
  S2/S3 sin contraprueba; ver su LEEME.md; borrar `wip_agentes/` antes de NEXOCHAT) + fusionar NEXOCHAT; prepush entero. El dueño AÚN
  NO prueba la 3236: no subir a NEXOCHAT hasta su visto bueno (dejar en la rama y en GitHub). Pulpito: capturas al dueño antes.
  (2) MANDO ÚNICO de caminos: hoy ~11 sitios en 9 archivos deciden fuera de `elegir()` (CALIDAD_CAMINOS §11 C1: calls.js, calidad.js,
  `reglaP3` wifi_direct/ble_link_view, `planFor`, `fasterThanWd`, `filesOk` ×5, velocidad de `upgradeLinks`); meter WD y puente como
  caminos de `elegir()`; gemelo Kotlin; preferir Jump BT→puente antes del internet prestado (🔴 3). Guardar en GitHub a cada paso.
  (3) Con el límite semanal renovado (sáb 12-12 ~22:00 México): auditoría de caminos (🔴 1b) y de seguridad extrema (🔴 9) sobre la
  APK completa. Decisiones del dueño 07-12: ✓✓ de grupo con app cerrada NO; aviso de grupo con app cerrada sin texto (el nativo no
  tiene la llave del grupo; las llaves no salen de la parte protegida). Regla nueva ESTANDAR §4.14 (recorrido + preguntas explicadas).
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
