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

## Dónde estamos (actualizado: 2026-11-30 tarde, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
- **01-12 ~12:55 México — EMPEZAR AQUÍ (sesión nueva).** (1) Revisar CI de 3197 (run 46703309882, 6505fa1). (2) Si pasó: pasar su bloque de
  NOVEDADES al historial como «APK 3197» y escribir el nuevo (reloj del vivo; videollamada de 4–5 en cuadros; ✓✓ con clave pendiente;
  internet prestado elige mejor relé) y subir UNA APK a NOVEDADES sin `[skip ci]`. Si falló: arreglar y subir todo junto. (3) El cambio de
  caminos por calidad: NO antes del reinicio del límite semanal (dom 06-12 02:00 México; el 01-12 ya estaba en aviso «allowed_warning»).
- **01-12 ~12:05 México (Opus) — EMPEZAR AQUÍ.** CI de 3197 (6505fa1) en curso (revisión programada 12:56). Después, SIN subir
  (`[skip ci]`, van en la próxima APK; NOVEDADES aún sin escribir): (1) diag. vivo Y 11:46 (3196): la hora de pared de la foto de
  enlaces se calculaba una vez por proceso (`linkWallOffset` lazy) → llegaba ~6–7 h corrida («no se le llama hasta 5:08 a.m.»);
  ahora cada vez (`PluginLinks.kt` `linkWall`; sin compilar aquí: el portal de Gradle está bloqueado → lo compila el CI). (2) Dueño
  (opción A): videollamada de grupo con 4 = cuatro cuadros (yo el 4.º con «Tú»), con 5 = cuatro cuadros + yo pequeña; mismos toques
  (doble = pantalla completa, los demás en columna a la izquierda); `gcall_stage.js`, prueba `gcuadros.js` en ci.js; agregarvideo y
  gcbotones ✓. (3) Pendiente del dueño: ECO al hablar desde el vivo en grupo (Samsung+vivo+tablet). No hay reenvío en la malla →
  lo devuelve el altavoz de OTRO teléfono (Samsung o tablet) que no cancela la voz del vivo; se le pidió probar vivo↔Samsung y
  vivo↔tablet de a dos + diagnósticos de los tres. Lo grande sigue tras el reinicio del sáb 06-12.
  (4) Diags 12:09–12:11 (prueba Jump S24 solo BT → vivo → tablet solo Wi-Fi): no había camino (el vivo sin «reconectar
  automáticamente» quedó fuera de la red; el dueño ya lo activó y repite la prueba). FALLO DE LA APP arreglado (`[skip ci]`): con una
  clave NUEVA pendiente, las ✓✓, el «sr» y la prueba de enlace (claves del nativo) iban SIN firma → el otro las rechazaba (reenvío sin
  fin 20 min, «no te tiene como contacto», «no probó ser de ese contacto», accept de llamada de grupo sin ACK). Ahora se firma y se
  comprueba con la ACEPTADA (5A); `impostor.js` lo reproduce (B_real_ve_entregado_con_pendiente_s); e2e/move/ackarranque/hearsay/
  ackforge/lostme ✓. Sin confirmar que el vivo tenía clave pendiente de la tablet (su diag llegó cortado), pero es la única causa que
  explica las dos firmas fallidas a la vez.
  (5) Prueba 2 (12:22, vivo ya en la red): lo del S24 SÍ llegó a la tablet (por internet prestado del vivo, 2–19 s) pero sin ✓✓, y lo
  de la tablet al S24 solo al volver su Wi-Fi (88 s): el relé del puente salía en el orden de la oferta (damus castigado, luego
  offchain.pub en pausa por política) → arreglado `gw_link.js` `_goodUrls` + `gwrelebueno.js` (`[skip ci]`). PENDIENTE (grande, sáb):
  con el otro solo con internet prestado, preferir Jump BT→vivo→Wi-Fi local (la tablet tenía la ruta y eligió relés; el S24 eligió gw).
