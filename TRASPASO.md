# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 03:14 México · por `session_011rdCWU64QYF5urjEg4dKXP` (relevo por contexto). Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (mandarle rama + sha antes de cada `subir.js revisar` y de cada `publicar`).

## Ahora
- **Publicado 55df252 → NEXOCHAT 4e9f5d8, build #3325 en curso** (chatfijo foto/vídeo/voz + I1 corte E1 18-12 + I4 sin nexo-auth).
  Al verde: comprobar que el AAB `nexo-tienda-1.0.0-3325.aab` salga en artefactos, «### APK 3325» en AREAS/TRASPASO [skip ci], avisar sha a revisora.
- **En revisión: rev/6fe2c36** (rama `claude/gcpuente-1797151374`): llamada de 3 con puente (A pasa la voz si B y C no se oyen;
  estado 'c' con `h`, voz reenviada tipo 'r'; prueba gcpuente.js roja/verde). Revisora ya aprobó. Verde → `subir.js publicar 6fe2c36`.
  (NOVEDADES de esa rama ya pasa el bloque de 3325 al historial.)
## Cola
1. Puente, siguiente paso (revisora): cuando A ve que C se fue, decírselo a B ('left' en su estado 'c') → B marca «Salió» en vez de
   «Sin señal»; caso en gcpuente.js. Y anotar: en videollamada de 3 el puente solo pasa voz (B no ve a C), no urgente.
2. **Paquete de diagnóstico (aprobado por el dueño):** spec en nexo-private `docs/PLAN_DIAGNOSTICO_2026-12-13.md` (commit cab129d):
   D1 diagnóstico corto y sin repetidos, D2 batería y temperatura; §6 decidido: apagar canal Nostr de diagnósticos; anonimizar la APK
   de GitHub con los 4 últimos del ID (relación nombre↔ID solo en nexo-private). Prueba roja primero.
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
- En un worktree: `tests/sim/node_modules` puede ser enlace; `.deps` también, pero ya está en `.git/info/exclude` (si no, zona truena).
- Rama local `NEXOCHAT` vieja (130 commits sueltos de 11-12) respaldada en `respaldo/nexochat-local-fec2899` y borrada.
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez. Espera solo con espera.js en 2.º plano.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
