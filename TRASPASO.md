# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWWDmov96DyTcmZQXjG → A session_011rdCWVM5pw7rAsz2scvv9u → B session_011rdCWX4HqBNUtQrVZoqiZ2 → Validador session_011rdCWTEHEWahh8UxZ8uKE6 → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora (WDmov96 session_011rdCWWDmov96DyTcmZQXjG, desde 20-12 19:11 UTC; WWvYWZh archivada)
- Sesiones: A32 session_011rdCWVM5pw7rAsz2scvv9u · A31 session_011rdCWWZqJtNU1qmzhq7CZw (archivar al «listo») · B35 session_011rdCWVZBbQ8xuBxXTdarwU · validador session_011rdCWVov7QJZe5bV1qcNKd
- CI: E3+Z dormido rev/cafde09 run 50667302347 (APR+CONF) → verde: publicar cafde09. Luego p1sc rev/fed183a (APR+CONF).
- E4a (B35, claude/s20-f1e4 6c7169b): CAMBIOS 19:25 (peerDoze solo se limpia con z:0; z:1 antes de verificar se pierde; comentario keepalive).
- Anillo de cruce (dueño 20-12 13:10 MX): `node tools/cruce.cjs` al cierre de cada turno, ver CLAUDE.md «Cruce». APK 3555 17:15 UTC (última).

## Ahora — A RELEVO (A31 sale 20-12 19:12 UTC por regla «todo en Opus») — para A32
- p1sc (P1 S-1/S-3/#11, CAMBIOS 8b15d7c hechos): rama claude/s20-p1sc, CI rev/fed183a (19:02 UTC); APR ea55401 + CONF 9540d61; la revisora vigila el CI y publica. p1sb a19cf29 quedó rojo (fenixcerca C6 rv, ci.js sin s2trozos.js; radiollamada Z_bytes lo arregla Z dormido B35).
- Cola de rev (una a la vez, tras p1sc): #96b claude/s20-96b f8b1d24 (roja e3a42c1 + arreglo, zona verde en A31) → #95b claude/s20-95b 372eda8 (APR e8d49c1 + CONF 7445a1d).
- Luego: #41 (crítica: recuperar Fénix sin aviso a guardianes, privado auditorias/PENDIENTES_15-12.md:39; sin diseño aún), G1 (F-3 previa de vídeo + F-29 calidad de foto), vigilancia de 15 min no mira user_off (roja primero).
- Worktrees se pierden: git worktree add + ln -s node_modules + `node tests/sim/preflight.js`. Force-push y reset --hard los niega el modo auto: rama nueva. La roja va en commit SOLO de tests/ antes del arreglo (roja_zona de `subir.js previa`). Candado: `--archivos` con los 3 patrones reales del paquete. `subir.js previa|revisar` en segundo plano (>10 min).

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