- **01-12 ~11:30 México (Opus) — EMPEZAR AQUÍ.** Hecha la cola barata y subida UNA APK (push a NEXOCHAT sin `[skip ci]`; revisar su CI
  ~12:55): (1) Wi-Fi Direct elige por el montaje MEDIDO hoy (`usageRecentConnect`, `wdSlowSetup`; sin medida queda el mínimo de 100 KB;
  `wdplan.js` S); (2) acuse `wk` de la oferta: sin acuse en 8 s se sigue por otro camino (antes 25 s a ciegas; `wdoff.js` W6);
  (3) «llamada sin enlace a ~14 s» era del SIMULADOR: un intento de conexión hecho fuera de alcance quedaba muerto 12 s; Android de verdad
  lo completa al volver el alcance → `native_mock` `opts.dialWaitsRange` (solo en `llamarsinenlace.js`, ahora suena en ~2 s; candidato
  a ser lo normal del simulador, pero cambiarlo para todas toca muchas pruebas); (4) vivo Y: su diagnóstico se le pidió al dueño.
  OJO: había una rama local `NEXOCHAT` vieja (30-11) en el contenedor; trabajar sobre `origin/NEXOCHAT`. Siguiente: lo grande (cambio de
  caminos por calidad, llamada que cambia de camino) tras el reinicio del límite (sáb 06-12 ~02:00).
- **01-12 ~11:05 México — EMPEZAR AQUÍ (sesión nueva).** Dueño decidió: «leído» sin entregar = **A** (espera al siguiente enlace, NO
  dispara búsqueda; cerrar ese pendiente). Siguiente, TODO lo barato en orden: (1) Wi-Fi Direct: umbral de tamaño con `wdPlan` (en chicos el
  montaje pesa más que el archivo); (2) Wi-Fi Direct: oferta sin respuesta 25 s (27-11); (3) llamada sin enlace suena en ~14 s en el
  simulador (primer intento de conexión colgado ~10 s, `llamarsinenlace.js`); (4) vivo Y: pedir su diagnóstico al dueño cuando lo tenga.
  Luego subir UNA APK con eso + «Quitar de la lista» (90a950a), reemplazando el bloque de NOVEDADES. Lo grande (cambio de caminos por
  calidad, llamada que cambia de camino) tras el reinicio del límite (sáb 06-12 ~02:00).
- **01-12 ~10:55 México:** dueño probó la lista nueva en 3196 («funciona todo bien»). Añadido SIN subir (`[skip ci]`): al deslizar una
  fila se descubre detrás «Quitar de la lista» (ojo tachado) y «Suelta para quitar» al pasar el punto (`contacts_listview.js` `_reveal`,
  `listavista.js` L5). NOVEDADES de la próxima APK: reemplazar el bloque (aún tiene lo de la 3196) con esto.
- **01-12 ~07:55 México (Opus) — EMPEZAR AQUÍ.** CI de 8ee89d1 (3195) FALLÓ en una sola prueba, `readbt.js` (intermitente, 3 de 5
  aquí): desde el escalón 3 un «leído» apuntado no es motivo para buscar al otro y, si el único reintento de reconexión cae con la
  radio aún cortada, nadie vuelve a mirar (§3, a propósito). La prueba suponía la regla vieja: ahora mira otra vez cada 6 s (= volver a
  abrir la app); 5 de 5. NOVEDADES: el bloque de 3195 sigue (no se publicó) + chats + relés. **APK nueva = 3195 + relés (d2f1859) +
  lista de chats (d8f0c4a) + esto → **APK 3196 PASÓ el CI y está publicada (01-12 ~09:30 México).** Pendiente de decidir con el dueño (menor): ¿un
  «leído» sin entregar debe contar como pendiente para buscar al otro (más escaneo) o esperar al siguiente enlace (como ahora)?
