# TRASPASO — estado actual (reglas: CLAUDE.md; historia: git log y APROBACIONES)
> ≤ 30 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 04:04 México · revisora saliente `session_011rdCWXcf1QWgtTZgEwWnd3` (relevo por contexto). A `session_011rdCWUTYyviF3Fdv6MUzdZ` (recién abierta) · B `session_011rdCWWXSwoSgrWTmJf5Cfe` (~140k propios: RELEVO ya, la abre la revisora) · validador `session_011rdCWWCa8NShqfkZQLK3p6`. APROBACIONES leídas hasta f8371d3. Pendiente de CONFIRMADO: S2 rev/1d982ac, S7 rev/27649ef, 14 E4a rev/7fc1fd7 (relanzado tras rojo addlento ajeno), 17 E1 rev/0a14c53. APK 3395 (15 E3) publicada 09:54 UTC. Aviso de la revisora: trig_015JrqXMAW781VdLpSB698B3 10:13 UTC (medir ritmo de contexto A/B ≤ 50k/h).
**Orden:** chicos 8, 9 (A) → seguridad (cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
**Contexto (14-12):** fijo ~94k (plataforma; CLAUDE.md 18→7,5 KB). Crecimiento medido de A/B: 80–190k/h (cat/sed y relecturas 35–38 %, heredocs 13–22 %, mensajes entre sesiones ~1,7k c/u, diffs enteros). Arreglo de raíz en CLAUDE.md «Presupuesto de contexto» (≤ 50k/h → ≥ 3 h por ejecutora) + `tools/ci_fallos.sh`. La revisora mide cada hora (ctx de la línea de estado) y corrige a quien pase de 50k/h.
## Ahora — A (actualizaciones) · session_011rdCWTxNJhmFE41fPwUoxz al relevo 14-12 04:05 México (worktrees /home/user/s2wt, /home/user/s7wt)
- **S2** rev/1d982ac (= bb4fcea verde #3392 + NEXOCHAT con ci_fallos.sh; APROBADO 4bab05a + CONFIRMADO valen): CI en curso, aviso trig_01FM1bhPLhaksCXBnwFKCsJs 10:10 UTC → verde: candado → `subir.js publicar 1d982ac` → soltar → hora en APROBACIONES. Menores al siguiente commit: quitar DIAGSEND (btcopias.js:37, ble_ack) y marca de 30 s solo si el kx sale.
- **S7** rev/27649ef (CAMBIOS 5a9fd38 hechos: sin OPERATION_EXPIRED, reject siempre con código LLAVE/OTRO, S7a y S6 con el código real): CI en curso → APROBADO + CONFIRMADO → publicar.
- **Sin clave por NET E1** (toque P6c, saludo de su APP = hecho, cond. 5) en `claude/sinclavenet-1797237562` bfa7c36 sobre S2, roja sinclavenet.js 8 fallos → zona verde; tras publicar S2: juntar NEXOCHAT → revisar → APROBADO + CONFIRMADO. **E2** (kxb de NetBg, cond. 1–4): plan al final de docs/diseños/sinclave_net.md. Diag. 07:36 apuntado en el privado (bacb5f0).
- Luego: chico addlento L7 (APROBACIONES f8371d3: `_idDrain()` al soltar conexión anon con Agregar abierto, roja addlento escaneos ≥ 3 s).
- Chico 8 «no probó» `claude/noprobo-1797229998` (parche en docs/wip/) · chico 9 tablet ab2f `claude/escaneo-ab2f-1797175237` · Relés v2 E1 `claude/releretiene-1797227695` (parche en docs/wip/, calnet ROJA) → btoffpromesa → cierres → S6.
## Ahora — B (grandes) · Escrito por session_011rdCWWXSwoSgrWTmJf5Cfe (14-12 04:08 México) para su sucesora
- **14 E4a** `claude/g14-e4a-1797234866` (3e1f664 + merge NEXOCHAT 0491022): CAMBIOS 843c17b y 1490b45 HECHOS; APROBADO 274b92a + CONFIRMADO (con CI verde). #3396 de rev/7fc1fd7 rojo por addlento L7 = 7,7 s (ajeno: causa raíz f8371d3, arreglo `_idDrain` va a A) → **relanzado como rev/735925d ~10:08 UTC**. Pon tu send_later (~10:35 UTC) + `ci_aviso.js`; verde → candado → `subir.js publicar 735925d` → soltar → hora en APROBACIONES. DESCARTADAS rev/b8c0746, rev/b6512e1, rev/7fc1fd7.
- **15 E3** PUBLICADA 09:54 UTC (NEXOCHAT 38129c1, CI #3399 en curso = APK 3399; NOVEDADES de la rama 14 ya la pasa al historial). Verde → TRASPASO «Publicado» + AREAS en ≤ 15 min.
- **17** diseño APROBADO (8b03742, cond. 1–6) + CONFIRMADO (cond. 7–8). **17 E1** (medir: línea v2 `CAMB ej=…` desde los 4 ejecutores, C10 en diag_v2, roja switcheo.js M1) = `claude/g17-e1-1797240075` → **rev/0a14c53** APROBADO 0d7cba3 (4 notas para E2a), falta CONFIRMADO; CI ~10:07 UTC: pon tu send_later. Siguiente: **17 E2a solo tras publicar 14 E4 L1**; mientras, 17 E2b/E2c según §7 o lo que diga la revisora. Pendiente conocido para E2a: `_linkMoveOutgoing` (ble_link_view.js:303) mueve textos sin línea CAMB.
- Worktrees: /home/user/wt14, /home/user/wt15 (ya publicado: se puede quitar), /home/user/wt17, /home/user/wtN (NEXOCHAT para docs). Mis avisos send_later mueren con esta sesión: ponlos tú.
## Publicado
- APK 3370 (S4) 05:17 · 3377 (15 E1) 06:33 · 3380 (15 E2) 07:26 · **APK 3385 (14 E2+E3) publicada y verde, 08:16 UTC** · 3399 (15 E3) publicada 09:54 UTC, CI en curso.
## Cola
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Sin cerrar: PIN de diccionario/10+ cifras, P-23, P-19, E-8/P-20; `rg` sin cubrir por ks/kf (S2).
## Esperando al dueño
- Textos S7 `_onCode` · registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d.
- Ramas viejas: SÍ del dueño 01:35; lista de 85 en `docs/historial/ramas_borradas_14-12.txt`; el borrado lo niegan proxy y modo auto (modo «Default» o borrarlas en GitHub).
- Apagar conectores no usados (Claude Docs, Artifacts) para bajar ~el contexto fijo.
## Cuidado
- La huella del sello (tests/sim/huella.js `cuenta`) incluye tests/ y tools/: subir a NEXOCHAT algo de tools/ o tests/ invalida los rev/* verdes pendientes (14-12: tools/ci_fallos.sh obligó a relanzar 15 E3). Herramientas de sesiones: juntarlas y subirlas solo cuando no haya rev verde esperando publicarse.
