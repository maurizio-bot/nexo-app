// SEG-F (22-12): cada TEXTO que se manda a un grupo lleva la firma de quien lo escribió (sobre el grupo, el id, la hora y el texto). Quien lo
// recibe la guarda con el mensaje y, si un miembro nuevo le pide el historial, se la pasa: así comprueba que el que lo trae no lo inventó ni lo
// cambió. Sin firma (versiones de antes, adjuntos, texto editado) sigue «sin verificar». Las de un miembro sin clave conocida, también.
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { e2eSign } from '../vault/e2e_crypto.js';

var SIG_RE = /^[A-Za-z0-9+/]{86}==$/, DIA = 86400000;
function _n(x) { return (x || '').toString().toLowerCase().trim(); }
function _base(id) { return String(id || '').replace(/_[0-9a-z]{8}$/, ''); }
function _b64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
function _unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function _cuerpo(gid, id, nx, ts, texto) {
  var te = new TextEncoder();
  return te.encode(['nexo-gm-1', _n(gid), _base(id), _n(nx), Number(ts), bytesToHex(sha256(te.encode(String(texto))))].join('|'));
}
/** ¿Se firma? Los textos de verdad (no adjuntos, ni lo interno del grupo). */
export function grpFirmable(wire) { return typeof wire === 'string' && wire.length > 0 && !/^\{"type":"(attachment|nexo_act)"/.test(wire) && !/"gs":1/.test(wire.slice(0, 60)); }
/** Mi firma: { s, t } o null. */
export async function grpFirmar(gid, id, me, ts, texto) {
  try { var sg = await e2eSign(_cuerpo(gid, id, me, ts, texto)); return sg ? { s: _b64(sg), t: Number(ts) } : null; } catch (e) { return null; }
}
/** Lo que llega: solo la forma ({ s, t } o undefined); se comprueba al traer un historial, con la clave de quien dice haberlo escrito. */
export function grpFirmaForma(f) { return f && typeof f.s === 'string' && SIG_RE.test(f.s) && Number(f.t) > 0 ? { s: f.s, t: Number(f.t) } : undefined; }
/** ¿Lo escribió nx? ts = la hora que dice quien lo trae: como mucho a un día de la firmada (llegó tarde). */
export function grpFirmaOk(f, gid, id, nx, ts, texto, pub) {
  f = grpFirmaForma(f);
  if (!f || !pub || Math.abs(Number(ts) - f.t) > DIA) return false;
  try { return p256.verify(_unb64(f.s), _cuerpo(gid, id, nx, f.t, texto), _unb64(pub), { lowS: false }) === true; } catch (e) { return false; }
}
