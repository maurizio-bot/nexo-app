# Bloque TRASPASO de ESTADO.md hasta el 29-11-2026 02:15 México (movido aquí el 29-11 por la regla de ≤ 60 líneas)

- **29-11 02:15 México — EMPEZAR AQUÍ (sesión nueva, Fable; el dueño aprobó este plan).** APK **3179 en verde y publicada**. En la
  rama **`ccr-30eae412-8ycppp`** (NO en NEXOCHAT, sin APK): DOC2, avance de la carga de estados y colores de la web (viñetas de abajo).
  **Primero: `git fetch origin ccr-30eae412-8ycppp` y trabajar encima de ella.** Orden: (1) BASE LIMPIA: batería completa
  (`tests/sim/build.sh wip`, `node tests/sim/ci.js tests/sim/builds/wip`, `gradle test` en `tests/kotlin`) SIN recompilar `builds/wip`
  mientras corre (la de la 01:00 quedó mezclada por eso: no vale). Fallos vistos en ella, a comprobar: «guía de bienvenida la primera
  vez» (`welcome.js`: sola pasaba; puede ser por el DOC2 —batería tras la guía, `_askBgWhenUseful(fresh, first)` en `main_chats.js`—) y
  «archivo grande que sigue donde iba» (3007); `run.js` falla IGUAL con la versión anterior (no es del DOC2: revisar aparte).
  (2) Seguir `docs/historial/PLAN_NOCHE_29-11.md` tal cual (análisis propio → `docs/REVISION_FABLE_29-11.md`, sección F del contrato, programar
  en su orden: diagnósticos completos, relés en pausa, «dónde leo», puente «relé desconocido», fotos en alta calidad, dormido).
  (3) Corte 04:45; subir UNA APK a NEXOCHAT a más tardar 05:15 con DOC2 + estados + lo terminado (NOVEDADES.md ya tiene el bloque del
  DOC2: añadirle lo nuevo, ≤ 500 caracteres); ~06:45 revisar el CI; dejar al dueño 3–5 pruebas y sus decisiones. Si la hora ya no da
  para ese reloj, recorrerlo con sentido común (el dueño despierta ~07:00; mejor menos y en verde).
- **29-11 ~01:30 México (Opus) — DOC2 «PRIMEROS 10 MINUTOS» IMPLEMENTADO** (privado `negocio/DOC2_PRIMEROS_10_MINUTOS.md`, estados al día).
  Nuevo `src/ui/primeros.js` + prueba `tests/sim/primeros.js` (en ci.js): portada antes de cualquier diálogo (Bluetooth al tocar
  «Empezar»; los avisos YA NO van en `initializeBLE`: se piden tras el 1.er mensaje), nombre vacío, sin guía larga la 1.ª vez (sigue en
  Ajustes), invitación = su «sí» (`ble_links.js`: req con código mío vigente → agregado solo + 'acc' con el código; 'acc' con MI código →
  agregado solo; otro código → bandeja como antes), «Ana te está esperando» → un toque → chat con saludo listo, «Luis ya está en Nexbeat»,
  lista vacía con 3 tarjetas, batería tras la 1.ª respuesta y fuera del chat, sin aviso de versión en la 1.ª vez, aviso de cifrado sin
  palabras técnicas, momento mágico y pista del chat (una vez). Enlace con nombre `#NX…-CÓDIGO~Ana` (invite.js, i.html, InviteLink.kt);
  `i.html`: «Ana te invita», botón «Hablar con Ana» (si no está instalada → Google Play con `referrer=inv=…`); nativo
  `checkInstallReferrer()` (PluginShare.kt, dependencia `installreferrer:2.2`): al abrir por 1.ª vez desde Play entrega la invitación.
  **NO hecho:** #5 «corregir el nombre UNA vez en 7 días» (solo vacío + texto sin el «NO» rojo); Bluetooth pedido de verdad «cuando
  hace falta» (se pide en la portada CON explicación: diferirlo toca el arranque del servicio, riesgo sin teléfono); símbolo del camino
  en la cabecera; pistas de llamada. **Falta publicar `web/i.html` en gh-pages** (cuando la ficha de Play exista; hoy el botón lleva a Play
  y la app no está). APK: va en la siguiente tras la 3179.
  **Limpieza de sesiones 29-11:** 6 archivadas; quedan «Seguimiento de traspaso» (aviso CI 01:02), «Noche 29-11 (Fable)» y
  «Tutorial de inicio mejorado». OJO: **Fable NO trabajó la noche** (su `send_later` de las 02:07 se negó por permisos: no hay aviso).
  La rama `ccr-fa8e247a-a5qzwi` YA está en NEXOCHAT. Commits sueltos fuera de NEXOCHAT para revisar: `6dc5c341` (rama
  `ccr-cca1a24c-2c3nqi`, 26-11: «3346 envío por Bluetooth que no confirma se rehace por internet/Wi-Fi», `chat_stream.js` + `tests/sim/btsinack.js`),
  `b0192ffd` (`ccr-578f057f-h662uj`: `docs/PLAN_ENTREGA_27-11.md`, decisión «Bluetooth solo conecta con motivo»). `fotocalidad`/`estadovideo`
  fallan aquí porque el Chromium del contenedor bloquea ws://127.0.0.1 (con `--disable-features=LocalNetworkAccessChecks` pasan).
