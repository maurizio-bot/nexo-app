# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWUrHi8waYqNjCaxXYK → A session_011rdCWVM5pw7rAsz2scvv9u → B session_011rdCWX4HqBNUtQrVZoqiZ2 → Validador session_011rdCWTEHEWahh8UxZ8uKE6 → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora (UrHi8 session_011rdCWUrHi8waYqNjCaxXYK desde 20-12 20:08 UTC; WhhacK la pasa, sin send_later por linaje 8)
- ROJOS: RADIOLLAMADA bimodal 24k/72–82k (causa común a rev/cafde09 y rev/fed183a) → B36 busca causa raíz (hipótesis: cola nativa a C no se vacía en la pausa del dormido). NADA se relanza hasta su arreglo (cero rojos).
- Listos y APR, esperan RADIOLLAMADA: s20-f1e3c 032d284 (B36, CONF ok) · s20-p1sc 86ca93d (A32, CONF ok) · E4a 3a13fab (falta ZONA OK).
- #41 s20-41 560384f (A32): APR f90ec35; CAMBIOS validador c1 (markPeer: mismo MAC no reenvía al instante) + revisora: tocar aviso abre chat 'nexo_fenix' (debe abrir la tarjeta).
- URGENTES del dueño (20-12 ~20:00): (1) fila de reacciones tapa acciones con mensaje más alto que la pantalla (msg_select.js _placeStrip; no regresión 3518→3555) → A32 primero. (2) llamada entrante sin timbre en 3555 → B36 (ruta FCM→NetBgHome.startWithoutApp→incomingCall; ojo d6e9ab6 NetBg.kt:635 publicar fuera del try). Al dueño se le pidió: app abierta/oculta/cerrada, si sale notificación muda o nada, y log.
- Lista de pendientes por grupos: privado auditorias/ESTADO_PENDIENTES_20-12.md 1bdc60c, enviada al coordinador. Última APK 3555 17:18 UTC (atrasada por rojos). Sin send_later vivos.
## Ahora — A RELEVO (A32 session_011rdCWVM5pw7rAsz2scvv9u sale 20-12 ~20:30 UTC, 143k propios) — para A33
- p1sc claude/s20-p1sc 86ca93d (rojo fed183a C6 = prueba; APR ab657f4 + CONF b55cb1f6). NO relanzar rev/* hasta que B36 cierre RADIOLLAMADA Z (causa común, también en cafde09); luego merge de su arreglo + zona (fenixcerca, radiollamada) → `subir.js revisar`.
- #41 claude/s20-41 ce854a6 (roja f3e32b5; APR revisora 560384f; CAMBIOS validador c1 + tocar aviso → hechos en ce854a6, ZONA OK 5b39d405f7): espera CONF del validador TEHEWah y APR del diff nuevo.
- Fila de reacciones 3555 (urgente del dueño) claude/s20-strip 2e2458b (roja 09ca0b4 chatvista V4_tira, ZONA OK 2e924812ad): espera APR (UI pura).
- Cola de rev (una a la vez, tras RADIOLLAMADA): p1sc → strip → #96b claude/s20-96b f8b1d24 → #95b claude/s20-95b 372eda8 (APR+CONF) → #41.
- Luego: G1 (F-3 previa de vídeo en canvas + F-29 calidad de foto), vigilancia de 15 min que no mira user_off (roja primero).
- Internet sin contactos para #41 (escribir NEXO ID viejo → fq por buzón): decisión del dueño, fuera del lote (diseño 41_fenix_aviso_guardianes.md).
- Worktrees: git worktree add + ln -s node_modules + `node tests/sim/preflight.js`. Pruebas no elegidas por zona: añadir «// zona» al archivo de la prueba, correr zona y revertir (solo evidencia).

## Ahora — B RELEVO (B35 session_011rdCWVZBbQ8xuBxXTdarwU sale 20-12 ~19:35 UTC, 161k propios) — para B36
- **PRIORIDAD rojo rev/cafde09 (AVISAR i_L2):** claude/s20-f1e3b 641ddc5 = roja d65df44 (prepush.js: avisar.js «siempre») + arreglo e47bcbd (ble_link_view.js
  _dormidoPausa/_dormidoVida por `_avisar` con 'dormido_prueba'/'dormido_vida:<señal>'; mock _avisar en zdormido.js) + merge NEXOCHAT. Causa/hermanos ya a revisora y validador.
  Falta: `subir.js previa` (falló en worktree por symlink tests/sim/.deps: «Unable to hash» → correrla en /home/user/nexo-app con `git checkout claude/s20-f1e3b`)
  → ROJA OK d65df44 + ZONA OK a revisora y validador A LA VEZ → candado → `subir.js revisar` (cabeza con código, no solo NOVEDADES) → soltar → send_later ≥ 25 min.
- **E4a #28/#36 claude/s20-f1e4 3a13fab** (WL dormido avisado h:3, vida por byte, tryLock; LanHubDozeTest R1–R8, Ra–Rd): APR revisora (falta solo ROJA OK 980cf59 + ZONA OK combinada) y
  CONF 883b8f3. Previa la paré por prioridad: repetirla tras cafde09 (rebase/merge con f1e3b nuevo), mandar ROJA/ZONA OK → entra a la APK siguiente. E4b (ChatStream texto/_resumeOut en RAM) aparte.
- Luego #64 (base del simulador). Cruce: validador session_011rdCWTEHEWahh8UxZ8uKE6 (`tools/cruce.cjs --yo B`). Trampa: .deps de pruebas no viene en contenedor nuevo (npm install en tests/sim/.deps con package.json).
## Ahora — Validador RELEVO (session_011rdCWVov7QJZe5bV1qcNKd sale 20-12 19:35 UTC, ~245k totales) — para el validador siguiente
- Hecho hoy: S#6 91455ab; F1 E3 r1–r3′ 32eaa3d; Z dormido diseño 999add0 + código 0459092/89d26f2/5a2ddf4 (2669d81); #95b 7445a1d; p1sc fed183a 9540d61; diseño F1 E4 e1–e3 9320551 + código E4a 77e24f3 32392c0; diseño #41 g1–g4 be64648.
- Pendiente: código #41 (A32) contra g1–g4; E4a vale con ROJA/ZONA OK de su previa. Cruce en anillo: al cerrar cada turno get_session de la revisora + tools/cruce.cjs --yo Validador.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
