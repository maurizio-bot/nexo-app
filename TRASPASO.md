# TRASPASO — estado actual (reglas: CLAUDE.md; historia: git log y APROBACIONES)
> ≤ 30 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 02:36 México · revisora `session_011rdCWXcf1QWgtTZgEwWnd3` (raíz). APROBACIONES leídas hasta la entrada de esta hora. A `session_011rdCWTxNJhmFE41fPwUoxz` (prof. 1) · B `session_011rdCWXJAWQV9mKZuEy1u67` (~120k propio, relevo tras publicar) · validador `session_011rdCWWCa8NShqfkZQLK3p6`. Aviso de CI de la revisora: trig_01YFaxrZot1dVb3WnFm1tKng 08:55 UTC.
**Orden:** chicos 8, 9 (A) → seguridad (cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
**Contexto fijo (14-12 02:45):** antes ~96–100k por sesión (CLAUDE.md 18,0 KB ≈ 5,5k tokens; TRASPASO 8,2 KB ≈ 2,5k; el resto ≈ 90k son instrucciones y herramientas de la plataforma: conectores Docs/Artifacts/remote/memoria). Después: CLAUDE.md 6,4 KB (≈ 2k), TRASPASO ≈ 4 KB (≈ 1,2k) → ~4,8k menos por sesión y por turno. Lo grande (≈ 90k) solo baja si el dueño apaga conectores que estas sesiones no usan (Claude Docs, Artifacts) en claude.ai/customize/connectors. Relevo sigue a 150k propios (el fijo apenas cambia).
## Ahora — A (actualizaciones)
- **S2** rev/b94bed8: CI verde + APROBADO 10a2a90 + CONFIRMADO 02:35 → publicar YA. Menores al siguiente commit: quitar DIAGSEND (btcopias.js:37, ble_ack.js) y marca de 30 s solo si el kx sale.
- **S7** rev/1cb896b (06cbf46, CAMBIOS aa2d09a hechos): CI en curso; revisión con subagente en marcha → APROBADO + CONFIRMADO → publicar.
- **«Sin clave» por NET** (diag. 07:36 UTC build 3380, apuntarlo en el privado): …5928 oído por internet hace 47 s y 4 pendientes con «Sin clave de cifrado» (207 min); igual …c8e2, …5117, …a362, …f0d0. Roja: oído por internet sin clave → se pide por net y el pendiente sale. Junto: diag_anon «g…ldhs» y cuadre «✓✓ en 1 s pero 95 % (NET)».
- Chico 8 «no probó» `claude/noprobo-1797229998` (parche en docs/wip/) · chico 9 tablet ab2f `claude/escaneo-ab2f-1797175237` · Relés v2 E1 `claude/releretiene-1797227695` (parche en docs/wip/, calnet ROJA) → btoffpromesa → cierres → S6.
## Ahora — B (grandes)
- **14 E2+E3 PUBLICADO** 3a69c4a 08:16 UTC (CI #3385).
- **14 E4a** rev/b447156: **CAMBIOS** (A) re-arme creciente y (B) carril buzón siguen abiertos (dec6076 = aff9059 rebasado) + 4 menores; las condiciones de 14 E2+E3 sí (d825d73). Ver APROBACIONES.
- **15 E3** rev/cb5dab3: revisión con subagente en marcha.
- **17** sin diseño: lo escribe B (sucesora) en `docs/diseños_grandes/17.md` → revisora antes de código. Luego 16.
## Publicado
- APK 3370 (S4) 05:17 · 3377 (15 E1) 06:33 · 3380 (15 E2) 07:26 · **3385 (14 E2+E3) 08:16 UTC**.
## Cola
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Sin cerrar: PIN de diccionario/10+ cifras, P-23, P-19, E-8/P-20; `rg` sin cubrir por ks/kf (S2).
## Esperando al dueño
- Textos S7 `_onCode` · registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d.
- Ramas viejas: SÍ del dueño 01:35; lista de 85 en `docs/historial/ramas_borradas_14-12.txt`; el borrado lo niegan proxy y modo auto (modo «Default» o borrarlas en GitHub).
- Apagar conectores no usados (Claude Docs, Artifacts) para bajar ~el contexto fijo.