- **29-11 ~01:45 México — ESTADOS: AVANCE DE LA CARGA** (dueño, con datos y muy mala señal: «no veo un avance… no sé si está cargando o
  no»). `statusMedia(owner, it, onStep)` cuenta por dónde va (trozos del buzón de internet, o «directo» a su teléfono) y el visor
  (`estados_feed.js`) muestra % y barra (indeterminada mientras no llega el 1.er trozo), segundos que corren, «la señal va lenta» a los
  15 s y, si falla, «Toca para reintentar». Prueba: `estadosbig.js` B_avance_ok. **Dueño: NO subir APK todavía** (Fable trabaja en ~40 min);
  esto y el DOC2 van en la siguiente. **Web:** portada y política con los colores de la app PUBLICADAS en gh-pages (29-11, OK del dueño); `i.html` nueva NO (espera la ficha de Play).
- **29-11 ~00:00 México (Opus) — PLÁTICA DIARIA.** Dueño: (1) **`diagnosticos.json` pasó al PRIVADO** (`nexo-private/diagnosticos/`;
  `diag_stats.js` lo lee de ahí): **para leer o apuntar diagnósticos hay que conectar y clonar el privado** en `/home/user/nexo-private`.
  (Sigue en el historial de git del público; borrarlo de ahí reescribe la historia: no se hizo.) (2) Probadores: tabla + mensaje para
  pedir el correo en el privado `negocio/PROBADORES.md`. (4) Ruta de lanzamiento: A8 listo para pegar, A9 ficha en Nexbeat + gráfico
  destacado hechos (faltan capturas). (3) Pistas de primer uso: el dueño dijo sí «si no implica demasiados tokens». NO HECHO: medido, no es barato (no hay un
  aviso común de «se abrió tal pantalla»: hay que engancharse a cada una, pasar `capas_guard` y la batería completa). Idea mínima para
  cuando toque: `src/ui/pistas.js`, una burbuja que se cierra con un toque, UNA vez por pista (marca en localStorage), 3 pistas: lista de
  chats (agregar contacto), chat abierto (mantener = seleccionar, deslizar = reenviar), primera llamada. Que entre en una APK con más cosas.
  **Después (00:30–01:00):** logo **E2** elegido por el dueño y aplicado en todo (iconos, web, guía, ficha; fuente en el privado
  `negocio/icono_nexbeat_E2/`); frase **«Una app, todos los caminos.»** en la portada de la guía. Lanzamiento ordenado en DOS documentos del
  privado: **`negocio/DOC1_LANZAMIENTO.md`** (tablero único: objetivos O1–O6, actividades, quién, fecha, estado) y
  **`negocio/DOC2_PRIMEROS_10_MINUTOS.md`** (recorrido de hoy, pronóstico, recorrido propuesto, 12 cambios y 5 decisiones del dueño).
  **DECIDIDO (dueño 29-11 ~00:30):** picar el enlace de un amigo CUENTA COMO SU SÍ (se quitan las 2 aceptaciones extra) y aprobó el
  recorrido y los 12 cambios del DOC2 (§4–§5). **SIGUIENTE TEMA (sesión nueva, Fable): implementar el DOC2** para que entre en la versión
  de tienda. Nuevo: **donaciones** («Apoya a Nexbeat», DOC1 6.5: Play Billing + página web; falta plática y contadora).
  **Pendiente: revisar el CI de la APK 3179** (empezó 23:33 del 28-11; hay un aviso a la 01:02 en la sesión de la plática diaria del 29-11, por si no se revisa antes). Límite semanal en aviso (29-11 00:30).
- **28-11 23:45 México (Opus) — CIERRE.** APK **3179** compilando desde las 23:33 (todo lo del 28-11 tarde: «Agregar contactos» nuevo
  con iconos, guía con toques, burbujas que respetan la respuesta, ventanas tapadas arregladas, revisión de capas). Sesión de Fable
  programada para las **02:07** (sigue `docs/historial/PLAN_NOCHE_29-11.md`; incluye FOTOS EN ALTA CALIDAD, pedido del dueño). La plática diaria
  sigue en una sesión nueva: pendientes para platicar = correos de los probadores, pistas de primer uso, sacar `nexo-private/diagnosticos/diagnosticos.json`
  del repo público, y la ruta de lanzamiento al día en el privado (`negocio/RUTA_LANZAMIENTO.md`, A1/A8/A9).
- **29-11 — INSTRUCCIÓN DEL DUEÑO PARA FABLE, ANTES DE PROGRAMAR NADA (aplicarla tal cual):** lee `docs/REVISION_ADVERSA_29-11.md` y la
  sección F de `docs/CONTRATO_CAMINOS_28-11.md`. Haz tu propio análisis, independiente: (1) recorre paso a paso los 5 fallos reales del
  28-11 (`nexo-private/diagnosticos/diagnosticos.json`, 15:24–16:44) con el diseño y di si los resuelve; (2) confirma o rebate cada punto de la revisión con
  evidencia (código o diagnóstico), marcando confirmado/sospecha; (3) lista los supuestos del diseño que podrían no cumplirse; (4) busca lo
  que la revisión NO vio (escenarios extremos: todos los relés caídos, 8 h dormido, 30 teléfonos en un vagón, relojes desfasados, app
  cerrada a mitad, batería al 5 %); (5) defiende el diseño contra las críticas que creas exageradas; (6) por cada hueco real, la prueba
  que lo detectaría. Máximo 10 problemas, ordenados por lo que le pasa al usuario, y al final qué está bien. Después reescribe el contrato
  y el plan de Bluetooth con lo que decidas y pregunta al dueño solo lo que sea decisión suya. PORQUÉ: la revisión del 29-11 vio que el
  plan no resolvía 4 de 5 fallos reales; programar sin corregirlo repetiría los mismos fallos.
