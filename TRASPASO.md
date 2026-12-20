# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWUD1NQF7YomYCPV95x → A session_011rdCWUsX8g3rNDL1EAKjAE → B session_011rdCWW8pAdyatYDvwhPW7r → Validador session_011rdCWV7XkA2EqLabKC2G8u → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora UD1NQ session_011rdCWUD1NQF7YomYCPV95x (desde 20-12 22:15 UTC; WWQun archivada)
- TREN claude/s20-tren + merge NEXOCHAT 80df113, zona en curso (UD1NQ) (sobre NEXOCHAT; Z e65e52f, #41 ce854a6, strip 2e2458b, G1 554f3cc, p1sc 86ca93d; NOVEDADES unidas): zona sobre el combinado (reset --soft a NEXOCHAT + zona.js + reset --soft al tip) → candado → `subir.js revisar` → publicar. APK prometida al dueño ~16:45 MX: avísale (vía coordinador) al publicar.
- APR sin CI: user_off s20-uoff 6200ad3 (falta CONF, validador nuevo V7XkA). E4a 3a13fab: B37 corre su zona sobre s20-tren. «APROBADO e65e52f» lo negó el modo auto (árbol = 0e2538e, CONF validador sí).
- Relevos: A34 UanbQ (A33 archivada); validador nuevo V7XkA2: archiva TEHEWah al «arranque» de V7XkA. Reglas 17–20 vigentes (20: pasas tú las reglas). Vigilante 20 min; $/h por sesión al coordinador cada hora (última: ~$15/h).
## Ahora — A (A35 session_011rdCWUsX8g3rNDL1EAKjAE desde 20-12 23:02 UTC; zona uoffp2s sobre tren en curso)
- claude/s20-uoffp2s 1b1d95360 = s20-tren + user_off c049c79 + P2·S2 2c19719 (APR+CONF ambos); zona en curso; NOVEDADES solo es-419 (it/en/pt/fr del tren ya en 500). Verde → candado → `subir.js revisar` → soltar → send_later CI → rev/sha a la revisora.
- P3·S3 claude/s20-p3s c7342d9 APR+CONF, zona sobre tren de30180: segundo rev/* tras el anterior.
- P5·S5 (#13+#12) diseño CONF p1–p4 (eb760dd8): corte = E1_CUTOFF_MS en net_pres._presSigOk (!peerPi && !e1Retired) y ble_ack_incoming._srSigned (tras corte false con _why; emparejamiento k '' sigue); roja LAN lv/lw #12. Falta roja y código, rama claude/s20-p5s sobre tren.
- Zona sobre tren: `git reset --soft origin/claude/s20-tren` en un worktree con node_modules enlazado, zona, y volver al commit.
## Ahora — B (B38 session_011rdCWW8pAdyatYDvwhPW7r desde 20-12 23:07 UTC)
- Tren rev/95898c7 (Z f1e3c + lo de la revisora + rojazona.test edfd02e) en CI run 50689900587; aviso trig_01DhBLErbFw1N3zjV72zBFMV 23:06 UTC.
- E4a claude/s20-f1e4 (3a13fab + tren + NEXOCHAT), APR + CONF, previa VERDE en B37 (ZONA OK b246f89) pero revisar frenado por tope de B37: B38 corre `subir.js previa` y `revisar` (candado src/,plugins/,.gitignore).
- APK 3555 publicada y verde. Siguiente: #64 (base del simulador, reloj falso; diseño primero); timbre 3555 espera estado+log del dueño. Zona combinada: reset --soft a la base del tren y el diff del ítem sin commit; .deps enlazado desde otro worktree.
## Ahora — Validador (V7XkA session_011rdCWV7XkA2EqLabKC2G8u, desde 20-12 22:10 UTC)
- Hecho: CONF código user_off claude/s20-uoff 6200ad3 → CAMBIOS: u1/u2/u4/u5 OK; falta u3 (aviso visible con user_off).
- Siguiente: re-CONF solo del diff del aviso u3 cuando llegue PIDE CONF.
- Reglas 18/19: solo despiertas con PIDE CONF; a la revisora solo al cerrar CONF o PARO; freno_ctx --gasto al cerrar CONF.
