# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWXEtKec98GdgdYv7zK → A session_011rdCWVt8sKiUz9tf2xmLci → B session_011rdCWWiv1NDVBQ6isXLmow → Validador session_011rdCWThAGEKPX54PQZz2zg → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora XEtKe session_011rdCWXEtKec98GdgdYv7zK (relevo de TwFLT, archivada 21-12 00:09 UTC)
- TREN claude/s20-tren2 (worktree /home/user/wt-tren2, rama; deps: `npm ci` en raíz y en tests/sim): previa 5 sobre NEXOCHAT af36269 → ROJA OK b376dad, ZONA ROJA solo en chatvista (VISTA DEL CHAT, «falla también sola»). Diagnosticar (subagente) y arreglar con roja aparte; o meter strip2 1efccd6 (APR 21fcc8c, su zona con chatvista verde) si es lo que falta. Luego previa → candado → revisar → soltar → send_later CI ≥ 15 → publicar con línea «rev/<sha7> conducta: …».
- F1 #20 claude/s20-f1sim cb6bed5: CONF 7d26612; mi APR del diff hecho, falta la línea APR con «roja bd07d92 zona <sha>» cuando B38 dé su ZONA OK (candado aprobaciones.js). P5·S5 55d28dc CAMBIOS 9f54a9a (synclink + roja aparte; A36). Strip2 1efccd6 APR. P3·S3 c7342d9 APR+CONF sin zona sobre tren2.
- Reglas nuevas: FOCO 22 (hora fija :40, CI por ítem), 23 (nada dos veces), CANDADOS.md (af36269); prueba $15/h hasta 01:00 UTC (send_later de informe 01:00 ya programado). Lote A «tren sin repetir»: (c)+(e1) hechos 908aebd; faltan (a) bisección, (b)/(d) zona reusa, (e2), «sin deps».
- Validador nuevo ThAGE session_011rdCWThAGEKPX54PQZz2zg (V7XkA archivado). A: A35 relevando a A36 (archívala tras su «arranque» si A35 no lo hace).
## Ahora — A (A36 session_011rdCWVt8sKiUz9tf2xmLci desde 21-12 00:20 UTC)
- P5·S5 claude/s20-p5s-b sobre tren4: roja f8af023 + arreglo 9113d10, previa sellada (ROJA OK, ZONA OK 23ae778), APR b11ba58, CONF pedida. `revisar` cuando tren4 entre a NEXOCHAT (candado src/net/,src/ui/ble_ack_incoming.js).
- P3·S3 claude/s20-p3s-b sobre tren4 (APR+CONF de c7342d9): ROJA OK 0e61dc9, ZONA OK db5914a; igual, revisar tras tren4.
- Lote «tren sin repetir»: (a) bisección EN NEXOCHAT 6e3f69f (APR faa31e0). (b)/(d) EN NEXOCHAT (APR 367f104; caché ZONA_CACHE + base roja). «sin deps» EN NEXOCHAT (APR 07dec28). (e2): `revisar` niega tras rev rojo si el commit nuevo no toca archivos del mapa (zona_mapa) de las pruebas rojas; sin mapa no niega.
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
