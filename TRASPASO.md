# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 05:53 México · por `session_011rdCWWEQGYz5qpHD66ybQb` (relevo por contexto). Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (mandarle rama + sha antes de cada `subir.js revisar` y de cada `publicar`).

## Ahora
- **### APK 3334 verde**: D1a (diagnóstico sin relés públicos y anonimizado también en GitHub). Siguiente: D1b+D1c+MSG.
- **En arreglo: rev/e0b69a5 #3335 ROJO** (rama `claude/diagmsg-1797159009`, worktree /home/user/wt-d1c; D1b+D1c+MSG aprobados por
  la revisora, NOVEDADES hecho con 3334 al historial): diaganon A8 buscaba `_compose(kind, info)` y D1b le añadió argumentos → regex
  ajustada (sin commit, zona corriendo). Commit con «Arreglo-rojo:» + «Prueba-cambiada:», `subir.js revisar`, verde → `publicar`.
  En ese CI «deslizar P0/P1/P6» falló una vez con carga y pasó sola (inestable, no de esta rama).
- Lo que no se hizo de D1 resto: eventos ANOM y T (etapas) — paquete aparte tras el puente.
## Cola
1. **Puente de llamada v2 APROBADO** (coordinador 13-12; revisora de acuerdo con su cierre): `docs/PUENTE_LLAMADA.md`. Rojas primero
   en gcpuente9.js; antes, `git fetch` y leer `docs/APROBACIONES.md`.
2. D1 resto: ANOM y T; luego **D2** batería (cc/temperatura).
3. Nueva alta (revisora, diag 3323, privado 41e8d52): vaivén BT c283↔c95d: medio_muerto corta el enlace aunque solo calle la APP del
   otro (nativo vivo); al rehacer sale MTU_MINIMA 23 en un par que ya negoció 517 (2.º enlace) → SIN_AVANCE → net.
4. Cola de la revisora: P6c («Sin clave» cada 5 s; _e1Wait no aplica si _e1Of da null), enlace «no probó», escaneo tablet ab2f,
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
