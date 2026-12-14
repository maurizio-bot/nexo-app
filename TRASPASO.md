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
