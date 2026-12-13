# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 04:20 México · por `session_011rdCWWEQGYz5qpHD66ybQb`. Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (mandarle rama + sha antes de cada `subir.js revisar` y de cada `publicar`).

## Ahora
- **### APK 3329 verde** (04:19 México): puente «Salió». Paquete siguiente: D1a (rev/8503077, fundir NEXOCHAT b293e7c antes de publicar).
- **En revisión: rev/8503077 (D1a)**, rama `claude/diaganon-1797154799` (NEXOCHAT 84c74a5 fundido; revisora aprobó 16249a8).
  Verde → `subir.js publicar 8503077` y avisarle. Rojo → arreglo de raíz.
- **Listo, falta revisar: D1b** rama `claude/diagfirmas-1797155559` @ d6be875 (sale de D1a 16249a8; fundir NEXOCHAT tras publicar
  D1a). 1/2 firmas.js compartido + analizador `--registro`; 2/2 core/diag/compose.js (ficha/eventos/crudo, 16 KB), foco.js,
  firmas abiertas → «silenciados» del resumen diario, REAPARECE, emparejado solo sin firma, topes 12/10. Prueba diagficha.
  OJO: la zona no corrió diagplus (mide D1–D3 del texto viejo: «===== ESTADO» antes de «SESIÓN ACTUAL», fila del contacto,
  compactado ↳×39): si sale rojo en el CI, ajustar diagplus al formato nuevo (el crudo ahora va bajo «SESIÓN ACTUAL (CRUDO…)»).
  Falta NOVEDADES de D1b y mandar sha a revisora.
## Cola
1. **D1b+D1c** (de50367, aprobados) y MSG (9ecf853); ANOM/T; **D2** batería.
3. Nueva alta (revisora, diag 3323, privado 41e8d52): vaivén BT c283↔c95d: medio_muerto corta el enlace aunque solo calle la APP del
   otro (nativo vivo); al rehacer sale MTU_MINIMA 23 en un par que ya negoció 517 (2.º enlace) → SIN_AVANCE → net.
4. Cola de la revisora: P6c («Sin clave» cada 5 s; _e1Wait no aplica si _e1Of da null), enlace «no probó», escaneo tablet ab2f,
   archivos grandes por relés (tope diario por destinatario, ráfaga de ✓, since viejo = MB repetidos, sin WD/Wi-Fi local para 25 MB).
- **Arreglo pendiente (dueño 12-12):** quien NO está en mi lista SALE en el escaneo, sí o sí; quien sí está, no. Tablet ab2f NO.
- **Arreglo pendiente (dueño 12-12 02:05):** en modo silencio, que el cierre de turno con texto se NIEGUE (gancho_silencio.js).
## Esperando al dueño
- **Puente de llamada 3–9 EN PAUSA** (coordinador 13-12): `docs/PUENTE_LLAMADA.md` espera la investigación de modelos probados (SFU en
  cascada, Jami, Briar, Bridgefy, BitChat, Babel/BATMAN) y que el coordinador revise el diseño contra ella. No implementar.
- **Platicar (dueño 12-12 02:00):** al borrar un contacto, ¿qué pasa con la conversación? (si yo lo borro y él a mí no, él guarda la
  copia; al volver a agregarlo, la sincronía me regresa todo). Decidir, no implementar aún.
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
## Cuidado
- **Regla del dueño (13-12, ejecutor y revisora):** antes de cualquier decisión de diseño se investiga la tecnología existente (competencia y estándares).
- Coordina Claude Duet (`session_011rdCWT7YS8oDFyN7PrxuQP`): turnos del ejecutor terminan solo con «.»; lo del dueño va por revisora.
- Los i18n `xx.js` están en 1000 líneas: textos nuevos SIEMPRE en `xx_b.js`.
- En un worktree: no enlazar `.deps`/`node_modules` a mano (zona los crea; un enlace sale como archivo sin seguir).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez. Espera solo con espera.js en 2.º plano.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
