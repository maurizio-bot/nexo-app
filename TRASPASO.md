# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Pruebas (CLAUDE.md líneas 3–5, a la fuerza por `tests/sim/solo_ci.js`, 3a3d3da):** en local SOLO `node tests/sim/zona.js`; prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI o de zona. El CI de `rev/*` (`subir.js revisar`) corre todo. Nada espera en bucle (ni espera.js ni sleep): send_later y al siguiente pendiente.
**Órdenes del dueño 14-12:** list_events de A y B en cada turno · prompt de relevo con «.», el bloque de pruebas tal cual, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Despertador:** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z / ctx Nk» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad. Revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, sucesora, se archiva y le manda el id.
**Reparto (CLAUDE.md, manda):** trenes continuos · A = actualizaciones (S7, S2, chicos/medianos, btoffpromesa, cierres, S6) · B = grandes (14 → 15 → 16: diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia).
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 13-12-2026 22:10 México · por la revisora `session_011rdCWXi3h8wZvYU6zeAT3B`. B nueva `session_011rdCWTaPiPekKsBik9oqJi` (vieja archivada). A vieja `session_011rdCWXYFqgyff8HKhHRPgt` subiendo S7 para su relevo.
## Ahora — A (actualizaciones)
- **S7**: juntar 83ebc72 + `claude/s7b-p18purga-wip` 992aa9f + `claude/s7a-fq-wip` 4da6c6f (+ lo que suba A vieja); cambios de tests fenix3/fenixoprf/fenixpin con Prueba-cambiada o revertir → zona → revisar (seguridad: APROBADO + CONFIRMADO).
- **S2** `claude/s2-e1control-1797192970` = f3348ea: CI ROJO (fenixpiezas: REC_MAX_POR_CLAVE con sk vacío) + CAMBIOS del validador (APROBACIONES 66395a5): roja F3f (t/ep del trozo sin comprobar bloquean la recuperación con un solo trozo), roja F3g (kb por internet sin tope de kbs/blobs), F3e sin stub. Roja primero, raíz, zona, revisar.
- **btoffpromesa** `claude/btoffpromesa-1797214955` = 45e655a (roja 740a180 + arreglo e492057 «me hago visible» en 18 idiomas; merge NEXOCHAT hecho): zona → revisar → APROBADO → publicar.
- Chicos: enlace BT «no probó», escaneo de tablet, gancho de silencio, NOVEDADES 3323 → cierres 214fcd2 (+ 042174c) → S6 b2a6a31 (roja diagsalida.js K0–K5 sin subir) → zona.js de raíz (zona_mapa: funciones cambiadas por nombre → prioridad 0).
## Ahora — B (grandes)
- **S4** `claude/s4-reapunte-1797204252` = 1ac1166 (ba9c29f verde + CONFIRMADO; merge con la cola cruzada hecho): zona → revisar → publicar = próxima APK (3 h sin APK).
- Diseños 14 → 15 → 16 en `docs/diseños_grandes/`, uno por archivo, con causa raíz y competencia.
- Cobertura 61e9a09: medición de S17 y addlento pendiente, en CI (btoffsilencio no baja; addlento baja 3/4).
## Publicado
- Cola cruzada (52a0586, CONFIRMADO) publicada 03:49 UTC: CI NEXOCHAT 36425f7 en curso → al salir verde, «APK 3359» aquí y en AREAS.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Diseño a la revisora antes de código.
## Esperando al dueño
- Texto de la pregunta del registro completo (S6) · registro crudo de diagnósticos · platicar: borrar contacto → ¿conversación?, aviso .part 24 h, P-33d en Play · ¿borrar ≈45 ramas viejas sin fusionar?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` al cambiar una comprobación (B19). Commit y push en comandos separados.
- i18n nuevos en `xx_b.js`; lo nuevo de Kotlin en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth. Nunca compilar la web dentro del repo.
