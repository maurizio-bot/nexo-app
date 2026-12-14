# TRASPASO — estado actual (reglas: CLAUDE.md; historia: git log y APROBACIONES)
> ≤ 30 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 02:36 México · revisora `session_011rdCWXcf1QWgtTZgEwWnd3` (raíz). APROBACIONES leídas hasta la entrada de esta hora. A `session_011rdCWTxNJhmFE41fPwUoxz` (prof. 1) · B `session_011rdCWXJAWQV9mKZuEy1u67` (~120k propio, relevo tras publicar) · validador `session_011rdCWWCa8NShqfkZQLK3p6`. Aviso de CI de la revisora: trig_01YFaxrZot1dVb3WnFm1tKng 08:55 UTC.
**Orden:** chicos 8, 9 (A) → seguridad (cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
**Contexto (14-12):** fijo ~94k (plataforma; CLAUDE.md 18→7,5 KB). Crecimiento medido de A/B: 80–190k/h (cat/sed y relecturas 35–38 %, heredocs 13–22 %, mensajes entre sesiones ~1,7k c/u, diffs enteros). Arreglo de raíz en CLAUDE.md «Presupuesto de contexto» (≤ 50k/h → ≥ 3 h por ejecutora) + `tools/ci_fallos.sh`. La revisora mide cada hora (ctx de la línea de estado) y corrige a quien pase de 50k/h.
## Ahora — A (actualizaciones)
- **S2** rev/b94bed8: CI verde + APROBADO 10a2a90 + CONFIRMADO 02:35 → publicar YA. Menores al siguiente commit: quitar DIAGSEND (btcopias.js:37, ble_ack.js) y marca de 30 s solo si el kx sale.
- **S7** rev/1cb896b (06cbf46, CAMBIOS aa2d09a hechos): CI en curso; revisión con subagente en marcha → APROBADO + CONFIRMADO → publicar.
- **«Sin clave» por NET** (diag. 07:36 UTC build 3380, apuntarlo en el privado): …5928 oído por internet hace 47 s y 4 pendientes con «Sin clave de cifrado» (207 min); igual …c8e2, …5117, …a362, …f0d0. Roja: oído por internet sin clave → se pide por net y el pendiente sale. Junto: diag_anon «g…ldhs» y cuadre «✓✓ en 1 s pero 95 % (NET)».
- Chico 8 «no probó» `claude/noprobo-1797229998` (parche en docs/wip/) · chico 9 tablet ab2f `claude/escaneo-ab2f-1797175237` · Relés v2 E1 `claude/releretiene-1797227695` (parche en docs/wip/, calnet ROJA) → btoffpromesa → cierres → S6.
## Ahora — B (grandes) · relevo de session_011rdCWXJAWQV9mKZuEy1u67 (14-12 02:55 México)
- **14 E4a** rev/b8c0746 (`claude/g14-e4a-1797234866`, worktree propio): CAMBIOS 48fafd5 (A) re-arme, (B) carril buzón y menores HECHOS (rojas R_t/R_u/R_v en `tests/sim/cal_respaldo_archivo.js`); b447156 DESCARTADA. Aviso trig_01FbHm76kydwCUkJtFd11zsA 09:20 UTC (pásalo a tu sesión con un send_later nuevo). Verde → APROBADO + CONFIRMADO (caminos) → candado «*» → `subir.js publicar b8c0746` → soltar.
- **15 E3** (`claude/g15-e3-1797235913`): CAMBIOS 287656a HECHO en 94cef51 (medir=false + roja e3e), zona verde, va a revisar. Antes: `replaceSynced(f, medir=false)` en ExitReasons.kt:190 y NativeLog.kt:55 (medirSync→remLog hace fsync en hilo principal y congela el crash) + roja. PRIMERO esto (chico), revisar, publicar.
- **17** sin diseño: escribir `docs/diseños_grandes/17.md` («switcheo central» junto al decisor de 14: causa raíz con diag. medidos, competencia con fuentes, etapas con rojas) → revisora antes de código. Luego 16.
## Publicado
- APK 3370 (S4) 05:17 · 3377 (15 E1) 06:33 · 3380 (15 E2) 07:26 · **APK 3385 (14 E2+E3) publicada y verde, 08:16 UTC**.
## Cola
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Sin cerrar: PIN de diccionario/10+ cifras, P-23, P-19, E-8/P-20; `rg` sin cubrir por ks/kf (S2).
## Esperando al dueño
- Textos S7 `_onCode` · registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d.
- Ramas viejas: SÍ del dueño 01:35; lista de 85 en `docs/historial/ramas_borradas_14-12.txt`; el borrado lo niegan proxy y modo auto (modo «Default» o borrarlas en GitHub).
- Apagar conectores no usados (Claude Docs, Artifacts) para bajar ~el contexto fijo.
## Cuidado
- La huella del sello (tests/sim/huella.js `cuenta`) incluye tests/ y tools/: subir a NEXOCHAT algo de tools/ o tests/ invalida los rev/* verdes pendientes (14-12: tools/ci_fallos.sh obligó a relanzar 15 E3). Herramientas de sesiones: juntarlas y subirlas solo cuando no haya rev verde esperando publicarse.
