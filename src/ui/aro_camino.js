/**
 * aro_camino.js — F-3b (dueño 22-12): en la lista de chats, la foto de cada contacto conectado lleva un ARO del color de su camino
 * (Bluetooth, Wi-Fi —con Wi-Fi Direct— e internet). Sustituye a la franja de conectados.
 *  - No pregunta nada a nadie: solo lee lo que la app ya sabe (viasOf y los hechos de elegir()). Cero sobres, cero suscripciones.
 *  - Con varios caminos, el del que saldría un mensaje (elegir(), orden de los textos). Solo por Jump (otro teléfono en medio): sin aro.
 *  - Sale al momento; si su camino se cae espera ARO_ESPERA_MS antes de cambiarlo o quitarlo (un corte breve no parpadea).
 *  - Toca solo la fila que cambia (aro, etiqueta y el «por dónde» de debajo del nombre), nunca la lista entera.
 */
import { t } from './i18n.js';
import { elegir } from '../core/ruta/elegir.js';

export var ARO_ESPERA_MS = 6000;
var REPASO_MS = 10000; // lo que cambia sin aviso (un silencio que vence): un repaso de las filas a la vista, como hacía la franja
var ARO = { lan: 'wifi', wd: 'wifi', ble: 'bluetooth', net: 'internet', p2p: 'internet', gw: 'internet', wifi: 'wifi', bluetooth: 'bluetooth', internet: 'internet' };
var _est = new Map(); // contacto → { via: el aro que se ve, t: espera antes de quitarlo }
var _pend = new Set(), _todos = false, _tick = null, _repaso = null;

// Los caminos de ahora con ese contacto, el de mandar primero
function _caminos(nx) {
  var bi = window.bleInterface, out = [];
  var mas = function(c) { c = ARO[c]; if (c && out.indexOf(c) < 0) out.push(c); };
  if (!bi || typeof bi.viasOf !== 'function') return out;
  try {
    if (bi.wifiDirect && typeof bi.wifiDirect.enCurso === 'function' && bi.wifiDirect.enCurso(nx)) mas('wd'); // un archivo va ahora por ahí
    if (typeof bi._rutaHechos === 'function') elegir(bi._rutaHechos(nx), 'text').orden.forEach(mas);
    bi.viasOf(nx).forEach(mas);
  } catch (e) {}
  return out;
}
function _nombre(v) { return v === 'wifi' ? t('st_via_wifi', 'Wi-Fi') : v === 'internet' ? t('st_via_internet', 'Internet') : t('st_via_bt', 'Bluetooth'); }

function _pinta(row, via) {
  var av = row._aroFoto, txt = via ? t('aro_via', 'Conexión: {via}').replace('{via}', _nombre(via)) : '';
  if ((av.getAttribute('data-aro') || '') !== via) {
    if (via) { av.setAttribute('data-aro', via); av.title = txt; } else { av.removeAttribute('data-aro'); av.removeAttribute('title'); }
    av.setAttribute('aria-label', t('chat_opts', 'Opciones del chat') + (txt ? ' · ' + txt : ''));
  }
  if (row._aroTexto) row._aroTexto();
}
// El aro que toca ahora; si el que se ve se cayó, sigue hasta que acabe la espera
function _via(nx) {
  var cs = _caminos(nx), e = _est.get(nx), v = cs[0] || '';
  if (e && cs.indexOf(e.via) < 0) {
    if (!e.t) e.t = setTimeout(function() { _est.delete(nx); _mira(nx); }, ARO_ESPERA_MS);
    return e.via;
  }
  if (e && e.t) { clearTimeout(e.t); e.t = null; }
  if (!v) return '';
  if (e) e.via = v; else _est.set(nx, { via: v, t: null });
  return v;
}
function _filas() { return Array.prototype.filter.call(document.querySelectorAll('#main-contacts-list .ble-contact-row'), function(r) { return !!r._aroNx; }); }
function _mira(nx) { _filas().forEach(function(r) { if (!nx || r._aroNx === nx) _pinta(r, _via(r._aroNx)); }); }

// La lista acaba de crear la fila de un contacto (ble_ui.js; los grupos no pasan por aquí). texto(): repinta el «por dónde» de debajo
export function aroFila(row, foto, nx, texto) {
  row._aroNx = nx; row._aroFoto = foto; row._aroTexto = texto || null;
  _pinta(row, _via(nx));
  if (!_repaso) _repaso = setInterval(function() {
    if (document.visibilityState !== 'hidden' && !document.body.classList.contains('chat-view-active')) _mira('');
  }, REPASO_MS);
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  var _avisa = function(e) {
    var d = (e && e.detail) || {}, nx = String(d.nexoId || d.deviceUUID || '').toLowerCase().trim();
    if (nx) _pend.add(nx); else _todos = true;
    if (!_tick) _tick = setTimeout(function() { // una vez por ráfaga
      var ids = _todos ? [''] : Array.from(_pend);
      _tick = null; _todos = false; _pend.clear(); ids.forEach(_mira);
    }, 50);
  };
  // nexo:camino: el nativo dijo algo nuevo del enlace Bluetooth con ese contacto (ble_link_view.js)
  ['nexo:camino', 'nexo:ble:linkChange', 'nexo:ble:peerReady', 'nexo:ble:deviceDisconnected', 'nexo:calidad', 'nexo:wd:turno'].forEach(function(ev) { window.addEventListener(ev, _avisa); });
  window.NEXO_aro = { mira: function() { _mira(''); } }; // pruebas
}
