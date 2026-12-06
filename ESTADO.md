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

## Dónde estamos (actualizado: 2026-12-05, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-04.md` (grep, no leer entero).
- **06-12 tarde, sesión «Nuevas tareas pendientes»: fallo del Vivo al agregar de cerca (diag. 3232) ARREGLADO DE RAÍZ.** Causa: mientras
  dos teléfonos se agregan, uno ya tiene al otro como contacto (firma la prueba de vida `lp`) y el otro aún no (su aceptación no le llegó):
  éste contestaba sin firma → «no probó ser él» (MALA → idFail) → enlace bueno SIN DUEÑO → LinkDial llamaba por la otra dirección (la del
  anuncio «Agregar») → 2.º enlace MTU 23 → ble→ninguno. Los puntos (1) y (3) del diagnóstico eran efectos de esto. Arreglo en dos partes:
  (a) claves de «agregado de cerca en curso» (solicitud mía o suya ≤ 10 min, llave dicha de cerca) en una lista APARTE del nativo
  (`NexoBlePlugin.addKeys`, `setAddKeys`; JS `_addKeysList`/`_pushAddKeysIfChanged` en `ble_startup.js`): SOLO para CONTESTAR firmado a
  quien ya firma (`linkSign`); mis preguntas van solo con la de contacto (`linkSignAsk`): firmar al preguntar creaba el hueco al revés
  (reconecta S17); no hacen contacto (ni ✓✓, ni app cerrada, ni «hay claves»). (b) una pregunta que salió SIN firma y cuya respuesta
  llega ya con clave se juzga sin clave (`LinkLp.check(askedSigned)`, `LinkHost.lpUnsigned`; gemelos `link_lp.js`/`native_mock.js`):
  antes «no probó ser él» → el otro llamaba sin fin y se le cortaba por «repetido» (btcopias). Prueba `agregarmedias.js` (roja con la
  base: 2 MALA, SIN_ENLACE, 2 direcciones; verde: 0 MALA, LISTO, 1; contraprueba sin (a) → roja); btcopias y reconecta S17 3/3.
  Falta: apuntar el diag. 3232 en el privado. Entregado a la coordinadora (NO se sube a NEXOCHAT: lo integra ella). El nativo de ccr-22158a93 (corta el enlace sin dueño si hay otro
  probado) es compatible. **Idiomas nuevos** (lista abajo, punto 2): son ~14 × 90 KB → con el dueño dormido, en agentes por idioma, y
  antes cargar cada idioma aparte (hoy van TODOS en el paquete inicial: 5 × 90 KB; con 19 serían ~1,7 MB al abrir) + RTL del árabe.
- **06-12 tarde, sesión «medir caminos y multimedia»: HECHO, solo docs.** (1) Medidos TODOS los caminos sobre la rama ccr-22158a93
  (`docs/CALIDAD_CAMINOS.md` §7–§12): Wi-Fi local 47 %, WD 45 %, puente 50 %, `net.gw` 52 %, cambio entre caminos 59 % (BT 49 %, internet 58 %).
  Lo común (§12): errores tipificados solo en BT (`deLan`/`deWd`/`SALTO_FALLA`, un paquete chico), gemelo Kotlin en 1 en todos, pruebas
  fuera del CI (`lan`, `wifidirect`, `jump --stranger`, `gwblip`). **Fallo hallado:** `calidad_live.js:208` mira `typeof wdx.busy === 'function'`
  y es booleano → «WD ocupado» nunca se avisa (§8 M12b). `elegir()` aún tiene ~11 sitios fuera (§11 C1). Al integrar `ccr-242968a6` (WDP_*),
  re-medir WD M1b/M9b. (2) **Paquete multimedia DEFINIDO** en el privado `TABLERO.md` §3b: M1 tiempos por etapa de envíos largos →
  M2 fotos AVIF en Kotlin (solo a quien anuncia que entiende; si no, JPEG) → M3 GIF → vídeo en bucle; cada uno con prueba roja antes.
