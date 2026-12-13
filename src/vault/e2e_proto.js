/**
 * e2e_proto.js v1.0 — Una sola interfaz para los dos protocolos de cifrado.
 * - Protocolo 2 (e2e_ratchet.js, el de Signal) con quien lo anuncie: paquete de claves 'b2' en el kx o en la
 *   tarjeta de contacto, o un mensaje E2 válido suyo. El contacto queda marcado (proto 2, proto2At).
 * - Protocolo 1 (e2e_crypto.js) con builds anteriores.
 * - Sin vuelta atrás: a un contacto con protocolo 2 no se le cifra con el 1, y lo que llegue de él con el 1
 *   solo se acepta durante E1_GRACE_MS desde el cambio (lo que ya estaba en camino: transferencias guardadas
 *   duran 24 h). Después, un E1 suyo sería la repetición de un mensaje viejo (el 1 no las detecta).
 * Datos del sobre atados al cifrado (solo protocolo 2): "emisor|destino|id" (NEXO ID en minúsculas).
 */
import { e2eIsEncrypted, e2eEncryptText, e2eEncryptB64, e2eDecryptText, e2eDecryptToB64 } from './e2e_crypto.js';
import { ratchetIsE2, ratchetEncryptText, ratchetEncryptB64, ratchetDecryptText, ratchetDecryptToB64 } from './e2e_ratchet.js';

export var E1_GRACE_MS = 26 * 3600000;
// SEG-4 (07-12, sesión de seguridad): RETIRO DEL PROTOCOLO 1 (sin anti-repetición, sin datos del sobre atados, ✓✓ sin firma). Desde esta
// fecha (18-12-2026, hora de México; I1 del plan, antes 15-01-2027) no se acepta el 1 ni para mensajes ni para confirmaciones, ni se cifra con él: lo que se escriba a
// un contacto que siga en el 1 queda ⏳ (no se pierde) y sale en cuanto actualice (protocolo 2). Antes de la fecha, cada vez que un
// contacto en el 1 aparece se le pide su paquete del 2 (kx con rq: ble_keys._p2Upgrade) y su chat avisa «actualiza Nexbeat».
// Pruebas: window.NEXO_E1_CUTOFF (ms) adelanta la fecha.
export var E1_CUTOFF_MS = Date.UTC(2026, 11, 18, 6, 0, 0); // 18 de diciembre de 2026, 00:00 hora de México
export function e1CutoffMs() { var w = (typeof window !== 'undefined') ? Number(window.NEXO_E1_CUTOFF) : 0; return w > 0 ? w : E1_CUTOFF_MS; }
export function e1Retired(now) { return (now || Date.now()) >= e1CutoffMs(); }
// Prueba destructiva 3248 (decisión A del dueño, 08-12): se deja de CIFRAR con el 1 ya (no el día del corte): un paquete E1 se podía repetir y
// devolver al que lo mandó como si fuera del otro (la llave del par es la misma en los dos sentidos y el sobre no ata quién lo manda).
// Recibir del 1 sigue hasta e1CutoffMs (lo que ya iba en camino). Pruebas: window.NEXO_E1_SEND_CUTOFF (ms).
export var E1_SEND_CUTOFF_MS = Date.UTC(2026, 11, 8, 6, 0, 0); // 8 de diciembre de 2026, 00:00 hora de México
export function e1SendCutoffMs() { var w = (typeof window !== 'undefined') ? Number(window.NEXO_E1_SEND_CUTOFF) : 0; return Math.min(w > 0 ? w : E1_SEND_CUTOFF_MS, e1CutoffMs()); }
export function e1SendRetired(now) { return (now || Date.now()) >= e1SendCutoffMs(); }

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }

