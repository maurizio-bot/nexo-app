/**
 * wifi_aviso.js — F-140: a quién se le dice que un archivo no pudo ir por el camino rápido. '' = la tarjeta de su chat; 'grupo' = el aviso
 * corto (el chat de un grupo no tiene un solo «otro»); 'no' = nadie: respaldos de Fénix, estados y sondeos, que el usuario no mandó.
 */
export function modoAviso(id, meta) { var y = meta && meta.type; return y === 'fenix' || y === 'stmedia' ? 'no' : /^gm/.test(String(id || '')) ? 'grupo' : ''; }