- **06-12 DÍA, sesión «Estatus sesiones anteriores» (cerrada al 20 %): TODO en la rama `ccr-22158a93-fd9kk9` (pusheada), AÚN NO en NEXOCHAT
  ni APK.** Hecho y fusionado ahí: presencia (b) 2 copias, (d) grupo con un sobre (`net_grp.js`, `group_sobre.js`), (e) cupo con prioridades
  (`doscopias`, `gruposobre`, `cupoprio`); chats > 2000 (`vault_messages.js` vivo + bloques; `chat2000`, `chat2000ui`); esperas eternas BT
  (5 puntos, `esperas.js`; lista `seek` en NetOutbox, `_calAfterPause`, LinkDial no corta enlaces con dueño, paquete «acks», duplicado
  sin identidad se corta); MANDO ÚNICO `elegir()` (`src/core/ruta/`, `mando.js`, diag. v2 `diag_v2.js`); pulpo rediseñado (b8291af, a6a18f5).
  **Recuperado** lo de la sesión «Diagnósticos y análisis de fallos» (cortada por el límite semanal 05-12 23:40, NO se perdió): rama
  `ccr-242968a6-zd8dal` (Fénix fase 3 completo, diag. 03–05-12, 19 parches de caminos; 2cf04d6 = WIP de su fusión).
  **Agentes que seguían en ESTA sesión al cerrar (no archivarla hasta que terminen; al terminar, esta sesión los junta y sube a su rama):**
  (1) integrar `ccr-242968a6-zd8dal` en la rama (UN solo decisor: `elegir()`, quitar `elegirCamino` duplicado; terminar WIP 2cf04d6);
  (2) arreglar pruebas que YA fallaban en la base 066fc21: `gruposbuzon` (A_baja_la_copia), `puente2`/`caminos` (vuelta por el puente,
  null), `blobajeno` (sin_publicar); intermitentes `encuestas 3361`, `volverlinea`, `releprop`; (3) M1c paso B (ScanPlan decide) +
  **decisión del dueño 06-12: la búsqueda BT calmada PARA a los 30 min**; (4) seguridad aprobada por el dueño: `e2e:true` falso en
  `ble_receive` con «E2:» y etiqueta del sobre de grupo SECRETA (de un secreto de los miembros, cambia al cambiar la lista).
  Siguiente: con (1)–(4) verdes → prepush limpio → NOVEDADES → push a NEXOCHAT → UNA APK. Luego: medir caminos (CALIDAD §2), paquete
  multimedia (definir en TABLERO del privado), prueba cerrada AAB, idiomas. Dueño: revisar propuesta de cobro §4. Pendiente nativo:
  2 copias/prioridades/etiqueta de grupo en RelayPolicy.kt/NetBg; ✓✓ de grupo juntas (sin diseño).
- **06-12 (sesión «pulpo, Enter y conteo de relés»), pedidos del dueño HECHOS:** (1) deslizar abajo en la lista de chats = pulpo
  (`src/ui/pull_pulpo.js`, SVG propio con los colores del logo; `estados.js` attachPullRefresh sin host): se abre el hueco, los
  tentáculos se estiran hacia abajo con el dedo, al soltar giran en rueda y se cierra al callar los relés (0,9–1,2 s); colores originales siempre (fuera de `sol_pintor`), ojos del color del fondo (claros en modo sol); la pantalla de
  Estados (con host) sigue con texto. (2) Diagnóstico: «Respuesta de los relés (última hora)» por relé (guardó / limitó / rechazó /
  sin respuesta) y «Desde que abrió la app» por clase (guardados en algún relé / enviados) (`net_publish.js` _relayResult/_resLine,
  llamado desde el OK en `net_relays.js`). (3) Enter del teclado = salto de línea, no envía (`app_setup.js`, `enterkeyhint="enter"`).
  Pruebas `conteorele.js` y `enterpulpo.js` (rojas con 821e67f, verdes; en `ci.js`).
