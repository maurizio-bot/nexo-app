# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Pruebas (CLAUDE.md líneas 3–5, a la fuerza por `tests/sim/solo_ci.js`, 3a3d3da):** en local SOLO `node tests/sim/zona.js`; prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI o de zona. El CI de `rev/*` (`subir.js revisar`) corre todo. Nada espera en bucle (ni espera.js ni sleep): send_later y al siguiente pendiente.
**Órdenes del dueño 14-12:** list_events de A y B en cada turno · prompt de relevo con «.», el bloque de pruebas tal cual, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Despertador:** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z / ctx Nk» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad. Revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, sucesora, se archiva y le manda el id.
**Sin trenes (coordinador 14-12 00:07, CLAUDE.md):** verde + APROBADO se publica al momento · validador solo seguridad/cifrado/puente/rutas · ≤ 60 min entre APK (hora en APROBACIONES; si no, causa y arreglo) · ctx propio = total − 100k; relevo 150k propios (A/B), 140k (revisora); a 130k propios aviso al coordinador, él abre · A cierra chicos/medianos uno por APK · A = actualizaciones (S7, S2, chicos/medianos, btoffpromesa, cierres, S6) · B = grandes (14 → 15 → 16: diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia).
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 01:42 México · por la revisora `session_011rdCWWMMjCyeRLF2mnmq9T` (profundidad 8/8: sin create_session ni send_later; el dueño abre la revisora nueva con «sigue»). APROBACIONES leídas hasta cdf3763e. A `session_011rdCWVoRr3LbdVuXrhLf1n` (~155k propio, RELEVO pedido: abre su sucesora él mismo, prof. 7) · B `session_011rdCWTGc9AP4UDgyudCsr9` (raíz, ~80k propio). Validador `session_011rdCWWCa8NShqfkZQLK3p6`. Coordinador `…W9CUhzxyEJt6UM64j` TERMINÓ.
- **Al arrancar, revisora nueva:** manda tu id a A y B; archiva `…WMMjCyeRLF2mnmq9T`; cuando A mande el id de su sucesora, archiva la A vieja en ese turno.
- **Orden:** chicos 8, 9 (A) → seguridad (15 + cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
## Ahora — A (actualizaciones)
- **S7** `claude/s7a-fenixfq-1797212156` = f547006 (CAMBIOS 1–4 + StrongBox→TEE + «LLAVE», zona verde): candado `tomar` (src/fenix/ + FenixOprf.kt) → juntar NEXOCHAT (NOVEDADES: bloque = lo de NEXOCHAT + las 2 líneas de Fénix) → zona → `subir.js revisar` → APROBADO + CONFIRMADO → publicar. Duda abierta: «fe» exige ya deviceId; textos (5) al coordinador.
- **S2** rev/a10ad1a #3375 ROJO btcopias (C2: 6 copias, tope 4; kx tardío + «Envio nativo fallo» con MTU 23; pasaba sin NEXOCHAT #3368 → mezcla S2 kx con kf/c1 × S4). Parche a medias en la rama: `docs/wip/s2_btcopias.patch` (ble_ack.js + btcopias.js, sin zona): `git apply`, causa raíz, zona, borrar el parche, revisar.
- **«Sin clave» por NET** (diag. 3377 01:10: …5928 ENL+ NET y «Sin clave pública… pendiente» 181 min; …a362, …f0d0, …c8e2) → PRIMERO tras S7, roja antes. Junto: diag_anon «g…ldhs» = grupo llamado «3» (paso 3 de `src/ui/diag_anon.js` reemplaza nombres como palabra; diseño corto a la revisora: anonimizar en los campos al armar + global solo ≥ 3 con letras; roja grupo «3» + contacto «Al») y cuadre «✓✓ en 1 s pero 95 % (NET)». Diag al privado.
- **Chico 8** «no probó» `claude/noprobo-1797229998` (roja noprobo + casos hermanos; ver su último commit/estado) · **chico 9** tablet ab2f `claude/escaneo-ab2f-1797175237`.
- **Relés v2 E1** `claude/releretiene-1797227695`: `docs/wip/releretiene_e1.patch` (net_cal, net_publish, releretiene.js; su prueba verde, calnet ROJA: revisar). E2 (ql por BT/Tor, `le`) después. Insumo diag 13-12: internet «relé inestable apartado» ×23 — ¿se aparta de más?
- Luego: btoffpromesa → cierres → S6.
## Ahora — B (grandes)
- **14 E2+E3** `claude/g14-e3-1797227423` = e4ec517 (CAMBIOS 88b604c, a2cf74b y 2280284 hechos; zona verde): espera el candado de A para UN `subir.js revisar` → revisora (subagente: comprobar R_k2 adjunto tras reinicio y sinAvance sin dst/fwd) → APROBADO + CONFIRMADO (caminos) → publicar.
- **14 E4a** diseño APROBADO con 4 condiciones b57b787 (elegir() decide el respaldo; BLE no se aborta + dedup msgId; tope/troceo/.part y re-arme creciente; R_m con app oculta); pasado al validador, falta CONFIRMADO. Caso medido: diag. 01:10, 6 archivos A MEDIAS 1 % (hasta 608 min).
- Luego: 15 E3 → 17 → 16.
## Publicado
- APK 3380 (15 E2) publicada y verde (CI NEXOCHAT #3380, 07:26 UTC; AREAS eda464e).
- APK 3370 (S4) 05:17 UTC · 3377 (15 E1) 06:33 UTC · **3380 (15 E2) 07:26 UTC**. Siguiente APK vence 08:26 UTC (02:26 México).
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Sin cerrar: PIN de diccionario/10+ cifras, P-23, P-19, E-8/P-20.
## Esperando al dueño
- Textos S7 `_onCode` (nombre vs NEXO ID, «Esperando su código…», «POR INTERNET») · registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d.
- **Ramas viejas:** el dueño dijo SÍ (14-12 01:35); lista de 85 con su sha en `docs/historial/ramas_borradas_14-12.txt` (cdf3763e). El borrado lo niegan el proxy (API 403) y el modo auto: hace falta modo «Default» o que el dueño las borre en GitHub.
## Cuidado
- Lote de bloqueos f036743: gancho de silencio activo, B17 aviso + B17b, B7 candado por paquete en subir.js (máx. 2 patrones: «src/» choca con «src/fenix/»).
- Publicar herramientas/docs: [skip ci] también en el mensaje del MERGE. Diseño → revisora ANTES de código. Commit y push separados. Revisión de paquetes grandes con subagente.
