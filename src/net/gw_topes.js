// Cuánto internet se presta y de qué tamaño (gw_link.js, gw_wd.js). Aparte y sin importar nada: la hoja que se lo explica a la persona
// (gw_hoja.js) lee estos mismos números, y así no arrastra toda la red a donde solo hace falta el texto (la guía de bienvenida).
export var GW_FILE_MAX_B64 = 400 * 1024;
export var GW_WD_FILE_MAX_B64 = Math.ceil(5 * 1024 * 1024 * 4 / 3) + 8; // con Wi-Fi Direct al puente: hasta 5 MB (el buzón de archivos)
export var SRV_BLOB_PER_HOUR = 2 * 1024 * 1024;  // bytes (subida + bajada) por teléfono que pide, por hora: todo lo que sube y lo que
export var SRV_BLOB_PER_DAY = 10 * 1024 * 1024;  // baja de más de SRV_BYTES_MIN (un texto no cuenta; una foto, sí: buzón o en línea)
export var SRV_WIFI_PER_HOUR = 20 * 1024 * 1024, SRV_WIFI_PER_DAY = 100 * 1024 * 1024; // el que presta está en Wi-Fi (no gasta datos)
export var SRV_TOTAL_BLOB_PER_DAY = 4 * SRV_BLOB_PER_DAY, SRV_TOTAL_WIFI_PER_DAY = 4 * SRV_WIFI_PER_DAY;
