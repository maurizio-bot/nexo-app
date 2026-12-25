/**
 * Opciones de un adjunto (una vez, comentario, cita, tipo, medidas): van siempre dentro del cifrado, en un sello propio («xs») atado al id del
 * archivo. Cada teléfono dice desde cuándo lo hace (d, con su reloj): dentro de cada sello y en su llave del código rotativo (ble_privacy.js), las
 * dos cosas cifradas y de su clave. De quien no lo ha dicho (versión anterior), y de lo que preparó antes de decirlo, todo sigue como siempre.
 */
import { _getBLEContacts, _saveBLEContacts, _normId } from './ble_helpers.js';

// MARGEN: relojes desfasados (como el kx); INICIO: 23-12-2026, antes de esto ninguna versión sellaba siempre (un reloj atrasado no cuenta)
var KEY = 'nexo_xs0', DIA = 86400000, MARGEN = 600000, INICIO = 1798000000000, DE_CHAT = /^(?!(?:fenix|gavbig|avbig|stmedia)$)/;
var CAMPOS = ['mime', 'width', 'height', 'format', 'pages', 'hdFor', 'preview', 'duration', 'mimeType'];
export var XS_MAX = 16000, XS_ANTES = 4000; // letras del sello que se aceptan; hasta la versión anterior (y en sus puentes), 4000

export function opDeChat(tipo) { return DE_CHAT.test(String(tipo || '')); }
export function opCampos(m) { var o = {}; CAMPOS.forEach(function(k) { if (m[k] !== undefined && m[k] !== null && m[k] !== '') o[k] = m[k]; }); return o; }

// Desde cuándo sella siempre este teléfono (se fija la primera vez que hace falta)
export function opDesde() {
  var now = Date.now(), v = 0;
  if (now < INICIO) return 0;
  try { v = Number(localStorage.getItem(KEY)) || 0; } catch (e) { return 0; }
  if (!(v >= INICIO) || v > now) { v = now; try { localStorage.setItem(KEY, String(v)); } catch (e) { return 0; } }
  return v;
}
function _hora(id) { var m = /^[a-z]{2,4}_?(\d{13})/i.exec(String(id || '')); return m ? Number(m[1]) : 0; }
function _de(cs, nx, key) { nx = _normId(nx); return key ? cs.find(function(c) { return c.publicKey === key && _normId(c.nexoId || c.deviceUUID) === nx; }) : null; }

// ¿Este contacto, con esta clave, dijo que sella siempre?
export function opSabe(nx, key) { var c = _de(_getBLEContacts(), nx, key), x = c && c.xa; return !!(x && x.p === key && x.d > 0); }

// Apunta en la ficha lo que dijo (d; 0 = ya no: volvió a una versión anterior), con la hora de lo que lo dice: algo más viejo no lo cambia
export function opApunta(c, key, d, t) {
  var tope = Date.now() + MARGEN, x = c && c.xa && c.xa.p === key && c.xa.t <= tope ? c.xa : null; d = Number(d) || 0; t = Number(t) || 0;
  if (t > tope || d > tope) return false; // con el reloj adelantado no se apunta nada: si no, lo de verdad parecería viejo
  if (!c || !key || !(t > 0) || (x && t <= x.t)) return false;
  if (!(d > 0)) { if (!c.xa) return false; delete c.xa; return true; }
  if (x && x.d === d && t - x.t < DIA) return false;
  c.xa = { d: d, t: t, p: key };
  return true;
}
export function opOido(nx, key, d, fileId) {
  if (!(d > 0) || !(_hora(fileId) > 0)) return;
  var cs = _getBLEContacts(), c = _de(cs, nx, key);
  if (c && opApunta(c, key, d, _hora(fileId))) _saveBLEContacts(cs);
}

// El comentario que cabe para que el sello no pase de XS_ANTES (len = lo que ocupó con el entero)
export function opRecorta(cp, len) {
  var enc = new TextEncoder(), tope = enc.encode(cp).length - Math.ceil((len - XS_ANTES) * 0.75) - 200;
  while (cp && enc.encode(cp).length > tope) cp = cp.slice(0, -10);
  return cp;
}

// ¿Foto o vídeo? Por su contenido, no por lo que diga la cabecera
export function opVisual(b64) {
  var s; try { s = atob(String(b64 || '')); } catch (e) { return null; }
  if (/^(?:\xff\xd8\xff|\x89PNG|GIF8|RIFF[\s\S]{4}WEBP|[\s\S]{4}ftyp(?:hei|hev|mif1|msf1|avi))/.test(s)) return 'image';
  if (/^\x1a\x45\xdf\xa3/.test(s)) return /V_(?:VP|AV1|MPEG)/.test(s) ? 'video' : null;
  return /^[\s\S]{4}ftyp/.test(s) && /hdlr[\s\S]{8}vide/.test(s) ? 'video' : null;
}

// El sello abierto (xo) de un archivo: si trae d, el tipo, el tamaño y las medidas son los de dentro y lo de la cabecera no cuenta
export function opDentro(dm, xo) {
  if (!(xo.d > 0) || !opDeChat(dm.type)) return;
  CAMPOS.forEach(function(k) { delete dm[k]; });
  if (typeof xo.ty === 'string' && /^[a-z]{1,20}$/.test(xo.ty) && opDeChat(xo.ty)) dm.type = xo.ty;
  if (xo.sz > 0 && xo.sz < 1e12) dm.size = xo.sz;
}

// Un archivo sin sello de quien siempre lo pone: vale lo más prudente. Una foto o un vídeo, para ver una vez; lo demás llega como archivo suelto
export function opSinSello(dm, from, key, fileId, b64) {
  if (!opDeChat(dm.type) || !opSabe(from, key)) return;
  var c = _de(_getBLEContacts(), from, key);
  if (_hora(fileId) < c.xa.d) return;
  var v = opVisual(b64);
  delete dm.hdFor; delete dm.preview;
  if (v) dm.type = v;
  if (v || dm.type === 'image' || dm.type === 'video') dm.once = true;
}
