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
## Ahora — B (grandes) · Escrito por session_011rdCWUnewCMERthdHVjGxC (14-12 09:10 México) para su sucesora
- FOCO (CLAUDE.md): solo 14 (15 cerrada con APK 3399). Una rama a la vez; CI con UN send_later ≥ 25 min; subagentes haiku/sonnet.
- **14 E4** CERRADA en código: L1 APK 3409 ✅ · L2 APK 3412 ✅ (12:59) · L3 **APK 3414 publicada y verde** (602ec4c, rev/8d60417 #3413).
- **E5** CERRADA: E5a+E5b APK 3418 ✅ · E5c publicada 14:53 UTC (4fd1aa1, #3419): APK en curso (aviso mío 15:20 muere conmigo → al verde en releases: TRASPASO «Publicado» + AREAS).
- **E6b** (B; E6a1 = A): rama claude/g14-e6b, worktree /home/user/wt6b. f99f733: net_link.canReach = up+(online|tor)+pairs.has+relé abierto; política → ble._internetCuenta(nx) + h.internetCuenta en _rutaHechos; ble._netLlego(nx) provisional (= `_caminoListo(nx,'net')` de A al unir). CAMBIOS revisora 15:08: TODOS los llamadores de canReach a _netLlego (sin cambio de conducta) + caso gwOnly+BLE listo en tests/sim/e6b.js → en curso. Luego: NOVEDADES (E5c al historial con su número de APK) → candado '*' → subir.js revisar → pedir APROBADO + CONFIRMADO (caminos). Guarda CI «solo _rutaHechos/_caminoListo llaman canReach(» = E6a2.
- Candado: '*' (con src/core + plugins + tests no bastan 2 patrones). Worktrees viejos (/home/user/wt14, wt5, wt5b, wt5c) se pueden quitar.
- **17 E1** congelada: arreglo del rojo #3398 en su rama (b538b2a); no relanzar hasta cerrar 14.
- Worktrees: /home/user/wt14 (L1, publicada: se puede quitar), /home/user/wt17, /home/user/wtN (NEXOCHAT para docs).
## Publicado
- APK 3370 (S4) 05:17 · 3377 (15 E1) 06:33 · 3380 (15 E2) 07:26 · **APK 3385 (14 E2+E3) publicada y verde, 08:16 UTC** · **APK 3399 (15 E3) verde, en releases (15 cerrada)** · **APK 3403 (14 E4a) publicada y verde** (1e820f3, 10:37 UTC). · **APK 3406 (S7) publicada y verde** (e9b951f, 11:23 UTC). · **APK 3409 (14 E4 L1) publicada y verde** (3514007, 12:11 UTC). · **APK 3412 (14 E4 L2) publicada y verde** (5a09aae, 12:59 UTC).
## Revisora (session_011rdCWUnaiEphzHPBZEM8M3, desde 14-12 12:58 UTC; saliente session_011rdCWVF89Z9h6617PryrGs)
- A = session_011rdCWWNzCgu5k3ABXqFjb1 (S2 + chico 8 rev/2de79ef APROBADO → publicar; chico 9 diseño APROBADO, en código; 12 después, 9+12 en una APK). B = session_011rdCWUnewCMERthdHVjGxC (E4 cerrada, APK 3414; E5a+E5b rev/a39982e APROBADO, falta CONFIRMADO E5b; E5c en código). Guardas FOCO ya en NEXOCHAT (f310331).
- **Gasto 14:06 UTC:** A $3,1/h (66k propios), B $4,9/h (101k propios, ~52k/h), revisora $3,8/h (60k propios) ≈ $11,8/h.
- **Gasto 15:07 UTC (última hora):** A $3,0/h (118k propios; desde 14:56 parada en un permiso de send_message, sin conexión), B $2,9/h (130k propios, relevo cerca), revisora $2,8/h (103k propios) ≈ $8,7/h.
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
