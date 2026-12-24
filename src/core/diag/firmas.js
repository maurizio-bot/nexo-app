// Firmas conocidas de los diagnósticos (D1b, plan de diagnóstico 13-12 §3): patrón en el registro → qué es y en qué build se arregló
// (docs/ROBUSTEZ.md / PROGRESO.md). PURO y sin importaciones. PORQUÉ: antes vivían solo en tools/diag_analyze.cjs; la app necesita
// las mismas para no volver a mandar entera una causa conocida y abierta y para marcar REAPARECE (autodiag). Un solo arreglo para
// los dos evita que se desfasen. Campos: {id, re, min (veces en el registro), que, arreglo (build o null)} y opcionales del analizador.
export const FIRMAS = [
  { id: 'busqueda_frenada_net', re: /Re-búsqueda aplazada: transferencia en curso/, min: 8, que: 'búsqueda Bluetooth frenada por un envío por internet', arreglo: 3016 },
  { id: 'reenvio_sin_pausa', re: /Pending OK:/, min: 60, que: 'reenvío de pendientes sin pausa (muchos «Pending OK» en 30 min)', arreglo: 3016 },
  { id: 'no_confirma_reenvio', re: /no confirma lo reenviado/, min: 3, que: 'el contacto no confirma lo reenviado (espera creciente activa; mirar su diagnóstico emparejado)', arreglo: null },
  // 3076 (avisos de la tarea de cada hora del 14-11, «reaparece» en la APK 3047): desde 3017 abrir un chat SIN otro camino vivo
  // prueba la dirección Bluetooth guardada a propósito (el realme sin internet: conectó, MTU 23). La línea es la misma, así que
  // tras el arreglo solo informa (no avisa).
  { id: 'openchat_mac_vieja', re: /openChat: forcing connectToDevice/, min: 3, que: 'abrir un chat forzaba la dirección Bluetooth vieja', arreglo: 3017,
    trasArreglo: 'desde 3017 abrir un chat sin otro camino vivo prueba la dirección guardada a propósito (no es fallo)' },
  { id: 'enlace_repetido_bucle', re: /Dedup: cierro enlace repetido/, min: 3, que: 'enlace Bluetooth repetido que se abre y se cierra (3019: por el escaneo; 3027: cada lado cerraba uno distinto)', arreglo: 3027 },
  // 3076: si se ve la pausa («pauso Bluetooth»), la protección funciona: es el otro teléfono el que no muestra el servicio
  // (Motorola con el servidor Bluetooth muerto, arreglado en el nativo de la APK 3048), no el bucle de antes
  { id: 'no_service_bucle', re: /desconectado: no_service/, min: 8, que: 'reconexión Bluetooth sin servicio NEXO en bucle (3025: la pausa no saltaba, el corte-eco la reiniciaba; 3033: el escaneo y Jump se la saltaban; volvió por la dirección vieja con el contacto ya enlazado: F-81, 3704)', arreglo: 3704,
    frenoVisto: /sin servicio GATT \d+ veces: pauso Bluetooth/, conFreno: 'la pausa funciona: el otro teléfono no muestra el servicio NEXO (su Bluetooth; Motorola: arreglado en el nativo de la APK 3048)' },
  { id: 'repeticion_no_descifra', re: /No se pudo descifrar (el archivo|el mensaje) .*protocolo 2/, min: 3, que: 'algo ya recibido que vuelve a llegar mucho después no se reconocía como repetido (no se confirmaba y el otro lo reenviaba)', arreglo: 3029 },
  { id: 'fenix_duplicado', re: /sendFile EN COLA .*fileId=fxs_/, min: 2, que: 'respaldo Fénix repetido al mismo contacto (el reintento guardado se sumaba al de Fénix)', arreglo: 3026 },
  { id: 'contacto_reinstalado', re: /se llama igual que .* reinstalado|contacto_duplicado/, min: 1, que: 'contacto duplicado por reinstalación', arreglo: 3018 },
  { id: 'sin_internet', re: /sin internet anunciado/, min: 1, que: 'contacto sin «tiene internet» guardado: no se lee su buzón (normal si su app es muy vieja; desde la 3020 se guarda al agregarlo)', arreglo: null, soloEstado: true, info: true },
  // 3120: cierres de la app que Android guardó con motivo de problema (fallo, congelada, sin memoria) — sección «Cierres de la app»
  { id: 'cierre_con_problema', re: /^ {2}⚠ \d\d-\d\d \d\d:\d\d /m, min: 1, que: 'la app se cerró por un fallo, congelada o sin memoria (ver «Cierres de la app» y «Fallos guardados al caer»)', arreglo: null },
  // 3126: un desatasco del cifrado que se repite con el mismo contacto (no se arregla solo)
  { id: 'desatasco_bucle', re: /\[E2E\] Desatasco con nx[0-9a-z]{8} repetido \d+ veces/, min: 1, que: 'desatasco del cifrado repetido con el mismo contacto: no se arregla solo (mirar los dos diagnósticos)', arreglo: null },
  { id: 'blob_rechazado', re: /\[BLOB\] Puntero .* rechazado/, min: 1, que: 'archivo del buzón rechazado (versión/algoritmo)', arreglo: null },
  { id: 'gatt_133', re: /status[= ]133|GATT_ERROR|BT_ERR/, min: 5, que: 'errores GATT 133 repetidos (radio Bluetooth del teléfono)', arreglo: null },
  { id: 'reles_caidos', re: /\[NET\] Sin relés: internet no disponible/, min: 3, que: 'relés de internet que se caen varias veces', arreglo: null },
  { id: 'error_codigo', re: /\[ERROR\]|\[PROMESA\]/, min: 1, que: 'error de código', arreglo: null },
];