- **06-12 diag. manual S24 3229 (05-12 19:34), sesión «NEXO diagnostic log»:** 2 fallos reales arreglados, **APK 3231 VERDE** (05-12 21:26 México, e1194c5):
  (1) un NACK (el otro pide trozos) ya olvida la marca «guardado en un relé» de esos trozos: el grupo a Marcos se abortaba en bucle sin
  republicarse (`chat_stream.js` handleNack; `reenvionet.js` nack_*); (2) «vuelvo a pedir a los relés» pide a cada relé solo desde su vuelta
  anterior −10 s (9090 de 9616 eventos bajados eran repetidos; `net_relays.js`; `resyncrepetido.js`). Relés llenos por saludos ×465/h
  (Stefany 173 s «en espera»): diseño nuevo de presencia (un aviso por persona, saludo por acción, sin contestar, prioridades del
  dueño: mensaje y saludo intocables, sincronía lo primero que se recorta) y grupos con un sobre para todos, medidos con
  `tools/modelo_trafico.cjs` (validado: 494 vs 580 medidos); **APROBADO por el dueño 06-12 ~21:45 México (`docs/PRESENCIA_RELES.md`, plan a–e).**
- **06-12 noche, sesión «Optimización ExoChat»: pasos (a) y (c) HECHOS, en NEXOCHAT SIN APK** (`src/net/net_pres.js`: un aviso de presencia
  por persona, reemplazable, llave en el primer sobre/saludo; saludos solo por acción; sin contestar salvo la pregunta de abrir el chat;
  ni saludos a dormidos). Pruebas `traficoreles.js` (3231: 1110 saludos/h con 30 contactos, pico 31/min → ahora 24, pico 4) y
  `presenciae2e.js` (ido en 0,3 s, vuelve en 0,3 s sin saludos), rojas con la 3231, contrapruebas rojas. **Sigue: (b) 2 copias, (d) grupo
  con un sobre, (e) cupo con prioridades** (detalle y notas: final de PRESENCIA_RELES.md). Al terminar todo: juntar y UNA APK.
- **EN CURSO 05-12 19:15 México (sesión «Diagnósticos y análisis de fallos»): 4 agentes en worktrees (`.claude/worktrees/agent-*`, una
  rama por agente, SIN push):** (1) Fénix fase 3 puntos 4–5 (guardianes 1 BT + resto internet, K = K_bt ⊕ K_shamir, PIN con 1
  contacto, aviso 24/48 h con «No fue él»); (2) Fénix fase 3 puntos 1–3 y 6 (primera pantalla, copia SAF con contraseña, Block
  Store, cuenta con restos); (3) diagnósticos 03–05-12 a fondo (151 cambio_camino, miniatura, botones) + diag. manual S24 3226
  19:05 (archivos de grupo 95 %, Katy sin ✓✓, calidad «caído» a todos tras corte de 0,6 s, firma de sincronía inválida, ráfaga de
  saludos y límites de relés); (4) arreglo de los 19 parches de la auditoría de caminos (WD con contacto solo por internet,
  dos medidores de calidad LAN, blip del puente en GwServe.kt, orden único de caminos, reintentos WD a ciegas…). Al terminar:
  fusionar en NEXOCHAT, prepush, una APK. Diag. 19:05 «avisos sin mensaje»: pedidos ocultos de estado de grupo de builds
  3212/3218 (arreglado al enviar en la 3225); falta quitar el aviso al ver que era interno (lado receptor).