// I1 (plan de seguridad S1): el 1 no detecta repeticiones: el mismo paquete cifrado podía volver a entrar con OTRO id de mensaje y
// salir como mensaje nuevo. Cada paquete E1 abierto deja su huella (SHA-256, 16 bytes) unos días; uno igual que vuelve es 'DUP'
// (el mismo trato que una repetición del 2: se confirma si ya está guardado y no se muestra otra vez). Las huellas se borran por
// antigüedad (E1_SEEN_MS) y con tope; pasado el corte ya no entra nada del 1.
export var E1_SEEN_MS = 8 * 86400000;
var E1_SEEN_KEY = 'nexo_e1_seen', E1_SEEN_MAX = 4000, _e1Seen = null;
function _e1SeenLoad() {
  if (_e1Seen) return _e1Seen;
  _e1Seen = {};
  try { var o = JSON.parse(localStorage.getItem(E1_SEEN_KEY) || '{}'); if (o && typeof o === 'object') _e1Seen = o; } catch (e) {}
  return _e1Seen;
}
function _e1SeenSave() {
  var now = Date.now(), ks = Object.keys(_e1Seen);
  ks.forEach(function(k) { if (!(now - _e1Seen[k] < E1_SEEN_MS)) delete _e1Seen[k]; });
  ks = Object.keys(_e1Seen);
  if (ks.length > E1_SEEN_MAX) ks.sort(function(a, b) { return _e1Seen[a] - _e1Seen[b]; }).slice(0, ks.length - E1_SEEN_MAX).forEach(function(k) { delete _e1Seen[k]; });
  try { localStorage.setItem(E1_SEEN_KEY, JSON.stringify(_e1Seen)); } catch (e) {}
}
async function _e1Print(packed) {
  var h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(packed))));
  var o = ''; for (var i = 0; i < 16; i++) o += (h[i] < 16 ? '0' : '') + h[i].toString(16);
  return o;
}
async function _e1Open(packed, open) {
  var fp = await _e1Print(packed), seen = _e1SeenLoad();
  if (seen[fp] && Date.now() - seen[fp] < E1_SEEN_MS) { var e = new Error('Paquete del protocolo 1 repetido'); e.code = 'DUP'; throw e; }
  var r = await open(packed);
  seen[fp] = Date.now(); _e1SeenSave();
  return r;
}

export function e2eAnyEncrypted(s) { return e2eIsEncrypted(s) || ratchetIsE2(s); }
export function e2eOuterAd(from, to, id) { return _nid(from) + '|' + _nid(to) + '|' + String(id || ''); }

// ¿Se acepta un mensaje de protocolo 1 de este contacto?
export function e2eAllowsE1(contact) {
  if (e1Retired()) return false; // SEG-4
  return !(contact && contact.proto === 2 && Date.now() - (contact.proto2At || 0) > E1_GRACE_MS);
}

// t: { nx, key, proto } (destino, su clave aceptada y el protocolo a usar)
export function e2eSealText(t, text, ad) { return t.proto === 2 ? ratchetEncryptText(t.nx, t.key, text, ad) : e2eEncryptText(t.key, text); }
export function e2eSealB64(t, b64, ad) { return t.proto === 2 ? ratchetEncryptB64(t.nx, t.key, b64, ad) : e2eEncryptB64(t.key, b64); }

// Devuelven { text | b64, senderKey, proto, dup }. Errores del protocolo 2 con code 'DUP' o 'BAD'; del 1, 'DUP' si se repite (I1).
export async function e2eOpenText(fromNx, packed, ad) {
  var r = ratchetIsE2(packed) ? await ratchetDecryptText(fromNx, packed, ad) : await _e1Open(packed, e2eDecryptText);
  r.proto = ratchetIsE2(packed) ? 2 : 1;
  return r;
}
export async function e2eOpenToB64(fromNx, packed, ad) {
  var r = ratchetIsE2(packed) ? await ratchetDecryptToB64(fromNx, packed, ad) : await _e1Open(packed, e2eDecryptToB64);
  r.proto = ratchetIsE2(packed) ? 2 : 1;
  return r;
}
