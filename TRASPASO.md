# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 03:49 México · por `session_011rdCWTk3eXhva1BeoMzhUh` (relevo por contexto). Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (mandarle rama + sha antes de cada `subir.js revisar` y de cada `publicar`).

## Ahora
- **Publicado 6fe2c36 (puente llamada de 3) → NEXOCHAT f1f1439, CI #3327 en curso.** Verde: «### APK 3327» en AREAS/TRASPASO [skip ci], sha a revisora.
- **En revisión: rev/496f686 #3328** (rama `claude/gcleft-1797153397`): puente «Salió» (estado 'c' lleva 'l'; P4 en gcpuente.js).
  Revisora ya aprobó. Verde → `subir.js publicar 496f686` y avisarle el sha. (Su NOVEDADES ya pasa 3327 al historial.)
- **Listo para revisar: rama `claude/diaganon-1797154799` @ 16249a8** (D1a del plan de diagnóstico): canal Nostr apagado
  (`DIAG_CHANNEL_ON=false`, cola vieja se borra), APK de GitHub anonimizadas con «…xxxx»/«g…xxxx» sin nombres, MAC tapadas.
  Falta: mezclar NEXOCHAT tras publicar 496f686, NOVEDADES (pasar «Salió» al historial con su número), mandar sha a revisora, revisar.
  Tabla ID↔nombre en nexo-private `diagnosticos/IDS.md` (46ed561; nombres por completar).
## Cola
1. **D1b** (spec nexo-private `docs/PLAN_DIAGNOSTICO_2026-12-13.md` §3): foco.js + firmas.js (mover FIRMAS de tools/diag_analyze.cjs),
   `_compose` en 3 capas (ficha ≤1,5 KB, eventos v2 ≤8 KB, crudo ±40 líneas; tope 16 KB; 40 KB solo con `req:1,crudo:1`), límites
   12/día, `--registro` del analizador, «Copiar los nuevos» agrupado por firma. Luego v2 ENL/MSG/ANOM/T. Después **D2** (batería cc/temperatura).
2. Anotar: en videollamada de 3 el puente solo pasa voz (B no ve a C), no urgente.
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
- Coordina Claude Duet (`session_011rdCWT7YS8oDFyN7PrxuQP`): turnos del ejecutor terminan solo con «.»; lo del dueño va por revisora.
- Los i18n `xx.js` están en 1000 líneas: textos nuevos SIEMPRE en `xx_b.js`.
- En un worktree: no enlazar `.deps`/`node_modules` a mano (zona los crea; un enlace sale como archivo sin seguir).
- Rama local `NEXOCHAT` vieja (130 commits sueltos de 11-12) respaldada en `respaldo/nexochat-local-fec2899` y borrada.
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez. Espera solo con espera.js en 2.º plano.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
