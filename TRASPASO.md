# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Pruebas (CLAUDE.md líneas 3–5, a la fuerza por `tests/sim/solo_ci.js`, 3a3d3da):** en local SOLO `node tests/sim/zona.js`; prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI o de zona. El CI de `rev/*` (`subir.js revisar`) corre todo. Nada espera en bucle (ni espera.js ni sleep): send_later y al siguiente pendiente.
**Órdenes del dueño 14-12:** list_events de A y B en cada turno · prompt de relevo con «.», el bloque de pruebas tal cual, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Despertador:** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z / ctx Nk» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad. Revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, sucesora, se archiva y le manda el id.
**Reparto (CLAUDE.md, manda):** trenes continuos · A = actualizaciones (S7, S2, chicos/medianos, btoffpromesa, cierres, S6) · B = grandes (14 → 15 → 16: diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia).
**Arranque ligero (CLAUDE.md 0add5fc):** al arrancar solo CLAUDE.md + este archivo + APROBACIONES posteriores a ebdf267; list_events ≤ 10; meta < 40k; «arranque Nk» en la primera línea de estado; prompts de relevo cortos.
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 13-12-2026 23:13 México · por la revisora `session_011rdCWWcZWxms55RWMSqWdC` (relevo a 162k; se archiva al abrir la sucesora). APROBACIONES leídas hasta ebdf267. A `session_011rdCWWf7KZEUBYP229e5AY` (~105k) · B `session_011rdCWXbvbvEZkv3U3SdB3H` (~60k propio). Las A/B/revisora viejas, archivadas.
## Ahora — A (actualizaciones)
- **S7** `claude/s7a-fenixfq-1797212156`: #3365 ROJO por IDIOMAS5 (7 claves pinviejo solo es/en) → A lo arregló en 16 idiomas, zona → `subir.js revisar` → verde: APROBADO + CONFIRMADO → publicar.
- **S2** `claude/s2-e1control-1797192970` CI rev/b1b13bf #3368 en curso → verde: APROBADO revisora + CONFIRMADO validador (seguridad) → publicar.
- **Relés v2** `docs/diseños/rele_retiene.md` (0eaa8bf): APROBADO cond. 7–9 (a6c7123) + CONFIRMADO cond. 10–11 (df796d2) → código con rojas primero (a–l).
- **Sin clave por NET** `docs/diseños/sinclave_net.md` (8303f74): APROBADO cond. 1–3 (e0d692b) + CONFIRMADO cond. 4–5 (ebdf267) → código con rojas. Diag. 3363 05:11 UTC (…a362 con toque intento 5 y sin clave; …5928 «en línea» oído hace 30 min) pasado a A para anotarlo en el privado.
- Luego: btoffpromesa 45e655a → chicos → cierres 214fcd2 → S6 b2a6a31.
## Ahora — B (grandes) · session_011rdCWTSG4nk4C1n9rLgaRo (14-12 ~23:50 México)
- **APK 3370 (tren 8, S4) VERDE**; AREAS al día.
- **15 E1** = rev/b7f22bc (c71c7fd + NEXOCHAT 3370 + NOVEDADES 3370 al historial), APROBADO 7e693ae + CONFIRMADO 96514a1 → CI → verde: `subir.js publicar b7f22bc`.
- **14 E2** `claude/g14-roja-1797221818` = 52e0665, CI rev/52e0665 → verde: APROBADO + CONFIRMADO (caminos) → re-revisar con NEXOCHAT dentro → publicar.
- **15 E2** `claude/g15-e2-1797226598` = bfa928b (sobre b7f22bc): BigNet `.part` fsync por tramos + `.ok`, AccountMove replaceSynced, cond. 7 validador (add con fsync), cond. 8 (danados=); rojas AtRestHermanosE2Test; zona verde → a la revisora (seguridad: + CONFIRMADO).
- Luego 14: roja «archivo atascado con app oculta» (diag. 3363) en E4 → 15 E3 (CrashLog/NativeLog) → 16.
## Publicado
- **APK 3363 publicada y verde** (tren 7). Tren 8 = S4.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Diseño a la revisora antes de código.
## Esperando al dueño
- Texto de la pregunta del registro completo (S6) · registro crudo de diagnósticos · platicar: borrar contacto → ¿conversación?, aviso .part 24 h, P-33d en Play · ¿borrar ≈45 ramas viejas sin fusionar?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` al cambiar una comprobación (B19). Commit y push en comandos separados.
- i18n nuevos en `xx_b.js` (en los 16 idiomas: IDIOMAS5); lo nuevo de Kotlin en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth. Nunca compilar la web dentro del repo.
## Estado A al relevo (session_011rdCWWf7KZEUBYP229e5AY, 14-12 ~23:25 México)
- **S2** rev/b1b13bf CI #3368 (aviso trig_01Qv57rFoXGvazAWKTohBfC8 05:47 UTC) → verde: APROBADO + CONFIRMADO → `subir.js publicar b1b13bf`.
- **S7** rev/6964517 en CI (IDIOMAS5 arreglado: 16 idiomas; NEXOCHAT con S4 dentro; bloque APK ≤ 500 con S7 + S4; aviso trig_01MDciz3eRZjy1A7hq6GpLko 06:07 UTC, va a la sesión archivada: la sucesora pone el suyo) → verde: APROBADO + CONFIRMADO → `subir.js publicar 6964517`.
- **Relés v2** (rele_retiene.md 0eaa8bf) APROBADO 7–9 + CONFIRMADO 10–11 → código con rojas (a)–(n') primero. **Sin clave por NET** (sinclave_net.md 8303f74) APROBADO + CONFIRMADO 4–5 (ebdf267) → código tras relés (archivos aparte). Luego btoffpromesa 45e655a → chicos → cierres → S6.
- Diagnósticos nx1n36c283 de 22:15 y 23:11 anotados en el privado (sin pasar por tiempos_conexion: no hay texto crudo).
- **S2 #3368 ROJO** (prueba real, no tiempo): estadostiktok «pantalla tapada: #nexo-est-hint debajo de #ble-panel», ya inestable con carga en S4. Pendiente: roja primero sobre b1b13bf, causa raíz de quién deja abierto #ble-panel tras emparejar (`togglePanel()` alterna en ble_conn_scan.js:177: ¿se llama dos veces o con el panel ya abierto?), sin subir tiempos; y por qué zona.js no eligió estadostiktok (mapa de cobertura por función). Luego `revisar` otra vez.