- **29-11 madrugada México (Opus) — PARA LA SESIÓN DE FABLE: EMPEZAR AQUÍ.** (1) Leer `docs/REVISION_ADVERSA_29-11.md` (revisión adversaria
  pedida por el dueño: el diseño de caminos NO resuelve 4 de los 5 fallos reales del 28-11 y el código de la fase 1 lo contradice en 8
  puntos) y la **sección F** de `docs/CONTRATO_CAMINOS_28-11.md` (correcciones PROPUESTAS como opciones). El dueño quiere que Fable haga
  **su propio análisis**: confirmar o rebatir cada punto con evidencia, reescribir las secciones afectadas del contrato y del plan BLE,
  y solo entonces seguir programando (primero DIAGNÓSTICOS COMPLETOS: relés en pausa con tipo, texto del «no» y hasta cuándo).
  (2) En la rama `ccr-fa8e247a-a5qzwi`, aún NO en NEXOCHAT hasta pasar la batería completa: guía de bienvenida con TOQUES (izquierda =
  anterior; centro/derecha = siguiente, destello del lado tocado) y sin «Siguiente/Atrás» (pedido del dueño 29-11); burbujas juntas que
  NO se unen si el otro contestó en esos 5 s (aunque su reloj vaya atrasado); aviso de Estados que salía tapado por la pantalla del
  nombre. En NEXOCHAT [skip ci]: Agradecimientos que se abría DETRÁS de Ajustes (arreglado) y la **revisión global de capas**
  (`tests/sim/capas_guard.js`, pedida por el dueño: en TODAS las pruebas, una pantalla que se abre tapada hace fallar la prueba).
  Política con el correo ya publicada en gh-pages. Siguiente APK: todo lo anterior + lo que haga Fable.
- **28-11 18:00 México (Opus) — APK 3178 PUBLICADA (CI verde).** Lleva: «Más sobre Nexbeat» (Ajustes → Seguridad y privacidad) con
  AGRADECIMIENTOS (21 nombres del dueño, `src/ui/about.js`), arranque con la imagen de meteoritos, correo nexbeatapp@gmail.com en
  `web/privacidad.html`, chat con fecha por día (gris), burbujas juntas ≤ 5 s (solo pantalla), deslizar der→izq = reenviar, mantener =
  seleccionar con barra abajo. (El /clear de la sesión anterior no perdió nada: estaba en la rama `ccr-d887b627-qxmrfb`.)
  Batería local en contenedor nuevo: `npm ci` en raíz y `tests/sim`; Kotlin = `gradle test` en `tests/kotlin` (no android/); Chromium:
  `/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell` → enlazar al 1243. `fotocalidad.js` falla aquí (sin internet).
  **PENDIENTE, en orden:** (1) publicar `web/privacidad.html` con el correo en gh-pages; (2) **RELÉS EN PAUSA ≥ 4 h en el S24** (diag. 15:24:
  «todos en pausa 14959 s» con primal 3906/3906 OK; dejó ✓✓ del Redmi 70 min sin salir): primero que el diagnóstico liste cada relé en
  pausa con tipo, texto del «no» y hasta cuándo (va con DIAGNÓSTICOS COMPLETOS, viñeta de abajo), luego arreglar; (3) Jump/puente: el S24
  sin internet propio 1 h y el puente por el S23 «no pudo abrir la sesión (relé desconocido)»; (4) MTU 23: no insistir con un mensaje largo
  (100 B/s, «incompleto descartado» en bucle) → otro camino; (5) anuncio «dónde leo» no se renueva al pasar a datos móviles; (6) enlaces
  repetidos (los dos conectan a la vez). Detalle en `nexo-private/diagnosticos/diagnosticos.json` (28-11 15:24–16:44). Dueño: falta decidir sacar
  `nexo-private/diagnosticos/diagnosticos.json` del repo público. Límite semanal se reinicia 29-11 02:00 México: lo grande después.
- **28-11 México (Opus) — Nexbeat → NEXBEAT EN TODA LA APP (dueño: «hazlo de una vez») + APK con todo lo acumulado.** Cambiado lo que ve el
  usuario: valores de i18n (5 idiomas), fallbacks de t(), `app_name`, textos nativos (`NativeText.kt`, títulos de avisos, nombre de la
  cuenta de llamadas, carpeta de la galería `Pictures|Movies|Download/Nexbeat`), `index.html`, guía (portada con la imagen de meteoritos,
  «Siempre conectados, por cualquier camino.», sin botón en la portada) y `web/i.html` (republicada). NO cambiado a propósito: paquete
  `com.nexo.app`, prefijo NX, constantes de protocolo (`NEXO-MOVE1`, `NEXO-NET`, `NEXO-REQ`, `-NEXO` de Wi-Fi Direct), User-Agent,
  registros/diagnósticos, globals `NEXO_*`, nombre de contacto por defecto guardado ('NEXO' en main_chats). Si aparece «NEXO» visible
  en algún rincón, es un texto quemado que se escapó: cambiarlo. **Pendiente: revisar el CI de esta APK.** Sigue pendiente el tema
  «diagnósticos completos» (no va en esta APK).
