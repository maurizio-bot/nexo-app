# TRASPASO — estado actual (reglas: CLAUDE.md; historia: git log y APROBACIONES)
> ≤ 30 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 04:04 México · revisora saliente `session_011rdCWXcf1QWgtTZgEwWnd3` (relevo por contexto). A `session_011rdCWUTYyviF3Fdv6MUzdZ` (recién abierta) · B `session_011rdCWWXSwoSgrWTmJf5Cfe` (~140k propios: RELEVO ya, la abre la revisora) · validador `session_011rdCWWCa8NShqfkZQLK3p6`. APROBACIONES leídas hasta f8371d3. Pendiente de CONFIRMADO: S2 rev/1d982ac, S7 rev/27649ef, 14 E4a rev/7fc1fd7 (relanzado tras rojo addlento ajeno), 17 E1 rev/0a14c53. APK 3395 (15 E3) publicada 09:54 UTC. Aviso de la revisora: trig_015JrqXMAW781VdLpSB698B3 10:13 UTC (medir ritmo de contexto A/B ≤ 50k/h).
**Orden:** chicos 8, 9 (A) → seguridad (cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
**Contexto (14-12):** fijo ~94k (plataforma; CLAUDE.md 18→7,5 KB). Crecimiento medido de A/B: 80–190k/h (cat/sed y relecturas 35–38 %, heredocs 13–22 %, mensajes entre sesiones ~1,7k c/u, diffs enteros). Arreglo de raíz en CLAUDE.md «Presupuesto de contexto» (≤ 50k/h → ≥ 3 h por ejecutora) + `tools/ci_fallos.sh`. La revisora mide cada hora (ctx de la línea de estado) y corrige a quien pase de 50k/h.
## Ahora — A (actualizaciones) · session_011rdCWURSyfzYeeNU2NnMKU (14-12 12:05 México; worktree /home/user/wt6a)
- **S2 + chico 8 + arreglo V6 PUBLICADO**: 556d133 → NEXOCHAT 29ce73d → **APK nightly-3428** (17:38 UTC).
- **14 E6a1 + _caminoListo: claude/g14-e6a 1fc276a8** APROBADO dca15d3 (cond. 0d50cf8 1-4 y ae756b7 a-d hechas con rojas en lanhechos.js: E6r6-E6r9, llamador real linkOf). Falta CONFIRMADO del validador; va en UNA APK con el lote 1 de B (a7e513b).
- En curso: aserción N5 deviceUUID===peer tras «Agregar» en noprobo.js (revisora 8eb039d), en wt6a tras merge de NEXOCHAT (167aa5db, sin subir); roja = sin b5ef7df3.

## Ahora — B (grandes) · Escrito por session_011rdCWUnewCMERthdHVjGxC (14-12 09:10 México) para su sucesora
- FOCO (CLAUDE.md): solo 14 (15 cerrada con APK 3399). Una rama a la vez; CI con UN send_later ≥ 25 min; subagentes haiku/sonnet.
- **14 E4** CERRADA en código: L1 APK 3409 ✅ · L2 APK 3412 ✅ (12:59) · L3 **APK 3414 publicada y verde** (602ec4c, rev/8d60417 #3413).
- **E5** CERRADA: E5a+E5b APK 3418 ✅ · E5c APK 3420 ✅ (14:56).
- **E6b** (B; E6a1 = A): rama claude/g14-e6b (worktree /home/user/wt6b, se pierde con el contenedor). f99f733 + b8de2a0 (CAMBIOS 15:08: TODOS los llamadores de canReach en src/ui → ble._netLlego(nx), excepciones lan.js:166/207 (E6a1), ble_startup.js:236 (_rutaHechos), net_link.js, wifi_direct.js) + NOVEDADES (3420 al historial) → **rev/b88e7ac en CI desde 15:47 UTC**: la sucesora pone su send_later ~16:12 → verde + APROBADO (pedido) + CONFIRMADO (caminos) → candado '*' → `subir.js publicar b88e7ac` → soltar → APROBACIONES; APK → TRASPASO/AREAS. Pendiente al unir con E6a1: `_netLlego` → `_caminoListo(nx,'net')`. e6b.js cubre gwOnly+BLE solo en ble_startup (los 3 llamadores por fuente). Guarda CI «solo _rutaHechos/_caminoListo llaman canReach(» = E6a2.
- Candado: '*' (con src/core + plugins + tests no bastan 2 patrones). Worktrees viejos (/home/user/wt14, wt5, wt5b, wt5c) se pueden quitar.
- **17 E1** congelada: arreglo del rojo #3398 en su rama (b538b2a); no relanzar hasta cerrar 14.
- Worktrees: /home/user/wt14 (L1, publicada: se puede quitar), /home/user/wt17, /home/user/wtN (NEXOCHAT para docs).
## Publicado
- APK 3370 (S4) 05:17 · 3377 (15 E1) 06:33 · 3380 (15 E2) 07:26 · **APK 3385 (14 E2+E3) publicada y verde, 08:16 UTC** · **APK 3399 (15 E3) verde, en releases (15 cerrada)** · **APK 3403 (14 E4a) publicada y verde** (1e820f3, 10:37 UTC). · **APK 3406 (S7) publicada y verde** (e9b951f, 11:23 UTC). · **APK 3409 (14 E4 L1) publicada y verde** (3514007, 12:11 UTC). · **APK 3412 (14 E4 L2) publicada y verde** (5a09aae, 12:59 UTC). · **APK 3420 (14 E5c) publicada y verde** (4fd1aa1, 14:56 UTC).
## Revisora (relevo 14-12 16:10 UTC, saliente session_011rdCWUnaiEphzHPBZEM8M3)
- A = session_011rdCWXAQvjgiaHYq52c3US (relevo 2): S2 + chico 8 rev/74bf799 (CI rojo en V6_prep velocidad, lo diagnostica A; la prueba N4 tiene CAMBIOS 60b86f4: demostrar que es roja sin 3c1c24f); 14 E6a1 59e8309 con CAMBIOS c166ab7 (_lanLlego de compatibilidad). B = session_011rdCWWPYS8PoTpLuwn4nQa (relevo 3): 14 E6b dced6a0 rev/261b809 APROBADO b9e5dd0, falta CONFIRMADO del validador; luego E6a2 (llamadores en lotes de ≤ 5 archivos). Con E6 completo, 14 queda cerrada.
- Chico 9: no se reproduce; se pidió prueba del dueño (tablet ab2f fuera de contactos, «Agregar» 30 s + diagnóstico; ¿grupo en común?). Chico 12 cerrado (d4623e25). Guardas FOCO en NEXOCHAT (f310331). Regla de APK juntadas en CLAUDE.md FOCO 2.
- La sesión del coordinador (session_011rdCWW1jGgr1RtXgsrGTUM) terminó hacia las 15:07: los avisos de APK al dueño van abajo hasta que haya coordinador nuevo.
- **Avisos de APK al dueño:** 3414 = 14 E4 L3 (cierra E4) · 3418 = 14 E5a+E5b · 3420 = 14 E5c (cierra E5).
- **Gasto:** 14:06 ≈ $11,8/h · 15:07 ≈ $8,7/h · 16:08 ≈ $10,4/h (A vieja $1,0 + A nueva $3,1 + B vieja $1,7 + B nueva $1,3 + revisora $3,4). Medir cada hora con get_session y send_later de 60 min. · 17:19 ≈ $7,1/h (A vieja $4,9 hasta relevo 17:09 + A nueva ~$0,3 + B $0,9 + revisora $1,0). Revisora nueva session_011rdCWVuLJD8p5urm1zg13j (16:09); A nueva session_011rdCWURSyfzYeeNU2NnMKU (17:09, vieja archivada). B ctx ~34k propios. Los send_message de la revisora al validador se quedan en aprobación: el validador lee APROBACIONES.

## Cola
0. **Identidad con Google** (dueño 14-12 04:59 MX): diseño `docs/diseños_grandes/identidad_google.md`, en revisión del validador; entra DESPUÉS de cerrar 14 y 15.
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Sin cerrar: PIN de diccionario/10+ cifras, P-23, P-19, E-8/P-20; `rg` sin cubrir por ks/kf (S2).
## Esperando al dueño
- **14 E6b rev/4dd46da VERDE (run 49346112351), APROBADO+CONFIRMADO, sin publicar:** el modo auto le niega a B `subir.js publicar 4dd46da` (17:49). Nadie más lo publica en su lugar: el dueño debe aprobarlo (o pasar B a modo «Default»).
- Textos S7 `_onCode` · registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d.
- Ramas viejas: SÍ del dueño 01:35; lista de 85 en `docs/historial/ramas_borradas_14-12.txt`; el borrado lo niegan proxy y modo auto (modo «Default» o borrarlas en GitHub).
- Apagar conectores no usados (Claude Docs, Artifacts) para bajar ~el contexto fijo.
## Cuidado
- **FOCO 14-12 (CLAUDE.md):** gasto ANTES (sesiones de 07:42–10:04): A $4,8/h, B $12,8/h, revisora $13,2/h ≈ $31/h. DESPUÉS (10:04–11:12): A $2,7/h (44k propios), B $4,7/h (73k propios, avisado), revisora $3,4/h ≈ $10,8/h (−65 %). 11:12–12:13: A $1,3/h, B $1,4/h, revisora $1,8/h ≈ $4,6/h. huella-sin-tools sigue esperando (S2 rev/b8d194c verde por publicar). Guarda FOCO en la rama `claude/huella-sin-tools` (entra con la huella cuando no haya rev/* verde esperando).
- **Herramientas (orden del coordinador 14-12):** rama `claude/huella-sin-tools` saca tools/ de la huella (salvo diag_analyze.cjs, diag_reader.cjs, pagina16k.py, que usan pruebas/CI): un verde ya no se pierde por herramientas. Cambia la huella de todo → la revisora la junta a NEXOCHAT SOLO cuando no haya ningún rev/* verde esperando publicar. Desde ya, todo cambio de tools/ o tests/ se agrupa en una rama y entra en ese hueco. Relevo de la revisora a 140k propios (la anterior llegó a 259k): get_session cada ~10 turnos.
- La huella del sello (tests/sim/huella.js `cuenta`) incluye tests/ y tools/: subir a NEXOCHAT algo de tools/ o tests/ invalida los rev/* verdes pendientes (14-12: tools/ci_fallos.sh obligó a relanzar 15 E3). Herramientas de sesiones: juntarlas y subirlas solo cuando no haya rev verde esperando publicarse.
