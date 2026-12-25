/**
 * D-13 (3.ª lectura en frío, 25-12): qué archivos recibidos consta que la persona VIO. El tope de espacio de un chat (tope_chat.js) solo quita los que
 * llevan esta marca (attVisto en el mensaje, vault_quita.js); sin ella, el archivo se queda. Abrir el chat no basta:
 *  - una foto o un GIF: ya cargado, a la vista y sin nada encima (ni el bloqueo de la app) durante un momento;
 *  - un vídeo: se reprodujo en el visor · un documento o un archivo grande: se abrió · un audio: sonó.
 * Se apunta junto, a los pocos segundos: cada apunte reescribe parte del historial. Solo en este teléfono: al otro no se le dice nada.
 */
import { _getCurrentContactId } from './chat_format.js';
import { vaultMarcaVistos } from '../vault/vault_quita.js';

var PASO_MS = 400, LENTO_MS = 2000, JUNTA_MS = 3000;
var _io = null, _mira = new Map(), _reloj = 0;   // elemento → { cid, id, a (en pantalla), n (veces seguidas visto) }
var _pend = Object.create(null), _guarda = 0;    // chat → { id: cuándo se vio }

function _apunta(cid, id) {
  if (!cid || !id) return;
  var p = _pend[cid] || (_pend[cid] = Object.create(null));
  if (!p[id]) p[id] = Date.now();
  if (!_guarda) _guarda = setTimeout(_escribe, JUNTA_MS);
}
function _escribe() {
  clearTimeout(_guarda); _guarda = 0;
  var p = _pend; _pend = Object.create(null);
  Object.keys(p).forEach(function(cid) { vaultMarcaVistos(cid, p[cid]).catch(function(e) { console.warn('[TOPE] no se pudo apuntar lo visto: ' + (e && e.message)); }); }); // i18n-ok: registro
}
// En una llamada el teléfono puede estar en la oreja, con la pantalla apagada y la app «visible»
function _enLlamada() { var b = window.bleInterface; return !!(b && ((b.calls && b.calls.call) || (b.calls2 && b.calls2.call) || (b.gcall && b.gcall.gc))); }
/** ¿Se está viendo ahora mismo? Cargado, con tamaño, y lo que hay en su centro es él (nada lo tapa). */
function _seVe(el) {
  if (document.visibilityState === 'hidden' || document.getElementById('nexo-lock') || _enLlamada() || typeof document.elementFromPoint !== 'function') return false;
  if (!(el.tagName === 'VIDEO' ? el.readyState >= 2 : el.complete && el.naturalWidth > 0)) return false;
  var b = el.getBoundingClientRect();
  if (!(b.width > 0 && b.height > 0)) return false;
  var h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), m = el.closest('.message');
  return !!h && (h === el || (!!m && m.contains(h)));
}
function _vuelta() {
  _reloj = 0;
  var hay = false, cerca = false;
  _mira.forEach(function(d, el) {
    if (!el.isConnected) { _suelta(el); return; }
    if (!d.a) return;
    if (!_seVe(el)) { d.n = 0; hay = true; return; }
    if (++d.n >= 2) { _suelta(el); _apunta(d.cid, d.id); return; }
    hay = cerca = true;
  });
  if (hay && document.visibilityState !== 'hidden') _reloj = setTimeout(_vuelta, cerca ? PASO_MS : LENTO_MS);
}
function _suelta(el) { _mira.delete(el); if (_io) _io.unobserve(el); }
function _anda() { if (!_reloj && _mira.size) _reloj = setTimeout(_vuelta, PASO_MS); }

/** La foto o el GIF de un mensaje recibido: se apunta cuando de verdad se vea. */
export function vigilaVisto(el, msg) {
  var cid = _getCurrentContactId(), id = msg && (msg.msgId || msg.messageId);
  if (!el || !cid || !id || msg._own || msg.attVisto || typeof IntersectionObserver !== 'function') return;
  if (!_io) _io = new IntersectionObserver(function(es) {
    es.forEach(function(e) { var d = _mira.get(e.target); if (d) { d.a = e.isIntersecting; d.n = 0; } });
    _anda();
  }, { threshold: 0.5 });
  _mira.set(el, { cid: cid, id: id, a: false, n: 0 });
  _io.observe(el);
}
/** → función que apunta como visto el archivo de la burbuja de [el]. Se pide al tocar: al acabar de abrirse, el chat puede ser ya otro. */
export function alVerlo(el) {
  var m = el && el.closest ? el.closest('.message') : null, cid = _getCurrentContactId(), id = m && m.dataset.msgId;
  if (!id || m.classList.contains('own')) return function() {};
  return function() { _apunta(cid, id); };
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') _escribe(); else _anda(); });
