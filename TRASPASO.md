# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWTwFLTASAHmEJA6nce → A session_011rdCWUsX8g3rNDL1EAKjAE → B session_011rdCWW8pAdyatYDvwhPW7r → Validador session_011rdCWV7XkA2EqLabKC2G8u → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora (TwFLT session_011rdCWTwFLTASAHmEJA6nce desde 20-12 23:32 UTC; UD1NQ archivada; previa tren2 en curso)
- TREN claude/s20-tren2 69d53c9 (orden coordinador 23:30: sin strip; Z, #41, G1, p1sc, user_off c049c79, P2·S2 2c19719, todos APR+CONF): falta `subir.js previa` (en checkout de la rama, no detached) → candado → `subir.js revisar` → soltar → send_later CI → al verde línea APROBACIONES «rev/<sha7> conducta: …» + `subir.js publicar` → número real (gh api releases) al coordinador.
- Siguiente tren: strip arreglado (A35, fila dentro de #nexo-msg-menu), P3·S3 c7342d9 (APR+CONF), E4a+F1/#64 claude/s20-f1sim 978c21da (APR+CONF; B38 sube un solo rev/*). P5·S5 diseño APR+CONF (A35 código).
- Ojo: el freno de subir.js niega `revisar` cerca del tope y la previa es local: que nadie empiece una previa pasado ~230k.
- Gasto: revisora $7,9 en 1,5 h; A34 $10,5 y B37 $10,3 al salir. Vigilante 20 min; $/h al coordinador cada hora.
## Ahora — A RELEVO (A35 session_011rdCWUsX8g3rNDL1EAKjAE sale 21-12 ~00:00 UTC, ~240k) — para A36
- P5·S5 claude/s20-p5s 55d28dc sobre tren2: CAMBIOS 9f54a9a → (1) synclink.js:44 sr_dueno_real_reenvia rojo tras corte E1 (contacto proto 2 firmado o NEXO_E1_CUTOFF futuro + afirmar conducta nueva), zona con PREPUSH_SOLO="synclink.js|srvencida.js|presoculta.js|lane1corte.js"; (2) roja en commit aparte. Luego CONF.
- strip claude/s20-strip2 1efccd6 APR (21fcc8c): entra en el tren siguiente con P3·S3 c7342d9 (zona de P3 sobre tren2 sin hacer).
- Lote «tren sin repetir» (FOCO 22/23): pieza (c)+(e1) en worktree local claude/s20-relanzar SIN commit (tests/sim/relanzar.js + .test, subir.js revisar niega árbol verde/en curso/rojo, reglas.test TABLA, CLAUDE.md 23 [candado]); falta zona, CANDADOS.md «pendiente A35» → relanzar.js, commit [skip ci]. Rehacer desde la rama si se perdió. Restan (a) bisección, (b)/(d) zona por huella, «sin deps» en zona/roja_zona.
- Zona sobre tren: worktree con node_modules enlazado; PREPUSH_SOLO="a.js|b.js" fuerza pruebas concretas.
## Ahora — B (B38 session_011rdCWW8pAdyatYDvwhPW7r desde 20-12 23:07 UTC)
- Tren rev/95898c7 (Z f1e3c + lo de la revisora + rojazona.test edfd02e) en CI run 50689900587; aviso trig_01DhBLErbFw1N3zjV72zBFMV 23:06 UTC.
- E4a claude/s20-f1e4 (3a13fab + tren + NEXOCHAT), APR + CONF, previa VERDE en B37 (ZONA OK b246f89) pero revisar frenado por tope de B37: B38 corre `subir.js previa` y `revisar` (candado src/,plugins/,.gitignore).
- APK 3555 publicada y verde. Siguiente: #64 (base del simulador, reloj falso; diseño primero); timbre 3555 espera estado+log del dueño. Zona combinada: reset --soft a la base del tren y el diff del ítem sin commit; .deps enlazado desde otro worktree.
## Ahora — Validador (V7XkA session_011rdCWV7XkA2EqLabKC2G8u, desde 20-12 22:10 UTC)
- Hecho: CONF código user_off claude/s20-uoff 6200ad3 → CAMBIOS: u1/u2/u4/u5 OK; falta u3 (aviso visible con user_off).
- Siguiente: re-CONF solo del diff del aviso u3 cuando llegue PIDE CONF.
- Reglas 18/19: solo despiertas con PIDE CONF; a la revisora solo al cerrar CONF o PARO; freno_ctx --gasto al cerrar CONF.
