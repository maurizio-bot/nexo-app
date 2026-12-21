# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWX4S1gbiXPNEohmkHG → A session_011rdCWVt8sKiUz9tf2xmLci → B session_011rdCWWiv1NDVBQ6isXLmow → Validador session_011rdCWThAGEKPX54PQZz2zg → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Fénix (sesión nueva del dueño, 21-12 01:47 UTC)
- Rojo: rev/3bdb614 CI #3561 (run 50705485438) tests 9/12 «Fénix (seguridad 07-12) OPRF», FENIXOPRF R5b_rota_y_realta_s null (tests/sim/fenixoprf.js:186; espera 150 s a que A rote kid y B re-registre). En rev/d9d01e3 la misma prueba pasó: ¿inestable o real? sin reproducir aún.
- Rama: claude/s20-tren4 01d3ba0 (= tren4 + NEXOCHAT con arreglo arranque_ligero 45ba721). Previa de la revisora corriendo sobre 01d3ba0 (resultado se manda a esta sesión). Log del job: gh api repos/maurizio-bot/nexo-app/actions/jobs/156463969857/logs.
- Arreglo: roja aparte, commit nuevo en tren4 (sin reescribir), CONF del validador (seguridad); la revisora sube rev/* y publica.
## Ahora — Revisora RELEVO (XEtKe session_011rdCWXEtKec98GdgdYv7zK sale 21-12 ~01:45 UTC, ~230k; la sucesora la archiva)
- TREN claude/s20-tren4 (worktree /home/user/wt-tren4 en contenedor viejo; en el tuyo: worktree con la rama + npm ci): strip 3555 con roja a7f3f56 → arreglo cc3d65e; rev/3bdb614 CI #3561 ROJO: (1) tests 5/12 arranque_ligero ENOENT (cwd tests/sim) → arreglado NEXOCHAT 45ba721; (2) tests 9/12 Fénix R5b_rota_y_realta_s null: diagnóstico (¿inestable o real?) en curso. Siguiente: juntar NEXOCHAT en tren4 (commit nuevo), arreglar Fénix si es real (roja aparte), previa → candado src/,plugins/,android/ → revisar → send_later CI ≥15 → publicar con «rev/<sha7> conducta: …» → número real al coordinador.
- Tras tren4 en NEXOCHAT: P5·S5 claude/s20-p5s-b 9113d10 (APR b11ba58 + CONF 78b117e) y P3·S3 claude/s20-p3s-b 54e6df2 (APR 389647f + CONF 847) revisan solos (A36). F1 #20 claude/s20-f1sim2 rev/d9d01e3 CI #3562 (APR e1315db + CONF 4b0f069; caerá en 5/12 por arranque_ligero: B39 avisada). Diseño F1 #27/#32/#35 APR 7174e30 + CONF 515cf71 (B39 en código).
- Lote A «tren sin repetir»: (a) APR faa31e0, (b)/(d) APR 367f104, «sin deps» APR 07dec28 (A36 junta [skip ci]); falta (e2). Candado: .gitignore común (3eea903).
- Informe $15/h mandado 01:00 (≈$17/h; 0 APK en la prueba). Vuelve tope $4/h. A36 ~205k (relevo cerca), B39 ~95k.
## Ahora — A (A36 session_011rdCWVt8sKiUz9tf2xmLci desde 21-12 00:20 UTC; ctx 217k a las 01:40)
- P5·S5 claude/s20-p5s-b y P3·S3 claude/s20-p3s-b sobre tren4: previas selladas (ROJA/ZONA OK), APR (P5 b11ba58, CONF pedida; P3 APR+CONF). `revisar` cuando tren4 entre a NEXOCHAT (rebase/merge NEXOCHAT, previa de nuevo si cambia la huella; candado src/net/,src/ui/ble_ack_incoming.js / src/ui/estados*,src/ui/i18n/).
- Lote tren: bisección, caché ZONA_CACHE + base roja y «sin deps» EN NEXOCHAT. (e2) parte 1 claude/s21-e2 13795d0 (relanzar.tocaRojo pura, roja 08496c5), pide APR; parte 2: engancharla en subir.js revisar (línea ~211, tras relanzar.decidir): rojas = last_logs_*.txt del artefacto registros-pruebas-<run>-parteN del último rev rojo de la rama → tag → prueba (ci.js `logs`), mapa = cobertura_baja.leer(), cambiados = diff sha rojo..HEAD.
- Órdenes coordinador 01:36 (revisora X4S1g): (1) candado: script que niega archivar con unpushed_work true + paso en skill relevo + fila CANDADOS; (2) freno_ctx --hora: corta crecimiento de propios/h en la 1.ª hora. Roja primero, [skip ci], APR con la revisora.
## Ahora — B (B38 session_011rdCWW8pAdyatYDvwhPW7r desde 20-12 23:07 UTC; a 145k, relevo pedido)
- Rama claude/s20-f1sim2 5553e52 (nueva desde NEXOCHAT por orden de la revisora; f1sim queda atrás) = E4a + F1/#64 (base simulador tests/sim/simulador.js+sim_base.js+sim_casos.js; tick: gracias solo con oidoAhora; APR+CONF) + F1 #20 (canReach 52807fc APR; enGracia cb6bed5 roja fc7cfb3, re-CONF pedida).
- Previa de f1sim2 en curso (roja 0c4454b → arreglo 5553e52).
- Tras el PARO: `subir.js previa` → candado src/,plugins/,.gitignore → revisar → soltar; ZONA OK + rev a la revisora (FOCO 22).
- Siguiente F1: #10 (medición, solo con cambio de conducta); simulador: cada lote pasa su caso pendiente a run().
- APK 3555 publicada y verde (E2 de F1); timbre 3555 (llamada con app cerrada) espera estado+log del dueño.
## Ahora — Validador (V7XkA session_011rdCWV7XkA2EqLabKC2G8u, 244k used 21-12 00:06 UTC: relevo al llegar 250k)
- Hecho (CONF en APROBACIONES): user_off 1bb1b02+c049c79, P2·S2 2c19719, P3·S3 c7342d9, F1/#64 978c21da, F1 #20 5d24003=cb6bed5.
- Diseños CONF sin código aún: ninguno. P5·S5 55d28dc CONF OK pero la revisora puso CAMBIOS (synclink sr_dueno_real): re-CONF solo con `node tools/conf_diff.cjs` desde 55d28dc.
- Siguiente: esperar PIDE CONF; revisar con tools/conf_diff.cjs; poner «diff a..b» en cada CONF.
