// Archivos grandes por relés (diag. 3323, Nubia → Jenny: 2 archivos de 25,5 MB a 2230 trozos por los relés, «todos en pausa», 0 % y
// «sin_avance»). PURO (sin red, sin reloj propio): ¿desde qué tamaño un archivo NO va a trozos por los relés Nostr y espera Tor directo
// o el Wi-Fi local? Diseño APROBADO 13-12 10:43 (docs/APROBACIONES.md, nota 10:38):
//  (1) lo grande no va a trozos por los relés: Signal y WhatsApp suben el archivo UNA vez a su almacén; los relés Nostr son para sobres
//      chicos y tienen topes (NIP-11 `limitation`, y el ritmo con que nos dicen «rate-limited»). Espera Tor directo o un camino rápido.
//  (2) el umbral no es fijo: sale de lo que anuncia cada relé (NIP-11: si no admite un trozo o no deja escribir, no cuenta), del tope
//      por minuto aprendido de cada uno (politica_reles, lo pesado usa la mitad) y del ritmo medido de internet; con el ~12 MB de antes
//      (NET_TOR_PREFER_BYTES) como TECHO y lo mediano (≤ ~5 MB, lo del buzón de archivos) como PISO: lo mediano nunca cambia.
// PORQUÉ el plazo (VENTANA_S, 10 min): es la pausa máxima de un relé que limita (LIMITES.RATE_COOL_MAX_MS); un archivo que por los relés
// tarda más que eso se come pausas seguro (lo que pasó en la 3323) y además gasta el cupo de los mensajes.
import { limitePrio } from './politica_reles.js';
import { MAILBOX_MAX_BYTES } from '../../net/blob_tope.js';   // sin dependencias: lo carga ble_ack_shared.js (y las pruebas de src/)

export const GRANDE = Object.freeze({
  TECHO: 17500000,        // letras base64: los ~12 MB de antes como techo (12 MiB sellado = 17,13 M medido en bignet; dueño 28-10 y bignet: 12 MB sí van por los relés)
  // ~5 MB: lo mediano sigue por los relés como siempre. Sale del tope del buzón de archivos (MAILBOX_MAX_BYTES en letras base64, 6 990 508),
  // no de un número aparte: con 6,7 M un 4,8–5 MiB a un contacto ausente con los relés en pausa dejaba de ir al buzón (coordinador 13-12 13:45)
  PISO: Math.ceil(MAILBOX_MAX_BYTES / 3) * 4,
  VENTANA_S: 600,         // lo más que un archivo debería tardar por los relés (pausa máx. de un relé que limita)
  TROZO: 16000,           // NET_FILE_CHUNK: letras por trozo
  ENVOLTURA: 4,           // un trozo cifrado y envuelto ocupa hasta ~4× (~64 KB por evento, ble_ack_shared NET_FILE_CHUNK)
  NIP11_VIGENCIA_MS: 24 * 3600000,
});

// NIP-11 (documento de información del relé) → lo que importa aquí, o null si no dice nada útil
export function limitesNip11(doc) {
  if (!doc || typeof doc !== 'object') return null;
  var l = doc.limitation && typeof doc.limitation === 'object' ? doc.limitation : {};
  var num = function(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0; };
  return {
    maxMsg: num(l.max_message_length),
    maxContent: num(l.max_content_length),
    noEscribe: l.auth_required === true || l.payment_required === true || l.restricted_writes === true,
  };
}

// ¿Este relé puede llevar trozos de archivo, según lo que anuncia? (sin anuncio: se supone que sí)
export function releLlevaTrozos(lim, trozo) {
  if (!lim) return true;
  if (lim.noEscribe) return false;
  var t = trozo || GRANDE.TROZO;
  if (lim.maxMsg && lim.maxMsg < t * GRANDE.ENVOLTURA) return false;
  if (lim.maxContent && lim.maxContent < t * GRANDE.ENVOLTURA) return false;
  return true;
}

// o = { reles: [{ cap (sobres/min, 0 = sin tope), lim (limitesNip11 o null) }], kBs (internet de salida medido en KB/s, usage_stats NEXO_recentSpeed, o null),
//       techo, piso, ventanaS, trozo } → letras base64 desde las que el archivo NO va a trozos por los relés
export function umbralGrande(o) {
  o = o || {};
  var techo = o.techo > 0 ? o.techo : GRANDE.TECHO, piso = Math.min(o.piso > 0 ? o.piso : GRANDE.PISO, techo);
  var trozo = o.trozo || GRANDE.TROZO, ventana = o.ventanaS || GRANDE.VENTANA_S;
  var ritmo = Infinity; // letras/s
  if (Array.isArray(o.reles) && o.reles.length) {
    // cada trozo va a varios relés a la vez: el archivo avanza al paso del MEJOR relé que lo lleva
    var mejor = 0;
    o.reles.forEach(function(r) {
      if (!r || !releLlevaTrozos(r.lim, trozo)) return;
      var lim = limitePrio(r.cap || 0, 'pesado');
      mejor = Math.max(mejor, lim ? lim * trozo / 60 : Infinity);
    });
    ritmo = mejor;
  }
  if (typeof o.kBs === 'number' && o.kBs > 0) ritmo = Math.min(ritmo, o.kBs * 1024 * 4 / 3); // KB/s → letras base64/s
  if (ritmo === Infinity) return techo;
  return Math.max(piso, Math.min(techo, Math.floor(ritmo * ventana)));
}
