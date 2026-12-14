# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Pruebas (CLAUDE.md líneas 3–5, a la fuerza por `tests/sim/solo_ci.js`, 3a3d3da):** en local SOLO `node tests/sim/zona.js`; prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI o de zona. El CI de `rev/*` (`subir.js revisar`) corre todo. Nada espera en bucle (ni espera.js ni sleep): send_later y al siguiente pendiente.
**Órdenes del dueño 14-12:** list_events de A y B en cada turno · prompt de relevo con «.», el bloque de pruebas tal cual, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Despertador:** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z / ctx Nk» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad. Revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, sucesora, se archiva y le manda el id.
**Reparto (CLAUDE.md, manda):** trenes continuos · A = actualizaciones (S7, S2, chicos/medianos, btoffpromesa, cierres, S6) · B = grandes (14 → 15 → 16: diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia).
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 13-12-2026 22:50 México · por la revisora `session_011rdCWVJFBBGPDXHykpbV2k` (relevo a 142k por get_session; se archiva al abrir la sucesora). A `session_011rdCWWi7deisjPmmX9Nm8u` (188k) · B `session_011rdCWXmvsBARQsp4ftFgH8` (202k): los dos pasaron 150k por get_session (ellos dicen 85k/110k: get_session suma ~100k fijos). Ya avisados de cerrar lo suyo (commit+push, candado suelto) y mandar «listo para relevo»; la revisora abre su relevo y archiva la vieja en ese turno. Al empezar cada turno: `git fetch` + lo nuevo de APROBACIONES (CLAUDE.md 5f0c664e).
## Ahora — A (actualizaciones)
- **S7** CI rev/6d719ad (#3365, aviso trig_016XXHeMep9t7KbrffDznyJV) → verde: APROBADO + CONFIRMADO (seguridad) → publicar. Candado b35fa182 de la A archivada caduca 05:01 UTC (--forzar no).
- **Relés (PRIORIDAD ALTA, dueño 14-12):** diseño `docs/diseños/rele_retiene.md` d1abaad APROBADO (cf88cc2b, 4 cond.) + CONFIRMADO (f3e2920, cond. 5 desajuste de par, 6 castigo por contacto). **Corrección del dueño 04:45 UTC → diseño v2** (también _sinOk): reenvío solo a la intersección relés que el contacto lee AHORA (con último acuse) × relés sanos míos; si no se sabe, preguntarle por cualquier camino (relé común, BT, puente) su lista vigente; detectar OK-sin-entrega en 30–60 s; reserva sin comprobar ya no vale. v2 → revisora → validador → código con roja primero.
- **Causa aparte (diag. 3363 04:15 UTC):** …a362 en línea por NET y sus pendientes fallan «Sin clave pública de …a362» (igual …5928, …5117, …f0d0): medir por qué no se pide la clave con el contacto en línea; roja → arreglo. Diagnóstico a anotar en el privado (§7).
- **S2** rojas F3f/F3g/F3e real/F3h + arreglo de raíz en worktree de A → zona → revisar (CAMBIOS 66395a5).
- Luego: btoffpromesa 45e655a (zona → revisar) → chicos → cierres 214fcd2 → S6 b2a6a31.
## Ahora — B (grandes)
- **S4** CI rev/fd68c36 (cfaa01b + NEXOCHAT) → verde: `subir.js publicar` = tren 8.
- **15 E1**: zona Kotlin (spool guarda el EVENTO cifrado, cabecera con crc + prueba vi cambiada) → commit → revisar (rev/65659bb descartada); al verde APROBADO + CONFIRMADO.
- **14 E2**: código (costoDeRed, 1d gratis primero, sinProbar, subida.js) → zona tras la de 15.
## Publicado
- **APK 3363 publicada y verde** (tren 7: cola cruzada 52a0586; AREAS ✅). Tren 8 = S4.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Diseño a la revisora antes de código.
## Esperando al dueño
- Texto de la pregunta del registro completo (S6) · registro crudo de diagnósticos · platicar: borrar contacto → ¿conversación?, aviso .part 24 h, P-33d en Play · ¿borrar ≈45 ramas viejas sin fusionar?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` al cambiar una comprobación (B19). Commit y push en comandos separados.
- i18n nuevos en `xx_b.js`; lo nuevo de Kotlin en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth. Nunca compilar la web dentro del repo.
