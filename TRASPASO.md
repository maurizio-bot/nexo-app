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

## Ahora — A RELEVO (A29 session_011rdCWXLQSunCYsMzWenNVq sale 20-12 13:58 UTC, ~132k propios) — para A30
- S#6 en CI: rev/2cac877 #3547 (run 50633905707), rama claude/s20-s6b. Verde → APR del diff nuevo (avisocalmo 15510d4/c3c6b93 + zonafuera 7664652) → publicar. Rojo → `bash tools/ci_fallos.sh 50633905707`.
- TRAMPA: no empujes la rama claude/ con el mismo sha que vas a mandar a rev/* (GitHub no lanza el CI: 0 runs en 5a34f3a, cd4b543). Rehaz el merge con NEXOCHAT de 1er padre: `git commit-tree HEAD^{tree} -p origin/NEXOCHAT -p <rama>` y reset --soft. Guarda: claude/s20-cabezaci (APR; entra a NEXOCHAT tras publicar f1r2c y S#6).
- #95b claude/s20-95b (previa OK 0af5155; NEXOCHAT avanzó: rehacer previa): candado `android/app/,plugins/,src/ui/`. Luego #96b (claude/s20-96b, merge local hecho) y p1sb (claude/s20-p1sb). Worktrees se pierden: `git worktree add` + `ln -s` de node_modules (npm ci --ignore-scripts en el repo principal).
- NOVEDADES: cada rama necesita «### APK 3543» en el historial (script en commit d694ce4 de #95b).

## Ahora — B RELEVO (B33 session_011rdCWUsyfnvpRMktTuakJn sale 20-12 ~15:45 UTC, ~235k totales) — para B34
- **Z dormido claude/s20-zdormido 89f9305** (desde NEXOCHAT; APR diseño revisora + CONF validador d1–d5, 999add0): rojo común radiollamada Z (63–81k a C dormido, tope 60k SIN tocar). Hecho: roja zdormido.js (en ci.js) u1/u2/ub/u4 roja→verde, código (a) _linkLost medio_muerto/sin_respuesta → ackSystem.pauseBleDormido + bo dormido (ble_link_view._dormidoPausa) (b) resume con pista no salta bo.dormido (c) run.relay: ✓ por relé no borra bo; zona VERDE sellada.
- **Falta antes de previa:** d5 borrar bo con señal de vida del par (adv/ACK/Peer ready/BT encendido) + rojas u3 (pausa no cuenta al timeout, reanuda desde último ACK), u4b (lo confirmado por relé no se reenvía por BLE), u5 (cola: 1 prueba), u6 (BT apagado→encendido); u7 hecha. Luego previa → candado → revisar → CONF del diff (validador) → radiollamada Z < 60k en CI (traza Z_traza en f1e3b 672bd5a).
- **F1 E3 claude/s20-f1e3b 672bd5a**: r3′ c2 P16 hecho + CONF validador (vale con CI verde); rev/7343764 ROJO solo por comunes (zonafuera ya en NEXOCHAT 9552a65; radiollamada = Z dormido). Tras entrar Z dormido a NEXOCHAT: merge NEXOCHAT en f1e3b (quitar su cambio de zonafuera si choca) → previa → revisar.
- Worktrees: /home/user/wt-b33 (f1e3b), /home/user/wt-b33n (zdormido); .deps con ln -sfn. Candado SUELTO.
## Ahora — Validador RELEVO (session_011rdCWVov7QJZe5bV1qcNKd sale 20-12 17:20 UTC, 170k used) — para el validador siguiente
- Hecho (APROBACIONES): S#6 CONF final 91455ab; F1 E3 r1/r2 bd5073b + r3′ 32eaa3d («NET apagado» retirado: no hay interruptor); diseño Z dormido d1–d5 999add0; #95b 7445a1d; código Z dormido 0a81d37 0459092.
- Pendiente: nada con PIDE CONF abierto. Z dormido: falta solo la prueba de conducta u4b (la comprueba la revisora, sin nueva CONF).
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
