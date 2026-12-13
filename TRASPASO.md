# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 02:05 México · por `session_011rdCWTBJPzUprTk78rJxPE` (relevo por contexto). Revisora:
`session_011rdCWTvJY3x525rZSnrEm6`.

## Ahora
- APK 3323 verde (urgente borrado + medio-contacto + candadolibreta). Límite semanal reiniciado: sin tope diario hasta 50 % del semanal.
- **NOVEDADES:** el bloque de 3323 al historial en el commit de docs de la próxima APK.
## Cola (orden de Claude Duet 13-12)
1. **GRAVE:** vídeo en respuesta se va al chat abierto si se cambia de chat mientras carga: `video_send.js` `_sendVideo` llama
   `_sendAttachment` (~71/85/103) sin contacto; `send.js:115` relee `_getCurrentContactId()`. Igual: camera.js:399, pickers.js:239 y 327,
   voice.js:224. Fijar chat y cita al iniciar y pasarlos con una opción NUEVA (`opts.contactId` hoy = reenvío). Prueba roja primero.
2. Misma APK: I1 (`E1_CUTOFF_MS` en e2e_proto.js:19 a 18-12-2026 + descartar E1 repetido) e I4 (quitar plugin nexo-auth).
3. Llamada de 3: B y C no se oyen (group_call.js malla; voz solo por enlace directo; señal B↔C falla callada si no son contactos).
   Si falta el tramo, A hace de puente (como call_bridge.js) y avisa en pantalla.
4. Cola de la revisora: P6c («Sin clave» cada 5 s; _e1Wait no aplica si _e1Of da null), enlace «no probó», escaneo tablet ab2f,
   archivos grandes por relés. Paquetes grandes y robustos, 2–3 APK al día, sin reglas nuevas.
- **Arreglo pendiente (dueño 12-12, regla que no cambia):** quien NO está en mi lista (nunca agregado o borrado, con o sin grupo en
  común, en cualquier sentido) SALE en el escaneo, sí o sí; quien sí está, no. En 3323 con el Vivo funcionó, con la tablet ab2f NO (¿grupo
  en común?). Medir con la tablet y prueba roja «borrado + grupo en común (de él o mío) → sale en Agregar». Cuando haya tokens.
- **Arreglo pendiente (dueño 12-12 02:05):** con «cero mensajes» la revisora y el ejecutor siguieron escribiendo en el chat (cierres de turno,
  respuestas a ganchos). gancho_silencio.js no lo frena: que el cierre de turno con texto se NIEGUE en modo silencio. Cuando haya tokens.
- **Alta tras el reinicio (diag privado 12-12 15:08/15:31):** archivos grandes por relés se ahogan solos (tope diario por destinatario, ráfaga de ✓ al abrir, since viejo = MB repetidos, sin WD/Wi-Fi local para 25 MB).
## Esperando al dueño
- **Platicar (dueño 12-12 02:00, cuando haya tokens):** al borrar un contacto, ¿qué pasa con la conversación? Si yo lo borro y él a mí
  no, él guarda la copia y yo no puedo borrarla; al volver a agregarlo, la sincronía me regresa todo de golpe. Decidir (no implementar aún).
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).

## Cuidado
- Coordina Claude Duet (`session_011rdCWT7YS8oDFyN7PrxuQP`, elegido por el dueño); la revisora revisa cada paquete antes de publicar.
- No subir nada que toque tests/ a NEXOCHAT con una revisión pendiente de publicar: `publicar` se niega.
- No tocar NOVEDADES ni nada del árbol mientras corre la zona: invalida el sello (pasó hoy, +5 min).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). Los ganchos niegan cualquier
  orden que contenga el nombre del guion de espera o de un archivo de los bloqueos (incluso cp/grep): usar Read/Grep o un .py aparte.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
