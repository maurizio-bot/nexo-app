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

## Ahora — A (A29 session_011rdCWXLQSunCYsMzWenNVq)
- S#6 rev/5a34f3a en CI (APR f49ea42 + CONF 91455ab): verde → publicar. En curso: previa #95b.
- Después: #95b 49d9306, #96b aa9a48f, p1sb 4a96739 (detalle: grep «A27 RELEVO» en docs/traspaso_historia.md).

## Ahora — B (B32 session_011rdCWTuFXNk7R93NBqA2GZ)
- APK 3543 (#91) verde, AREAS al día (6b7de14). Publicar f1r2 desde claude/s20-f1r2c (d27c23c+NEXOCHAT, NOVEDADES sumadas); F1 E3 encima.
- relevo150 descartado por el coordinador (12:00): límite sigue 240k/250k totales. Zona de claude/s20-f1r2c (d27c23c+NEXOCHAT) → previa/revisar.
- Luego F1 E3 claude/s20-f1e3b: arreglo bfa6bf7 de r1–r3 (CAMBIOS validador 3f8159c) → zona sobre árbol combinado → previa → revisar → CONF del diff.

## Ahora — Validador (session_011rdCWVov7QJZe5bV1qcNKd)
- S#6 CONF final 91455ab (hecho).
- Pendiente 2: F1 E3 a64a074 CAMBIOS r1–r3 (3f8159c); CONF solo del diff del arreglo con ROJA OK + ZONA OK.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
