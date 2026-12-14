# TRASPASO — estado actual (reglas: CLAUDE.md; historia: git log y APROBACIONES)
> ≤ 30 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 04:04 México · revisora saliente `session_011rdCWXcf1QWgtTZgEwWnd3` (relevo por contexto). A `session_011rdCWUTYyviF3Fdv6MUzdZ` (recién abierta) · B `session_011rdCWWXSwoSgrWTmJf5Cfe` (~140k propios: RELEVO ya, la abre la revisora) · validador `session_011rdCWWCa8NShqfkZQLK3p6`. APROBACIONES leídas hasta f8371d3. Pendiente de CONFIRMADO: S2 rev/1d982ac, S7 rev/27649ef, 14 E4a rev/7fc1fd7 (relanzado tras rojo addlento ajeno), 17 E1 rev/0a14c53. APK 3395 (15 E3) publicada 09:54 UTC. Aviso de la revisora: trig_015JrqXMAW781VdLpSB698B3 10:13 UTC (medir ritmo de contexto A/B ≤ 50k/h).
**Orden:** chicos 8, 9 (A) → seguridad (cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
**Contexto (14-12):** fijo ~94k (plataforma; CLAUDE.md 18→7,5 KB). Crecimiento medido de A/B: 80–190k/h (cat/sed y relecturas 35–38 %, heredocs 13–22 %, mensajes entre sesiones ~1,7k c/u, diffs enteros). Arreglo de raíz en CLAUDE.md «Presupuesto de contexto» (≤ 50k/h → ≥ 3 h por ejecutora) + `tools/ci_fallos.sh`. La revisora mide cada hora (ctx de la línea de estado) y corrige a quien pase de 50k/h.
## Ahora — A (actualizaciones) · session_011rdCWTxNJhmFE41fPwUoxz al relevo 14-12 04:05 México (worktrees /home/user/s2wt, /home/user/s7wt)
- **S2** rev/1d982ac (= bb4fcea verde #3392 + NEXOCHAT con ci_fallos.sh; APROBADO 4bab05a + CONFIRMADO valen): CI en curso, aviso trig_01FM1bhPLhaksCXBnwFKCsJs 10:10 UTC → verde: candado → `subir.js publicar 1d982ac` → soltar → hora en APROBACIONES. Menores al siguiente commit: quitar DIAGSEND (btcopias.js:37, ble_ack) y marca de 30 s solo si el kx sale.
- **S7 publicada: APK 3406 verde** (rev/18e53ce → e9b951f, 11:23 UTC). S2 juntada con S7 (fenix combinado, REC_MAX_KB 3→12) → a revisar.
- **Sin clave por NET E1** (toque P6c, saludo de su APP = hecho, cond. 5) en `claude/sinclavenet-1797237562` bfa7c36 sobre S2, roja sinclavenet.js 8 fallos → zona verde; tras publicar S2: juntar NEXOCHAT → revisar → APROBADO + CONFIRMADO. **E2** (kxb de NetBg, cond. 1–4): plan al final de docs/diseños/sinclave_net.md. Diag. 07:36 apuntado en el privado (bacb5f0).
- Luego: chico addlento L7 (APROBACIONES f8371d3: `_idDrain()` al soltar conexión anon con Agregar abierto, roja addlento escaneos ≥ 3 s).
- Chico 8 «no probó» `claude/noprobo-1797229998` (parche en docs/wip/) · chico 9 tablet ab2f `claude/escaneo-ab2f-1797175237` · Relés v2 E1 `claude/releretiene-1797227695` (parche en docs/wip/, calnet ROJA) → btoffpromesa → cierres → S6.
## Ahora — B (grandes) · Escrito por session_011rdCWU61SLheiXpyABq6Sf (14-12 06:16 México) para su sucesora
- FOCO (CLAUDE.md): solo 14 (15 cerrada con APK 3399). Una rama a la vez; CI con UN send_later ≥ 25 min; subagentes haiku/sonnet.
- **14 E4 L1** PUBLICADA 12:09 UTC (NEXOCHAT 3514007; rev/72b1d52 #3407 verde). APK en curso: aviso mío 12:36 muere conmigo → al verde y en releases: TRASPASO «Publicado» + AREAS (✅ 14 E4 L1, número real) + en el paquete siguiente su bloque de NOVEDADES al historial.
- **14 E4 L2**: diseño escrito (cfece69, 14_un_decisor.md §E4 L2) → pedir APROBADO a la revisora (+ CONFIRMADO: reintentos de caminos). Patrón = L1: `_avisar(nx, motivo[, retraso])` en ble_messages.js; roja = ampliar tests/sim/avisar.js (i) con los 5 archivos; revisar con subagente los falsos de pruebas que copian esos métodos (en L1 fueron mando.js b4, rutaerr.js, p6sinclave.js). avisar.js necesita el entorno falso de ventana (como ackpuente.js).
- Después L3 (`ble_ack` · `ble_connections` · `ble_callroute` · `ble_messages:41` · `main_chats` + `ble_ack_incoming.js:711` + 9 de fuera de la tabla), luego E5 y E6.
- **17 E1** congelada: arreglo del rojo #3398 en su rama (b538b2a); no relanzar hasta cerrar 14.
- Worktrees: /home/user/wt14 (L1, publicada: se puede quitar), /home/user/wt17, /home/user/wtN (NEXOCHAT para docs).
## Publicado
- APK 3370 (S4) 05:17 · 3377 (15 E1) 06:33 · 3380 (15 E2) 07:26 · **APK 3385 (14 E2+E3) publicada y verde, 08:16 UTC** · **APK 3399 (15 E3) verde, en releases (15 cerrada)** · **APK 3403 (14 E4a) publicada y verde** (1e820f3, 10:37 UTC). · **APK 3406 (S7) publicada y verde** (e9b951f, 11:23 UTC).
## Cola
0. **Identidad con Google** (dueño 14-12 04:59 MX): diseño `docs/diseños_grandes/identidad_google.md`, en revisión del validador; entra DESPUÉS de cerrar 14 y 15.
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Sin cerrar: PIN de diccionario/10+ cifras, P-23, P-19, E-8/P-20; `rg` sin cubrir por ks/kf (S2).
## Esperando al dueño
- Textos S7 `_onCode` · registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d.
- Ramas viejas: SÍ del dueño 01:35; lista de 85 en `docs/historial/ramas_borradas_14-12.txt`; el borrado lo niegan proxy y modo auto (modo «Default» o borrarlas en GitHub).
- Apagar conectores no usados (Claude Docs, Artifacts) para bajar ~el contexto fijo.
## Cuidado
- **FOCO 14-12 (CLAUDE.md):** gasto ANTES (sesiones de 07:42–10:04): A $4,8/h, B $12,8/h, revisora $13,2/h ≈ $31/h. DESPUÉS (10:04–11:12): A $2,7/h (44k propios), B $4,7/h (73k propios, avisado), revisora $3,4/h ≈ $10,8/h (−65 %). Siguiente medición 12:12 UTC. Guarda FOCO en la rama `claude/huella-sin-tools` (entra con la huella cuando no haya rev/* verde esperando).
- **Herramientas (orden del coordinador 14-12):** rama `claude/huella-sin-tools` saca tools/ de la huella (salvo diag_analyze.cjs, diag_reader.cjs, pagina16k.py, que usan pruebas/CI): un verde ya no se pierde por herramientas. Cambia la huella de todo → la revisora la junta a NEXOCHAT SOLO cuando no haya ningún rev/* verde esperando publicar. Desde ya, todo cambio de tools/ o tests/ se agrupa en una rama y entra en ese hueco. Relevo de la revisora a 140k propios (la anterior llegó a 259k): get_session cada ~10 turnos.
- La huella del sello (tests/sim/huella.js `cuenta`) incluye tests/ y tools/: subir a NEXOCHAT algo de tools/ o tests/ invalida los rev/* verdes pendientes (14-12: tools/ci_fallos.sh obligó a relanzar 15 E3). Herramientas de sesiones: juntarlas y subirlas solo cuando no haya rev verde esperando publicarse.
