/**
 * F-104 — LA CLAVE DE LA PAREJA. Quien manda una solicitud firma su vale para una clave que sale de la clave de quien la recibe más un número
 * que sale del secreto del vale: P = B + x·G. La saca cualquiera de los dos; firmar con ella, solo quien tiene la clave privada de B. Así ni
 * quien repartió el vale ni quien lo copie pueden señalar en su lugar, y el servicio ve una clave distinta por pareja: no sabe de quién es.
 */
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';

var P = p256.Point, Fn = P.Fn;
function _b64(u) { return btoa(String.fromCharCode.apply(null, u)); }
function _unb64(b) { return Uint8Array.from(atob(b), function(c) { return c.charCodeAt(0); }); }
function _url(u) { return _b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function _num(u) { return Fn.create(BigInt('0x' + Array.from(u, function(b) { return (b + 256).toString(16).slice(1); }).join(''))); }

/** El número de la pareja (32 bytes): k = clave de quien manda, para = clave de quien recibe, s = secreto del vale. */
export function parejaNumero(k, para, s) { return sha256(new TextEncoder().encode('nexo-vale-q|' + k + '|' + para + '|' + s)); }
/** La clave pública de la pareja (base64), o '' si `para` no es una clave. */
export function parejaPublica(k, para, s) {
  try { var q = P.fromBytes(_unb64(para)).add(P.BASE.multiply(_num(parejaNumero(k, para, s)))); q.assertValidity(); return _b64(q.toBytes(false)); } catch (e) { return ''; }
}
/** Su mitad privada, para firmar (JWK). d = la privada de mi identidad (JWK, base64url). Solo la llama e2e_crypto.js. */
export function parejaPrivada(d, numero) {
  var x = Fn.toBytes(Fn.add(_num(_unb64(d.replace(/-/g, '+').replace(/_/g, '/'))), _num(numero))), q = p256.getPublicKey(x, false);
  return { kty: 'EC', crv: 'P-256', d: _url(x), x: _url(q.slice(1, 33)), y: _url(q.slice(33)) };
}
