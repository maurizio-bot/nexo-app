// F-176 (dueño 25-12): una solicitud de contacto dura 3 días, igual para quien la manda y para quien la recibe. Va en la etiqueta del DÍA (UTC) en
// que salió, así que se cuenta por días: hoy y los 3 anteriores. Lo usan el buzón (net_req.js), la bandeja (ble_links.js) y la lista (enviadas.js).
export var SOLICITUD_DIAS = 3;
var DIA = 86400000;
/** ¿Ya no la recoge nadie? at = cuándo se mandó. */
export function solicitudCaducada(at, ahora) { return !!at && Math.floor(at / DIA) < Math.floor(ahora / DIA) - SOLICITUD_DIAS; }
