# Diagnóstico de TRANSPORTE (pedido del dueño 01-12 ~16:40)

> **Estado del documento (03-12):** VIGENTE · tipo: plan · prioridad 🟠 · área: `docs/DIAGNOSTICO.md` · índice: `docs/INDICE.md`

PORQUÉ (dueño): antes de la tienda, la conexión, el envío y recibo de mensajes y archivos y el cambio de camino tienen que estar
tan sólidos que revisar los diagnósticos sea aburrido porque no pasa nada. Para eso el diagnóstico tiene que DECIR si algo se
perdió, se repitió, tardó o cambió mal de camino, sin leer 40 KB de registro.

## Qué hay hoy (autodiag.js, diag.js, diag_state.js)
- Disparadores: zombi/congelado, reintentos agotados, pendiente viejo con el contacto alcanzable, entrega lenta, reenvío sin fin,
  enlace que abre y cierra, búsqueda frenada, cierre con fallo, errores de código. Límites: 1 cada 10 min, 30/día, el mismo 2 h.
- Texto: estado, contactos, línea de tiempo de MIS últimos mensajes, velocidad por camino, fallos con causa, relés, Bluetooth,
  cierres, y el registro crudo (recortado a 40 KB «lo más reciente»: se pierde lo de arriba del registro nativo).
- Faltas vistas en el diagnóstico del 01-12 15:47 (3197): disparó por un contacto en build VIEJA (3172, sin la prueba de vida
  nativa): ruido. No hay cuadre de lo RECIBIDO, ni de archivos, ni de cambios de camino. El estado de grupo salió 2 veces
  seguidas (~98 KB cada una, con la foto) a un teléfono con ahorro de batería y nadie lo marcó.

## Propuesta (orden de trabajo, ~6–10 % del límite)
1. **Cuadre por contacto (arriba del todo, 1 línea cada uno):** enviados hoy / con ✓✓ / pendientes (el más viejo) / fallidos;
   recibidos / repetidos recibidos; textos y archivos aparte; por camino (BT, Wi-Fi, WD, internet, puente). Lo que no cuadra, con ⚠.
2. **Huecos encontrados por la sincronía S1** (ble_sync.js): cada vez que la sincronía encuentra un mensaje que le faltaba a uno de
   los dos es una PÉRDIDA comprobada → línea en el diagnóstico y síntoma automático «perdido_recuperado» (con camino y hora).
3. **Archivos:** cada transferencia (tamaño, camino, velocidad media, reanudaciones, cambios de camino, tiempo a ✓✓, si quedó a medias).
4. **Cambio de camino:** rangos de calidad por contacto y camino (bueno/intermedio/malo, de [CALIDAD]), avisos «cq», alternativa
   preparada, cambio hecho y si después llegó (base para medir el E3).
5. **Disparadores enfocados:** pérdida (S1), repetido recibido, entrega lenta con camino bueno, archivo atascado, cambio de camino
   que no entregó, enlace que abre y cierra. **NO disparan:** contacto con build más vieja que la mía (se anota en local),
   causas externas (relé caído/castigo, Bluetooth apagado), y un ajuste del teléfono solo una vez (con su explicación al usuario).
6. **Recorte por relevancia:** lo estructurado primero; del registro crudo, solo las líneas de transporte de los minutos alrededor
   del síntoma (no «lo último» a ciegas).
7. **Categoría sugerida** en la cabecera (versión vieja / externa / ajuste / app) para `diag_stats.js`.
Aparte (arreglo, no diagnóstico): estado de grupo dos veces seguidas y la foto del grupo en cada envío (group_admin._pushState).

## Hecho (01-12 ~17:00, va en la próxima APK; `src/ui/diag_cuadre.js`)
- §1 **CUADRE DE HOY** arriba del diagnóstico (filas «  ⇄ …1234 (Nombre): salieron · ✓✓ · pendientes (el más viejo) · FALLIDOS ·
  llegaron · repetidos descartados · por camino (salida/llegada) · PERDIDOS comprobados · me faltaban»), lo que no cuadra con ⚠ y
  primero. Se guarda en localStorage por día; lo abierto (sin ✓✓) se arrastra 3 días. Ganchos: `diag_state._onStatus` (salida y
  estados), `ble_receive` (llegada y repetido), `nexo:ble:fileProgress` (archivo).
- §2 **Pérdidas comprobadas** (S1, `ble_sync._syncApply`): míos con ✓✓ que el otro ya no tenía → «PERDIDOS» + síntoma
  `perdido_recuperado` (lo dispara el autor, una vez por pérdida). Prueba: `sincro.js` (2b).
- §3 **Archivos de hoy**: id → contacto: hora y camino al empezar, ✓✓ (duración) y camino al terminar («CAMBIÓ de camino»),
  reanudaciones, fallos, «A MEDIAS ⚠» si lleva > 10 min. Prueba: `bigsend.js` (F_*).
- §4 **Calidad de los caminos** (`calidad_live.diagLineas`, filas «  ≈ »): rango de cada camino (el peor del mío y el suyo, con los
  dos si difieren), «⚠ sin camino bueno: alternativa X / NINGUNA», cambios de rango. El «cambio hecho y si llegó» llega con el E3.
- §5 parcial: un síntoma que nombra a un contacto con build MÁS VIEJA que la mía no se manda (`contacto_viejo`; `diagviejo.js` V4).
- §7 parcial: la cabecera del automático dice «cuadre: todo cuadra / ⚠ algo no cuadra».
- **FALTA:** §5 resto (repetido recibido / archivo atascado / cambio que no entregó como síntomas; causas externas y ajuste del
  teléfono una sola vez), §6 (recorte por relevancia del registro crudo), y el arreglo aparte del estado de grupo dos veces.
