# a3 Cámara (dueño 12-12 00:0x) — medición de código antes de tocar (relleno R2, sesión de trabajo)

**Pedido:** «atrás» en la cámara del teléfono → vuelve al CHAT (hoy abre la de Nexbeat en vídeo); el vídeo se graba con los botones de
la cámara del teléfono y vuelve a «Antes de enviar».

## Lo que hay (src/ui/camera.js:536 `_handleCamera`)
- `@capacitor/camera` 5 `getPhoto({source:'CAMERA'})` = intent `ACTION_IMAGE_CAPTURE`: **solo foto**. Cancelar → `'cancelada'` →
  `_openNexoCamera('video')` (3171). Medido en código: esta llamada NO puede devolver vídeo (no hay opción de vídeo en el plugin).
- La mayoría de cámaras abiertas con `ACTION_IMAGE_CAPTURE` esconden el botón de vídeo: el dueño no puede grabar desde ahí.

## Arreglo propuesto (robusto)
1. Parte «atrás» (S, solo JS): `'cancelada'` → no abrir nada (queda el chat). `'error'` sigue cayendo a la cámara de Nexbeat en foto
   (camino de reserva: Nexbeat = todos los caminos). Prueba roja antes: `_handleCamera` con `getPhoto` que rechaza «User cancelled» →
   hoy abre el overlay de vídeo; después, ninguno.
2. Vídeo del teléfono (M, Kotlin + JS): método nativo nuevo en un `Plugin*.kt` (NexoBlePlugin.kt está en 1000 líneas) que lanza
   `Intent.createChooser(ACTION_IMAGE_CAPTURE)` con `EXTRA_INITIAL_INTENTS = [ACTION_VIDEO_CAPTURE]` (o un selector propio Foto/Vídeo
   antes, si el chooser se ve mal: **diseño visible → dueño**), con `EXTRA_OUTPUT` a un FileProvider; devuelve `{tipo, ruta}` y el
   vídeo entra por el mismo camino que el de la galería (`_reviewAndSendPhotos`/pickers.js «Antes de enviar», recorte de
   video_tools.js). Medir en teléfono: Samsung/Vivo devuelven el archivo con `EXTRA_OUTPUT` (algunos devuelven `data.getData()`).
