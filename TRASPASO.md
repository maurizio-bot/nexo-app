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
## Ahora — B (grandes) · B nueva session_011rdCWTGc9AP4UDgyudCsr9 (abierta por el coordinador; la vieja …LaRo sube 14 E2/E3 y se archiva) · antes relevo de session_011rdCWTSG4nk4C1n9rLgaRo (14-12 00:20 México, ctx ~145k)
- **15 E1 PUBLICADO** NEXOCHAT 41cc419 (CI con aviso 06:38 UTC trig_017x4s4KonfhT9M8w8av25Eb → la sucesora pone el suyo): verde → AREAS «tren 9 (APK N): 15 E1» + TRASPASO [skip ci] (B26).
- **15 E2** `claude/g15-e2-1797226598` (bfa928b + cond. 9 8e6d9315; APROBADO 7d9cebd) CI rev/8e6d931 (aviso 06:45 UTC) → verde + CONFIRMADO validador → re-revisar con NEXOCHAT (E1 ya dentro) → publicar. rev/4accac0 DESCARTADA.
- **14 E2** rev/52e0665 #3372 rojo por deadbt: causa raíz = la prueba daba por hecha la 3079 con datos de pago (sim sin costo) y la regla 1d «gratis primero» elige BT, como debe → Prueba-cambiada (1) Wi-Fi sin medir → internet, (1c) datos → BT. Ahora rev/46c21a7 (con NEXOCHAT 3377 y NOVEDADES 3377) → verde: APROBADO + CONFIRMADO → publicar 46c21a7.
- **14 E3** `claude/g14-e3-1797227423` (sobre 14 E2 + NEXOCHAT): diseño APROBADO bc2ec8c cond. 1–3 (falta CONFIRMADO); roja `tests/sim/cal_respaldo.js` (en ci.js, zona no la elige: corre en CI) + `Calendario.respaldo*` puro + gemelo Kotlin/vectores (feb6862). Falta: net_cal.js (guardar solo id/nx/seq/respaldoAt, tick, re-sellar desde la cola) y `_armDeliverySafetyNet` → `net.calRespaldo`, **cuando A suelte el candado de net_cal/net_publish** (aviso de la revisora).
- Luego: 14 E4 roja «archivo atascado con app oculta» (diag. 3363) + diag. 13-12 de la revisora (WFD con Wi-Fi apagado, «sin camino» con app dormida) → 15 E3 (CrashLog/NativeLog) → 16.
- Revisora: session_011rdCWTt1ctJkBioZG24KCC. Proceso nuevo (CLAUDE.md 3cc7dc5): sin trenes, verde + APROBADO se publica al momento.
## Publicado
- APK 3370 (tren 8 = S4) verde.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Fuera de S7 y sin cerrar: PIN de diccionario/10+ cifras (APROBACIONES l. 36), P-23, P-19, E-8/P-20.
## Esperando al dueño
- Textos S7 `_onCode` (nombre vs NEXO ID, «Esperando su código…», «POR INTERNET») · pregunta del registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d · ¿borrar ≈45 ramas viejas?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` (B19). Commit y push separados. i18n en los 16 `xx_b.js`; Kotlin nuevo en Plugin*.kt; nombre NUNCA en el anuncio BT; nunca compilar la web en el repo.
- Revisión de paquetes grandes de seguridad: con un subagente (lee el código, no la conclusión) para no inflar el contexto.