- **FÉNIX FASE 3 — APROBADO por el dueño 05-12 ~13:50 México («Sí, hazlo»), PRIMERO de lo pesado a las 2:00** (diseño completo:
  `docs/FENIX.md` §Fase 3). Caso: reseteo/reinstalación en el MISMO teléfono y recuperar con pocos contactos; requisito: rápido como la
  primera instalación. Partes: (1) primera pantalla «Crear cuenta / Ya tengo cuenta» (busca copia del teléfono → Google → Fénix);
  (2) copia con contraseña de la cuenta (fuera del teléfono de la app): tras reinstalar, Android 13+ no deja leer un archivo de la
  instalación anterior sin el selector (SAF `ACTION_OPEN_DOCUMENT`, un toque); al crearla, `ACTION_CREATE_DOCUMENT` + permiso
  persistente para refrescarla sola; (3) Google Block Store (Kotlin, `play-services-auth-blockstore`, `setShouldBackupToCloud`), solo con
  servicios de Google; probar que sobrevive a desinstalar; (4) guardianes 1 en persona (BT, obligatorio) + 3 por internet, ajustado
  a los contactos (3→1+2, 2→1+1, 1→en persona + PIN de Fénix) y un toque para confirmar; (5) la cuenta se usa YA; aviso 24/48 h a los
  contactos con «No fue él» (teléfono anterior o cualquier guardián) que revoca la llave nueva; (6) teléfono usado: «Crear cuenta»
  reemplaza la copia vieja preguntando antes. Base de código: `src/fenix/fenix.js` (serializa la cuenta), `shard_crypto.js`,
  `welcome_guide.js`; `allowBackup=false` en el manifiesto. Prueba roja antes en `tests/sim` (reinstalar = mismo teléfono sin datos).
  Pruebas reales del dueño: S23 desinstalar/reinstalar SOLO cuando esté en la APK.
- **05-12: APK 3225 (avisos vacíos de grupo, c81ae7f) y 3226 («solo administradores», 9d965e2) VERDES.** El dueño volverá a pedir los
  correos en el grupo con la 3226 instalada.
- **PENDIENTE (aprobado por el dueño 05-12 ~10:15 México), en sesión nueva tras el reinicio semanal (dom 6-12 2:00 México):**
  1. ~~Aviso Bluetooth + recomendación~~ **HECHO 05-12 tarde** (APK 3227 ROJA por `gruposadmin` B_al_dia: quien contesta un pedido del
     estado de grupo usaba 60 s para «Q» y «q» juntos → el 2.º pedido sin respuesta; `_pushState` force ahora 1 s, `grupopide.js` roja/verde; va en la 3228). **3228 ROJA** por `pongclave` (prueba que cruzaba la medianoche UTC: reloj fijo a las 08:00, arreglada) y
     `solicitudcerca` N5: FALLO REAL de antes (también en la 3226): una solicitud de cerca la borraba cualquier «aceptada» por internet
     con llave sin comprobar; ahora solo la cierra la aceptación con la llave dicha de cerca o el usuario (`ble_links.js`, N5 determinista
     roja/verde). **Auditoría 06-12 (dueño: «¿robusto o parche?»):** el arreglo de presencia oculta de la 3229 (`net_link.js`) era PARCHE
     (podía retrasar el paso a Bluetooth con la app detrás): REVERTIDO; el arreglo va solo en el diagnóstico (`calidad_live.js`, `calidad.js`
     Q14b; `volverlinea.js` P3 ahora exige que la red SÍ lo dé por caído). **APK 3229 VERDE** (05-12 19:03 México; aún con el parche, lo quita la siguiente). **APK 3230 VERDE** (05-12 20:12 México): solicitud de cerca de raíz + parche revertido. Hecho: `src/ui/bt_aviso.js` (aviso con
     «Activar Bluetooth» → Kotlin `requestEnableBluetooth`, `ACTION_REQUEST_ENABLE`; al encenderse busca sola, 2 min máx.; «Ahora no» no
     busca), recomendación `guia_p4b` en el paso «cerca». Prueba `tests/sim/btaviso.js` (roja con la 3226, verde) + `guia.js` G7.
  2. **Idiomas nuevos, TODOS de una vez** (dueño): alemán, indonesio, hindi, ucraniano, ruso, turco, vietnamita, tailandés, filipino, árabe
     (RTL: voltear la interfaz), japonés, coreano y chino (tradicional; simplificado opcional). Cada uno = `xx.js` + `xx_b.js` en
     `src/ui/i18n/` (mismas claves que `es`), en `LANGS`/`LANG_NAMES`/`TABLES` de `i18n.js`, `i18n_audit --strict`, bloque de NOVEDADES por
     idioma si aplica y la ficha de Play (privado `PLAY_FICHA/FICHA.md`, línea «Disponible en…»). Aviso al dueño: revisión de un nativo
     antes de publicar. Mucho texto (~85 KB por idioma): repartir en agentes por idioma.
  **ORDEN para las 2:00 (dueño 05-12 tarde, CORREGIDO): LO PESADO PRIMERO**, que es la prioridad: la lista «DOMINGO 06-12» de abajo
  (diagnósticos/pruebas del dueño → esperas eternas → chats > 2000 → mando único `elegir()` + diag. v2 → medir Wi-Fi local/WD/puente/
  `net.gw` → M1c paso B → multimedia) + prueba cerrada (AAB). Los idiomas (2) y el aviso BT (1) NO van primero: en agentes, de fondo,
  sin frenar lo pesado. COBRO: propuesta ESCRITA (privado `negocio/COBRO_Y_EMPRESAS_2026-12-05.md`; Fundador «paga lo que quieras» y beneficios ya
  decididos); faltan sus respuestas a §4 (empresas fuera de la app, límites 10 personas / grupos de 100, funciones de pago, precios). Correos: los revisa el dueño.
