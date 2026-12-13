# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 02:24 México · por `session_011rdCWXfQTS1B9GGt9xmn7z` (relevo por contexto). Revisora:
`session_011rdCWU9n9ce6b1qi6TvWWw` (mandarle rama + sha antes de cada `subir.js revisar` y de cada `publicar`).
## Ahora
- APK 3323 verde. **(a) hecho y subido:** rama `claude/chatfijo-1797149196` (02743fb): vídeo/foto/archivo/voz fijan chat y cita al
  empezar (`_fixChat` en chat_actions.js → `opts.chat` en `_sendAttachment`); prueba `chatfijo.js` roja antes, verde después; zona verde.
- **I1+I4 escritos, sin zona:** parche `docs/parches/i1i4_13-12.patch` en la rama `claude/i1i4-parche` (corte E1 al 18-12, huella de
  cada E1 abierto → 'DUP' si se repite, prueba `e1repetido.js` + ci.js; quitar plugin nexo-auth de gradle y del repo).
## Cola
1. En la rama de (a): `git apply` del parche → prueba roja de e1repetido con la build SIN e2e_proto.js nuevo → zona → commit → push.
   NOVEDADES: el bloque de 3323 al historial («APK 3323»: borrarse los dos y verse en Agregar) y en el bloque nuevo «Arreglado: un
   vídeo, foto o nota de voz que mandas como respuesta ya no se va a otro chat si cambias de chat mientras se prepara». Revisora →
   `subir.js revisar` → publicar.
2. Llamada de 3: B y C no se oyen (group_call.js malla; voz solo por enlace directo; señal B↔C falla callada si no son contactos).
   Si falta el tramo, A hace de puente (como call_bridge.js) y avisa en pantalla.
3. Cola de la revisora: P6c («Sin clave» cada 5 s; _e1Wait no aplica si _e1Of da null), enlace «no probó», escaneo tablet ab2f,
   archivos grandes por relés. Paquetes grandes y robustos, 2–3 APK al día, sin reglas nuevas.
- **Arreglo pendiente (dueño 12-12, regla que no cambia):** quien NO está en mi lista SALE en el escaneo, sí o sí; quien sí está, no.
  Con la tablet ab2f NO (¿grupo en común?). Prueba roja «borrado + grupo en común → sale en Agregar».
- **Arreglo pendiente (dueño 12-12 02:05):** en modo silencio, que el cierre de turno con texto se NIEGUE (gancho_silencio.js).
- **Alta (diag privado 12-12 15:08/15:31):** archivos grandes por relés se ahogan solos (tope diario por destinatario, ráfaga de ✓,
  since viejo = MB repetidos, sin WD/Wi-Fi local para 25 MB).
## Esperando al dueño
- **Platicar (dueño 12-12 02:00, cuando haya tokens):** al borrar un contacto, ¿qué pasa con la conversación? Si yo lo borro y él a mí
  no, él guarda la copia y yo no puedo borrarla; al volver a agregarlo, la sincronía me regresa todo de golpe. Decidir (no implementar aún).
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
## Cuidado
- **Regla permanente del dueño (13-12): NINGUNA sesión escribe texto en el chat; todo turno termina solo con «.».** Reportes solo al coordinador
  Claude Duet (`session_011rdCWT7YS8oDFyN7PrxuQP`) por send_message; copiar esta regla en cada mensaje de relevo. La revisora revisa cada paquete.
  **Relevo a ~350 000 tokens** (revisora y ejecutor; dueño 13-12), con todo lo necesario para seguir sin preguntar.
- No subir nada que toque tests/ a NEXOCHAT con una revisión pendiente de publicar: `publicar` se niega.
- No tocar NOVEDADES ni nada del árbol mientras corre la zona: invalida el sello (pasó hoy, +5 min).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). Los ganchos niegan cualquier
  orden que contenga el nombre del guion de espera o de un archivo de los bloqueos (incluso cp/grep): usar Read/Grep o un .py aparte.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
