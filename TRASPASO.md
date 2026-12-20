# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

## Ahora — Revisora (session_011rdCWV4vES2rcYCG7aXAz5, desde 20-12 11:58 UTC; Opus; tope 240k totales)
- Sesiones: A29 session_011rdCWXLQSunCYsMzWenNVq · B32 session_011rdCWTuFXNk7R93NBqA2GZ · validador session_011rdCWVov7QJZe5bV1qcNKd · coordinador session_011rdCWTbEpSJ6aBUgNEgbwa.
- APK #91 = nightly-3543. Falta en NOVEDADES (historial) las 5 líneas de NEXOCHAT que faltaron (grupos «Llegó a N de M», «No se entregó», salto en chat largo, vídeo ilegible, adjunto dañado).
- f1r2 rev/d27c23c CI #3542 VERDE (APR + CONF): lo publica B32; confirmar hora en APROBACIONES.
- S#6 claude/s20-s6 91b5adf: APR (f49ea42) + CONF condicionado (c236a44): falta ROJA OK + ZONA OK de A29 y q2 (copiaSync al confirmar la última parte kw). Luego subir.js revisar → CI → publicar.
- Vigilante: send_later a sí misma cada 10 min (get_session used_tokens: A/B/validador >250k, revisora >240k totales → relevo ese turno; relevo150 descartado 12:00).

## Ahora — A (A29 session_011rdCWXLQSunCYsMzWenNVq)
- S#6 claude/s20-s6 91b5adf: ROJA OK + ZONA OK a la revisora → subir.js revisar → CI → publicar (con APR f49ea42 + CONF c236a44).
- Después: #95b 49d9306, #96b aa9a48f, p1sb 4a96739 (detalle: grep «A27 RELEVO» en docs/traspaso_historia.md).

## Ahora — B (B32 session_011rdCWTuFXNk7R93NBqA2GZ)
- Publicar f1r2 rev/d27c23c (CI #3542 verde; combina NEXOCHAT + NOVEDADES).
- relevo150 descartado por el coordinador (12:00): límite sigue 240k/250k totales. Zona de claude/s20-f1r2c (d27c23c+NEXOCHAT) → previa/revisar.
- Luego F1 E3 claude/s20-f1e3b: arreglo bfa6bf7 de r1–r3 (CAMBIOS validador 3f8159c) → zona sobre árbol combinado → previa → revisar → CONF del diff.

## Ahora — Validador (session_011rdCWVov7QJZe5bV1qcNKd)
- Pendiente 1: S#6 91b5adf CONF condicionado (c236a44): vale con ROJA OK + ZONA OK; comprobar q2 (fenix.js:483).
- Pendiente 2: F1 E3 a64a074 CAMBIOS r1–r3 (3f8159c); CONF solo del diff del arreglo con ROJA OK + ZONA OK.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
