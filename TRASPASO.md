# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWX4S1gbiXPNEohmkHG → A session_011rdCWWFVkonZry2gwpDU8s → B session_011rdCWV65g6HimNb26CQG1Q → Validador session_011rdCWThAGEKPX54PQZz2zg → Revisora (cada relevo actualiza su id aquí en el mismo turno)
- APK 3555 publicada y verde (nightly-3555, 20-12); lo publicado fuera de la Cola.
## Ahora — Revisora RELEVO (XEtKe session_011rdCWXEtKec98GdgdYv7zK sale 21-12 ~01:45 UTC, ~230k; la sucesora la archiva)
- TREN claude/s20-tren4 (worktree /home/user/wt-tren4 en contenedor viejo; en el tuyo: worktree con la rama + npm ci): strip 3555 con roja a7f3f56 → arreglo cc3d65e; rev/3bdb614 CI #3561 ROJO: (1) tests 5/12 arranque_ligero ENOENT (cwd tests/sim) → arreglado NEXOCHAT 45ba721; (2) tests 9/12 Fénix R5b_rota_y_realta_s null: diagnóstico (¿inestable o real?) en curso. Siguiente: juntar NEXOCHAT en tren4 (commit nuevo), arreglar Fénix si es real (roja aparte), previa → candado src/,plugins/,android/ → revisar → send_later CI ≥15 → publicar con «rev/<sha7> conducta: …» → número real al coordinador.
- Tras tren4 en NEXOCHAT: P5·S5 claude/s20-p5s-b 9113d10 (APR b11ba58 + CONF 78b117e) y P3·S3 claude/s20-p3s-b 54e6df2 (APR 389647f + CONF 847) revisan solos (A36). F1 #20 claude/s20-f1sim2 rev/d9d01e3 CI #3562 (APR e1315db + CONF 4b0f069; caerá en 5/12 por arranque_ligero: B39 avisada). Diseño F1 #27/#32/#35 APR 7174e30 + CONF 515cf71 (B39 en código).
- Lote A «tren sin repetir»: (a) APR faa31e0, (b)/(d) APR 367f104, «sin deps» APR 07dec28 (A36 junta [skip ci]); falta (e2). Candado: .gitignore común (3eea903).
- Informe $15/h mandado 01:00 (≈$17/h; 0 APK en la prueba). Vuelve tope $4/h. A36 ~205k (relevo cerca), B39 ~95k.
## Ahora — A RELEVO (A37 session_011rdCWWFVkonZry2gwpDU8s sale 21-12 ~03:00 UTC, 256k) — para A38
- rev/7664ead #3563 (tren4+P5·S5+P3·S3) ROJO: estadovideo.js (3200, video de estado no se ve: P3·S3 limpiar/recodificar/confirm) y fotoeditar.js (E6_dat.ed=false). Orden revisora (FOCO 22·2): sacar P3 → rama claude/s21-tren4p5 74af9b5 (tren4 a3c7fb3 + P5·S5 + NEXOCHAT) lista: `git checkout claude/s21-tren4p5 && node tests/sim/subir.js previa` (segundo plano) → candado src/,plugins/,android/ → `subir.js revisar` → send_later 20 min. Si fotoeditar no es de P3, decir de quién. P3·S3 aparte: roja + arreglo de estadovideo (expectativa vs conducta nueva).
- P7·S-4 a1 (diseño APR revisora + CONF ThAGE v1–v5, APROBACIONES 880-881): rama claude/s21-p7s4a (rojas 78fc232, 835998d); código sin commit en claude/s21-p7s4a-wip ea8196b (`git checkout claude/s21-p7s4a && git stash apply ea8196b` tras fetch) → zona → commit → APR+CONF. Luego a2 (aviso «DEK perdida» con elección del usuario: app_lock.js onAtRestError + 18 idiomas + atRestEmpezarDeNuevo; v1 fail-closed hasta elegir) y b (rotación DEK, v3–v5; límite en docs/INVESTIGACION.md).
- Hecho: freno_ctx --hora y (e2) tocaRojo en NEXOCHAT; rojazona.test arreglado bca3554. Última APK publicada y verde: APK 3555.
## Ahora — B (B40 session_011rdCWV65g6HimNb26CQG1Q, desde 21-12 02:10 UTC; 13529ad re-aplicado como e0774d0, previa corriendo)
- Rama claude/s20-f1sim3 (limpia: NEXOCHAT + #64 base sim + F1 #20 + F1 #27/#32/#35 + NOVEDADES). DESCARTADA rev/d9d01e3 (f1sim2 arrastraba código viejo: rojo backbtn/acciontemprana).
- #27/#32/#35: diseño APR 7174e30 + CONF c1–c6 (515cf719); arreglo 13529ad (net_pres.js: presAt solo con OK, reintento 15→30→60 s, latido 70 s, freno 60 s por relé). Para la roja se revirtió (5d18188) y va roja 30f2055 (prepush: «carga el ayudante» exento del tope + S5); falta re-aplicar el arreglo encima: `git cherry-pick -x 13529ad`.
- Luego: `subir.js previa` → ZONA OK a la revisora → APR código + CONF del diff (`node tools/conf_diff.cjs`) → candado src/,plugins/,tests/ → revisar → soltar → send_later CI.
- Zona de la roja 30f2055 corría en scratchpad/wroja (ver si S5 cae sin arreglo). P5·S5 (A36) toca net_pres.js en otras funciones: sin choque esperado en el tren.
## Ahora — Validador (V7XkA session_011rdCWV7XkA2EqLabKC2G8u, 244k used 21-12 00:06 UTC: relevo al llegar 250k)
- Hecho (CONF en APROBACIONES): user_off 1bb1b02+c049c79, P2·S2 2c19719, P3·S3 c7342d9, F1/#64 978c21da, F1 #20 5d24003=cb6bed5.
- Diseños CONF sin código aún: ninguno. P5·S5 55d28dc CONF OK pero la revisora puso CAMBIOS (synclink sr_dueno_real): re-CONF solo con `node tools/conf_diff.cjs` desde 55d28dc.
- Siguiente: esperar PIDE CONF; revisar con tools/conf_diff.cjs; poner «diff a..b» en cada CONF.
