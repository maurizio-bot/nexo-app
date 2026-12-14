# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Pruebas (CLAUDE.md líneas 3–5, a la fuerza por `tests/sim/solo_ci.js`, 3a3d3da):** en local SOLO `node tests/sim/zona.js`; prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI o de zona. El CI de `rev/*` (`subir.js revisar`) corre todo. Nada espera en bucle (ni espera.js ni sleep): send_later y al siguiente pendiente.
**Órdenes del dueño 14-12:** list_events de A y B en cada turno · prompt de relevo con «.», el bloque de pruebas tal cual, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Despertador:** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z / ctx Nk» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad. Revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, sucesora, se archiva y le manda el id.
**Sin trenes (coordinador 14-12 00:07, CLAUDE.md):** verde + APROBADO se publica al momento · validador solo seguridad/cifrado/puente/rutas · ≤ 60 min entre APK (hora en APROBACIONES; si no, causa y arreglo) · ctx propio = total − 100k; relevo 150k propios (A/B), 140k (revisora); a 130k propios aviso al coordinador, él abre · A cierra chicos/medianos uno por APK · A = actualizaciones (S7, S2, chicos/medianos, btoffpromesa, cierres, S6) · B = grandes (14 → 15 → 16: diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia).
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 00:07 México · por la revisora `session_011rdCWTt1ctJkBioZG24KCC` (la anterior …QCd5 archivada). APROBACIONES leídas hasta 09a46f0. A `session_011rdCWVoRr3LbdVuXrhLf1n` (~95k) · B `session_011rdCWTSG4nk4C1n9rLgaRo` (~110k). Viejas archivadas. **Ojo: profundidad de sesiones 7 de 8**: la siguiente revisora ya no podrá abrir relevos → pedir al coordinador que abra la cadena nueva desde su sesión.
- **Chicos de la semana (dueño, pendientes_semana.md), A uno por APK, ≤ 1 h c/u, ANTES de seguir con lo grande:** 8) enlace BT doble «no probó» tras borrar y volver a agregar contacto · 9) escaneo con tablet ab2f: quien no es contacto sale siempre en «Agregar» · 12) gancho de silencio que no niega el texto al cerrar turno (regla «.») · 13) NOVEDADES de la 3323 al historial. Si 8 o 9 piden prueba en los teléfonos del dueño → prueba exacta al coordinador.
- **Orden tras los chicos (coordinador 14-12 00:27):** seguridad (15 + cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final. Prioridad 1: APK antes de 07:26 UTC (3377 en CI).
## Ahora — A (actualizaciones)
- **S7** 6964517 CI #3371 verde, **CAMBIOS 09a46f0**: (1) `_onPing` oq=kid sin lim; (2) catch de fxOprfEvaluar deja kid → con rojas; cond. 3–5. A en worktree (candado s7cambios) → zona → revisar → APROBADO + CONFIRMADO → publicar. Textos de (5) enviados al coordinador para el dueño.
- **S2** arreglo de raíz b5ce7bf (capas_guard + `_addNewDevice` ya no abre «Agregar»; roja panelcapas.js) → CI rev/a10ad1a (aviso 06:40 UTC) → verde: APROBADO + CONFIRMADO → publicar.
- **Relés v2** `claude/releretiene-1797227695` (candado net_cal + net_publish) en 2 etapas: E1 detección/veredicto/reenvío L∩S (cond. 1–7) · E2 `ql`/`lr`/`le` (cond. 8–11). Suelta net_cal al entrar E1 a CI → avisar a B (14 E3).
- Luego: sin clave por NET → btoffpromesa 45e655a → chicos → cierres 214fcd2 → S6 b2a6a31.
## Ahora — B (grandes) · al relevo session_011rdCWTGc9AP4UDgyudCsr9 (de session_011rdCWTSG4nk4C1n9rLgaRo, 14-12 00:30 México)
- **15 E1** PUBLICADO (APK 3377, NEXOCHAT 41cc419); AREAS de 3377 pendiente (B26). **15 E2**: lo lleva ya la B nueva (CI rev/8e6d931).
- **14 E2** `claude/g14-roja-1797221818` = 69e9f01: CAMBIOS a38bf0a hechos en código SIN zona (la saliente la cortó al relevo): (1) `h.sinAvance.ble` desde `ackSystem.pendingAcks[].sentAt` del enlace en `_rutaHechos` + roja I7 en mando.js; (2) `net_relays` cambio de red pide `lanStatus` → costoDeRed (sin nativo, por tipo como antes); (3) nota `_cellMode`; deadbt (2b) pago + BT muerto → internet; Sombra «por escrito» hasta E4 en el diseño §5. Falta: `node tests/sim/zona.js` en esa rama → `subir.js revisar` (rev/46c21a7 queda solo de base: DESCARTARLA en APROBACIONES) → APROBADO revisora + CONFIRMADO → publicar.
- **14 E3** `claude/g14-e3-1797227423` = feb6862 (sobre 14 E2 viejo; fusionar 14 E2 nuevo): diseño APROBADO bc2ec8c cond. 1–3, falta CONFIRMADO; roja `cal_respaldo.js` (en ci.js; zona no la elige) + `Calendario.respaldo*` puro + gemelo Kotlin/vectores. Falta net_cal.js + `_armDeliverySafetyNet` → `net.calRespaldo` cuando A suelte net_cal/net_publish.
- Luego: 14 E4 roja «archivo atascado con app oculta» (diag. 3363) + diag. 13-12 (WFD con Wi-Fi apagado, «sin camino» con app dormida) → 15 E3 → 16.
- Avisos pendientes de la saliente: trig_017x4s4KonfhT9M8w8av25Eb (CI NEXOCHAT 3377, 06:38 UTC) y trig_01WAh8xyuaD57wUdApsVuCp1 (rev/46c21a7, 07:05 UTC): van a la sesión archivada, pon los tuyos.
## Publicado
- APK 3370 (S4) verde 05:17 UTC · **APK 3377 (15 E1) verde ~06:35 UTC**.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Fuera de S7 y sin cerrar: PIN de diccionario/10+ cifras (APROBACIONES l. 36), P-23, P-19, E-8/P-20.
## Esperando al dueño
- Textos S7 `_onCode` (nombre vs NEXO ID, «Esperando su código…», «POR INTERNET») · pregunta del registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d · ¿borrar ≈45 ramas viejas?
## Cuidado
- **Lote de bloqueos f036743 (dueño):** gancho de silencio activo (chico 12 hecho), B17 aviso + B17b, **B7 candado por paquete de vuelta en subir.js** (tomar candado antes de revisar/publicar). Pendiente aparte: registrar gancho_bash/gancho_stop y parches L1 reglas_v3 / candado_revisora.
- Diseño → revisora ANTES de código. `Prueba-cambiada:` (B19). Commit y push separados. i18n en los 16 `xx_b.js`; Kotlin nuevo en Plugin*.kt; nombre NUNCA en el anuncio BT; nunca compilar la web en el repo.
- Revisión de paquetes grandes de seguridad: con un subagente (lee el código, no la conclusión) para no inflar el contexto.
