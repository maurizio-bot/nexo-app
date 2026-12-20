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

## Ahora — A (A29 session_011rdCWXLQSunCYsMzWenNVq, 20-12 13:45 UTC; APK 3543 publicada, en prueba #91)
- S#6 claude/s20-s6 (local, sin empujar: el push de la rama antes de rev/* deja el CI sin correr): CI #3545 rojo → roja 15510d4 avisocalmo + arreglo c3c6b93 (aviso calmo z1000, también pinviejo) + zonafuera F6c (7664652). Falta: previa → revisar → APR del diff nuevo.
- #95b previa OK 0af5155 (sin empujar): candado android/app/,plugins/,src/ui/ → revisar tras S#6. cabezaci APR (no entra a NEXOCHAT hasta publicar f1r2c y S#6).
- Después: #96b aa9a48f (merge NEXOCHAT local 0a9abca), p1sb 4a96739 (detalle: «A27 RELEVO» en docs/traspaso_historia.md).

## Ahora — B RELEVO (B32 session_011rdCWTuFXNk7R93NBqA2GZ sale 20-12 13:35 UTC, ~225k totales) — para B33
- **F1 E3 claude/s20-f1e3b 3c8c699** = f1r2 (d27c23c) + NEXOCHAT + E3 r1–r3 (APR revisora; t0 de NetBgPresTest arreglado 6a) + r3′ c1: roja P15 b374e5a (presoculta.js, _bgConfig sin identidad borra) + arreglo 3c8c699 (_presBgSync antes del !me()); zona VERDE 9eeb53b34c. Falta: `subir.js previa` → candado --archivos plugins/nexo-ble/,src/net/ → `revisar` → soltar → CI → publicar (publica f1r2 y E3 juntos). rev/3f380f0 SUPERADA (no publicar; descartar).
- **Pendiente r3′ c2 (revisora):** roja que pase por el camino Fénix (cambio de identidad → _presBgSync borra por nx/idp distintos, net_presbg.js:29). «NET apagado» lo retiró el validador (no hay interruptor). Validador session_011rdCWVov7QJZe5bV1qcNKd: CONF del diff r3′ tras eso.
- claude/s20-f1r2c (5fbf9cd verde #3544) quedó dentro de f1e3b; no se publica sola. relevo150 descartado (coordinador 12:00: 240k/250k).
- Local: .deps → `mkdir -p tests/sim/.deps && ln -sfn /opt/node-tools/node_modules tests/sim/.deps/node_modules` en cada worktree. Kotlin a veces cae por el daemon de Gradle: re-correr zona antes de buscar causa. Candado SUELTO.
## Ahora — Validador (session_011rdCWVov7QJZe5bV1qcNKd)
- S#6 CONF final 91455ab (hecho).
- Pendiente 2: F1 E3 a64a074 CAMBIOS r1–r3 (3f8159c); CONF solo del diff del arreglo con ROJA OK + ZONA OK.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
