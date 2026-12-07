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
- **08-12 ~00:40 México — el dueño APROBÓ el indicador de envío** (sustituye al pulpito: círculo de carga blanco girando mientras se
  intenta y ✕ blanca si no se pudo, del alto de la hora; dd81777). Diag. 3236 (resumen 06-12) apuntado en el privado: A REVISAR la bajada
  de archivos del buzón (2,7 KB/s contra 54 al subir: ¿medida o real?) y el relé que rechaza todo (se aparta 30 min y vuelve).
- **07-12 ~23:50 México — paso (1) del plan HECHO en la rama `ccr-95e40629-2q4ett` (sesión «Nueva sesión iniciada»; NO en NEXOCHAT:
  el dueño aún no prueba la 3236).** Rama = `ccr-96c66c36-hvn3to` + NEXOCHAT + los 3 parches aplicados (`wip_agentes/` ya borrada):
  sincronía S2/S3 (sincro2 verde; roja en la base eaa4b73), puntito en Ajustes (ajustes_punto verde; roja en la base), pulpito
  (pulpito.js + net/bandeja*/cola3038/chatvista/calnet/agregarvacio/pressall verdes). Capturas del pulpito enviadas al dueño: el de
  «no se pudo» casi no se ve sobre la burbuja azul a 8,5 px (esperar su opinión antes de NEXOCHAT). NUEVO (dueño 07-12): juegos con
  PUNTAJE por partida y CLASIFICACIÓN (yo como fila; selector de juego y de orden por ganadas/por puntaje; Conecta 4: ganar 100 + 3 por
  hueco, empate 50, perder 2 por ficha; Tetris versus: puntos del rival en over/fin) — connect4/tetvs verdes, rojas en la base.
  Los commits «WIP agente …» conservan ese título (ya revisados y probados). FALTA antes de subir: prepush entero (sin `--base`).
  SIGUIENTE: paso (2) MANDO ÚNICO de caminos en sesión nueva con Opus alto (el dueño ya lo subió).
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
- **07-12 ~21:30 México — TRASPASO de la sesión «Pendientes y errores» (rama `ccr-96c66c36-hvn3to`).** APK 3236 publicada (verde; 13
  idiomas, 2 copias nativas, M1b, 3 arreglos). Revisión completa sobre ella: 497/497 verde. **El dueño dijo «no subas nada» hasta
  que revise la 3236:** lo siguiente espera en la RAMA (no en NEXOCHAT), sin subir:
  1. `1b9a781` copia de la cuenta con INTERRUPTOR en Ajustes (apagada por defecto, sin ofrecerla sola) y lugar automático
     Documentos/Nexbeat (MediaStore; docs/FENIX.md 07-12). 2. `87ee2aa` deslizar para actualizar también compara los chats (S1).
  3. `adc9f0c` nativo escucha los sobres de grupo (etiquetas públicas) y avisa en el grupo con la app cerrada (`NetBgGrp.kt`).
  4. `55fe12c` NOVEDADES de la próxima APK. Revisión `prepush.js` de 1–2 a medias al cerrar: correrla entera antes de subir.
  Para subir: prepush (sin `--base`) en verde → `git push origin <rama>:NEXOCHAT` cuando el dueño dé el visto bueno.
- **Agentes que quedaron trabajando (sus commits están en worktrees locales `.claude/worktrees/agent-*`, se pierden si se cierra el
  contenedor; si no están, REHACER):** (a) PULPITO de envío: quitar «↻ Reintentar»; reintento automático 30 s→15 min hasta 24 h
  (respeta solo el freno de bucle de arranque 3004); pulpito del tamaño de las ✓✓ con SOLO 2 estados: girando (intentando) o quieto en
  posición normal con ojos ✕ blancos (falló); tocar → explicación + «Intentar ya»; solo anima los visibles; reduce-motion quieto.
  El dueño quiere ver CAPTURAS antes de subir («feo no sirve»). (b) PUNTITO ROJO también dentro de Ajustes (fila «Actualizaciones» /
  diagnóstico nuevo y menús intermedios), coherente con el de la ruedita. (c) SINCRONÍA S2/S3 (archivos y grupos con el comparador
  de S1).
- Decisiones abiertas del dueño: ✓✓ de grupo con la app cerrada (exigiría guardar llaves de remitente en el nativo: recomendé NO);
  texto del mensaje en los avisos; diseño de ✓✓ de grupo juntas. Web publicada en gh-pages (07-12): invitación con «~Nombre»,
  descarga de la APK mientras no haya tienda (`EN_TIENDA=false` en web/i.html), blanco suave y `color-scheme: dark`.