- **28-11 México (Opus) — WEB y LOGO (pedido del dueño). OJO: nombre y logo DECIDIDOS están en el PRIVADO** (`negocio/NOMBRE.md`,
  `RUTA_LANZAMIENTO.md` A3, `icono_everbeat_final/`): nombre **Nexbeat** (26-11, lema «Todos para uno», «Nexbeat ID»), icono **F** (burbuja +
  órbita azul→violeta + latido naranja #ff2301). `web/index.html` (portada) ya dice Nexbeat; `web/privacidad.html` = copia de
  `sitio_nexbeat/index.html` (falta `[CORREO]` del dueño); `web/i.html` con estilo y logo F (texto aún Nexbeat); `web/logo.png` y
  `src/assets/nexo_logo.png` (logo de la guía) = icono F. **PUBLICADA en gh-pages 28-11 07:44 México** (portada con fondo de meteoritos `web/fondo.jpg`; falta `[CORREO]` en la política). Arranque (`nexo_splash.jpg`,
  `ic_splash_logo`): sigue la burbuja de trozos que el dueño eligió el 24-11 (no tocado: preguntar). Cambio de nombre DENTRO de la app:
  según NOMBRE.md va en la versión de tienda (A4); preguntado al dueño si lo adelanta.
- **28-11 México (Opus) — GUÍA DE BIENVENIDA REHECHA (pedido del dueño: «muy fea, no ayuda»), en NEXOCHAT con [skip ci]: va en la PRÓXIMA APK.**
  `src/ui/welcome_guide.js`: 10 pasos con escena animada (CSS) y color propio, consejos cortos con icono, barra de progreso tocable,
  «Saltar» siempre visible, deslizar/flechas; al cerrar (Saltar o ¡Empezar!) tarjeta «¿La necesitas otra vez?» con Ajustes → Diagnóstico y
  ayuda → Guía de bienvenida y «Entendido». Textos viejos borrados de los 5 idiomas (los nuevos, solo español). Ojo: `critical.css` esconde
  toda clase/ID que contenga «log», «debug», «toast» o «rem-» (por eso el logo va en `.wel-mark`). Prueba `welcome.js` ampliada.
- **SIGUIENTE TEMA (pedido del dueño 28-11 06:20, sesión nueva): DIAGNÓSTICOS COMPLETOS.** Dueño: «el diagnóstico debe salir completo,
  no debes tener dudas sobre un diagnóstico». PORQUÉ: sin contexto (red, señal, a quién) no se puede explicar un fallo; el 27-11 él solo
  tenía datos móviles con muy mala señal y el diagnóstico no lo decía. Qué falta (visto en el diag. S24 3172 de 05:59):
  (1) **destinatario**: la línea de tiempo dice «→ ?» (5 msgs failed 20:54 → pending 22:37). Causa probable: `diag_state.js` `_nxOfMsg`
      solo acepta `nx…` y los de GRUPO no tienen nx → mostrar «grupo X (n miembros)» o el nombre/ID; nunca «?».
  (2) **hora/fecha** en todo: fecha si no es hoy; en el RESUMEN, hora de los fallos con causa y de los síntomas (primera/última) y
      franjas horarias, no solo totales.
  (3) **red y señal** en el momento y a lo largo del día: tipo (Wi-Fi / datos y si es 4G/5G/3G), intensidad (dBm y nivel 0–4) de Wi-Fi
      y celular. Nativo sin permisos nuevos: `TelephonyManager.getSignalStrength().cellSignalStrengths` (clase Lte/Nr/Wcdma/Gsm = tipo;
      `dbm`, `level`), Wi-Fi `NetworkCapabilities.signalStrength`/`WifiManager.connectionInfo.rssi`; muestras al cambiar de red y cada
      ~1 min (también en segundo plano, en NetBg), en el ESTADO, junto a cada fallo de internet y en el resumen («datos 4G mala señal
      −112 dBm 3 h 10 min»). Cada fallo de internet/relé con la señal de ese momento.
  (4) repasar el resto del diagnóstico con la misma vara (ej. Jump 447 fallos: a quién y cuándo; los «sin ✓✓ aún»: cuáles).
  Va con prueba en tests/sim (diagplus) y prueba Kotlin; junto con lo ya acumulado (solicitudes arriba, evAt) = UNA APK.
- **28-11 06:10 México (Opus) — diag. falso «enlace_abre_cierra» (S24 3172):** los avisos de enlace llegan juntos al volver de segundo
  plano y contaban como caídas recientes. Nativo: `evAt` en onDeviceDisconnected (`NexoBlePlugin.notifyListeners`); app: `_noteLinkFlap`
  cuenta con esa hora (diagplus D5c). En NEXOCHAT con [skip ci]: PRÓXIMA APK. **Sin `[RUTA-SOMBRA]` todavía en diagnósticos** (hacen falta
  diagnósticos completos, no resúmenes, de la 3172 tras mandar por internet).
- **28-11 20:00 México (Opus) — SOLICITUDES ARRIBA DE LA LISTA (pedido del dueño), en NEXOCHAT con [skip ci]: va en la PRÓXIMA APK.**
  `src/ui/req_cards.js`: la solicitud (y la invitación a grupo) sale arriba de los chats con Aceptar / Eliminar ahí mismo; brilla 3 veces
  (~2,7 s) al llegar y al volver a la app, luego fija con borde (el dueño aceptó: nada de parpadeo continuo); > 3 → «Ver todas (N)»;
  aceptar abre el chat con «Saluda a {nombre} 👋» en la caja («te escribió»: sin saludo; grupo: abre el grupo). Prueba `reqcards.js` en ci.js
  (contraprueba 3172 falla todo). NOVEDADES: bloque 3172 pasado al historial y bloque nuevo con esto.
- **28-11 noche (Opus) — FASE 1, TERCER BLOQUE HECHO y subido a NEXOCHAT en UNA APK (con los 3 arreglos de la 3172).**
  (1a) Módulos puros `src/core/ruta/`: `motivos.js` (listas cerradas A.6/B.2.4/B.4.1 y la respuesta de un relé → ErrorCamino),
  `contacto_ruta.js` (lugar con los 120 s CERCA→LEJOS, despierto APP/NATIVO/DORMIDO, toques degradados, permanencia 60 s y freno de
  oscilación), `calendario.js` (estados B.4.1, esperas con azar completo, ≤ 3 intentos/carril/h y modo lento, OCUPADO sin castigo,
  PAUSADO(SIN_CAMINO) con 0 intentos, toques 0/2/10/30/120 min, republicar solo por RELE_PERDIO/LISTA_NUEVA/CADUCA, plazo de archivo POR
  AVANCE (60 s sin byte nuevo) y `desde`, juntar, cupo ≤ 6 sobres/min por contacto, testigo app/nativo y diario que se une) y
  `reles_puntos.js`. Banco `tests/sim/mundo/` (escenarios 5–10, 20, 21, 26, 29–33, 35 VERDES; contraprueba: sin juntar fallan 9 y 10)
  y vectores `tests/vectores/calendario.json` = `RutaCalendario.kt` (`calvectores.js` y `RutaCalendarioTest.kt`, 9/9 aquí).
  **Ojo:** el calendario y el estado por contacto NO mandan todavía en la app (contrato D.3: primero la sombra en teléfonos reales).
  (1b) EN LA APP: **puntuación de relés** (aceptación, tiempo hasta el OK, castigos 24 h; ordena los destinos; línea «[NET] Puntos de los
  relés» cada 10 min); **cupo a la mitad 1 h tras un límite** (30/min 5 min → 300/min 1 h → vuelve en otra hora; `cupoPorMin`);
  **toques degradados** (el nativo anota si Android bajó el toque a normal, la app lo anuncia `td` en el saludo y quien envía solo
  toca para llamadas y el primer pendiente hasta que él dé señales o 30 min). Del dueño: el retraso del diagnóstico emparejado ya no son
  15 s fijos: espera a que `diag.js` tenga leídos la sesión anterior y el registro nativo (mín. 3 s, tope 15 s). Contrato §B.4.2 corregido.
  **NO HECHO (dicho claro):** juntar textos en UN sobre en el cable (cambia el formato y el nativo debe entenderlo para los avisos con la
  app cerrada: va en su propia APK, con el límite semanal fresco; la lógica ya está en `calendario.juntar`/`RutaCalendario.juntar`);
  «llegó» de la puntuación (falta unir ✓✓ con el relé donde se publicó); quitar el PARCHE del zombi falso (fase 2 Bluetooth); «el
  calendario manda» por internet (después de ver `[RUTA-SOMBRA]` en diagnósticos reales). Qué mirar en los diagnósticos: `[RUTA-SOMBRA]
  resumen` (≥ 95 %), `[NET] Puntos de los relés`, `[WAKE] … DEGRADADOS`, «Cupo de los relés … uno cada» tras un límite.
- **27-11 17:55 México (Opus): CI 3171 FALLÓ (bigresume, netsilence, netsmall: archivo por internet a quien estaba callado/dormido no
  llegaba nunca). Causa: «republicar el MISMO evento»: el relé no reenvía en vivo un evento que ya tenía. Arreglo: el mismo evento solo
  si NINGÚN relé lo guardó la vez anterior (`republicar.js` `guardado`, `net_link.send`). Subido con los 2 arreglos de abajo = APK siguiente.
- **27-11 17:10 México (Opus): 2 arreglos de diagnósticos de la 3170, en NEXOCHAT con [skip ci] (van en la PRÓXIMA APK, no en la 3171):**
  (a) zombi falso del S23 con el HONOR: el Dedup cerraba el enlace repetido y el ping que iba por él contaba como «medio muerto»
  (`ble_connections.js`; prueba `pingdedup.js`, contraprueba en 6fcb8ad). (b) diagnóstico «par:» pedido con la app recién abierta salía
  sin registro nativo ni sesión anterior: ahora espera 15 s (`autodiag.js` BOOT_WAIT_MS; `diagplus.js` D4b). NOVEDADES no hace falta (interno).
- **27-11 noche (Opus): ENCARGO DEL 27-11 tarde HECHO Y SUBIDO a NEXOCHAT (APK siguiente a la 3170; revisar su CI en una sesión nueva).**
  1. Cabecera «propuesta B»: foto = visor (`chat_info.js` `openPhotoView`; grupo con «Cambiar/Quitar foto» si puede editar); nombre › =
     «Información» (`openChatInfo`: 1-a-1 con nombre editable, Nexbeat ID y opciones del chat; grupo = `openGroupSettings(gid,{title,extra})`
     con las opciones del chat arriba). Sin rueda (`refreshGroupGear` solo la quita). El bloque del nombre (`#chat-contact-info`) es el
     botón; el `<textarea>` queda de solo lectura. «Cambiar nombre» del ⋮ abre «Información» con el campo listo. Prueba `cabecerachat.js`.
  2. Tarjetas en la lista (`nexo_theme.css`: fondo 4 %, aro 1 px, radio 14, 6 px): a 360 px caben 8 filas (antes 9). Prueba `tarjetaslista.js`.
  3. Tarjeta de un miembro (`member_card.js`): desde su nombre en un mensaje del grupo o en la lista de personas; contacto → Mensaje /
     Llamar / Info; no contacto → Agregar. Pruebas en `gruposadmin.js` y `cabecerachat.js` (M1).
  4. Fase 1 internet, 2.º bloque: **HECHO** modo sombra (`src/core/ruta/elegir.js`, anotado en `ble_send._rutaSombra`: líneas
     «[RUTA-SOMBRA] … elegiría X / se hizo Y» y un resumen con % cada 20) y **republicar el MISMO evento** al reintentar por internet
     (`src/core/ruta/republicar.js` en `net_link.send`; «duplicate» del relé = guardado). Prueba `rutasombra.js`.
     **NO HECHO (decisión técnica, se le explicó al dueño):** juntar textos en un sobre (cambia el formato en el cable) y quitar la red
     de seguridad +10 s y las ventanas ×8 por internet: según el propio contrato (D.2/B.4.5) se quitan cuando el CALENDARIO manda; hoy
     son lo que despierta a un teléfono dormido. Siguen para el bloque del calendario (después de ver la sombra en diagnósticos reales).
  Qué mirar en los diagnósticos de esta APK: líneas `[RUTA-SOMBRA] resumen` (meta ≥ 95 % iguales) y `[NET] reintento … republico el mismo evento`.
- **APK 3170 PASÓ (27-11 13:34 México)** con todo lo de abajo (fase 1 relés + ráfagas + fotos con ajuste + eliminar para todos en grupos + lo de Austin).
- **28-11 (Opus) — FASE 1 INTERNET, PRIMER BLOQUE HECHO (relés):** política de relés ÚNICA app/nativo
  (`src/core/ruta/politica_reles.js` = `RelayPolicy.kt`, mismos vectores `tests/vectores/politica_reles.json`; `politicareles.js` y
  `RelayPolicyTest.kt`). (a) **anuncio cifrado de dónde leo** en el saludo (`lr`, app y nativo; se guarda en `state.peerLee`, caduca 24 h, solo
  relés de mi pool); (b) **a un contacto se le publica solo en los relés que él lee** (también una reserva que yo solo escucho) y el ✓ sale
  solo de ellos; con los suyos en pausa/cerrados queda ⏳ sin mandar («en espera», `_resendWaitErr`); sin anuncio, como antes (`leeen.js`,
  caso 21:53); (c) **el nativo escucha TODOS** (se quitó `CELL_READ_RELAYS = 2`, ahora 99 como la app) y también los de reserva que la app solo
  escucha (`lo`); (d) **el nativo respeta el «OK false»** (pausa por relé como la app) y **las pausas se comparten** en los dos sentidos
  (`cool` en netBgConfig y en netBgDrain); (e) el nativo publica con la misma política (`targetsFor`; `NetBgRelesTest.kt`). NOVEDADES escrito.
  **Y del dueño 28-11 (misma sesión):** fotos de perfil y de grupo con AJUSTE (mover, acercar, alejar hasta verla entera; fuera, la
  foto desenfocada; 384 px, ≤ 60 000 car.: `avatar_crop.js`, `fotoajuste.js`); **eliminar para todos en grupos** (acción con `g` a cada
  miembro, solo vale si lo escribió él, también si llega antes que el mensaje: `editar.js` E11). Fotos del chat sin tocar (1280–1600 px, sin recorte).
  **Diags 27-11 09:45–09:47 (3167):** los «no» de una RÁFAGA de sobres contaban uno por uno («banned 37.ª vez → 7200 s», primal «210.ª
  vez»): ahora cuentan como uno (`LIMIT_BURST_MS` 5 s, en JS y Kotlin; también destapaba el fallo intermitente de `acuses.js` G).
  **Austin (nx1905c1ee), diag 09:46:** había perdido a sus contactos (solo 1): confirma sin firma al S24 y sus fotos al grupo quedan sin clave
  para 4 miembros. HECHO (dueño 28-11 «agrega lo de Austin»): `ack_lostme.js` pide el kx (≤1/10 min) y avisa al usuario 1 vez/día; `lostme.js`.
  **Falta de la fase 1** (contrato §D.3 1a/1b): módulos `contacto_ruta/elegir/calendario` + banco `tests/sim/mundo/` + modo sombra
  `[RUTA-SOMBRA]`; republicar el MISMO evento (no re-cifrar); juntar textos en un sobre; el calendario manda en lo de internet (quitar
  red de seguridad +10 s y ventanas ×8 por internet); puntuación de relés; cupo que baja a la mitad 1 h tras un límite; toques FCM degradados.
- **PREGUNTAS DEL DUEÑO SIN RESPONDER (página de privacidad de Nexbeat, de la sesión cerrada del 26-11):** (1) correo público de contacto
  (uno solo para la app); (2) crear repo público `nexbeat` en GitHub (luego Settings → Pages → `main`/raíz) y avisar para subir la página;
  (3) ¿pasar `nexo-private/diagnosticos/diagnosticos.json` (con Nexbeat ID) al repo privado? Recomendado: sí (la política dice que se guardan en privado).
- **DECISIÓN DEL DUEÑO 28-11 ~07:00 México — CONEXIONES SÓLIDAS, UNA A LA VEZ** (tras `docs/historial/AUDITORIA_CONEXIONES_28-11.md`: las 4 áreas
  «parchado/frágil»). Orden aprobado: (0) contrato común de los caminos + diseño del cambio entre caminos EN PAPEL
  (`docs/CONTRATO_CAMINOS_28-11.md`, en curso) → (1) internet → (2) Bluetooth (`docs/PLAN_BLUETOOTH_28-11.md`, en curso) → (3) Wi-Fi
  Direct → (4) Wi-Fi local → (5) programar el cambio entre caminos. Cada fase: plan escrito que revisa el dueño, batería de escenarios
  en tests/sim, APK que funciona, medidas en teléfonos reales; lo viejo que sobra se quita al terminar la fase. Conservar lo que sirve.
  El dueño exige opinión honesta y objetiva (decirle cuando se equivoca, con razones), no darle la razón.
- **28-11 ~01:20 México (Opus): SUBIDA UNA APK CON TODO lo pedido («sube todo» menos lo de Fable): arreglos 1–6 + guía de bienvenida al día
  (10 diapositivas, 5 idiomas) + revisión visual severa a 360 px (archivos con nombre largo, contraste de hora/✓, toques ≥ 44 px, ⋮ que no se
  cerraba) + del plan §6: quién ve mis estados (`estadopriv.js`), mensajes temporales (`chat_disappear.js`, `chatdisappear.js`), encuestas
  (`poll.js`, `polltest.js`) + plan §0 parcial: deslizar abajo en el chat ACTUALIZA, ya no cierra (`chatpull.js`). CI 3164 FALLÓ (8 pruebas: cupo demasiado bajo para archivos grandes, i18n > 1000 líneas, escucha de reservas con relé propio, 3 pruebas a actualizar); arreglado y resubido: 3165 PASÓ. 3166 = + arreglo 1 también para lo que este teléfono guarda para otro y sale por internet (caso exacto del diag. 23:33). **APK 3167 PASÓ (28-11 06:54 México; la 3166 se canceló) — es la buena: arreglos 1–6 + puente por internet + cupo solo de lo pesado + guía + revisión visual + estados privados + temporales + encuestas.** Planes: `docs/historial/AUDITORIA_CONEXIONES_28-11.md`, `docs/CONTRATO_CAMINOS_28-11.md`, `docs/PLAN_BLUETOOTH_28-11.md` **Respuestas del dueño YA DADAS (en el §E del contrato).** SIGUIENTE SESIÓN (nueva, contexto limpio): **FASE 1 — INTERNET**: leer `docs/CONTRATO_CAMINOS_28-11.md` §A, §B.4–B.5, §C y §D.3 (fase 1); empezar por el modo sombra (el enrutador calcula y anota «[RUTA]» sin mandar), la política de relés única que el nativo recibe ya calculada (NetBg.kt: hoy 2 relés con datos, sin reservas, ignora OK:false/castigos), anunciar dónde leo (cifrado), ✓ solo si lo guardó un relé que el otro lee, el banco `tests/sim/mundo/` con los escenarios de internet. Archivos grandes lejos: WebRTC directo (Tor solo respaldo).**
  **Decisiones visuales para el dueño (no tocadas):** ✓✓ celeste poco contraste; nombre de grupo largo con 3 botones se corta; casillas a la
  izquierda vs. derecha en Seguridad (¿interruptores?); hora 12 h vs 24 h; Estados con fondo negro puro y sin título; píldora de llamada en 2
  líneas; insignia «1» del + blanca sobre naranja. **Queda del plan (para el límite fresco):** §0 sincronía completa, §1–5, §6 notas de vídeo,
  ubicación en vivo y quitar X/atrás restantes, §7 traducción; juntar textos en un sobre y avance nativo de Wi-Fi Direct/L2 (con el enrutado).
- Lo anterior (arreglos 1–6 del 28-11 madrugada y más viejo): `docs/historial/ESTADO_traspaso_hasta_2026-11-28.md`.
- (Pasado del TRASPASO el 29-11 08:00; era la viñeta «EMPEZAR AQUÍ» de las 06:25.)
- **29-11 06:25 México (Fable) —** APK subida a NEXOCHAT a las **06:23** (commit `e171543`; CI ~100 min: **revisarlo
  hacia las 08:10**; si falla, arreglar eso primero). **Lleva TODO: lo de la madrugada + la FASE 1b entera.** La subida de las 04:38
  (CI 3180) FALLÓ sin sacar APK por UNA prueba: `diagtend.js` buscaba `diagnosticos.json`, que desde hoy vive en el repo privado y en
  el CI no está (aquí pasaba porque el privado está clonado al lado). Corregido: si no está, prueba solo con el ejemplo.
  Batería local completa de la 1b: 3 fallos reales, corregidos y repetidos en verde con las cercanas: (1) de la APP: el reenvío por
  «causa APP» (el contacto acaba de saludar) pedía un toque FCM de más y gastaba el freno del siguiente mensaje → ahora va sin toque
  (`noWake`; `calnet.js` C4, `fcmwake.js`); (2) y (3) de las pruebas (`archivodoble.js` contaba la reentrada de «juntar»; `netmark.js`
  repetía un id ya guardado). Las 2 que fallan solo en este contenedor (Chromium): `fotocalidad.js` (pasa con
  `--disable-features=LocalNetworkAccessChecks`) y `estadovideo.js` (punto HEVC). Kotlin en verde.
  **SIGUIENTE (sesión nueva): revisar ese CI y empezar la FASE 2 de Bluetooth, paso 0** (ver viñeta «FASE 1b», al final).
  **Lleva** (todo junto, UNA APK): DOC2 «primeros 10 minutos», avance de la carga de estados (los dos del 29-11 madrugada, detalle en
  `docs/historial/ESTADO_traspaso_hasta_2026-11-29.md`) y lo de esta noche:
  1. **Relés, pausa por CLASE** (`politica_reles.js` + `RelayPolicy.kt`, vectores comunes; `net_publish.js`): el «no» de un relé a un
     sobre PESADO (trozo de archivo o ≥ 4000 caracteres) pausa solo lo pesado (`r.bulkLim`); a uno ligero pausa todo. «No» de política a lo
     ligero: se sondea a los 15 min → 30 → 60… 6 h (antes 6 h de golpe). «rate-limited»/«banned» pausan todo. El olvido cuenta desde el
     FIN de la pausa. Un solo clasificador (`motivos.deRele` usa `tipoLimite`; `policy`/`paid` como palabras enteras). Prueba `relepausa.js`.
  2. **Diagnóstico completo**: bloque «Relés (n):» con cada pausa (tipo, a qué afecta, TEXTO del «no», desde, hasta) y, en «Teléfono»,
     la señal (Wi-Fi en dBm, datos en barras 0–4, bajada/subida estimadas; nativo `PluginLog.kt`, sin permisos nuevos).
  3. **«Dónde leo» con versión** (`lv` en el saludo): la versión mayor gana aunque el reloj del otro vaya atrás; al cambiar mi conjunto
     se re-anuncia a TODOS tras un latido (15 s) (`_readsChanged`, lo llama `tick`). Prueba `leoversion.js`.
  4. **Puente «relé desconocido»** (`gw_link.js`, `GwServe.kt`): acepta cualquier relé que ofreció (10 min) o de su lista aunque no esté
     abierto; si de verdad no lo conoce, el «no» lleva su lista de ahora y el que pide sigue con ella. Pruebas `puenteoferta.js`, `GwServeTest`.
  5. **Foto de perfil en alta calidad** (pedido del dueño 28-11): el recorte sale también en GRANDE (hasta 1080 px, `avatar_crop.js`
     `renderCropBig`); se guarda aparte (`nexo_my_avatar_big.json`), el contacto la pide al tocar la foto (acción oculta `avg`) y llega
     como archivo oculto `avbig` por el enlace directo (igual que la media de un estado); se guarda (`nexo_avb_<nx>.json`) y los dos
     visores (lista y cabecera del chat) cambian de la chica a la grande. Prueba `fotogrande.js`. NO hecho: foto de GRUPO en grande.
  6. `run.js` fallaba a ratos (esperaba 1,5 s al contacto; el alta de cerca es una solicitud): ahora espera hasta 20 s. `welcome.js` al
     día con el texto del nombre del DOC2 («queda fijo»). `tests/sim/build.sh` acepta `NEXO_OUT=dev` (compilar aparte de `builds/wip`).


## Traspaso 30-11 ~03:30 (Fable) — cerrado por la APK 3186
- **30-11 ~03:30 México (Fable) — EMPEZAR AQUÍ. Manda `docs/DECISIONES_30-11.md`.** Rama de trabajo: `ccr-52985b3d-k98rfa`.
  **NO SE SUBIÓ APK: la verificación del paso 3 encontró dos fallos REALES sin cerrar** (regla del dueño: nada a medias; sigue
  valiendo la APK 3185). Todo lo hecho está en la rama, cada cosa en su commit `[skip ci]`.
  - **ABIERTO 1 — «tormenta de repetidos» (`resumeciego.js`, falla ~1 de cada 2 corridas; en la batería pasaba de suerte):** A y B
    enlazados, la app de B DORMIDA (`setFrozen`, su nativo vivo) y A con el Nexbeat ID menor. A abre su enlace de cliente con B; B no
    lo cuenta como enlace de A y, pasado `T_YIELD`, llama él; A corta esa llamada por «repetido»; B vuelve a llamar cada 5–10 s sin
    fin y los textos de A no llegan ni 90 s después de despertar B. Es el caso del Vivo/tablet. Visto: el nativo de B recibe la
    pregunta `lp` de A con `prueba=SIN_CLAVE` (B con 0 claves de pareja en su nativo en esa prueba); probé a contar esa pregunta
    como identificación (`LinkHost.lpRx`) y NO bastó: B siguió llamando → la causa está en otro sitio (¿`lpIn` identifica la dirección
    de conexión `aa81` y el deseo/visto es por la de anuncio `aa01`?, ¿el corte «suelta» de la app sobre un enlace que pidió «de
    paso»?). Reproducir: `NEXO_SIM_LINKLOG=1 node resumeciego.js builds/wip` varias veces (4 en paralelo) y mirar `[LINK A/B]`.
  - **ABIERTO 2 — llamadas a ciegas (`puente5.js`: 41–113 s, tope 40):** a un contacto que se alejó se le llama mientras conste
    «cerca» (2 min desde su último anuncio), 12 s por intento, y con una sola llamada en el aire los puentes de Jump no entran.
    Arreglo probado: regla en `LinkDial` «tras fallar la CONEXIÓN no se le llama hasta verlo en un anuncio posterior» (commits
    `3cda483` y `81192c7`, Kotlin + gemelo + vectores; `puente5` baja a ~23 s). **Retirada** porque al dejar libre la única llamada
    en el aire hace salir SIEMPRE el ABIERTO 1 (antes lo tapaban esas llamadas a ciegas). Orden: cerrar el 1, volver a poner la regla.
  - **Hecho y comprobado (se queda):** paso 5 (app cerrada = misma máquina; al abrir la app se ADOPTAN los enlaces de cliente listos:
    `RelayGattCallback`, `adoptClientLink(sFrom)`, `SinAppLinks.handOver`; `clientesigue.js` con contraprueba; NO hecho: `BleSinApp` no
    corre `LinkHost`; la adopción NO está probada en teléfono); el deseo de paso que no se retiraba (`ble_link_view.js`, `passfar.js`);
    el puente pregunta a los Nexbeat de paso en cuanto quedan listos (`gw_link.js`); vídeo que salía DOS veces (`main_chats.js`,
    `hddoble.js`); `NOVEDADES.md` escrito; diagnósticos del 29-11 apuntados en el privado.
  - **Pruebas que fallaban por la propia prueba (arregladas):** guarda de capas; `blobdup`, `blobe2e` y `estadosbig` (tras
    `_closeAll()` el cierre de cada relé repone su reintento a ~2 s y el teléfono vuelve solo a internet: **41 pruebas usan ese
    patrón** y pueden fallar por tiempos; arreglo general posible: que el cierre no acorte una espera más larga ya puesta); S8 de `lpvida`.
  - **Aquí NO pasan (con el código de la 3185 tampoco: es el contenedor):** `fotocalidad.js` (tramo internet) y `estadovideo.js`.
    Sin mirar aún: «3216 llamada en llamada» falló en la 2.ª batería (¿tiempos?).
  - **Dos baterías completas corridas** (paso 3 tal cual: 459 ✓ / 8 ✗; con arreglos + paso 5 + regla: 6 ✗, todos explicados arriba).
