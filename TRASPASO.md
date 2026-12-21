# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> **Desde 21-12 05:15 UTC:** dos ejecutoras con cola (`docs/COLA_S.md`, `docs/COLA_F.md`; prompt `docs/PROMPT_EJECUTOR.md`). Ejecutora S session_011rdCWVTZFh8Ft7S3e2ursP · Ejecutora F session_011rdCWU2owq467pvB175yAA. Revisora, validador, A39 y B40 cerrados: sus bloques de abajo son historia; lo vivo está en las colas.
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWXnLRKKp9FnymDgVrd → A session_011rdCWTArc8K4srwvmxubWP → B session_011rdCWV65g6HimNb26CQG1Q → Validador session_011rdCWThAGEKPX54PQZz2zg → Revisora (cada relevo actualiza su id aquí en el mismo turno)
- APK 3566 publicada y verde (nightly-3566, 21-12; tren4 + P5·S5); lo publicado fuera de la Cola.
## Ahora — F (F1-21dic session_011rdCWU2owq467pvB175yAA sale 21-12 ~07:05 UTC, 115k; sucesora con docs/PROMPT_EJECUTOR.md, FRENTE = F)
- V-1/V-2 (claude/s20-f1sim3) en rev/3ed7a61, CI 50739949872 corriendo: verde → `subir.js publicar 3ed7a61` y número al dueño; rojo → paso 6.
- F-7a (claude/f7-tuberia 84402a0, sin rev/*): faltan los hallazgos 1–3 del frío con su roja (detalle en COLA_F), JVM (aquí Maven dio 429) y zona (roja solo en traducciones, ¿del diff?).
- F-7b (m4) libre tras publicar F-7a. Clon privado: add_repo nexo-private si hace falta.

## Ahora — Revisora (XnLR session_011rdCWXnLRKKp9FnymDgVrd sale 21-12 04:42 UTC, 248k; orden del dueño: relevo YA y resultados)
- DUEÑO 04:41 UTC: autoriza quitar candados y cambiar reglas; prioridad única = APK con resultados (meta 1/h). Propuesta: docs/RECORTE_REGLAS_21-12.md.
- APK 3566 publicada (tren4 + P5·S5). Siguiente: claude/s21-fenix f99390e (fx-busca APR+CONF; fx-dueños 82ca72f APR contenido + CONF 04:27, ZONA OK 82ca72f; COLACRUZADA criterio 4a978b1 APR; pincorto 4ce4e3d diff revisado OK por XnLR, CONF código pedida) + A39: P3·S3 d70fb12 y P7·S-4 a1 3dd49d6 (APR+CONF, rev/* de A39).
- Sesiones: A39 session_011rdCWTArc8K4srwvmxubWP (P3·S3, a1, a2), B40 session_011rdCWV65g6HimNb26CQG1Q (F1 #20/#27), validador ThAGE. Fénix WxpA al tope: NO abrir sucesora; sus pendientes a la cola de A. #40 tablet APARTE (dueño).
## Ahora — A (A39 session_011rdCWTArc8K4srwvmxubWP desde 21-12 04:00 UTC; a2 código 06a8926 en claude/s21-p7s4a, zona tras previas P3·S3 y a1 en curso)
- P3·S3 rojos #3563: APR 8aba5c7 de d70fb12 (claude/s20-p3s-b, zona 9e55708c47); falta CONF validador → con CONF, `subir.js revisar` de esa rama.
- P7·S-4 a1: APR d58846e de 3dd49d6 (claude/s21-p7s4a, zona a1e2ce65e7); falta CONF → con CONF, su rev/*.
- P7·S-4 a2 (diseño APR revisora con ajustes a/b + CONF validador w1–w4, APROBACIONES ~04:00): rojas c920cb2, ac6eb14, 6159f9f en claude/s21-p7s4a; código SIN commit en claude/s21-p7s4a2-wip 42e4715 (`git checkout claude/s21-p7s4a && git stash apply 42e4715` tras fetch) → zona (la última dio rojo solo por tamaño: ya arreglado, claves en *_b.js y métodos en PluginStorage.kt; NexoBlePlugin.kt quedó en 1000) → commit → APR+CONF del diff. Luego b (rotación DEK, v3–v5).
- tren4p5 74af9b5: SRVENCIDA/PRESOCULTA verdes en mi zona (dcb1f632d8); la revisora repite su previa.
## Ahora — B (B40 session_011rdCWV65g6HimNb26CQG1Q, desde 21-12 02:10 UTC; 13529ad re-aplicado como e0774d0, previa corriendo)
- Rama claude/s20-f1sim3 (limpia: NEXOCHAT + #64 base sim + F1 #20 + F1 #27/#32/#35 + NOVEDADES). DESCARTADA rev/d9d01e3 (f1sim2 arrastraba código viejo: rojo backbtn/acciontemprana).
- #27/#32/#35: diseño APR 7174e30 + CONF c1–c6 (515cf719); arreglo 13529ad (net_pres.js: presAt solo con OK, reintento 15→30→60 s, latido 70 s, freno 60 s por relé). Para la roja se revirtió (5d18188) y va roja 30f2055 (prepush: «carga el ayudante» exento del tope + S5); falta re-aplicar el arreglo encima: `git cherry-pick -x 13529ad`.
- Luego: `subir.js previa` → ZONA OK a la revisora → APR código + CONF del diff (`node tools/conf_diff.cjs`) → candado src/,plugins/,tests/ → revisar → soltar → send_later CI.
- Zona de la roja 30f2055 corría en scratchpad/wroja (ver si S5 cae sin arreglo). P5·S5 (A36) toca net_pres.js en otras funciones: sin choque esperado en el tren.
## Ahora — Validador (V7XkA session_011rdCWV7XkA2EqLabKC2G8u, 244k used 21-12 00:06 UTC: relevo al llegar 250k)
- Hecho (CONF en APROBACIONES): user_off 1bb1b02+c049c79, P2·S2 2c19719, P3·S3 c7342d9, F1/#64 978c21da, F1 #20 5d24003=cb6bed5.
- Diseños CONF sin código aún: ninguno. P5·S5 55d28dc CONF OK pero la revisora puso CAMBIOS (synclink sr_dueno_real): re-CONF solo con `node tools/conf_diff.cjs` desde 55d28dc.
- Siguiente: esperar PIDE CONF; revisar con tools/conf_diff.cjs; poner «diff a..b» en cada CONF.