- **05-12 diag. S24 3226 (14:42, Jenny net→ninguno):** sin fallo de entrega (ella dejó de estar en línea). Arreglado: los sobres de control del grupo (estado/llave/pídeme el estado) salían como «Sobre de grupo descartado» → `groups.lastCtl` (gruposadmin `estado_sin_falso_descartado`). Subido con `[skip ci]`: va en la APK siguiente.
- **05-12 diag. S24 3224 (09:52/09:56, Vivo reinstalado):** su «ble=m» al reconectar valía 2 min y todo iba por internet con el BT entregando en 209 ms → un acuse rápido por el enlace DESPUÉS de su aviso le gana (`calidad_live.okBle`, desde `ble_ack_bt._btRttNote`; `calidad.js` Q16). Va en la APK siguiente.
- **05-12 LOGO NUEVO: el PULPO (dibujo del dueño, versión 4):** en toda la app (icono adaptativo + monocromo, `mipmap-*`, arranque
  `ic_splash_logo` y `splash.png`, `nexo_logo.png`, `nexo_splash.jpg`, `guia_portada.jpg`, icono de notificación `ic_stat_message`) y en
  `web/` (versión negra: fondo #000, ojos negros). Reglas del dueño: SIN brillo ni desenfoque, fondo oscuro = #000, ojos huecos (color del
  fondo), no tocar el degradado. Origen y tamaños: privado `negocio/icono_nexbeat_pulpo/`. El CI de 48bb8b9 (3223) salió ROJO
  (`ble_ui.js` 1004 líneas; UI4 esperaba «Vivo Y21» y el seguro fija «Vivo Y»): arreglado y subido junto con el logo → **APK 3224 VERDE (05-12 7:40 México, 356afe0)**, con la guía y el seguro del nombre.
- **APK 3222 VERDE (05-12 2:50 México, 3e08ec2):** sobre la 3221 (bienvenida ≤ 40 s, abajo): sin la tarjeta del QR (vuelve «Tengo su
  ID»), vídeo HEVC de estados sin reproductor negro (`estadovideo.js` era fallo REAL, no del equipo) y `contactorder.js` (la prueba leía
  antes del redibujado de 300 ms). Las 6 «fallan igual con la base» de traspasos viejos: revisadas, todas verdes.
