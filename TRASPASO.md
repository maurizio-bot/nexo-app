# TRASPASO — lo único que se lee al empezar

**ALTO (coordinador 13-12 07:11, APROBACIONES 090263d): nada del puente se sube hasta corregir sus CAMBIOS y que él los valide.**
> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 07:50 México · por `session_011rdCWWzCX2KsDQfWFUyWP2` (relevo por contexto). Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (rama + sha antes de cada `subir.js revisar`/`publicar`; antes, leer `docs/APROBACIONES.md`).
## Ahora
- **### APK 3341 verde** (publicada y verde): puente v2 etapa 2. **Error mío:** se publicó (revisora de acuerdo) sin leer la
  entrada «13-12 07:10 · etapa 2 · CAMBIOS (no publicar así)» de `docs/APROBACIONES.md`. No se revierte (volver a la etapa 1 deja un
  hueco mayor); los CAMBIOS van primero. Avisado a la revisora para el coordinador.
- **Etapa 3 NO aprobada** (07:09): rama `claude/puente9c-1797166254` = 9d32304c (imagen por puente, tope 9/5, P16–P18) queda
  parada hasta APROBADO; su tope «5 fijo por Bluetooth» debe ser dinámico por medición. Linaje de sesiones: 7 de 8.
## Cola
1. **CAMBIOS del coordinador, prioridad máxima** (APROBACIONES 06:52 y 07:10; prueba roja primero; en `src/ui/gcall_bridge.js`,
   `gcall_mark.js`, `group_call.js`, pruebas en `tests/sim/gcpuente9.js`):
   a) con llave del origen, voz sin marca = descartada (hoy «sin verificar» hasta la primera marcada); versión vieja solo por dato
   autenticado del origen, no por el puente. b) identidad: contacto → ID sale de la llave (si no cuadra, rechazar) → creador solo si
   no se puede comprobar (hoy byHost va primero). c) nº del origen + época al azar dentro de lo autenticado; dedup y búfer con eso;
   limpiar relSeen del que sale (directo usa p.s y puente vseq: unificar). d) latido: usar el 'h' de los pares (quién NO me oye),
   no mis oídos. e) q también con calidad de enlace y subida libre; tope por envíos (origen×receptor), no por orígenes.
   f) pruebas: vistas desfasadas 2 s, reingreso con repetición, enlace asimétrico, vieja+nueva, bytes/s con 9, puente que nunca
   marca, identidad falsa del creador. Diseño → revisora → coordinador antes de subir.
2. Etapa 3 tras el APROBADO · 3. D1 resto (ANOM y T), luego **D2** batería · 4. Vaivén BT c283↔c95d (diag 3323, privado 41e8d52) 
5. Revisora: P6c, enlace «no probó», escaneo ab2f, archivos por relés.
- **Arreglos pendientes (dueño 12-12):** quien NO está en mi lista SALE en el escaneo (tablet ab2f NO); en modo silencio, que el
  cierre de turno con texto se NIEGUE (gancho_silencio.js).
## Esperando al dueño
- **Platicar (dueño 12-12 02:00):** al borrar un contacto, ¿qué pasa con la conversación? Decidir, no implementar aún.
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
## Cuidado
- **Regla del dueño (13-12):** antes de diseñar, investigar lo existente (competencia y estándares); diseño → revisora → coordinador
  (aprobación final suya, en `docs/APROBACIONES.md` de NEXOCHAT: sin entrada APROBADO no se implementa) — REVISION.md §Estándar 7.
- Coordina Claude Duet (`session_011rdCWT7YS8oDFyN7PrxuQP`): turnos del ejecutor terminan solo con «.»; lo del dueño va por revisora.
- Los i18n `xx.js` están en 1000 líneas: textos nuevos SIEMPRE en `xx_b.js`.
- En un worktree: no enlazar `.deps`/`node_modules` a mano (zona los crea; un enlace sale como archivo sin seguir).
- `git add`/commit/push separados; zona y la espera en 2.º plano, una a la vez. NexoBlePlugin.kt lleno: lo nuevo en Plugin*.kt;
  el nombre NUNCA en el anuncio Bluetooth.