- **01-12 ~06:40 México: lista de chats con forma propia (dueño: «no parecernos a WhatsApp»), SIN subir (`[skip ci]`):** barra de búsqueda
  fija «Busca por nombre» (sin lupa; la ✕ solo con texto), sin botón de Estados (puerta = gesto + destello del borde + aviso), deslizar
  fila → derecha = quitar hasta el próximo mensaje (con «Deshacer»), Archivar en el ⋮ (contactos y grupos) = fuera de la lista + silencio
  siempre (también nativo), cajita en la barra con no leídos de archivados (`contacts_listview.js`, `listavista.js`). Adaptadas
  buscarcontactos/cabecera/estadospantalla. Próxima APK = relés + esto: ANTES pasar el bloque de NOVEDADES de 8ee89d1 al historial.
- **01-12 ~06:10 México:** diag. S24 05:38 (3193): fallo de la app ARREGLADO sin subir (`[skip ci]`, va en la próxima APK): un sobre sin
  respuesta reconectaba TODOS los relés abiertos, también snort (solo escucha, sano) cada ~13 s → `net_publish.js` solo los que recibieron
  el sobre; prueba `silenciorele.js` en ci.js. El vivo Y (3193) no contesta por ningún camino: app dormida por el sistema; pedir SU diagnóstico.
- **01-12 ~06:00:** dueño «la guía no cambia de idioma»: 141 textos (welcome_*, pri_*, about_*, «Agregar») estaban en español en it/en/pt/fr
  (se aplicó a la app la regla «solo español» de NOVEDADES); traducidos, prueba `guiaidioma.js`. Va en la misma APK (se canceló el CI de
  62ab925 a los 4 min para meterla). Diagnóstico S23 05:06 (congelado con el Honor, build ?): externo, apuntado.
- **01-12 ~05:30 México (Opus) — EMPEZAR AQUÍ.** (a) Dueño: «fuera del chat todas las pantallas se amplían con dos dedos como
  imágenes» → arreglado de raíz en `index.html` (viewport `maximum-scale=1, user-scalable=no`; el zoom de fotos/llamada es propio,
  `file_card.js`/`call_gestos.js`), prueba `sinzoom.js` en ci.js. **APK = (a) + (b)1 + traducción de la guía (push ~05:46 México; revisar su CI ~07:10).** (b) Wi-Fi Direct,
  revisión (diagnósticos privados): CUANDO SE INTENTA FUNCIONA (19-11 y 24-11: grupo 0,4 s, unirse 2–3 s, 153 MB en 6–8 s ≈22 MB/s).
  Lo que falla: 1) **el Wi-Fi del OTRO apagado** (24-11 9/17 con 5 así; 28-11 0/6 con 5 así): `peers` solo dice que el otro LO TIENE
  (kx wd:1), no si su Wi-Fi está encendido AHORA → se manda la oferta, espera y falla cada vez. Arreglo robusto: que cada teléfono
  anuncie por el enlace su Wi-Fi encendido/apagado al cambiar (y en el saludo) y `_whyNot`/`canReach` lo miren antes; con el del otro
  apagado, directo a L2CAP/internet sin intento perdido. **HECHO:** nativo `registerWifiStateReceiver` (PluginBtState.kt) → `onWifiStateChanged`
  → `_onMyWifi` manda «ws» por cada enlace; kx `wo:1`; `peerWifiOff` con TTL 10 min (si se pierde el aviso, una oferta y su «no» lo
  marca); al encenderse, los grandes en «waitwifi» se reintentan ya. Prueba `wdavisowifi.js`; `wdoff.js` emite el aviso. 2) «2,9 KB/s de punta a punta» (22-11) en archivos chicos: el montaje pesa
  más que el archivo; revisar el umbral con `wdPlan`. 3) Oferta sin respuesta 25 s ×1 (27-11). Lo de AREAS «casi nunca funciona» está viejo.
