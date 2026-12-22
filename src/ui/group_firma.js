// SEG-F (22-12): cada TEXTO que se manda a un grupo lleva la firma de quien lo escribió (sobre el grupo, el id, la hora y el texto). Quien lo
// recibe la guarda con el mensaje y, si un miembro nuevo le pide el historial, se la pasa: así comprueba que el que lo trae no lo inventó ni lo
// cambió. Sin firma (versiones de antes, adjuntos, texto editado) sigue «sin verificar». Las de un miembro sin clave conocida, también.
import { e2eSign } from '../vault/e2e_crypto.js';
import { nexoIdMatchesPk } from './ble_helpers.js';
import { grpFirmaForma } from '../core/firma_forma.js';
export { grpFirmaForma };

var DIA = 86400000, TOPE_MS = 1500;
function _n(x) { return (x || '').toString().toLowerCase().trim(); }
function _base(id) { return String(id || '').replace(/_[0-9a-z]{8}$/, ''); }
function _b64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
function _unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
async function _cuerpo(gid, id, nx, ts, texto) {
  var te = new TextEncoder(), h = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(String(texto)))), hx = '';
  for (var i = 0; i < h.length; i++) hx += (h[i] + 256).toString(16).slice(1);
  return te.encode(['nexo-gm-1', _n(gid), _base(id), _n(nx), Number(ts), hx].join('|'));
}
/** ¿Se firma? Los textos de verdad (no adjuntos, ni lo interno del grupo). */
export function grpFirmable(wire) { return typeof wire === 'string' && wire.length > 0 && !/^\{"type":"(attachment|nexo_act)"/.test(wire) && !/"gs":1/.test(wire.slice(0, 60)); }
/** Mi firma: { s, t } o null. Con tope: si las claves tardan en estar listas, el mensaje sale sin ella antes que quedarse sin guardar. */
export async function grpFirmar(gid, id, me, ts, texto) {
  try { var sg = await Promise.race([_cuerpo(gid, id, me, ts, texto).then(e2eSign), new Promise(function(r) { setTimeout(function() { r(null); }, TOPE_MS); })]); return sg ? { s: _b64(sg), t: Number(ts) } : null; } catch (e) { return null; }
}
/** ¿Lo escribió nx? ts = la hora que dice quien lo trae: como mucho a un día de la firmada (llegó tarde). segura = la clave no es «de oídas»;
 *  si lo es (me la dio otro miembro, que podría haber puesto la suya), el ID de quien escribió tiene que salir de ella. */
export async function grpFirmaOk(f, gid, id, nx, ts, texto, pub, segura) {
  f = grpFirmaForma(f);
  if (!f || !pub || Math.abs(Number(ts) - f.t) > DIA) return false;
  try {
    if (!segura && !(await nexoIdMatchesPk(_n(nx), pub))) return false;
    var k = await crypto.subtle.importKey('raw', _unb64(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _unb64(f.s), await _cuerpo(gid, id, nx, f.t, texto))) === true;
  } catch (e) { return false; }
}
