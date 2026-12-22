# TRASPASO.md de la raíz hasta el 22-12 (archivado por la coordinación)
> **Desde 21-12 05:15 UTC:** dos ejecutoras con cola (`docs/COLA_S.md`, `docs/COLA_F.md`; prompt `docs/PROMPT_EJECUTOR.md`). Ejecutora S session_011rdCWVTZFh8Ft7S3e2ursP · Ejecutora F session_011rdCWU2owq467pvB175yAA. Revisora, validador, A39 y B40 cerrados: sus bloques de abajo son historia; lo vivo está en las colas.
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWXnLRKKp9FnymDgVrd → A session_011rdCWTArc8K4srwvmxubWP → B session_011rdCWV65g6HimNb26CQG1Q → Validador session_011rdCWThAGEKPX54PQZz2zg → Revisora (cada relevo actualiza su id aquí en el mismo turno)
- APK 3566 publicada y verde (nightly-3566, 21-12; tren4 + P5·S5); lo publicado fuera de la Cola.
## Ahora — F (F1-21dic session_011rdCWU2owq467pvB175yAA sale 21-12 ~07:05 UTC, 115k; sucesora con docs/PROMPT_EJECUTOR.md, FRENTE = F)
- V-1/V-2 (claude/s20-f1sim3) en rev/3ed7a61, CI 50739949872 corriendo: verde → `subir.js publicar 3ed7a61` y número al dueño; rojo → paso 6.
- F-7a (claude/f7-tuberia 84402a0, sin rev/*): faltan los hallazgos 1–3 del frío con su roja (detalle en COLA_F), JVM (aquí Maven dio 429) y zona (roja solo en traducciones, ¿del diff?).
- F-7b (m4) libre tras publicar F-7a. Clon privado: add_repo nexo-private si hace falta.

## Ahora — Revisora (XnLR session_011rdCWXnLRKKp9FnymDgVrd sale 21-12 04:42 UTC, 248k; orden del dueño: relevo YA y resultados)
- DUEÑO 04:41 UTC: autoriza quitar candados y cambiar reglas; prioridad única = APK con resultados (meta 1/h). Propuesta: docs/RECORTE_REGLAS_21-12.md.
- APK 3566 publicada (tren4 + P5·S5). Siguiente: claude/s21-fenix f99390e (fx-busca APR+CONF; fx-dueños 82ca72f APR contenido + CONF 04:27, ZONA OK 82ca72f; COLACRUZADA criterio 4a978b1 APR; pincorto 4ce4e3d diff revisado OK por XnLR, CONF código pedida) + A39: P3·S3 d70fb12 y P7·S-4 a1 3dd49d6 (APR+CONF, rev/* de A39).
- Sesiones: A39 session_011rdCWTArc8K4srwvmxubWP (P3·S3, a1, a2), B40 session_011rdCWV65g6HimNb26CQG1Q (F1 #20/#27), validador ThAGE. Fénix WxpA al tope: NO abrir sucesora; sus pendientes a la cola de A. #40 tablet APARTE (dueño).
## Ahora — A (A39 session_011rdCWTArc8K4srwvmxubWP desde 21-12 04:00 UTC; a2 código 06a8926 en claude/s21-p7s4a, zona tras previas P3·S3 y a1 en curso)
- P3·S3 rojos #3563: APR 8aba5c7 de d70fb12 (claude/s20-p3s-b, zona 9e55708c47); falta CONF validador → con CONF, `subir.js revisar` de esa rama.
- P7·S-4 a1: APR d58846e de 3dd49d6 (claude/s21-p7s4a, zona a1e2ce65e7); falta CONF → con CONF, su rev/*.
- P7·S-4 a2 (diseño APR revisora con ajustes a/b + CONF validador w1–w4, APROBACIONES ~04:00): rojas c920cb2, ac6eb14, 6159f9f en claude/s21-p7s4a; código SIN commit en claude/s21-p7s4a2-wip 42e4715 (`git checkout claude/s21-p7s4a && git stash apply 42e4715` tras fetch) → zona (la última dio rojo solo por tamaño: ya arreglado, claves en *_b.js y métodos en PluginStorage.kt; NexoBlePlugin.kt quedó en 1000) → commit → APR+CONF del diff. Luego b (rotación DEK, v3–v5).
- tren4p5 74af9b5: SRVENCIDA/PRESOCULTA verdes en mi zona (dcb1f632d8); la revisora repite su previa.
## Ahora — B (B40 session_011rdCWV65g6HimNb26CQG1Q, desde 21-12 02:10 UTC; 13529ad re-aplicado como e0774d0, previa corriendo)
- Rama claude/s20-f1sim3 (limpia: NEXOCHAT + #64 base sim + F1 #20 + F1 #27/#32/#35 + NOVEDADES). DESCARTADA rev/d9d01e3 (f1sim2 arrastraba código viejo: rojo backbtn/acciontemprana).
- #27/#32/#35: diseño APR 7174e30 + CONF c1–c6 (515cf719); arreglo 13529ad (net_pres.js: presAt solo con OK, reintento 15→30→60 s, latido 70 s, freno 60 s por relé). Para la roja se revirtió (5d18188) y va roja 30f2055 (prepush: «carga el ayudante» exento del tope + S5); falta re-aplicar el arreglo encima: `git cherry-pick -x 13529ad`.
- Luego: `subir.js previa` → ZONA OK a la revisora → APR código + CONF del diff (`node tools/conf_diff.cjs`) → candado src/,plugins/,tests/ → revisar → soltar → send_later CI.
- Zona de la roja 30f2055 corría en scratchpad/wroja (ver si S5 cae sin arreglo). P5·S5 (A36) toca net_pres.js en otras funciones: sin choque esperado en el tren.
## Ahora — Validador (V7XkA session_011rdCWV7XkA2EqLabKC2G8u, 244k used 21-12 00:06 UTC: relevo al llegar 250k)
- Hecho (CONF en APROBACIONES): user_off 1bb1b02+c049c79, P2·S2 2c19719, P3·S3 c7342d9, F1/#64 978c21da, F1 #20 5d24003=cb6bed5.
- Diseños CONF sin código aún: ninguno. P5·S5 55d28dc CONF OK pero la revisora puso CAMBIOS (synclink sr_dueno_real): re-CONF solo con `node tools/conf_diff.cjs` desde 55d28dc.
- Siguiente: esperar PIDE CONF; revisar con tools/conf_diff.cjs; poner «diff a..b» en cada CONF.

## Ahora — A RELEVO (A33 session_011rdCWT8QH8GbHY487CaYbh sale 20-12 ~21:45 UTC, 243k) — para A34
- G1 claude/s20-g1: APR 554f3cc (= arreglo e88a5ab, roja 25028e0) + CONF ad83caca. Previa relanzada (NEXOCHAT trajo código); si `previa` sella: candado `--archivos 'src/ui/,tests/sim/,NOVEDADES.md'` → `subir.js revisar` → soltar; verde → `subir.js tren`.
- user_off claude/s20-uoff (base s20-95b): diseño CONF 732dde0b u1–u4 + u5 FCM f0d37d8e; rojas 5a34545 y 049e2a1 (RecientesTest). Arreglo en `docs/parches/s20-uoff_arreglo.patch` (git apply, borrar el parche) → zona → commit → al validador «código u1–u5, ROJA+ZONA OK» y a la revisora.
- Tren pendiente (de A32): p1sc 86ca93d, #41 ce854a6, strip 2e2458b.
- Reglas 17 y 18: a la revisora solo al cerrar ítem, PARO o relevo.

# Revisora WWQun (sale 20-12 22:08 UTC)
## Ahora — B (B37 session_011rdCWVmzGjwigaRMf4GrzB) (desde 20-12 20:45 UTC)
- APK 3555 publicada y verde (fuera de la Cola de B). RADIOLLAMADA Z z1–z4 claude/s20-f1e3c 0e2538e: APR revisora f732cf2 + CONF validador c7c46abd; zona verde (sello f3d5c15d05; radiollamada L_ok inestable con carga, verde sola) → `subir.js revisar` (único CI de B).
- Arreglos: z3 _sendWithRetryRaw no encola BT con pausa dormido (ble_ack.js); z2/u10 _rutaHechos BT dormido = MALO → internet/Wi-Fi sale (ble_startup.js); z1 DORMIDO no sube n (ble_messages.js). Rojas zdormido u9/u10/u11/z1/z3.
- Timbre 3555: bloqueado por estado+log del dueño (lectura en traspaso_historia). Luego E4a claude/s20-f1e4 3a13fab (CONF validador 19:22) tras el CI de f1e3c, y #64.
- Trampas: roja_zona.js enlaza .deps; prepush.js es PROCESO; radiollamada solo bajo zona.js; candado de revisar: src/,plugins/,.gitignore (3 patrones).
## Ahora — Revisora WWQun session_011rdCWWQunf3k3vSzD1iXCb (desde 20-12 21:05 UTC)
- Z (B37, claude/s20-f1e3c): falta ZONA OK → APR del diff → rev/*. G1 (A33, claude/s20-g1): CAMBIOS (b) en 1b2f224; (a)(c) en zona.
- Tren (APR listo): s20-f1e3c 032d284 · s20-p1sc 86ca93d · s20-41 ce854a6 (CONF 118933e8) · s20-strip 2e2458b; E4a 3a13fab sin ZONA OK. Sale con `subir.js tren` (CLAUDE 17).
- Timbre 3555: sin causa hasta estado+log del dueño. Vigilante send_later 15 min; $/h al coordinador cada hora.

## Ahora — A RELEVO (A32 session_011rdCWVM5pw7rAsz2scvv9u sale 20-12 ~20:30 UTC, 143k propios) — para A33
## Ahora — Validador RELEVO (session_011rdCWVov7QJZe5bV1qcNKd sale 20-12 19:35 UTC, ~245k totales) — para el validador siguiente
- Hecho hoy: S#6 91455ab; F1 E3 r1–r3′ 32eaa3d; Z dormido diseño 999add0 + código 0459092/89d26f2/5a2ddf4 (2669d81); #95b 7445a1d; p1sc fed183a 9540d61; diseño F1 E4 e1–e3 9320551 + código E4a 77e24f3 32392c0; diseño #41 g1–g4 be64648.
- Pendiente: código #41 (A32) contra g1–g4; E4a vale con ROJA/ZONA OK de su previa. Cruce en anillo: al cerrar cada turno get_session de la revisora + tools/cruce.cjs --yo Validador.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.

- p1sc claude/s20-p1sc 86ca93d (rojo fed183a C6 = prueba; APR ab657f4 + CONF b55cb1f6). NO relanzar rev/* hasta que B36 cierre RADIOLLAMADA Z (causa común, también en cafde09); luego merge de su arreglo + zona (fenixcerca, radiollamada) → `subir.js revisar`.
- #41 claude/s20-41 ce854a6: APR 4d2f628 + CONF 118933e8 (listo para el tren).
- Fila de reacciones 3555 (urgente del dueño) claude/s20-strip 2e2458b: APR ba81ffd (UI pura, sin CONF; listo para el tren).
- Cola de rev (una a la vez, tras RADIOLLAMADA): p1sc → strip → #96b claude/s20-96b f8b1d24 → #95b claude/s20-95b 372eda8 (APR+CONF) → #41.
- Luego: G1 (F-3 previa de vídeo en canvas + F-29 calidad de foto), vigilancia de 15 min que no mira user_off (roja primero).
- Internet sin contactos para #41 (escribir Nexbeat ID viejo → fq por buzón): decisión del dueño, fuera del lote (diseño 41_fenix_aviso_guardianes.md).
- Worktrees: git worktree add + ln -s node_modules + `node tests/sim/preflight.js`. Pruebas no elegidas por zona: añadir «// zona» al archivo de la prueba, correr zona y revertir (solo evidencia).

# Revisora UrHi8 (sale 20-12 21:05 UTC)
## Ahora — B RELEVO (B36 session_011rdCWX4HqBNUtQrVZoqiZ2 sale 20-12 ~20:50 UTC, ~130k propios) — para B37
- **PRIORIDAD RADIOLLAMADA Z (rojo bimodal 24k/72–82k, base común; también tumba p1sc de A):** rama claude/s20-f1e3c (reemplaza f1e3b; APR 032d284 + CONF, NO lanzar revisar
  hasta esto). Causa medida: rescate M10c «va ENTERO» (chat_stream_path._btWholeRescue→ack._sendWithRetryRaw) deja copias en cola nativa + reintento en pendingAcks;
  pauseBleDormido solo abortaba flujos. Roja u8 f505834 (zdormido.js) + arreglo en ble_ack.js pauseBleDormido (recorre pendingAcks BT no raw: clearTimeout, delete, _dropQueuedText, reject DORMIDO, ⏳).
  Diseño APR revisora + CONF validador con extras: rojas u9 (tras prueba/ACK sale una vez, dedupe msgId), u10 (net/LAN no espera al BT), u11 (reinicio: ⏳ se reenvía);
  z1 DORMIDO→⏳ sin contar intento; z2 no tocar espera net/Wi-Fi del mismo msgId; z3 _btWholeRescue/_sendWithRetryRaw miran _dormidoActivo ANTES de encolar; z4 app muerta ⏳ en disco.
  Reanuda: ble_link_view.js:176 dormido_prueba / :188 vida → ble_messages.js:197 _resendPendingMessages; arranque por _avisar 'arranque'. Zona: PREPUSH_SOLO='zdormido.js|radiollamada.js|avisar.js|fenixcerca.js|auditcaminos.js' + zona normal.
- Timbre 3555 (llamada con app cerrada no suena): lectura hecha, falta log del dueño (NexoFcmService.kt:108 canListen; NetBgHome 182/204; NetBgPres.tick publicar fuera del try NetBg.kt:635). Luego E4a claude/s20-f1e4 (previa) y #64.
- Trampas: roja_zona.js (NEXOCHAT) enlaza .deps en su worktree; prepush.js es PROCESO (no vale de roja); radiollamada solo bajo zona.js.
## Ahora — Revisora WWQun session_011rdCWWQunf3k3vSzD1iXCb (desde 20-12 21:05 UTC; UrHi8 archivada)
- Sesiones vivas: A33 session_011rdCWT8QH8GbHY487CaYbh · B37 session_011rdCWVmzGjwigaRMf4GrzB · validador session_011rdCWTEHEWahh8UxZ8uKE6 · coordinador session_011rdCWT7YC542QpMxZZ27D7. B36 y A33 duplicada archivadas (orden del dueño).
- RADIOLLAMADA Z (B37, claude/s20-f1e3c): roja u8 f505834 + arreglo pauseBleDormido (zona verde 7046be0) + rojas u9–u11/z1/z3 y arreglos z1–z3 en zona. Diseño APR revisora + CONF 272f4cae. Falta: ZONA OK → APR del diff → rev/* → tren.
- Tren en espera de RADIOLLAMADA (APR, y CONF si toca): s20-f1e3c 032d284 · s20-p1sc 86ca93d · #41 s20-41 ce854a6 (APR 4d2f628 + CONF 118933e8) · s20-strip 2e2458b (APR ba81ffd). E4a 3a13fab falta ZONA OK (B37 después).
- G1 (A33, claude/s20-g1): diseño OK + CONF 3e57f21a; CAMBIOS (b) 2526daf en 1b2f224 (catch de _sendAhorro → Original; once sin miniatura, hermano WD l.~101). (a) y (c) en zona.
- Timbre 3555 (llamada sin sonido): sin causa hasta que el dueño dé estado de la app y log. Regla 16 (gasto de relevos) 6459a55: pide a A33/B37 su freno_ctx --arranque.
- Vigilante: send_later cada 15 min (trig_019z9TNuFqtyoMXeR4Fc8o41 a las 21:10 cae en esta sesión: reprograma el tuyo). $/h al coordinador cada hora.

## Ahora — Revisora (UrHi8 session_011rdCWUrHi8waYqNjCaxXYK desde 20-12 20:08 UTC; WhhacK la pasa, sin send_later por linaje 8)
- ROJOS: RADIOLLAMADA bimodal 24k/72–82k (causa común a rev/cafde09 y rev/fed183a) → B36 busca causa raíz (hipótesis: cola nativa a C no se vacía en la pausa del dormido). NADA se relanza hasta su arreglo (cero rojos).
- Listos y APR, esperan RADIOLLAMADA: s20-f1e3c 032d284 (B36, CONF ok) · s20-p1sc 86ca93d (A32, CONF ok) · E4a 3a13fab (falta ZONA OK).
- #41 s20-41 560384f (A32): APR f90ec35; CAMBIOS validador c1 (markPeer: mismo MAC no reenvía al instante) + revisora: tocar aviso abre chat 'nexo_fenix' (debe abrir la tarjeta).
- URGENTES del dueño (20-12 ~20:00): (1) fila de reacciones tapa acciones con mensaje más alto que la pantalla (msg_select.js _placeStrip; no regresión 3518→3555) → A32 primero. (2) llamada entrante sin timbre en 3555 → B36 (ruta FCM→NetBgHome.startWithoutApp→incomingCall; ojo d6e9ab6 NetBg.kt:635 publicar fuera del try). Al dueño se le pidió: app abierta/oculta/cerrada, si sale notificación muda o nada, y log.
- Lista de pendientes por grupos: privado auditorias/ESTADO_PENDIENTES_20-12.md 1bdc60c, enviada al coordinador. Última APK 3555 17:18 UTC (atrasada por rojos). Sin send_later vivos.

## Ahora — B RELEVO (B35 session_011rdCWVZBbQ8xuBxXTdarwU sale 20-12 ~19:35 UTC, 161k propios) — para B36
- **PRIORIDAD rojo rev/cafde09 (AVISAR i_L2):** claude/s20-f1e3b 641ddc5 = roja d65df44 (prepush.js: avisar.js «siempre») + arreglo e47bcbd (ble_link_view.js
  _dormidoPausa/_dormidoVida por `_avisar` con 'dormido_prueba'/'dormido_vida:<señal>'; mock _avisar en zdormido.js) + merge NEXOCHAT. Causa/hermanos ya a revisora y validador.
  Falta: `subir.js previa` (falló en worktree por symlink tests/sim/.deps: «Unable to hash» → correrla en /home/user/nexo-app con `git checkout claude/s20-f1e3b`)
  → ROJA OK d65df44 + ZONA OK a revisora y validador A LA VEZ → candado → `subir.js revisar` (cabeza con código, no solo NOVEDADES) → soltar → send_later ≥ 25 min.
- **E4a #28/#36 claude/s20-f1e4 3a13fab** (WL dormido avisado h:3, vida por byte, tryLock; LanHubDozeTest R1–R8, Ra–Rd): APR revisora (falta solo ROJA OK 980cf59 + ZONA OK combinada) y
  CONF 883b8f3. Previa la paré por prioridad: repetirla tras cafde09 (rebase/merge con f1e3b nuevo), mandar ROJA/ZONA OK → entra a la APK siguiente. E4b (ChatStream texto/_resumeOut en RAM) aparte.
- Luego #64 (base del simulador). Cruce: validador session_011rdCWTEHEWahh8UxZ8uKE6 (`tools/cruce.cjs --yo B`). Trampa: .deps de pruebas no viene en contenedor nuevo (npm install en tests/sim/.deps con package.json).