- **01-12 ~05:10 México — EMPEZAR AQUÍ.** APK 3193 publicada; S24, vivo y tablet ya en 3193. Siguiente: (1) pruebas del dueño
  (cambio Wi-Fi↔datos sin bloqueo de damus; «Llamar» sin camino; editar en grupo cerca) y ver si la tablet y el vivo siguen
  «medio muerto»/«a_medias» YA con 3193 (antes eran versiones viejas); (2) Wi-Fi Direct (grande: decir costo antes; límite en aviso
  hasta el sáb 06-12) → cambio entre caminos por calidad → llamada que cambia de camino.
- **30-11 ~22:20 México (Opus): diagnósticos automáticos S24 21:44 y S23 21:11 (3190).** Los «congelado» son la tablet (build ?) y
  el Redmi (3185): externo. CAUSA REAL de la app (3.ª vez): al volver a la app se saludaba DOS veces a los 27 contactos en el mismo
  instante (el latido ve «cambió dónde leo» y saluda a todos + el saludo de volver) → damus «rate-limited» + «banned» 10 min. Arreglado
  en `net_link.js` `_helloAll`/`_helloLater` (mismo saludo < 5 s no se repite; dormidos > 30 min en fila, uno cada 1,5 s) +
  `saludoreparto.js` en ci.js; net/saludonuevo/calnet/volverlinea ✓. Después (dueño: «mete los chicos y algo más»): relé que flapea →
  apartado que se dobla 5→30 min (`net_relays.js`, `relayflap.js`); diagnóstico dice desde cuándo y por qué un relé está cerrado (los
  6 de 9 cerrados con buen Wi-Fi del S24 21:44 no tenían ninguna línea). Revisado y YA HECHO antes: 3346 Bluetooth mudo → internet
  (en 3191), «Llamar» sin camino suena en 1,5 s, S8 en LinkFsm.kt, §6.1–6.7. «Wi-Fi apagado» de Wi-Fi Direct: el nativo lo mira en vivo
  (isWifiEnabled), no se reproduce: tomarlo como real. «sr sin firma o vencida»: los vencidos del fondo (3339), sin fallo.
  **CI 3191 FALLÓ (4 pruebas, efecto del escalón 3) y no se publicó;** arreglado: `calls.js` (el aviso llega tras «Conectando…» 15 s),
  `editar.js` (la retención de la prueba también en el evento: el texto cerca va por Bluetooth troceado), `puente5.js` 52→17 s
  (`gw_link.js`: el cercano intentado no se repite 1 min y la cadena sigue a los 5 s), `radiollamada.js` L (con carga, 2 de 3: lo
  pendiente por un puente Jump salía en plena llamada; `ble_jump_send.js` ahora espera a colgar y `_afterCallRadio` lo saca).
  NOVEDADES: el bloque de la 3191 junto con lo de hoy. APK 3192 = todo esto (push sin [skip ci] 01-12 ~00:00 México).
  **CI 3192 falló (01:30):** `linkvista` V7 (400 ms fijos con carga → espera hasta 4 s) y `puente5` 64 s (si el escaneo de apoyo no
  trae a nadie o Android lo frena, la cadena reintenta a los 5 s: `gw_link.js` `_seekStrangers`). APK 3193 lanzada ~01:55 México: **PASÓ el CI y está publicada (03:30)**; pruebas para el dueño en el chat (cambio Wi-Fi↔datos sin bloqueo de 10 min, «Llamar» sin camino, editar en grupo cerca).
