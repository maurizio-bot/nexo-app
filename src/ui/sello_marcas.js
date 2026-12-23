/**
 * Segundo sello de pareja (s2): lo que la parte nativa del otro lee de un mensaje sin poder abrirlo (aviso callado, llamada, vídeo, grupo, tipo de
 * adjunto) y su texto cifrado, atados al mensaje con la misma clave que `sl`, que sigue igual. Gemelo exacto: SelloMarcas.kt. En lo que va por
 * trozos el nativo solo ve el primero: ahí se ata la marca del intento, y el contenido entero con un tercer sello (`s3`) que el otro comprueba con
 * todos los trozos en su disco, antes de confirmar. Una marca que empieza por «H» dice que ese sello existe (la marca ya va atada en `s2`).
 * Cada teléfono dice desde cuándo lo pone, en su llave del código rotativo (ble_privacy.js, cifrada y de su clave). De quien no lo ha dicho
 * (versión anterior), y de lo que preparó antes de decirlo, todo sigue como siempre.
 */
import { _normId } from './ble_helpers.js';
import { _sha256Hex } from '../net/blob_mailbox.js';

// MARGEN: relojes desfasados (como el kx); INICIO: 23-12-2026, antes de esto ninguna versión lo ponía (un reloj atrasado no cuenta)
var KEY = 'nexo_s20', DIA = 86400000, MARGEN = 600000, INICIO = 1798000000000;

// Desde cuándo lo pone este teléfono (se fija la primera vez que hace falta)
export function smDesde() {
  var now = Date.now(), v = 0;
  if (now < INICIO) return 0;
  try { v = Number(localStorage.getItem(KEY)) || 0; } catch (e) { return 0; }
  if (!(v >= INICIO) || v > now) { v = now; try { localStorage.setItem(KEY, String(v)); } catch (e) { return 0; } }
  return v;
}

// Apunta en la ficha lo que dijo (d; 0 = ya no: volvió a una versión anterior), con la hora de lo que lo dice: algo más viejo no lo cambia
export function smApunta(c, key, d, t) {
  var tope = Date.now() + MARGEN, x = c && c.sm && c.sm.p === key && c.sm.t <= tope ? c.sm : null; d = Number(d) || 0; t = Number(t) || 0;
  if (!c || !key || !(t > 0) || t > tope || d > tope || (x && t <= x.t)) return false; // con el reloj adelantado no se apunta nada
  if (!(d > 0)) { if (!c.sm) return false; delete c.sm; return true; }
  if (x && x.d === d && t - x.t < DIA) return false;
  c.sm = { d: d, t: t, p: key };
  return true;
}
// Lo que se le da a la parte nativa de un contacto: desde cuándo lo pone (0 = no se sabe)
export function smDe(c) { return c && c.sm && c.sm.p === c.publicKey && c.sm.d > 0 ? c.sm.d : 0; }

function _uno(v) { return v === 1 ? 1 : 0; }
// Los campos que se firman de un sobre (type:chat) o de un primer trozo (t: c / f)
export function smCampos(o, from, to, huella) {
  var m = o.type === 'chat';
  return ['msg2', m ? 'm' : (o.t || '') + (o.type || ''), m ? o.msgId : o.m, _normId(from), _normId(to), _normId(m ? o.to : o.dt), _uno(o.q), _uno(o.cl), _uno(o.cv), o.ce || '', o.g || '', o.cs || '', o.tp || '', huella].join('|');
}
// Todo intento nuevo empieza por H. Más largo que MAX_S3 no se sella: sin la app el otro no lo recoge (TrozosBt.MAX_UNO), solo avisa
export var MARCA = 'H';
var MAX_S3 = 6000000;
export function smEntero(o, from, to, texto) {
  if (o.type || String(o.a || '').charAt(0) !== MARCA || typeof texto !== 'string' || texto.length > MAX_S3) return Promise.resolve('');
  return _sha256Hex(new TextEncoder().encode(texto)).then(function(h) { return ['msg3', o.t, o.m, _normId(from), _normId(to), String(o.a).split('n')[0], texto.length, h].join('|'); });
}
// El nativo le añade a la marca «n» y el tamaño de su trozo (TrozosSalida.kt): se ata lo de antes de la primera n
export function smHuella(o) {
  return o.type === 'chat' ? _sha256Hex(new TextEncoder().encode(String((o.payload && o.payload.text) || ''))) : Promise.resolve(String(o.a || '').split('n')[0]);
}
