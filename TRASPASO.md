# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

## Ahora — Revisora (Vd3Ww71 session_011rdCWVd3Ww71odQ3VXB7Ui, desde 20-12 13:20 UTC)
- Sesiones: A30 session_011rdCWUU7DMmyUPusjQxoAN · B34 session_011rdCWTWGAvki9MTWqiYsV5 · validador session_011rdCWVov7QJZe5bV1qcNKd · coordinador session_011rdCWTbEpSJ6aBUgNEgbwa. Archivadas: V4vES2r, B32, A29, B33.
- **APK 3552 publicada y verde** (S#6, NEXOCHAT 5bd16d0, 20-12 ~16:40 UTC). Fuera de la Cola: nada.
- TREN HORARIO (coordinador 16:42, APROBACIONES 02324eb): cada hora `claude/apk-HH` con todo lo APR (+CONF) y zona verde; una previa + un CI + publicar; aviso de hora al coordinador.
- Tren 17 UTC: f1r2 = claude/s20-f1r2d (worktree /home/user/wt_f1r2c; APR 2088a7e) → revisar → CI → publicar.
- #95b CAMBIOS 027bae0 (A30). Z dormido (B34) CONF diseño 999add0, código en zona. f1e3b (E3) espera Z. cabezaci APR 5a5ab6d puede entrar.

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
