// Topes de tamaño que comparten la interfaz (media_limits.js) y los caminos (ble_send.js 14 E4a) sin que estos carguen la interfaz.
// Por qué 56 M: ver media_limits.js (#dueño 01-11, «internet rápido hasta 40 MB» = ~56 MB en base64 por los relés).
export var NET_MAX_B64_BYTES = 56000000;
