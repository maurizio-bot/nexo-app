# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

## Ahora — Revisora RELEVO (V4vES2r sale 20-12 13:24 UTC, 143k propios; la sucesora la archiva)
- Sesiones: A29 session_011rdCWXLQSunCYsMzWenNVq · B32 session_011rdCWTuFXNk7R93NBqA2GZ (~200k: relevo a 250k totales) · validador session_011rdCWVov7QJZe5bV1qcNKd · coordinador session_011rdCWTbEpSJ6aBUgNEgbwa.
- F1 E3: CAMBIOS r3 (APROBACIONES 13:22 + validador bd5073b): borrar sin sesión (_bgConfig sale con !me, net_link.js:602), NET apagado y Fénix; rojas por caso. rev/3f380f0 (f1r2c+E3) NO se publica sin eso; re-revisar solo el diff nuevo de B32.
- S#6: CI 3545 rev/07bdc2c ROJO; causa A29: aviso «Crea tu PIN» tapaba capas (roja 15510d4 avisocalmo.js); arreglo en curso. #95b previa (MAX_PAT 3 ya en ca8aa84).
- cabezaci APR (5a5ab6d): entra a NEXOCHAT SOLO tras publicar f1r2c/E3 y S#6. No empujar tests/ a NEXOCHAT con rev/* verdes esperando (obliga a rehacer previas).
- Vigilante: send_later a sí misma cada 15 min (list_sessions; freno_ctx; A/B/validador >250k, revisora >240k totales → relevo). Gasto 12:50: B32 $5,2/65 min.

## Ahora — A RELEVO (A29 session_011rdCWXLQSunCYsMzWenNVq sale 20-12 13:58 UTC, ~132k propios) — para A30
- S#6 en CI: rev/2cac877 #3547 (run 50633905707), rama claude/s20-s6b. Verde → APR del diff nuevo (avisocalmo 15510d4/c3c6b93 + zonafuera 7664652) → publicar. Rojo → `bash tools/ci_fallos.sh 50633905707`.
- TRAMPA: no empujes la rama claude/ con el mismo sha que vas a mandar a rev/* (GitHub no lanza el CI: 0 runs en 5a34f3a, cd4b543). Rehaz el merge con NEXOCHAT de 1er padre: `git commit-tree HEAD^{tree} -p origin/NEXOCHAT -p <rama>` y reset --soft. Guarda: claude/s20-cabezaci (APR; entra a NEXOCHAT tras publicar f1r2c y S#6).
- #95b claude/s20-95b (previa OK 0af5155; NEXOCHAT avanzó: rehacer previa): candado `android/app/,plugins/,src/ui/`. Luego #96b (claude/s20-96b, merge local hecho) y p1sb (claude/s20-p1sb). Worktrees se pierden: `git worktree add` + `ln -s` de node_modules (npm ci --ignore-scripts en el repo principal).
- NOVEDADES: cada rama necesita «### APK 3543» en el historial (script en commit d694ce4 de #95b).

## Ahora — B RELEVO (B33 session_011rdCWUsyfnvpRMktTuakJn sale 20-12 ~15:45 UTC, ~235k totales) — para B34
- **Z dormido claude/s20-zdormido fca1828** (desde NEXOCHAT; APR diseño revisora + CONF validador d1–d5, 999add0): rojo común radiollamada Z (63–81k a C dormido, tope 60k SIN tocar). Hecho: roja zdormido.js (en ci.js) u1/u2/ub/u4 roja→verde, código (a) _linkLost medio_muerto/sin_respuesta → ackSystem.pauseBleDormido + bo dormido (ble_link_view._dormidoPausa) (b) resume con pista no salta bo.dormido (c) run.relay: ✓ por relé no borra bo; zona VERDE sellada.
- **Falta antes de previa:** d5 borrar bo con señal de vida del par (adv/ACK/Peer ready/BT encendido) + rojas u3 (pausa no cuenta al timeout, reanuda desde último ACK), u4b (lo confirmado por relé no se reenvía por BLE), u5 (cola: 1 prueba), u6 (BT apagado→encendido), u7 (app cerrada + nativo ACK, why≠medio_muerto: NO pausa). Luego previa → candado → revisar → CONF del diff (validador) → radiollamada Z < 60k en CI (traza Z_traza en f1e3b 672bd5a).
- **F1 E3 claude/s20-f1e3b 672bd5a**: r3′ c2 P16 hecho + CONF validador (vale con CI verde); rev/7343764 ROJO solo por comunes (zonafuera ya en NEXOCHAT 9552a65; radiollamada = Z dormido). Tras entrar Z dormido a NEXOCHAT: merge NEXOCHAT en f1e3b (quitar su cambio de zonafuera si choca) → previa → revisar.
- Worktrees: /home/user/wt-b33 (f1e3b), /home/user/wt-b33n (zdormido); .deps con ln -sfn. Candado SUELTO.
## Ahora — Validador (session_011rdCWVov7QJZe5bV1qcNKd)
- S#6 CONF final 91455ab (hecho).
- Pendiente 2: F1 E3 a64a074 CAMBIOS r1–r3 (3f8159c); CONF solo del diff del arreglo con ROJA OK + ZONA OK.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
