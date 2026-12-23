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
import { ctlB64Strict, ctlIs, ctlOpen, ctlSeal, ctlE1Mark, ctlE1Done } from './e2e_ctl.js';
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
// S2 (P-17, prueba 3341): la huella era de la CADENA (un espacio dentro del base64, que atob perdona, daba otra huella) y se marcaba
// DESPUÉS de abrir (dos copias juntas pasaban las dos). Ahora: base64 estricto y canónico (RFC 4648 §3.3; si no, 'BAD'), huella de los
// BYTES de iv y datos (la pública de parts[1] no cuenta: cambiarla no hace otro paquete), y marcada en el mismo paso síncrono en que se
// mira (las que están abriéndose cuentan); si no abre, se libera.
var _e1Pend = new Set();
async function _e1Print(packed) {
  var parts = String(packed).split(':');
  var iv = parts.length === 4 ? ctlB64Strict(parts[2]) : null, ct = parts.length === 4 ? ctlB64Strict(parts[3]) : null;
  if (!iv || !ct || !ctlB64Strict(parts[1])) { var e = new Error('Paquete del protocolo 1 mal formado'); e.code = 'BAD'; throw e; }
  var all = new Uint8Array(iv.length + ct.length); all.set(iv, 0); all.set(ct, iv.length);
  var h = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  var o = ''; for (var i = 0; i < 16; i++) o += (h[i] < 16 ? '0' : '') + h[i].toString(16);
  return o;
}
async function _e1Open(packed, open) {
  // #11: tras el corte del protocolo 1 no se abre ni se quema la huella (antes quedaba gastada y el paquete no se mostraba)
  if (e1Retired()) { var er = new Error('Protocolo 1 retirado'); er.code = 'RETIRED'; throw er; }
  var fp = await _e1Print(packed), seen = _e1SeenLoad();
  if ((seen[fp] && Date.now() - seen[fp] < E1_SEEN_MS) || _e1Pend.has(fp)) { var e = new Error('Paquete del protocolo 1 repetido'); e.code = 'DUP'; throw e; }
  _e1Pend.add(fp);
  try {
    var r = await open(packed);
    seen[fp] = Date.now(); _e1SeenSave();
    return r;
  } finally { _e1Pend.delete(fp); }
}

export function e2eAnyEncrypted(s) { return e2eIsEncrypted(s) || ratchetIsE2(s); }
export function e2eOuterAd(from, to, id) { return _nid(from) + '|' + _nid(to) + '|' + String(id || ''); }

// ¿Se acepta un mensaje de protocolo 1 de este contacto?
// S2 (E-3, prueba 3341): un E1 de quien ya está en el 2 solo puede ser algo viejo devuelto (la llave del 1 es la misma en los dos sentidos:
// un paquete MÍO vuelve «de él»). Desde el corte de envío (08-12) + la gracia no queda nada legítimo en camino: se descarta sin esperar al 18-12.
export function e2eAllowsE1(contact) {
  if (e1Retired()) return false; // SEG-4
  if (!(contact && contact.proto === 2)) return true;
  var now = Date.now();
  if (now > e1SendCutoffMs() + E1_GRACE_MS) return false;
  return !(now - (contact.proto2At || 0) > E1_GRACE_MS);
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

// S2 (seguridad 3341, E-2): los paquetes de CONTROL (credenciales 'wa'/'ya', trozos de Fénix 'rec', llave rid 'k2') salen SIEMPRE en C1
// (e2e_ctl.js) y se abren aquí. El E1 de control solo mientras dure, de un par que aún no anunció 'c1' en un kx firmado (opts.c1 falso),
// con SU clave guardada (opts.fromPub), antes del corte de recibir el 1 y con huella; nunca con opts.noE1 (Fénix por internet).
// Resuelve { obj, s (pública del emisor), proto: 'c1' | 1, ts }. Errores con code (BAD, DUP, HORA, TOPE).
export function e2eSealControl(tipo, from, to, toPub, obj, opts) { return ctlSeal(tipo, from, to, toPub, obj, opts); }
export async function e2eOpenControl(tipo, from, to, packed, opts) {
  var o = opts || {};
  if (ctlIs(packed)) { var r = await ctlOpen(tipo, from, to, packed, o); return { obj: r.obj, s: r.s, proto: 'c1', ts: r.ts }; }
  var no = function(m) { var e = new Error(m); e.code = 'BAD'; return e; };
  if (!e2eIsEncrypted(packed)) throw no('control sin sellar');
  if (o.noE1) throw no('control en el protocolo 1: ya no se acepta aquí');
  if (e1Retired()) throw no('control en el protocolo 1 tras el corte');
  if (o.c1) throw no('control en el protocolo 1 de quien ya habla C1');
  if (!o.fromPub) throw no('control en el protocolo 1 sin la clave guardada del otro');
  var fp = await ctlE1Mark(packed), res = null;
  try {
    var d = await e2eDecryptText(packed);
    if (d.senderKey !== o.fromPub) throw no('control en el protocolo 1 de otra clave');
    res = { obj: JSON.parse(d.text), s: d.senderKey, proto: 1, ts: 0 };
  } finally { ctlE1Done(fp, !!res); } // la huella se fija solo si abrió; si no, se libera
  return res;
}
// ¿Este contacto ya habla C1? (bandera fija del kx firmado, ble_keys._kxC1Note)
export function e2ePeerC1(nx) {
  var n = _nid(nx);
  try {
    var cs = (typeof window !== 'undefined' && typeof window.vaultLoadContacts === 'function') ? window.vaultLoadContacts() : [];
    var c = (cs || []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === n; });
    if (!c && typeof window !== 'undefined' && typeof window.NEXO_miembroDe === 'function') c = window.NEXO_miembroDe(n); // F-84: miembro de un grupo que no es contacto
    return !!(c && c.c1 === 1);
  } catch (e) { return false; }
}
