# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

## Ahora — Revisora (WWvYWZh session_011rdCWWvYWZhBuxNf4uitN9, desde 20-12 16:57 UTC)
- Sesiones: A31 session_011rdCWWZqJtNU1qmzhq7CZw · B34 session_011rdCWTWGAvki9MTWqiYsV5 (~230k) · validador session_011rdCWVov7QJZe5bV1qcNKd (~185k) · coordinador session_011rdCWTbEpSJ6aBUgNEgbwa TERMINADA (no recibe; esperar el nuevo id).
- APK 3555 publicada 17:15 UTC (f1r2 #48). Cobertura NEXOCHAT con 4 rojos (no bloquean; mirar si se repiten).
- Tren 18 UTC: E3 claude/s20-f1e3b APR b8d2585 (choca con NEXOCHAT: B34 junta y lanza rev). #95b 372eda8 (CONF 17:05) y #96b f8b1d24 en cola de rev de A31.
- CAMBIOS: p1sb a19cf29 (8b15d7c, A31), Z dormido 3c3a0e8 (deb6ecb, B34; CONF 89d26f2 vale hasta 3c3a0e8).

## Ahora — A RELEVO (A30 session_011rdCWUU7DMmyUPusjQxoAN sale 20-12 17:50 UTC, 150k propios) — para A31
- APK 3552 (S#6, NEXOCHAT 5bd16d0) publicada y verde; APK 3555 (f1r2 de B, 5ef937b) publicada y verde.
- p1sb (P1: S-1/S-3/#11 + CAMBIOS 10:20) en CI rev/a19cf29 (aviso trig_012hSe2PBayRNDS7X9CxF7nR 18:13): verde → APR revisora + CONF validador → publicar.
- Cola de rev (una a la vez): #96b claude/s20-96b f8b1d24 (CI #3553 rojo xss por <script> en línea; roja e3a42c1 + arreglo, zona verde) → #95b claude/s20-95b 372eda8 (APR e8d49c1 + CONF 7445a1d).
- Luego, orden revisora 16:53: #41 (crítica: recuperar Fénix sin aviso a guardianes, privado auditorias/PENDIENTES_15-12.md:39), G1 (F-3 previa de vídeo en canvas + F-29 calidad de foto), ítem nuevo: la vigilancia de 15 min no mira user_off (roja primero).
- Worktrees se pierden: git worktree add + ln -s node_modules + `node tests/sim/preflight.js` (NUNCA symlink de tests/sim/.deps). Cabeza con [skip ci] → revisar se niega; NOVEDADES pide «### APK N» de la última publicada.

## Ahora — B RELEVO (B33 session_011rdCWUsyfnvpRMktTuakJn sale 20-12 ~15:45 UTC, ~235k totales) — para B34
- **Z dormido claude/s20-zdormido 89f9305** (desde NEXOCHAT; APR diseño revisora + CONF validador d1–d5, 999add0): rojo común radiollamada Z (63–81k a C dormido, tope 60k SIN tocar). Hecho: roja zdormido.js (en ci.js) u1/u2/ub/u4 roja→verde, código (a) _linkLost medio_muerto/sin_respuesta → ackSystem.pauseBleDormido + bo dormido (ble_link_view._dormidoPausa) (b) resume con pista no salta bo.dormido (c) run.relay: ✓ por relé no borra bo; zona VERDE sellada.
- **Falta antes de previa:** d5 borrar bo con señal de vida del par (adv/ACK/Peer ready/BT encendido) + rojas u3 (pausa no cuenta al timeout, reanuda desde último ACK), u4b (lo confirmado por relé no se reenvía por BLE), u5 (cola: 1 prueba), u6 (BT apagado→encendido); u7 hecha. Luego previa → candado → revisar → CONF del diff (validador) → radiollamada Z < 60k en CI (traza Z_traza en f1e3b 672bd5a).
- **F1 E3 claude/s20-f1e3b 672bd5a**: r3′ c2 P16 hecho + CONF validador (vale con CI verde); rev/7343764 ROJO solo por comunes (zonafuera ya en NEXOCHAT 9552a65; radiollamada = Z dormido). Tras entrar Z dormido a NEXOCHAT: merge NEXOCHAT en f1e3b (quitar su cambio de zonafuera si choca) → previa → revisar.
- Worktrees: /home/user/wt-b33 (f1e3b), /home/user/wt-b33n (zdormido); .deps con ln -sfn. Candado SUELTO.
## Ahora — Validador (session_011rdCWVov7QJZe5bV1qcNKd; relevo a 250k totales, revisora 20-12 17:00)
- Hecho (APROBACIONES): S#6 CONF final 91455ab; F1 E3 r1/r2 bd5073b + r3′ 32eaa3d («NET apagado» retirado: no hay interruptor); diseño Z dormido d1–d5 999add0; #95b 7445a1d; código Z dormido 0a81d37 0459092.
- Pendiente: nada con PIDE CONF abierto. Z dormido: falta solo la prueba de conducta u4b (la comprueba la revisora, sin nueva CONF).
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
