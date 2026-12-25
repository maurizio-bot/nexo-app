// Tope del buzón de archivos, SIN dependencias (tren 3, CI 3349): lo lee también src/core/ruta/grandes_reles.js, que es puro; si lo
// importara de blob_mailbox.js arrastraría @noble a todo lo que carga ble_ack_shared.js (ble_sync.js en syncocupado/syncsuelo/
// synctope, que importan src/ de la raíz sin node_modules) y esas pruebas no arrancan.
export var MAILBOX_MAX_BYTES = 5 * 1024 * 1024;   // lo que se stagea en relés en Fase B (~125 trozos)

// ¿Este contenido de mensaje es un PUNTERO a un archivo del buzón? Devuelve el adjunto {type:'attachment', payload:'ptr', ptr, ...} o null
export function blobPointerIn(content, ctrl) {
  try {
    var a = (ctrl && ctrl.payload && ctrl.payload.attachment) ? ctrl.payload.attachment : null;
    if (!a && typeof content === 'string' && content.indexOf('"ptr"') >= 0 && content.charAt(0) === '{') a = JSON.parse(content);
    if (a && a.type === 'attachment' && a.payload === 'ptr' && a.ptr && typeof a.ptr === 'object') return a;
  } catch (e) {}
  return null;
}
