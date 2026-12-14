# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Pruebas (CLAUDE.md líneas 3–5, a la fuerza por `tests/sim/solo_ci.js`, 3a3d3da):** en local SOLO `node tests/sim/zona.js`; prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI o de zona. El CI de `rev/*` (`subir.js revisar`) corre todo. Nada espera en bucle (ni espera.js ni sleep): send_later y al siguiente pendiente.
**Órdenes del dueño 14-12:** list_events de A y B en cada turno · prompt de relevo con «.», el bloque de pruebas tal cual, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Despertador:** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z / ctx Nk» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad. Revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, sucesora, se archiva y le manda el id.
**Reparto (CLAUDE.md, manda):** trenes continuos · A = actualizaciones (S7, S2, chicos/medianos, btoffpromesa, cierres, S6) · B = grandes (14 → 15 → 16: diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia).
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 13-12-2026 22:31 México · por la revisora `session_011rdCWXi3h8wZvYU6zeAT3B` (relevo por contexto; se archiva al abrir la sucesora). A `session_011rdCWWi7deisjPmmX9Nm8u` · B `session_011rdCWXmvsBARQsp4ftFgH8` (viejas archivadas). La revisora mira `docs/APROBACIONES.md` en cada turno (el validador no le escribe).
## Ahora — A (actualizaciones)
- **S7** `claude/s7a-fenixfq-1797212156` = a92bc76 (junto por la A vieja) → zona → revisar (seguridad: APROBADO + CONFIRMADO).
- **PRIORIDAD ALTA (dueño 14-12): relé que RETIENE** (OK sin entrega): hoy `_sinOk` (net_publish.js) solo pausa al que no da OK; net_cal.js comprueba a 10 min/1 h/6 h y no castiga al relé. Diseño corto → revisora → validador (caminos). Caso: diagnóstico nx1n36c283 (3358).
- **S2** `claude/s2-e1control-1797192970` = f3348ea: CI ROJO (fenixpiezas: REC_MAX_POR_CLAVE con sk vacío) + CAMBIOS del validador (APROBACIONES 66395a5): roja F3f (t/ep del trozo sin comprobar bloquean la recuperación con un solo trozo), roja F3g (kb por internet sin tope de kbs/blobs), F3e sin stub. Roja primero, raíz, zona, revisar.
- **btoffpromesa** `claude/btoffpromesa-1797214955` = 45e655a (roja 740a180 + arreglo e492057 «me hago visible» en 18 idiomas; merge NEXOCHAT hecho): zona → revisar → APROBADO → publicar.
- Chicos: enlace BT «no probó», escaneo de tablet, gancho de silencio, NOVEDADES 3323 → cierres 214fcd2 (+ 042174c) → S6 b2a6a31 (roja diagsalida.js K0–K5 sin subir) → zona.js de raíz (zona_mapa: funciones cambiadas por nombre → prioridad 0).
## Ahora — B (grandes)
- **S4** `claude/s4-reapunte-1797204252` = cfaa01b (merge NEXOCHAT + NOVEDADES 3363): CI **rev/cfaa01b** en curso (aviso trig_01WXLWGEfjeJ4KasNt4UgKbF ~04:53 UTC de la B vieja) → en verde `subir.js publicar cfaa01b` = tren 8.
- **15 E1** `claude/g15-e1-1797222572` = ce513d0 WIP (roja AtRestHermanosTest.kt i/ii/iii/v5/vi/vii en 42c335b; código replaceSynced + fileLock + syncDir, NetForApp, NetChunkSpool): falta zona.js (> 7 min con Kotlin; en segundo plano) → commit → revisar. Falta cond. 3 (`REPOSO t=`/trimFallos en el diagnóstico).
- **14 E2** roja `claude/g14-roja-1797221818` = 3e07e61 (cascada_duenio.js: fallan C2, C2b, C4, C7). Faltan rojas (viii) subida de ancho, (ix) BLE sin probar (cond. 5), vector hotspot medido (cond. 4: costo de NET_CAPABILITY_NOT_METERED). Luego código: h.costo + tabla. E1 = doc CAMINOS §2.
- Cobertura 61e9a09: medición de S17 y addlento pendiente, en CI (btoffsilencio no baja; addlento baja 3/4).
## Publicado
- **APK 3363 publicada y verde** (tren 7: cola cruzada 52a0586; AREAS ✅). Tren 8 = S4.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Diseño a la revisora antes de código.
## Esperando al dueño
- Texto de la pregunta del registro completo (S6) · registro crudo de diagnósticos · platicar: borrar contacto → ¿conversación?, aviso .part 24 h, P-33d en Play · ¿borrar ≈45 ramas viejas sin fusionar?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` al cambiar una comprobación (B19). Commit y push en comandos separados.
- i18n nuevos en `xx_b.js`; lo nuevo de Kotlin en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth. Nunca compilar la web dentro del repo.
