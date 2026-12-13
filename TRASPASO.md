# TRASPASO — lo único que se lee al empezar

**ALTO (coordinador 13-12 07:11): la etapa 2 del puente (rev/165d46a) NO se publica; ver CAMBIOS en APROBACIONES 090263d. Etapa 3 (c720aba) tampoco. Orden: fallas 1–5 de etapa 1 + las 3 de etapa 2, cada una con prueba roja, y vuelve a mí para validar.**

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 07:07 México · por `session_011rdCWWzCX2KsDQfWFUyWP2`. Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (mandarle rama + sha antes de cada `subir.js revisar` y de cada `publicar`).

## Ahora
- **### APK 3339 verde** (publicada y verde): puente de llamada v2 etapa 1. NOVEDADES: 3339 ya va al historial en la etapa 2.
- **En revisión: rev/165d46a** = etapa 2 (marca por emisor, `gcall_mark.js`; rama `claude/puente9b-1797164486`, aprobada por la
  revisora). Verde → `subir.js publicar 165d46a` desde `/home/user/wt-puente2`.
- **Etapa 3 aprobada por la revisora, sin subir:** `claude/puente9c-1797166254` = c720abad (`/home/user/wt-puente3`): imagen por el
  puente solo por Wi-Fi (q ≥ 60) y tope 9 Wi-Fi / 5 Bluetooth con aviso. Falta: rebasar tras publicar la 2, NOVEDADES, zona, subir.
## Cola
1. **CAMBIOS del coordinador al puente etapa 1 (APROBACIONES 1e59104), prioridad máxima antes de cualquier función nueva:** las 5 fallas,
   con prueba roja primero; el 1 y el 2 (origen autenticado y número del origen dentro del paquete autenticado) van juntos en la etapa 2.
   La revisora no aprueba etapas sin revisar esos puntos.
   Nota: «13-12 07:09 · Puente etapa 3 · NO APROBADA aún: primero las 5 CAMBIOS de etapa 1 (1e59104) con pruebas, junto con la etapa 2. El tope por Bluetooth no es un 5 fijo: sale de la prueba de bytes/s con teléfonos reales (falla 4); hasta medirlo, el tope Bluetooth es dinámico por medición. Solo el coordinador aprueba diseños (REVISION.md punto 7).»
2. **Puente v2 etapas 2 y 3**: etapa 3 = punto 6 (video vía puente solo por Wi-Fi; 'k' con origen) y tope 9 por Wi-Fi / BLE
   dinámico (APROBACIONES 13-12 06:17). Notas en `docs/PUENTE_LLAMADA.md` §Implementación.
3. D1 resto: ANOM y T; luego **D2** batería (cc/temperatura).
4. Nueva alta (revisora, diag 3323, privado 41e8d52): vaivén BT c283↔c95d: medio_muerto corta el enlace aunque solo calle la APP del
   otro (nativo vivo); al rehacer sale MTU_MINIMA 23 en un par que ya negoció 517 (2.º enlace) → SIN_AVANCE → net.
5. Cola de la revisora: P6c («Sin clave» cada 5 s; _e1Wait no aplica si _e1Of da null), enlace «no probó», escaneo tablet ab2f,
   archivos grandes por relés (tope diario por destinatario, ráfaga de ✓, since viejo = MB repetidos, sin WD/Wi-Fi local para 25 MB).
- **Arreglo pendiente (dueño 12-12):** quien NO está en mi lista SALE en el escaneo, sí o sí; quien sí está, no. Tablet ab2f NO.
- **Arreglo pendiente (dueño 12-12 02:05):** en modo silencio, que el cierre de turno con texto se NIEGUE (gancho_silencio.js).
## Esperando al dueño
- **Platicar (dueño 12-12 02:00):** al borrar un contacto, ¿qué pasa con la conversación? (si yo lo borro y él a mí no, él guarda la
  copia; al volver a agregarlo, la sincronía me regresa todo). Decidir, no implementar aún.
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
## Cuidado
- **Regla del dueño (13-12):** antes de diseñar, investigar lo existente (competencia y estándares); diseño → revisora → coordinador
  (aprobación final suya, en `docs/APROBACIONES.md` de NEXOCHAT: sin entrada APROBADO no se implementa) — REVISION.md §Estándar 7.
- Coordina Claude Duet (`session_011rdCWT7YS8oDFyN7PrxuQP`): turnos del ejecutor terminan solo con «.»; lo del dueño va por revisora.
- Los i18n `xx.js` están en 1000 líneas: textos nuevos SIEMPRE en `xx_b.js`.
- En un worktree: no enlazar `.deps`/`node_modules` a mano (zona los crea; un enlace sale como archivo sin seguir).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez. Espera solo con espera.js en 2.º plano.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