- **05-12 diag. resumen 04-12 (3220):** «Bluetooth 1816 KB/s» era medida falsa (reenvío de algo que el otro ya tenía: «completo» al 1.er
  trozo) → solo se anota lo que viajó (`chat_stream.js`, `velocidad.js` V6 roja antes/verde). Los 2 «WD fallaron: Wi-Fi apagado» son a
  propósito (avisan al usuario; `wdoff.js`). Relés inestables ×17 / sin relés ×9 y Jump ×20 → domingo (4). Simulador: teléfono que ya
  usaba la app trae su nombre (native_mock); el nuevo (`bleUngranted`) no.
- **05-12 SEGURO DEL NOMBRE (dueño, tras instalar la 3221):** sin nombre fijado no se habla con nadie: invitar (`shareInvite`), aceptar la
  invitación («Hablar con…»), aceptar solicitudes e invitaciones de grupo, mandar solicitud por ID, «+» de cercanos y «Agregar» de un
  miembro piden antes el nombre (`conNombre` en `display_name.js`; «Ahora no» → no se hace). Prueba: `primeros.js` P12.
- **05-12 GUÍA INTERACTIVA (aprobada por el dueño, letrero a los 2–3 s), va en la APK siguiente a la 3222:** chat «Nexbeat» fijo arriba
  (`src/ui/guia_chat.js`, solo instalaciones que pasaron por la portada): escribir → ✓✓, dos toques = ❤️, nota de voz (mantener 🎤,
  simulada y dicho así), cerca, invitar; letrero animado a los 2,5 s quieto; salta lo que el usuario ya hizo DE VERDAD (`nexo:guia`
  desde voz/reacción/invitar/«Buscar», y `nexo:msg:sent`); cada paso se salta; ✕ quita la fila. El chat de prueba pasó a ser la guía.
  «Cerca de ti» muestra solo, con lo que halla la mirada al abrir (sin escaneos extra: escalón 3), a quien está cerca con «Agregar». La pista de
  estados ya no sale con la lista vacía (tapaba las tarjetas). Prueba `tests/sim/guia.js` (roja con la 3221, verde) + `primeros.js`.
- **05-12 BIENVENIDA ≤ 40 s (dueño, §1.9 l), APK 3221:** sin «¿Cómo te llamas?» al arrancar (lo ven con el nombre
  del teléfono; «Ponerte tu nombre» en Perfil, una vez y fijo); al abrir solo «Dispositivos cercanos»; avisos con el 1.er CONTACTO; batería y
  pregunta del diagnóstico tras el 1.er chat (`nexbeat_bienvenida`, 3 días máx.); lista vacía: enlace, «Tengo su ID o su enlace» (el QR se quitó: no aporta frente al BT y al enlace), «Cerca de ti»
  en positivo y chat de prueba local; la guía larga ya no sale sola (Ajustes). `primeros.js` roja antes/verde; prepush verde salvo
  `estadovideo.js` (falla igual con la base aquí). Pruebas del dueño: instalación nueva con y sin enlace.
- **04-12 mañana (sesión de orden):** reglas de trabajo en UN documento, `docs/ESTANDAR.md` (CLAUDE.md queda corto); `docs/` por área
  (`CAMINOS`, `DIAGNOSTICO`, `TIENDA`; mapa en `docs/INDICE.md`, con el privado en §10). Pendiente: recortar `CONTRATO_CAMINOS` y
  `PLAN_BLUETOOTH` (el código los cita) junto con la reestructura de archivos > 1000 líneas, DESPUÉS del mando único.