- Diag. 06-12 18:17 (3232) apuntado en el privado: revisar en 3236 «sin cifrar atribuido» al reconectar y archivos de grupo al 95 %.
- Regla nueva (ESTANDAR §5.2b): prepush SIEMPRE sin `--base`; tamano/novedades/undef siempre.
- **06-12 19:08 México: SUBIDO a NEXOCHAT 89b4028** (13 idiomas nuevos —de, id, hi, uk, ru, tr, vi, th, tl, ar, ja, ko, zh— en app y
  avisos nativos; nativo 2 copias + prioridades; M1b; arreglo de undef). **CI run 3235 FALLÓ (sin APK)**, 3 pruebas, las 3 YA rojas en
  17c9747 (base de la integración; el 3234 no llegó a correrlas): (a) `tamano.js`: `ble_ack.js` 1085, `chat_stream.js` 1004 y
  `NexoBlePlugin.kt` 1009 líneas (> 1000; base: 1071/989/1008) → PARTIRLOS (no subir topes); (b) `anondup.js` y (c) `resumeciego.js`
  fallan igual en local sobre 17c9747 (`NEXO_OUT=nexochat build.sh 17c9747`) → causa en la integración, buscarla (roja antes). Arreglar
  las 3, prepush y subir. Traducciones por agentes: dudas (pagos por país, menús de marcas, frases por trozos) → revisar con hablantes.
  Queda: etiqueta de grupo en el nativo; ✓✓ de grupo juntas (sin diseño); S2/S3 de la sincronía; texto en avisos (decisión del dueño).
- **06-12 ~14:45 México: el dueño pasó EL MANDO a la sesión «Selección de idioma en instalación»** (antes, 14:05, «Tester list
  addition», rama `ccr-7495a0eb-8gdp06`, donde quedó la integración): la que manda es la ÚNICA que sube a
  NEXOCHAT; las demás dejan su trabajo en su rama y le avisan con send_message (rama, commit, pruebas). Antes de archivar una sesión:
  mirar su registro (list_events), no solo su resumen: puede tener un agente con commits sin subir (pasó el 06-12 con «Estatus sesiones anteriores»).
- **06-12 noche: el CI de esa subida (run 3234) FALLÓ** («ImageDecoder sin definir», `undef.js`): NO hubo APK de la integración. Arreglado
  (lista de `undef.js`) y `undef.js` ya va en el prepush. Se sube junto con lo nativo (2 copias) y el M1b.
- **06-12 ~16:10 México: SUBIDA a NEXOCHAT** la integración 18348a2 + 46aef22 (traducciones) + idioma por defecto (el primero de la
  lista del teléfono que tengamos; si ninguno, inglés; app y avisos nativos). Batería completa sobre 18348a2: 475 ✓ / 1 ✗ (arreglada
  en 46aef22). Número de APK y resultado del CI: ver el último run de build-apk. **Sesión siguiente (16:20, dueño):** empezar por los
  PENDIENTES de abajo (1)→(2)→(3)…; los problemas grandes (🔴 de AREAS) se revisan DESPUÉS con el dueño, cuidando el límite.
  Diag. 06-12 15:00/15:46 (S24↔Vivo): cambio de camino correcto; por revisar Fénix por net con la app a la vista (el «primer plano
  nativo» llega hasta 66 s tarde) y un «sin cifrar atribuido» del Vivo al reconectar (privado diagnosticos.json).
- **INTEGRACIÓN DEL 06-12 (91 commits sobre NEXOCHAT 67fa5ab; última APK: 3232).** Lleva, todo junto:
  1. Presencia (b) 2 copias, (d) grupo con un sobre (`net_grp.js`, `group_sobre.js`), (e) cupo con prioridades; chats > 2000
     (`vault_messages.js`); esperas eternas BT (`esperas.js`); MANDO ÚNICO `elegir()` (`src/core/ruta/`, `mando.js`) + diag. v2
     (`diag_v2.js`); pulpo rediseñado. Detalle: `docs/PRESENCIA_RELES.md`.
  2. Multimedia M1 etapas de archivos (líneas ARCH, `etapas_archivo.js`), M2 fotos AVIF en Kotlin (`PluginAvif.kt`, solo a quien anuncia
     `md` bit 1; si no, JPEG), M3 GIF → WebM en bucle (`gif_video.js`). Pendiente M1b: al pasar de BT a Wi-Fi/internet el archivo empieza de cero.
  3. Fénix fase 3 + 19 parches de caminos + diag. 03–05-12 (rama recuperada `ccr-242968a6-zd8dal`); arreglo real del puente y pruebas
     que fallaban en la base (`gruposbuzon`, `puente2`, `blobajeno`); M1c paso B (un escáner; la búsqueda BT calmada PARA a los 30 min,
     decisión del dueño); soltada tardía BT (`deadbt.js`).
  4. Fallo del Vivo al agregar de cerca (diag. 3232), de raíz: claves de «agregado de cerca en curso» (≤ 10 min, solo memoria) que SOLO
     firman/comprueban la prueba de vida (`NexoBlePlugin.addKeys`, `_addKeysList` en `ble_startup.js`); prueba `agregarmedias.js`.
     Corregido el mismo día (eeb16b4; `btcopias` y reconecta S17 salían rojas): esa llave solo sirve para CONTESTAR firmado
     (`linkSignAsk` para preguntar) y una pregunta sin firma se juzga sin clave (`LinkLp.check(askedSigned)`).
  5. Seguridad (aprobada por el dueño 06-12): marca `e2eOk` local en vez de fiarse de `payload.e2e` (`ble_receive.js`) y etiqueta del
     sobre de grupo = HMAC de la llave de remitente.
  6. Medición de todos los caminos: `docs/CALIDAD_CAMINOS.md` §7–§12 (Wi-Fi local 47 %, WD 45 %, puente 50 %, `net.gw` 52 %, cambio 59 %).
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
