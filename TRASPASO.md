# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 06:35 México · por `session_011rdCWWzCX2KsDQfWFUyWP2`. Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (mandarle rama + sha antes de cada `subir.js revisar` y de cada `publicar`).

## Ahora
- **### APK 3337 verde** (publicada y verde): D1b+D1c+MSG (diagnóstico más corto). NOVEDADES: 3337 ya va al historial en el paquete
  del puente.
- **En revisión: rev/d04be3d** = puente de llamada v2 **etapa 1** (rama `claude/puente9-1797163091`, aprobada por la revisora):
  `src/ui/gcall_bridge.js`, gcpuente9 P1–P10. Verde → `subir.js publicar d04be3d` desde `/home/user/wt-puente`.
- **Etapa 2 hecha, sin subir:** rama `claude/puente9b-*` (worktree `/home/user/wt-puente2`): marca 'w'/'s' (`gcall_mark.js`),
  «sin verificar», gcpuente9 P11–P13. Falta: zona, commit, rebase sobre la etapa 1 publicada, revisora y subir.
- Lo que no se hizo de D1 resto: eventos ANOM y T (etapas) — paquete aparte tras el puente.
## Cola
1. **CAMBIOS del coordinador al puente etapa 1 (APROBACIONES 1e59104), prioridad máxima antes de cualquier función nueva:** las 5 fallas,
   con prueba roja primero; el 1 y el 2 (origen autenticado y número del origen dentro del paquete autenticado) van juntos en la etapa 2.
   La revisora no aprueba etapas sin revisar esos puntos.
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
