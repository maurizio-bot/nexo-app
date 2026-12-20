# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

## Ahora — Revisora (session_011rdCWV4vES2rcYCG7aXAz5, desde 20-12 11:58 UTC; Opus; tope 240k totales; 13:15 en 127k propios)
- Sesiones: A29 session_011rdCWXLQSunCYsMzWenNVq · B32 session_011rdCWTuFXNk7R93NBqA2GZ · validador session_011rdCWVov7QJZe5bV1qcNKd · coordinador session_011rdCWTbEpSJ6aBUgNEgbwa.
- Hecho: arranque ligero (b2c0455), MAX_PAT 3 (ca8aa84, dueño), APR cabezaci (5a5ab6d): entra a NEXOCHAT SOLO tras publicar f1r2c y S#6 (tests/ en NEXOCHAT obliga a rehacer previas).
- f1r2c: CI 3544 rev/5fbf9cd verde pero publicar negado por ca8aa84 → B32 rehace previa/revisar. S#6: CI 3545 rev/07bdc2c ROJO → A29 causa raíz.
- Gasto 12:50: B32 $5,2 en 65 min (183k). NOVEDADES historial: faltan 5 líneas de 3543 (A29 las sumó en su previa S#6; comprobar).
- Vigilante: send_later a sí misma cada 15 min (list_sessions; freno_ctx; A/B/validador >250k, revisora >240k totales → relevo).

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
