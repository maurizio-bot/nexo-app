/**
 * F-104 — CONTACTOS EN COMÚN, sin servicio y sin mensajes nuevos. Cada contacto ya da a los suyos su llave de presencia, que cambia al borrar
 * o bloquear a alguien (net_pres.js). De ella sale otra, solo para esto; con esa, quien pide pone una marca de 4 bytes por contacto, atada a
 * esta pareja y a esta solicitud, y relleno al azar hasta 256: siempre 1 KB. Quien recibe cuenta las que también le salen a él con las suyas.
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

var MARCAS = 256, BYTES = 4;
/** Cuánto se cuenta a un contacto del que no se comprueba su llave: pudo cambiarla sin que lo sepamos. */
export var COMUN_MS = 3 * 86400000;
function _u(s) { return new TextEncoder().encode(s); }
function _unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
var _derivadas = new Map(); // llave de presencia → la de esto (cambian poco)
function _llave(b64) {
  if (!_derivadas.has(b64)) { if (_derivadas.size > 1000) _derivadas.clear(); _derivadas.set(b64, hmac(sha256, _unb64(b64), _u('nexo-comun-1'))); }
  return _derivadas.get(b64);
}
function _marca(b64, de, para, ts) { return hmac(sha256, _llave(b64), _u(String(de).toLowerCase() + '|' + String(para).toLowerCase() + '|' + Number(ts))).subarray(0, BYTES); }

/** Las marcas de una solicitud (base64, siempre del mismo tamaño), cada una en un sitio al azar. */
export function marcas(llaves, de, para, ts) {
  var u = crypto.getRandomValues(new Uint8Array(MARCAS * BYTES)), az = crypto.getRandomValues(new Uint32Array(MARCAS)), sitios = [], s = '';
  for (var i = 0; i < MARCAS; i++) sitios.push(i);
  sitios.sort(function(a, b) { return az[a] - az[b]; });
  llaves.slice(0, MARCAS).forEach(function(k, j) { u.set(_marca(k, de, para, ts), sitios[j] * BYTES); });
  for (i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
}
export function marcasOk(d) { return typeof d === 'string' && d.length === Math.ceil(MARCAS * BYTES / 3) * 4 && /^[A-Za-z0-9+/]+={0,2}$/.test(d); }

var _cuentas = new Map(); // la lista se repinta mucho: con las mismas marcas y las mismas llaves no se vuelve a calcular
/** Cuántas de mis llaves salen en sus marcas. */
export function cuentaComunes(d, llaves, de, para, ts) {
  if (!marcasOk(d)) return 0;
  var id = [d, de, para, ts].concat(llaves).join('|'); if (_cuentas.has(id)) return _cuentas.get(id);
  var u = _unb64(d), suyas = new Set(), v = new DataView(u.buffer);
  for (var i = 0; i < u.length; i += BYTES) suyas.add(v.getUint32(i));
  var n = llaves.filter(function(k) { var m = _marca(k, de, para, ts); return suyas.has(new DataView(m.buffer, m.byteOffset, BYTES).getUint32(0)); }).length;
  if (_cuentas.size > 20) _cuentas.clear(); _cuentas.set(id, n); return n;
}
