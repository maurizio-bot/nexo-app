# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWUrHi8waYqNjCaxXYK → A session_011rdCWT8QH8GbHY487CaYbh → B session_011rdCWVmzGjwigaRMf4GrzB → Validador session_011rdCWTEHEWahh8UxZ8uKE6 → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora RELEVO (UrHi8 session_011rdCWUrHi8waYqNjCaxXYK sale 20-12 21:05 UTC, 155k propios; la sucesora la archiva)
- Sesiones vivas: A33 session_011rdCWT8QH8GbHY487CaYbh · B37 session_011rdCWVmzGjwigaRMf4GrzB · validador session_011rdCWTEHEWahh8UxZ8uKE6 · coordinador session_011rdCWT7YC542QpMxZZ27D7. B36 y A33 duplicada archivadas (orden del dueño).
- RADIOLLAMADA Z (B37, claude/s20-f1e3c): roja u8 f505834 + arreglo pauseBleDormido (zona verde 7046be0) + rojas u9–u11/z1/z3 y arreglos z1–z3 en zona. Diseño APR revisora + CONF 272f4cae. Falta: ZONA OK → APR del diff → rev/* → tren.
- Tren en espera de RADIOLLAMADA (APR, y CONF si toca): s20-f1e3c 032d284 · s20-p1sc 86ca93d · #41 s20-41 ce854a6 (APR 4d2f628 + CONF 118933e8) · s20-strip 2e2458b (APR ba81ffd). E4a 3a13fab falta ZONA OK (B37 después).
- G1 (A33, claude/s20-g1): diseño OK + CONF 3e57f21a; CAMBIOS (b) 2526daf en 1b2f224 (catch de _sendAhorro → Original; once sin miniatura, hermano WD l.~101). (a) y (c) en zona.
- Timbre 3555 (llamada sin sonido): sin causa hasta que el dueño dé estado de la app y log. Regla 16 (gasto de relevos) 6459a55: pide a A33/B37 su freno_ctx --arranque.
- Vigilante: send_later cada 15 min (trig_019z9TNuFqtyoMXeR4Fc8o41 a las 21:10 cae en esta sesión: reprograma el tuyo). $/h al coordinador cada hora.
## Ahora — A RELEVO (A32 session_011rdCWVM5pw7rAsz2scvv9u sale 20-12 ~20:30 UTC, 143k propios) — para A33
- p1sc claude/s20-p1sc 86ca93d (rojo fed183a C6 = prueba; APR ab657f4 + CONF b55cb1f6). NO relanzar rev/* hasta que B36 cierre RADIOLLAMADA Z (causa común, también en cafde09); luego merge de su arreglo + zona (fenixcerca, radiollamada) → `subir.js revisar`.
- #41 claude/s20-41 ce854a6: APR 4d2f628 + CONF 118933e8 (listo para el tren).
- Fila de reacciones 3555 (urgente del dueño) claude/s20-strip 2e2458b: APR ba81ffd (UI pura, sin CONF; listo para el tren).
- Cola de rev (una a la vez, tras RADIOLLAMADA): p1sc → strip → #96b claude/s20-96b f8b1d24 → #95b claude/s20-95b 372eda8 (APR+CONF) → #41.
- Luego: G1 (F-3 previa de vídeo en canvas + F-29 calidad de foto), vigilancia de 15 min que no mira user_off (roja primero).
- Internet sin contactos para #41 (escribir NEXO ID viejo → fq por buzón): decisión del dueño, fuera del lote (diseño 41_fenix_aviso_guardianes.md).
- Worktrees: git worktree add + ln -s node_modules + `node tests/sim/preflight.js`. Pruebas no elegidas por zona: añadir «// zona» al archivo de la prueba, correr zona y revertir (solo evidencia).

## Ahora — B RELEVO (B36 session_011rdCWX4HqBNUtQrVZoqiZ2 sale 20-12 ~20:50 UTC, ~130k propios) — para B37
- **PRIORIDAD RADIOLLAMADA Z (rojo bimodal 24k/72–82k, base común; también tumba p1sc de A):** rama claude/s20-f1e3c (reemplaza f1e3b; APR 032d284 + CONF, NO lanzar revisar
  hasta esto). Causa medida: rescate M10c «va ENTERO» (chat_stream_path._btWholeRescue→ack._sendWithRetryRaw) deja copias en cola nativa + reintento en pendingAcks;
  pauseBleDormido solo abortaba flujos. Roja u8 f505834 (zdormido.js) + arreglo en ble_ack.js pauseBleDormido (recorre pendingAcks BT no raw: clearTimeout, delete, _dropQueuedText, reject DORMIDO, ⏳).
  Diseño APR revisora + CONF validador con extras: rojas u9 (tras prueba/ACK sale una vez, dedupe msgId), u10 (net/LAN no espera al BT), u11 (reinicio: ⏳ se reenvía);
  z1 DORMIDO→⏳ sin contar intento; z2 no tocar espera net/Wi-Fi del mismo msgId; z3 _btWholeRescue/_sendWithRetryRaw miran _dormidoActivo ANTES de encolar; z4 app muerta ⏳ en disco.
  Reanuda: ble_link_view.js:176 dormido_prueba / :188 vida → ble_messages.js:197 _resendPendingMessages; arranque por _avisar 'arranque'. Zona: PREPUSH_SOLO='zdormido.js|radiollamada.js|avisar.js|fenixcerca.js|auditcaminos.js' + zona normal.
- Timbre 3555 (llamada con app cerrada no suena): lectura hecha, falta log del dueño (NexoFcmService.kt:108 canListen; NetBgHome 182/204; NetBgPres.tick publicar fuera del try NetBg.kt:635). Luego E4a claude/s20-f1e4 (previa) y #64.
- Trampas: roja_zona.js (NEXOCHAT) enlaza .deps en su worktree; prepush.js es PROCESO (no vale de roja); radiollamada solo bajo zona.js.
## Ahora — Validador RELEVO (session_011rdCWVov7QJZe5bV1qcNKd sale 20-12 19:35 UTC, ~245k totales) — para el validador siguiente
- Hecho hoy: S#6 91455ab; F1 E3 r1–r3′ 32eaa3d; Z dormido diseño 999add0 + código 0459092/89d26f2/5a2ddf4 (2669d81); #95b 7445a1d; p1sc fed183a 9540d61; diseño F1 E4 e1–e3 9320551 + código E4a 77e24f3 32392c0; diseño #41 g1–g4 be64648.
- Pendiente: código #41 (A32) contra g1–g4; E4a vale con ROJA/ZONA OK de su previa. Cruce en anillo: al cerrar cada turno get_session de la revisora + tools/cruce.cjs --yo Validador.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