- **APK 3218 VERDE (04-12, 6:20 México; la 3217 fue roja: acuses de grupo en ✓ por M3 con relés en pausa → arreglado, un suyo abierto en pausa cuenta):** lo de la rama `claude/apk-3216-ci-review-hv19z8` (sincronía ✓✓, internet «listo» con SUS relés,
  cabecera sin «›», cuadre ✓✓, ✕ cámara fuera, `READ_MEDIA_*` fuera) + **voz: Opus en MP4 a 24 kb/s (AAC 32 kb/s si no)**; antes AAC sin
  tope (~128 kb/s). Pruebas para el dueño: audio largo (≥ 30 s) por internet y por Bluetooth: tarda menos y se oye bien;
  elegir foto/archivo y guardar adjunto en Android 13+; un chat con ✓ viejas que deben pasar a ✓✓.
- **APK 3220 VERDE (04-12 21:19 México; 089eaf9):** lo de la 3219 (roja solo por `bigsend.js`, prueba ajustada) + tienda sin avisos de
  camino. Logo: el dueño lo dejó (G, J «parece comunista», K no convencen; `negocio/icono_nexbeat_G/`); sigue el E2. Lo de la 3219: (1) diag. «A MEDIAS 95 %» de archivos YA en el buzón arreglado (`diag_cuadre.js`:
  el ✓ de custodia cierra «esperando al contacto», la ✓✓ se apunta; `cuadrebuzon.js`). (2) Adjuntos por su contenido real
  (`OpenType.forContent`, JVM `OpenTypeTest.contenidoReal`): APK falsa no instala; HTML/ejecutable disfrazado → octet-stream.
  `estadovideo.js` falla AQUÍ también con la base (Chromium local), no es de estos cambios. Notas de vídeo: función nueva, no chica.
- **04-12 noche: documentos al día con la 3219** (comparados con el código): AREAS (diagnósticos 3070–3107 → `docs/historial/AREAS_diagnosticos_viejos_hasta_2026-12-04.md`;
  §3 + S2/S3 y notas de vídeo; % 2 → 61, 3 → 74), CALIDAD (Bluetooth 49 %: M3b, M4b, M9c en nivel 2 desde la 3210), CAMINOS, INDICE,
  NOVEDADES (3218 al historial), PROGRESO (base actual 2882), TABLERO del privado (APK y Firebase ✅).
- **04-12 noche, hecho (va en la APK siguiente a la 3219):** versión de tienda sin avisos de camino (símbolo 1 s y se apaga, llamada sin
  «por …»; `updater_tienda.js` roja antes/verde). **S2/S3 → domingo** (límite semanal en aviso): S2 necesita una marca de versión en
  «ss»/«sr» (`ble_sync.js`): si un lado cuenta adjuntos y el otro no, los totales nunca coinciden y se reenviarían archivos en bucle.
- **Diagnóstico v2 (DISEÑO hecho, `docs/DIAGNOSTICO.md` §2):** solo para Claude; eventos de formato fijo, diálogo y sincronización entre
  los dos teléfonos (rondas con id), anomalías marcadas por la app, tiempos por ETAPA de cada flujo. Se construye CON el mando único.
- **Multimedia (decidido 04-12, después del mando único, un paquete):** fotos en AVIF codificadas en Kotlin con librería en TODOS los
  teléfonos (dueño: «no importa que la APK sea más grande»); GIF de teclado → vídeo corto en bucle (reusar `sticker_video.js`). El
  CONGELAMIENTO de envíos largos a cierto % (con señal) es fallo de transporte: se caza con los tiempos por etapa (avance por bloques,
  último bloque confirmado, por qué paró).
- **DOMINGO 06-12 tras el reinicio (2:00), en orden:** (1) diagnósticos/pruebas del dueño; (2) chats > 2000 (`chat2000.js` en rojo,
  PLAN_CAPACIDAD §1); (3) mando único `elegir()` + diagnóstico v2; (4) medir Wi-Fi local, WD, puente, `net.gw` y cambio (CALIDAD §2);
  (5) M1c paso B; (6) paquete multimedia. Editor de fotos más ágil: NO es prioridad.
  **Plática 05-12:** lo del fin de semana NO se mueve (obligatorio). Se suman: las ESPERAS ETERNAS antes del mando único y
  ARRANCAR YA la prueba cerrada (AAB probado + 12 probadores: el reloj de 14 días de Google corre en paralelo).
  Lecciones de la competencia → reglas `ESTANDAR.md` §1.9 a–i y objetivos 🎯 en `AREAS.md` (urgente/corto/mediano/largo). Lanzamientos y primeros 60 s (con fuentes) → §1.9 j–n.
