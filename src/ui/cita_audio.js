/**
 * F-198 (dueño 26-12): la respuesta a un audio dice a CUÁL contesta: «🎤 Audio · 0:12 · 11:40 p. m.», y de otro día, con el día.
 * La duración y la hora salen del audio que hay en ESTE teléfono (la hora, la misma que pinta su burbuja). Lo que trae la cita (rp.d en segundos y
 * rp.h en ms) lo escribe el otro: solo vale si el audio ya no está aquí, y dentro de rango.
 */
import { _findMessage, _getCurrentContactId, _PREVIEW_BY_TYPE } from './chat_format.js';
import { dayKey, dayLabel } from './chat_layout.js';
import { getLang } from './i18n.js';

/** La hora como la pinta una burbuja (render.js usa esta misma). */
export function horaBurbuja(ts) { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

function _dur(v) { return typeof v === 'number' && isFinite(v) && v > 0 && v < 86400 ? Math.max(1, Math.round(v)) : 0; }
function _hora(v) { return Number.isInteger(v) && v > 1.4e12 && v < Date.now() + 86400000 ? v : 0; }
export function esAudio(k) { return k === 'audio' || k === 'voice'; }
/** Lo que se añade a la cita al responder a ese audio. */
export function datosCita(m) { var o = {}, d = _dur(m && m.attachmentMeta && m.attachmentMeta.duration), h = _hora(m && m.timestamp); if (d) o.d = d; if (h) o.h = h; return o; }

function _dia(ts) {
  var y = new Date(), a = new Date(y.getFullYear(), y.getMonth(), y.getDate() - 1, 12), k = dayKey(ts);
  if (k === dayKey(y.getTime())) return '';
  if (k === dayKey(a.getTime())) return dayLabel(ts) + ', ';
  var f = new Date(ts), o = { day: 'numeric', month: 'short' }; if (f.getFullYear() !== y.getFullYear()) o.year = 'numeric';
  try { return f.toLocaleDateString(getLang() || 'es', o) + ', '; } catch (e) { return f.getDate() + '/' + (f.getMonth() + 1) + ', '; }
}
function _pon(el, d, h) {
  el.textContent = _PREVIEW_BY_TYPE.audio + (d ? ' · ' + Math.floor(d / 60) + ':' + ('0' + d % 60).slice(-2) : '') + (h ? ' · ' : '');
  if (!h) return;
  var b = document.createElement('b'); b.style.fontWeight = '600'; b.textContent = _dia(h) + horaBurbuja(h); el.appendChild(b);
}
/** Escribe en [el] la línea de la cita de un audio. */
export function pintaCitaAudio(el, rp) {
  el.style.whiteSpace = 'normal'; // el día y la hora se ven enteros
  _pon(el, _dur(rp.d), _hora(rp.h));
  _findMessage(_getCurrentContactId(), rp.id).then(function(m) {
    if (!m || m.deleted || !esAudio(m.attachmentType)) return;
    var x = datosCita(m); _pon(el, x.d || _dur(rp.d), x.h || _hora(rp.h));
  }).catch(function() {});
}