- **01-12 ~20:00 México (Opus) — EMPEZAR AQUÍ.** Rama `ccr-c7f86a7a-s78i6m` = escalón 3 + esto. **Decisión del dueño 01-12 (cambia
  §3.1 «abrir no busca»): «Nexbeat debe tener contexto para decidir» → al abrir/volver a la app UNA mirada (escaneo filtrado ~6 s,
  máx. 1 cada 3 min, `_lookAround` en `ble_connections.js`) que ve quién está cerca SIN conectar.** «Llamar» sin camino → «Conectando…»,
  pide el enlace y arranca su calendario (`calls_ui.js`, base: el parche del 30-11; ya no es parche: sin enlace es lo normal por §3);
  `llamarsinenlace.js` en ci.js (suena en ~14 s en el simulador: un primer intento de conexión se cuelga ~10 s; mirarlo después).
  Deslizar para actualizar: a los sin camino UNA búsqueda y se les pide estados/foto al conectar (`estados.js`, refresco R2).
  De las 11: 6 pruebas adaptadas (ruta Jump pedida con `relay.discover` como al mandar; esperar ✓✓/corte; solo internet en
  gruposbuzon; margen del agrupado en resumestorm); MEDICIÓN pasa; `fotocalidad`/`estadovideo` fallan TAMBIÉN con NEXOCHAT en este
  contenedor (el Chromium no abre los relés locales: entorno, no app; el CI de GitHub las mide). Siguiente: subir a NEXOCHAT.
- **30-11 ~07:30 México (Opus): SUBIDO A NEXOCHAT (dueño: «sube la APK»).** Lleva pasos 2, 3 y 5 de Bluetooth, tormenta de repetidos
  RESUELTA (aceptación de «Agregar» antes que su kx; repetido solo si el enlace probó ser el contacto; `resumeciego.js` 4/4), regla «tras
  fallar la conexión, hasta verlo de nuevo» (`puente5` ~22 s), vídeo doble, lo chico primero, relés, foto de grupo grande, pista de
  llamada. Revisar su CI en la sesión nueva. Pendientes del dueño: permisos de tienda (4 decisiones, `PLAY_FICHA/PERMISOS_Y_SERVICIOS.md`),
  llave de firma (secrets `NEXO_UPLOAD_KEYSTORE_BASE64`/`NEXO_UPLOAD_KEY_PASS`), correos de probadores. Batería completa: solo en el CI
  (dueño 30-11). Siguiente: escalón 3 (reglas de escaneo + texto por Bluetooth).
- **30-11 ~18:20 México (Fable) — EMPEZAR AQUÍ.** **APK 3190 pasó el CI y está entregada al dueño** (pruebas para él: más abajo).
  **Escalón 3 sigue SIN subir, en la rama `ccr-12fb2d11-9klum9`** (= NEXOCHAT + `ccr-5d6c77dd-ydy8ua` + 3 commits): `chat_stream.js`
  partido (`chat_stream_path.js`; el `TAMAÑO` que fallaba era ese archivo), `btemerg` E1 al día en `ci.js`, y arreglo real de
  `reconecta` S4: un enlace perdido mientras la app dormía = UNA vuelta de escaneo (`ble_link_view.js` → `_calStart(nx,'dormido')`;
  desvío de «al abrir no se escanea», avisado al dueño, sin respuesta aún). NOVEDADES ya tiene el bloque del escalón 3. Kotlin ✓.
- **Batería local del escalón 3 (limpia, `/home/user/bat_out.txt` ya no existe en un contenedor nuevo): 460 ✓, 14 ✗; repetidas solas,
  11 siguen fallando = REALES, casi todas por lo mismo (OJO 2): tras emparejar o perder un enlace SIN nada pendiente ya nadie
  re-busca, así que no hay enlaces de pie ni rutas Jump hasta que algo se manda.** Lista (archivo → dato que falla):
  `jumpdead.js` (`ruta_por_B_s` null: espera la ruta ANTES de mandar), `colabt.js` (`ruta_s` null), `fcmwake.js` (`toque_llamado`
  false: ¿el texto salió por Bluetooth?), `gruposbuzon.js` (`A_baja_la_copia`), `resumestorm.js` (0 arrancan), `call2.js` y el de
  «MÁXIMO DOS llamadas» (`AB_activa_s` null: sin enlace no hay llamada), `calls2.js` oferta-vieja, `refresco.js` (`R2_foto_vuelve_s`,
  `R4_registro`), MEDICIÓN de caminos, `fotocalidad.js` (internet `camino: none`), `videounavez.js`, `estadovideo.js` (VB). `pongclave`
  falló solo con carga. Para cada una decidir: ¿la prueba daba por hecha la re-búsqueda (se adapta: abrir el chat o mandar) o es
  un hueco del producto? **Hueco a pensar primero (robusto, no parche): con §3, dos contactos cerca sin pendientes no tienen
  enlace → sin «cerca», sin ruta Jump lista y una LLAMADA empieza sin enlace.** `_markPeerLost(nx,{force:true})` ya arranca calendario
  por llamada; Jump busca al mandar (`[JUMP] Buscando camino`). Repetir solo esas: `CI_ONLY='jumpdead.js|colabt.js|…' node ci.js builds/wip`.
  No subir a NEXOCHAT hasta que esas 11 pasen (cada CI son ~85 min).