- **Diag. 04-12 19:13–22:10 (3218, S24 ↔ S23; detalle en el privado) → domingo punto (1):** al VOLVER a primer plano el JS corta enlaces BT
  «?» que el nativo tenía vivos (×5, ×2, ×2) → ble→ninguno; con el S23 sin internet, su búsqueda BT arrancó solo al escribir (34 s). Además:
  ráfaga de ~30 acuses al S23 en 1 ms atascó el enlace (juntarlos); «sincronía sin firma válida o vencida» en cada vuelta; el S23 cree
  8 pendientes de 68 h (S2/S3).
- **Diag. 04-12 13:07 (vivo nuevo ↔ S24, 3218; detalle en el privado):** (dueño: REINSTALÓ la app del vivo; el enlace BT de la instalación vieja siguió vivo) al AGREGAR quedan 2 enlaces (s y c,
  uno MTU 23), identidad sin probar ~6 s → se recupera en 8 s, nada perdido → arreglo de raíz (mando único): un enlace que no prueba identidad mientras el mismo teléfono ya tiene otro probado se cierra al momento (no «sigue sin dueño»); el síntoma
  cambio_camino no debe saltar el 1.er minuto tras agregar (diag. v2). Por comprobar: archivos «A MEDIAS 95 %» a un contacto apagado
  (¿espera del receptor o atasco?) y 376 saludos/hora + 87 % de lo bajado repetido en el S24 (eficiencia).
- **ESPERAS ETERNAS (dueño 04-12, PRIORIDAD dentro del mando único):** diag 14:21: 3 archivos al S23 (sin internet) esperaron 3 h; el BT solo lo encontró al ABRIR la app (búsqueda por calendario se para en segundo plano y tras 20 vueltas). Arreglos puntuales: (a) contacto con pendientes y sin camino → búsqueda BT nativa en segundo plano que conecta al verlo, sin tope de vueltas (cadencia lenta); (b) al volver un camino, lo pendiente sale PRIMERO y al momento (sin pausa Fénix); (c) cada espera con su tiempo en el diag v2 (`T flujo`) y tope medido; (d) UI: «esperando al contacto», no «95 %». (e) CORREGIDO tras revisar el código: los 3 archivos SÍ quedaron en el buzón (✓ «sent» 11:01, `_sendFileViaBlobMailbox`); el «A MEDIAS 95 %» es un fallo del DIAGNÓSTICO (`diag_cuadre` solo oye `fileProgress`, que en el buzón llega hasta 95 % y nunca trae el ✓: tomar también el ✓ de `_dispatchStatus`). La espera real: el S23 sin internet todo el día y la búsqueda BT parada en segundo plano. Por comprobar en `tests/sim` («roja antes»): al volver el BT, ¿lo que está ✓ en el buzón sale por BT al momento? REGLA del dueño (04-12): las dos cosas A LA PAR, no una tras otra: subir completo al buzón (internet/Wi-Fi) Y buscar por BT al mismo tiempo; lo que llegue primero gana y el otro se cancela.
- **Hasta el domingo, lo chico NO de caminos** (AREAS «Falta»): aviso con texto con la app cerrada (`BgInbox.kt`), sincronía S2/S3, notas de vídeo. Del dueño: «por Bluetooth/en línea por…» en la versión de tienda, ubicación en vivo,
  APK de tienda antes del 10-12. DTX en llamadas: mediano (necesita latido de control).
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
