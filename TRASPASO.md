# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

## Ahora — Revisora RELEVO (Vd3Ww71 session_011rdCWVd3Ww71odQ3VXB7Ui sale 20-12 17:12 UTC, 176k propios; la sucesora la archiva)
- Sesiones: A30 session_011rdCWUU7DMmyUPusjQxoAN (~130k) · B34 session_011rdCWTWGAvki9MTWqiYsV5 (~165k) · validador session_011rdCWVov7QJZe5bV1qcNKd · coordinador session_011rdCWTbEpSJ6aBUgNEgbwa. Gasto ≈$12,8/h, tope $4/h (coordinador).
- TREN HORARIO (APROBACIONES 02324eb) y GRUPOS: cada APK cierra su trío completo (nexo-private auditorias/PENDIENTES_15-12.md «TRÍOS», P1–P17). Va P1: faltan 17/19 (#6 publicado APK 3552). Reparto: A30 p1sb (S-1/S-3/#55/#11) → #41 → G1 (F-3, F-29 selector); B34 Z dormido → E3 f1e3b → #28/#36 → #64.
- Tren 17 UTC: f1r2 (#48) claude/s20-f1r2d rev/c2b75b9 en CI (worktree /home/user/wt_f1r2c; APR 2088a7e). Verde → candado --archivos plugins/nexo-ble/,src/net/ → `subir.js publicar c2b75b9` → soltar → hora en APROBACIONES + aviso al coordinador (hora de la APK).
- #95b APR e8d49c1 (CONF 7445a1d) → tren al estar verde; ítem nuevo A: vigilancia de 15 min ignora user_off. #96b en CI rev/5d6f0a9 (A30).
- Z dormido CAMBIOS 8a43f10 (B34). cabezaci APR 5a5ab6d puede entrar. Al relevar una B, abrir la nueva en el mismo turno.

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
