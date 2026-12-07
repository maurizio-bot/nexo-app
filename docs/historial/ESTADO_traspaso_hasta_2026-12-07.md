# TRASPASO de ESTADO.md — entradas del 06-12 y 07-12 (movidas el 07-12 noche; grep, no leer entero)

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
