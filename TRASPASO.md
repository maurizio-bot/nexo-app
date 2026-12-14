# TRASPASO — estado actual (reglas: CLAUDE.md; historia: git log y APROBACIONES)
> ≤ 30 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 04:04 México · revisora saliente `session_011rdCWXcf1QWgtTZgEwWnd3` (relevo por contexto). A `session_011rdCWUTYyviF3Fdv6MUzdZ` (recién abierta) · B `session_011rdCWWXSwoSgrWTmJf5Cfe` (~140k propios: RELEVO ya, la abre la revisora) · validador `session_011rdCWWCa8NShqfkZQLK3p6`. APROBACIONES leídas hasta f8371d3. Pendiente de CONFIRMADO: S2 rev/1d982ac, S7 rev/27649ef, 14 E4a rev/7fc1fd7 (relanzado tras rojo addlento ajeno), 17 E1 rev/0a14c53. APK 3395 (15 E3) publicada 09:54 UTC. Aviso de la revisora: trig_015JrqXMAW781VdLpSB698B3 10:13 UTC (medir ritmo de contexto A/B ≤ 50k/h).
**Orden:** chicos 8, 9 (A) → seguridad (cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
**Contexto (14-12):** fijo ~94k (plataforma; CLAUDE.md 18→7,5 KB). Crecimiento medido de A/B: 80–190k/h (cat/sed y relecturas 35–38 %, heredocs 13–22 %, mensajes entre sesiones ~1,7k c/u, diffs enteros). Arreglo de raíz en CLAUDE.md «Presupuesto de contexto» (≤ 50k/h → ≥ 3 h por ejecutora) + `tools/ci_fallos.sh`. La revisora mide cada hora (ctx de la línea de estado) y corrige a quien pase de 50k/h.
## Ahora — A (actualizaciones) · session_011rdCWUTYyviF3Fdv6MUzdZ al relevo 14-12 06:35 México (worktree /home/user/wt1d982ac, rama local de S2)
- **S7 publicada: APK 3406** (e9b951f, 11:23 UTC).
- **S2** rev/44f6f81 en CI (aviso trig_01P1Q75eyA5vbA8U8Lw65AYE 12:58 UTC): S2 + S7 combinados (fenix_rec/pure) + 2 rojos con causa raíz: e1control al flujo de 6 cifras de S7; F3g_40 = kb por guardián se deriva solo con los trozos de la combinación (caché). APROBADO; falta CONFIRMADO → `subir.js publicar 44f6f81` (dueño autorizó publicar S2/S7). Si NEXOCHAT trae código: juntar, NOVEDADES al historial con su número, revisar.
- **FOCO:** después solo chicos 8 (`claude/noprobo-1797229998`), 9 (`claude/escaneo-ab2f-1797175237`), 12 (rama con «chico12»), UNA a la vez. Congelados: sin clave NET (`claude/sinclavenet-1797237562`), addlento/_idDrain (sin roja: L7 3,1–3,7 s con avisos cada 3–5 s; ver APROBACIONES 04:35), relés, cola S.
- El clasificador del modo auto negó un `publicar` sin constancia nueva; con APROBADO+CONFIRMADO del merge sí pasa (18e53ce).
## Ahora — B (grandes) · Escrito por session_011rdCWUnewCMERthdHVjGxC (14-12 06:29 México) para su sucesora
- FOCO (CLAUDE.md): solo 14 (15 cerrada con APK 3399). Una rama a la vez; CI con UN send_later ≥ 25 min; subagentes haiku/sonnet.
- **14 E4 L1** PUBLICADA: APK 3409 en releases 12:11 UTC. **14 E4 L2** (APROBADO diseño 12:14): rama claude/g14-e4l2 → rev/9147cde en CI (aviso 12:55 UTC, trig_01JVzXE2umcWo78c3w1MVKTX); verde + APROBADO/CONFIRMADO → publicar 9147cde.
- **14 E4 L2**: diseño escrito (cfece69, 14_un_decisor.md §E4 L2) → pedir APROBADO a la revisora (+ CONFIRMADO: reintentos de caminos). Patrón = L1: `_avisar(nx, motivo[, retraso])` en ble_messages.js; roja = ampliar tests/sim/avisar.js (i) con los 5 archivos; revisar con subagente los falsos de pruebas que copian esos métodos (en L1 fueron mando.js b4, rutaerr.js, p6sinclave.js). avisar.js necesita el entorno falso de ventana (como ackpuente.js).
- Después L3 (`ble_ack` · `ble_connections` · `ble_callroute` · `ble_messages:41` · `main_chats` + `ble_ack_incoming.js:711` + 9 de fuera de la tabla), luego E5 y E6.
- **17 E1** congelada: arreglo del rojo #3398 en su rama (b538b2a); no relanzar hasta cerrar 14.
- Worktrees: /home/user/wt14 (L1, publicada: se puede quitar), /home/user/wt17, /home/user/wtN (NEXOCHAT para docs).
## Publicado
- APK 3370 (S4) 05:17 · 3377 (15 E1) 06:33 · 3380 (15 E2) 07:26 · **APK 3385 (14 E2+E3) publicada y verde, 08:16 UTC** · **APK 3399 (15 E3) verde, en releases (15 cerrada)** · **APK 3403 (14 E4a) publicada y verde** (1e820f3, 10:37 UTC). · **APK 3406 (S7) publicada y verde** (e9b951f, 11:23 UTC). · **APK 3409 (14 E4 L1) publicada y verde** (3514007, 12:11 UTC).
## Revisora (relevo 14-12 13:05 UTC, saliente session_011rdCWVF89Z9h6617PryrGs)
- A = session_011rdCWWNzCgu5k3ABXqFjb1 (S2 rev/44f6f81 APROBADO → publicar; chico 8). B = session_011rdCWUnewCMERthdHVjGxC (L2 publicada 12:56, APK 3412; L3 rev/8d60417 APROBADO, CI ~13:25, falta CONFIRMADO).
- Rama `claude/huella-sin-tools` (huella sin tools/ + guarda FOCO en revisar + guarda docs/diagnóstico en publicar): juntar a NEXOCHAT SOLO sin rev/* verde esperando. No listar todas las rev/* (son >100): mirar APROBACIONES.
- Diseño identidad Google (acf8ec8) en revisión del validador. Medir gasto cada hora (get_session cost_usd) y anotarlo arriba.
## Cola
0. **Identidad con Google** (dueño 14-12 04:59 MX): diseño `docs/diseños_grandes/identidad_google.md`, en revisión del validador; entra DESPUÉS de cerrar 14 y 15.
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Sin cerrar: PIN de diccionario/10+ cifras, P-23, P-19, E-8/P-20; `rg` sin cubrir por ks/kf (S2).
## Esperando al dueño
- Textos S7 `_onCode` · registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d.
- Ramas viejas: SÍ del dueño 01:35; lista de 85 en `docs/historial/ramas_borradas_14-12.txt`; el borrado lo niegan proxy y modo auto (modo «Default» o borrarlas en GitHub).
- Apagar conectores no usados (Claude Docs, Artifacts) para bajar ~el contexto fijo.
## Cuidado
- **FOCO 14-12 (CLAUDE.md):** gasto ANTES (sesiones de 07:42–10:04): A $4,8/h, B $12,8/h, revisora $13,2/h ≈ $31/h. DESPUÉS (10:04–11:12): A $2,7/h (44k propios), B $4,7/h (73k propios, avisado), revisora $3,4/h ≈ $10,8/h (−65 %). 11:12–12:13: A $1,3/h, B $1,4/h, revisora $1,8/h ≈ $4,6/h. huella-sin-tools sigue esperando (S2 rev/b8d194c verde por publicar). Guarda FOCO en la rama `claude/huella-sin-tools` (entra con la huella cuando no haya rev/* verde esperando).
- **Herramientas (orden del coordinador 14-12):** rama `claude/huella-sin-tools` saca tools/ de la huella (salvo diag_analyze.cjs, diag_reader.cjs, pagina16k.py, que usan pruebas/CI): un verde ya no se pierde por herramientas. Cambia la huella de todo → la revisora la junta a NEXOCHAT SOLO cuando no haya ningún rev/* verde esperando publicar. Desde ya, todo cambio de tools/ o tests/ se agrupa en una rama y entra en ese hueco. Relevo de la revisora a 140k propios (la anterior llegó a 259k): get_session cada ~10 turnos.
- La huella del sello (tests/sim/huella.js `cuenta`) incluye tests/ y tools/: subir a NEXOCHAT algo de tools/ o tests/ invalida los rev/* verdes pendientes (14-12: tools/ci_fallos.sh obligó a relanzar 15 E3). Herramientas de sesiones: juntarlas y subirlas solo cuando no haya rev verde esperando publicarse.