- **Después (orden del dueño 30-11 tarde):** internet §6.2–6.4, 6.6, 6.7 → Wi-Fi Direct → cambio entre caminos por calidad → llamada
  que cambia de camino. Wi-Fi Direct y el cambio de caminos son grandes: decir el costo antes; límite en aviso hasta el sáb 06-12.
  El dueño dijo que a Fable le queda ~2 %: al acabarse, seguir en Opus (nunca Sonnet/Haiku).
- **Orden del dueño:** caminos (Bluetooth → Wi-Fi Direct → internet) → switcheo por calidad medida en rangos (DECISIONES §7) →
  llamada que cambia de camino. **Regla nueva (CLAUDE.md):** ante una falla, primero la solución robusta; parche al final
  (`docs/parches/llamar_conectando_30-11.patch` = último recurso). Límite semanal en AVISO hasta el sáb 06-12 ~02:00: lo barato.
- Hoy además: web con colores claros (gh-pages), 11 sesiones archivadas, 11 docs al historial, diagnósticos del día apuntados en el privado.
- **30-11 mañana (Opus, ligeros, cada uno con su commit `[skip ci]` y su prueba):** parpadeo «fuera de internet» al volver
  (`net_link.js`, margen 15 s; `volverlinea.js`); relé caído horas → 15 min y luego 30 min, y al volver la red se olvidan los fallos
  (`NetBg.kt`); relés: «no quiero archivos» = política y la pausa de política se dobla hasta 7 días (damus/offchain.pub quedan para
  escuchar; `politica_reles.js` + `RelayPolicy.kt` + vectores); el cierre de un relé ya no acorta una espera puesta (`net_relays.js`;
  arregla de raíz las 41 pruebas que cortaban internet). Repetidos por dos caminos: ya lo cubren `redseguridad.js` (S3) y `repetidos.js`.
  Lo chico adelanta a lo grande en el buzón de archivos (`blob_mailbox.js`; `blobchico.js`).
  Aviso falso «sin confirmar por Bluetooth» (§6.6): NO se reproduce (un envío por internet no arma la red); hace falta el registro del diagnóstico.
