/**
 * Sello de quien manda en lo que viaja por otro teléfono con el remitente oculto («sx:», ble_keys.sealedFrom): va en el primer trozo (`so`), hecho
 * con la clave de la pareja. El teléfono de en medio no aprende nada de él; la parte nativa del destino, con la app cerrada, prueba las claves de
 * sus contactos y sabe quién es: suena con su nombre y respeta el bloqueo. Gemelo exacto: SobreOculto.kt.
 * Cada teléfono dice que lo pone en su llave del código rotativo (ble_privacy.js); mientras quede algún contacto sin decirlo, el nativo deja
 * sonar también lo que llega sin sello (con freno).
 */
import { _normId, _getBLEContacts } from './ble_helpers.js';
import { e2eAckTag } from '../vault/e2e_crypto.js';
import { isBlocked } from './bloqueo.js';
import { _sha256Hex } from '../net/blob_mailbox.js';

var MARCAS = ['q', 'cl', 'cv'];
export function soCampos(o, from, to) {
  return ['msgo', o.t, o.m, _normId(from), _normId(to)].concat(MARCAS.map(function(k) { return o[k] === 1 ? 1 : 0; })).join('|');
}
// o = { t, m, q, cl, cv } del primer trozo; key = la clave aceptada del destino
export function soSello(o, from, to, key) { return key ? e2eAckTag(key, soCampos(o, from, to)) : Promise.resolve(''); }
// F-251: el sello `sh` de TODO lo que va por un puente (tipo 'sx', o t de un envío en trozos): con la app del otro cerrada, su nativo sabe de quién es y
// que es eso lo que mandó, lo guarda y le dice al puente que ya está. Antes nadie se lo decía y el puente lo repetía 24 h. Gemelo: SobreOculto.camposPaso
export function spSello(tipo, id, from, to, q, texto, key) {
  if (!key || typeof texto !== 'string' || texto.length > 6000000) return Promise.resolve(''); // TrozosBt.MAX_UNO
  return _sha256Hex(new TextEncoder().encode(texto)).then(function(h) { return e2eAckTag(key, ['msgp', tipo, id, _normId(from), _normId(to), q === 1 ? 1 : 0, texto.length, h].join('|')); });
}
// Lo que un teléfono de en medio vuelve a poner tal cual: los sellos y las marcas que atan
export function soLee(msg) {
  if (!msg || !msg.dt || typeof msg.so !== 'string' || !/^[A-Za-z0-9+/=]{16}$/.test(msg.so)) return undefined;
  var r = { so: msg.so }; if (typeof msg.sh === 'string' && /^[A-Za-z0-9+/=]{16}$/.test(msg.sh)) r.sh = msg.sh; MARCAS.forEach(function(k) { if (msg[k] === 1) r[k] = 1; });
  return r;
}

// Apunta en la ficha si su versión lo pone (v = 1) o ya no
export function soApunta(c, key, v) {
  if (!c || !key || (v === 1 ? c.so === key : !c.so)) return false;
  if (v === 1) c.so = key; else delete c.so;
  return true;
}

// SEG-S: ¿su versión entiende el reto que no dice quién pregunta (OutboxChallenge en el nativo)? Igual: atado a su clave, y se quita si deja de decirlo
export function rtApunta(c, key, v) {
  if (!c || !key || (v === 1 ? c.rt === key : !c.rt)) return false;
  if (v === 1) c.rt = key; else delete c.rt;
  return true;
}
export function rtDe(c) { return !!(c && c.publicKey && c.rt === c.publicKey); }

// ¿Queda algún contacto no bloqueado que aún no lo haya dicho? A la parte nativa, al arrancar y cuando cambia
var _dado = null;
export function pushSinSello() {
  var p = (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
  if (!p || typeof p.setMutedChats !== 'function') return;
  var v = _getBLEContacts().some(function(c) { return c && c.publicKey && c.so !== c.publicKey && !isBlocked(c.nexoId || c.deviceUUID); });
  if (v === _dado) return;
  _dado = v;
  try { Promise.resolve(p.setMutedChats({ sinSello: v })).catch(function() { _dado = null; }); } catch (e) { _dado = null; }
}
export function initSinSello() {
  if (typeof window !== 'undefined' && window.addEventListener) ['nexo:ble:contactsSaved', 'nexo:block'].forEach(function(ev) { window.addEventListener(ev, pushSinSello); });
  pushSinSello();
}
