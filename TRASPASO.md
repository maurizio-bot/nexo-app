# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Pruebas (CLAUDE.md líneas 3–5, a la fuerza por `tests/sim/solo_ci.js`, 3a3d3da):** en local SOLO `node tests/sim/zona.js`; prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI o de zona. El CI de `rev/*` (`subir.js revisar`) corre todo. Nada espera en bucle (ni espera.js ni sleep): send_later y al siguiente pendiente.
**Órdenes del dueño 14-12:** list_events de A y B en cada turno · prompt de relevo con «.», el bloque de pruebas tal cual, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Despertador:** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z / ctx Nk» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad. Revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, sucesora, se archiva y le manda el id.
**Sin trenes (coordinador 14-12 00:07, CLAUDE.md):** verde + APROBADO se publica al momento · validador solo seguridad/cifrado/puente/rutas · ≤ 60 min entre APK (hora en APROBACIONES; si no, causa y arreglo) · ctx propio = total − 100k; relevo 150k propios (A/B), 140k (revisora); a 130k propios aviso al coordinador, él abre · A cierra chicos/medianos uno por APK · A = actualizaciones (S7, S2, chicos/medianos, btoffpromesa, cierres, S6) · B = grandes (14 → 15 → 16: diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia).
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 14-12-2026 01:12 México · por la revisora `session_011rdCWTt1ctJkBioZG24KCC` al relevo (137k propio). APROBACIONES leídas hasta a2cf74b. A `session_011rdCWVoRr3LbdVuXrhLf1n` (~44k propio) · B `session_011rdCWTGc9AP4UDgyudCsr9` (~5k propio). Coordinador `session_011rdCWW9CUhzxyEJt6UM64j` TERMINÓ (send_message no llega). Validador `session_011rdCWWCa8NShqfkZQLK3p6`.
- **Orden (coordinador 14-12 00:27):** chicos 8, 9 (A) → seguridad (15 + cola S) → switcheo central (14 y 17) → app dormida igual que despierta → 16 al final.
## Ahora — A (actualizaciones)
- **S7** CAMBIOS 9a13077 + StrongBox→TEE f547006 (FenixOprfNivel.kt, código "LLAVE") → zona → `subir.js revisar` → revisora APROBADO (subagente) + CONFIRMADO validador → publicar.
- **S2** rev/a10ad1a #3375 ROJO btcopias (6 copias, tope 4; mezcla S2 kx grande × S4 reapunte): causa raíz en curso, roja primero.
- **Chico 8** («no probó») rama claude/noprobo-1797229998 con roja noprobo · luego **chico 9** (tablet ab2f). 12 HECHO (lote bloqueos), 13 ya estaba.
- Luego: diag_anon «g…ldhs» (anonimizar en campos al armar el resumen; global solo ≥ 3 con letras; roja grupo «3» + contacto «Al») → Relés v2 E1/E2 → sin clave por NET → btoffpromesa → cierres → S6.
## Ahora — B (grandes) · session_011rdCWTGc9AP4UDgyudCsr9
- **15 E2** PUBLICADO c49d739: su APK = CI NEXOCHAT #3380 (cancelado por merge sin [skip ci] de f036743, RELANZADO 07:11 UTC) → verde: AREAS + hora en APROBACIONES.
- **14 E2** rev/43db572 #3379 ROJO + CAMBIOS 88b604c: sinAvance.ble también de outgoingStreams (archivos), filtrar !e.dst, reparto en .then de lanStatus, línea NOVEDADES.
- **14 E3** rev/aa13628 (#3382 en CI) CAMBIOS a2cf74b: respaldo tras reinicio al buzón por msgId (no _resendPendingMessages), guardar respFuera + plazo, «en vuelo» no cuenta, rojas con el código real.
- Luego: 14 E4 roja «archivo atascado con app oculta» (+ archivos/streams sin respaldo, diag. 13-12 WFD con Wi-Fi apagado y «sin camino» con app dormida) → 15 E3 → 17 → 16.
## Publicado
- APK 3370 (S4) verde 05:17 UTC · **APK 3377 (15 E1) verde ~06:35 UTC**.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Fuera de S7 y sin cerrar: PIN de diccionario/10+ cifras (APROBACIONES l. 36), P-23, P-19, E-8/P-20.
## Esperando al dueño
- **Profundidad 8/8:** la revisora `session_011rdCWWMMjCyeRLF2mnmq9T` no puede create_session ni send_later (vuelta solo por mensajes de A/B). Su relevo (140k) lo abre B (sesión raíz); A (prof. 7) abre su propia sucesora. Hace falta que el dueño abra una revisora raíz.
- Textos S7 `_onCode` (nombre vs NEXO ID, «Esperando su código…», «POR INTERNET») · pregunta del registro completo (S6) · registro crudo de diagnósticos · borrar contacto → ¿conversación?, aviso .part 24 h, P-33d · ¿borrar ≈45 ramas viejas?
## Cuidado
- **Lote de bloqueos f036743 (dueño):** gancho de silencio activo (chico 12 hecho), B17 aviso + B17b, **B7 candado por paquete de vuelta en subir.js** (tomar candado antes de revisar/publicar). Pendiente aparte: registrar gancho_bash/gancho_stop y parches L1 reglas_v3 / candado_revisora.
- Publicar herramientas/docs: [skip ci] también en el mensaje del MERGE (f036743 lo olvidó: #3381 rojo y canceló el APK de 15 E2).
- Diseño → revisora ANTES de código. `Prueba-cambiada:` (B19). Commit y push separados. i18n en los 16 `xx_b.js`; Kotlin nuevo en Plugin*.kt; nombre NUNCA en el anuncio BT; nunca compilar la web en el repo.
- Revisión de paquetes grandes de seguridad: con un subagente (lee el código, no la conclusión) para no inflar el contexto.