- **DESPUÉS de cerrar los dos ABIERTOS y subir la APK de los escalones 1+2 — ESCALÓN 3: reglas de escaneo (§3) + texto por Bluetooth (§4).**
  - Quién arranca escaneos hoy (todo esto se sustituye por el calendario): `ble_startup.js:51` y `:275` (al abrir),
    `ble_connections.js` `_startReconnectScanLoop` (re-búsqueda + presencia cada 15 s; lo llaman `_markPeerLost` y
    `_startPresenceSearch`), `ble_conn_scan.js:141`, `ble_messages.js:37`, `ble_camera_pause.js:86`, `main.js` `_autoScan`,
    `ble_relay.js:641` (`_scan` de Jump: es «falla internet», se queda). `ble_ui.js` `_startUserScan` («Agregar») se queda.
  - Propuesta: módulo puro `scan_cal.js` (por contacto: cada 30 s × 5 min, luego 1, 2, 3… 10 min, PARA; se para al entregarse por
    cualquier camino; reinicios: mensaje nuevo, abrir su chat, falla de un envío a él, cambio de red ≤ 1 cada 5 min) + UN temporizador
    en `ble_connections.js` en lugar del bucle. Entradas: primer mensaje de una plática (≥ 15 min sin hablar o tras cambio de red) →
    internet Y escaneo a la vez; falla = sin red o sin ✓✓ DEL OTRO (el ✓ del relé no cuenta).
  - **OJO 1:** con la regla de `LinkDial` (cuando vuelva), tras un fallo de conexión solo se vuelve a llamar al verlo en un escaneo:
    el calendario es quien lo trae de vuelta. **OJO 2:** muchas pruebas de la batería dan por hecha la re-búsqueda automática (se fue y
    volvió sin mensajes): habrá que adaptarlas (abrir el chat o mandar). VERIFICAR que el receptor descarta por id un texto que llega
    por dos caminos (§3.3).
  - Texto por Bluetooth con enlace LISTO verificado (§4.2) y, si no hay ✓✓, a internet: revisar y meter `6dc5c341` (rama `ccr-cca1a24c-2c3nqi`).
- **Después:** restos del paso 6 que estorben → arreglos sueltos de internet (§6.2–6.4, 6.6, 6.7) → Wi-Fi Direct → cambio entre caminos.
  **Mejora pendiente de la máquina (vista en S8):** si llega un enlace «repetido» del contacto mientras el nuestro consta listo y
  callado, preguntar YA por el viejo (hoy se corta el nuevo hasta 4 veces y el viejo cae a los ~24 s por la prueba de vida).
  Desvíos del paso 3 aún por confirmar con el dueño: nota «HECHO» del paso 3 en `docs/PLAN_BLUETOOTH_28-11.md`.
- **PRUEBAS PARA EL DUEÑO (cuando salga la APK; en LOS DOS teléfonos; Bluetooth, sin Wi-Fi ni datos salvo donde se dice):**
  (1) Juntos: un texto y una foto en cada sentido, ✓✓. (2) Cierra del todo la app de uno, espera 1 min y ábrela: el contacto sale
  conectado al momento y un texto sale sin esperar (antes se cortaba al abrir). (3) Aléjate hasta perder el Bluetooth 2 min y vuelve,
  abre su chat: reconecta en ≤ 30 s. (4) Apaga y prende el Bluetooth de uno: se ven de nuevo y el pendiente llega. (5) Con internet:
  manda un vídeo de 20–30 s: llega UNA burbuja, que pasa de la previa al HD. (6) Tras un día de uso, manda el diagnóstico de los dos.
- **Contenedor nuevo:** `npm ci` (raíz y `tests/sim`); enlace de Chromium (`/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/`
  → los archivos de `chromium_headless_shell-1243/chrome-headless-shell-linux64/` y `headless_shell` → `chrome-headless-shell`);
  Gradle: `~/.gradle/init.d/repos.gradle` con el espejo `https://maven-central.storage-download.googleapis.com/maven2` (+
  `--refresh-dependencies` la primera vez). **Batería sin contaminar:** `git worktree add --detach /home/user/bat HEAD`, enlazar
  `node_modules`, `tests/sim/node_modules` y `tests/sim/.deps`, `tests/sim/build.sh wip` allí y `CI_PARALLEL=4 node ci.js builds/wip`
  (~95 min con 4 núcleos); así se sigue trabajando en el repo principal. Privado: `add_repo` + clonar en `/home/user/nexo-private`.
- **Decisiones del dueño vigentes (29-11):** MiroFish NO; foto de GRUPO en grande SÍ; donaciones SÍ (falta la plática de cómo cobrar);
  correos de probadores AÚN NO; pistas de primer uso SÍ. PENDIENTE suyo (§5): qué se congela del plan «Proof of Reliability».
  Lo anterior (pasos 0–3 en detalle, piezas del paso 4, commits sueltos): `docs/historial/ESTADO_traspaso_hasta_2026-11-30.md`.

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
