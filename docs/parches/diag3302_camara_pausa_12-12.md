# Diag automático 3302 · 11-12 17:58 · cambio_camino c95d «ble→ninguno→ble ×3 · 45 s» — causa raíz (sesión de diagnóstico, sin tocar código)

**Qué pasó:** el dueño probó «atrás» en la cámara del teléfono 4 veces en 45 s (17:57:48–17:58:31). Cada «salió sin tomar foto»
abre la cámara de Nexbeat en vídeo (`camera.js` `_handleCamera` 'cancelada' → `_openNexoCamera('video')`), que llama
`pauseBLEForCamera` (`ble_camera_pause.js`): corta **a propósito** el enlace con c95d (el contacto del mismo chat); al cerrarla,
`resumeBLEAfterCamera` lo rehace en 0,4 s. 3 pausas = 6 cambios ble↔ninguno → el síntoma. No es un fallo del Bluetooth.

## Arreglos (en orden)
1. **a3 parte 1 (ya en la cola)** — 'cancelada' → no abrir nada. Quita la pausa en este caso: es la raíz de este diagnóstico.
   Añadir a su prueba roja: tras «atrás» no se llama `pauseBLEForCamera`.
2. **Filtro del síntoma** (`calidad_live.js`, junto al de «se rehízo al ponerse al día tras volver a la app»): si la secuencia
   empieza y acaba en el mismo camino y la ventana cae dentro de [pausa de cámara − 2 s, reanudar + 15 s], apuntar
   `[CAMINO] … : ida y vuelta por la pausa de cámara (no es un cambio de camino)` y no mandar. Necesita que `pauseBLEForCamera`
   / `resumeBLEAfterCamera` guarden `_camPauseAt` / `_camResumeAt`. Prueba roja: pausa+reanudar dentro de la ventana → hoy manda.
3. **Vecino** (`ble_native_events.js` `_onNativeDisconnected`): la desconexión del enlace 8183 llegó 0,7 s DESPUÉS del reanudar
   (17:57:54.45) y se contó como caída real (CAMB caida, CALIDAD b→m) porque solo se reconoce con `_cameraBlePaused` aún en true.
   Robusto: reconocer también la MAC que la pausa soltó (`_cameraBlePausedDevices` guardadas aparte) durante ~3 s tras reanudar.

## Pregunta abierta (no tocar sin medir)
Por qué la cámara de Nexbeat necesita cortar los enlaces conectados (no hay porqué escrito en `docs/`). Si fue por choque de radio o
memoria en algún teléfono, bastaría parar escaneo y anuncio y dejar el enlace del chat: medirlo antes en el S24/Vivo.

Vecinos ya conocidos: «Sin clave» dbfe cada 5 s = P6/P6b (cola d). Apuntado en el privado (`diagnosticos.json`, a47533e).

---
# Diag automático 3311 · 12-12 21:27 · cambio_camino c95d «ninguno→net» — causa raíz + parche listo

21:26:00 su «net→ninguno» NO contó («ya no se le oía antes de volver a la app»). 21:26:58 contestó al saludo al escribirle (0,8 s).
El tick (5 s) lo vio a las 21:27:00.250, **60,000 s justos** tras la caída filtrada: `now - v.vuelta < 60000` falló por el borde
(12 ticks × 5 s) → diagnóstico de una vuelta que no es cambio. Arreglo robusto (hecho, no tiempo): si su caída no contó, su vuelta
tampoco, tarde lo que tarde (igual que el filtro «me voy», que ya no tiene tope). Parche: `docs/parches/diag3311_vuelta_tardia_12-12.patch`
(calidad_live.js 1 condición + tests/sim/calidad.js Q13d: roja antes —60 s justos y 17 min—, verde después; Q1–Q13c siguen verdes;
caminotarde verde). Vecinos ya conocidos: «Sin clave» dbfe (P6/P6b), 463n4saw/238e8tpb en 95 % (P3 diag3264), Wi-Fi Direct 9/9.
