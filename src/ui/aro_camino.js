/**
 * aro_camino.js — F-3b (dueño 22-12): en la lista de chats, la foto de cada contacto lleva un ARO: azul por Bluetooth, cian por Wi-Fi
 * (con Wi-Fi Direct) o internet, gris sin conexión (dueño 23-12). Sustituye a la franja de conectados.
 *  - No pregunta nada a nadie: solo lee lo que la app ya sabe (viasOf y los hechos de elegir()). Cero sobres, cero suscripciones.
 *  - Con varios caminos, el del que saldría un mensaje (elegir(), orden de los textos). Solo por Jump (otro teléfono en medio): gris.
 *  - Sale al momento; si su camino se cae espera ARO_ESPERA_MS antes de cambiarlo (un corte breve no parpadea).
 *  - F-87 (dueño 23-12): dice por dónde se le alcanza AHORA. Al abrir o volver a la app, quien tenía aro lo ve NEUTRO y cada camino cuenta
 *    solo con un dato posterior a ese momento: Wi-Fi, que se le oyó (lan.confirma); Bluetooth, la foto nueva del nativo; internet, que un
 *    relé mío contestó y la app lo da por alcanzable. A los NEUTRO_MS, quien no contestó se queda en gris. Reabrir en REUSA_MS: vale lo último.
 *  - Toca solo la fila que cambia (aro, etiqueta y el «por dónde» de debajo del nombre), nunca la lista entera.
 */
import { t } from './i18n.js';
import { elegir } from '../core/ruta/elegir.js';

export var ARO_ESPERA_MS = 6000;
var NEUTRO_MS = 5000, REUSA_MS = 30000, SONDEO_MS = 200;
var REPASO_MS = 10000; // lo que cambia sin aviso (un silencio que vence): un repaso de las filas a la vista, como hacía la franja
var ARO = { lan: 'wifi', wd: 'wifi', ble: 'bluetooth', net: 'internet', p2p: 'internet', gw: 'internet', wifi: 'wifi', bluetooth: 'bluetooth', internet: 'internet' };
var _est = new Map(); // contacto → { via: el aro que se ve, t: espera antes de quitarlo }
var _pend = new Set(), _todos = false, _tick = null, _repaso = null;
var _abre = Date.now(), _neutro = new Set(), _sondeo = null, _medida = {}, _frio = true; // F-87: la última apertura y quién espera su color

function _estado() { var bi = window.bleInterface; return (bi && bi.net && bi.net.state) || null; }
// F-87: ¿ese camino se comprobó desde que se abrió la app?
export function aroConfirma(nx, via) {
  var bi = window.bleInterface; if (!bi) return false;
  try {
    if (via === 'wifi') {
      if (bi.wifiDirect && typeof bi.wifiDirect.enCurso === 'function' && bi.wifiDirect.enCurso(nx)) return true;
      var l = bi.lan && bi.lan.links && bi.lan.links.get(nx);
      return !!(l && (l.vistoAt || 0) >= _abre);
    }
    // el nativo avisa de volver un poco antes que la pantalla (ble_startup._onAppResumed junta los dos avisos en 2 s)
    if (via === 'bluetooth') return typeof bi.nativePlugin !== 'object' || !bi.nativePlugin || typeof bi.nativePlugin.getLinkSnapshot !== 'function' || Math.max(bi._fotoAt || 0, (bi._linkVivo && bi._linkVivo.get(nx)) || 0) >= _abre - 2000;
    var n = bi.net, p = n && n.peers && n.peers.get(nx);
    return !!(n && ((p && p.torOk) || n.contestaDesde(_abre)));
  } catch (e) { return false; }
}
export function aroNeutro(nx) { return _neutro.has(nx); }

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
  return out.filter(function(c) { return aroConfirma(nx, c); });
}
function _nombre(v) { return v === 'wifi' ? t('st_via_wifi', 'Wi-Fi') : v === 'internet' ? t('st_via_internet', 'Internet') : t('st_via_bt', 'Bluetooth'); }

// Sin camino ('') se ve igual que esperando su color: gris
function _pinta(row, via) {
  via = via || 'neutro';
  var av = row._aroFoto, txt = via !== 'neutro' ? t('aro_via', 'Conexión: {via}').replace('{via}', _nombre(via)) : '';
  if ((av.getAttribute('data-aro') || '') !== via) {
    av.setAttribute('data-aro', via);
    if (txt) av.title = txt; else av.removeAttribute('title');
    av.setAttribute('aria-label', t('chat_opts', 'Opciones del chat') + (txt ? ' · ' + txt : ''));
  }
  if (row._aroTexto) row._aroTexto();
}
// El aro que toca ahora; si el que se ve se cayó, sigue hasta que acabe la espera
function _via(nx) {
  var cs = _caminos(nx), e = _est.get(nx), v = cs[0] || '';
  if (_neutro.has(nx)) {
    if (!v) return 'neutro';
    _neutro.delete(nx);
    (_medida[v] || (_medida[v] = [])).push(Date.now() - _abre);
  }
  if (e && cs.indexOf(e.via) < 0) {
    if (!e.t) e.t = setTimeout(function() { if (_est.get(nx) !== e) return; _est.delete(nx); _mira(nx); }, ARO_ESPERA_MS);
    return e.via;
  }
  if (e && e.t) { clearTimeout(e.t); e.t = null; }
  if (!v) return '';
  if (e) e.via = v; else _est.set(nx, { via: v, t: null });
  return v;
}
function _filas() { return Array.prototype.filter.call(document.querySelectorAll('#main-contacts-list .ble-contact-row'), function(r) { return !!r._aroNx; }); }
function _mira(nx) { _filas().forEach(function(r) { if (!nx || r._aroNx === nx) _pinta(r, _via(r._aroNx)); }); }

// F-87: ¿mi teléfono no tiene por dónde llegar a nadie? (lo que dice Android). Entonces el neutro no espera
function _nadaPosible(wifi) {
  var bi = window.bleInterface;
  try { return wifi === false && bi._btIsOff() && bi.net._offlineNow(); } catch (e) { return false; }
}
// Los que esperan su color: se miran cada SONDEO_MS (solo lo que la app ya sabe) hasta que contestan o vence el plazo
function _espera() {
  var ini = Date.now(), n = 0, red = false, wifi = null;
  clearInterval(_sondeo);
  _sondeo = setInterval(function() {
    var bi = window.bleInterface, fin = Date.now() - ini >= NEUTRO_MS || _nadaPosible(wifi);
    if (_frio) _deCero();
    if (++n % 5 === 1 && bi && bi.lan && typeof bi.lan.mira === 'function') bi.lan.mira().then(function(st) { if (st) wifi = !!st.wifi; }, function() {});
    var red1 = false; try { red1 = !!(bi && bi.net && bi.net.contestaDesde(_abre)); } catch (e) {}
    if (red1 && !red) { red = true; _mira(''); } else Array.from(_neutro).forEach(function(nx) { if (_via(nx) !== 'neutro') _mira(nx); });
    if (!fin) return;
    clearInterval(_sondeo); _sondeo = null; _frio = false;
    var sin = _neutro.size, ms = Object.keys(_medida).map(function(v) { return v + ' ' + Math.max.apply(null, _medida[v]) + ' ms (' + _medida[v].length + ')'; });
    _neutro.clear(); _mira('');
    if (sin || ms.length) console.log('[ARO] Por dónde se alcanza a cada contacto al abrir: ' + ms.concat(sin ? [sin + ' sin contestar'] : []).join(' · ')); // i18n-ok: registro
  }, SONDEO_MS);
}
// App abierta de cero: los que tenían aro la última vez (se guarda al irse, con el estado de internet) esperan su color en neutro
function _deCero() {
  var st = _estado(); if (!st || !Array.isArray(st.aro)) return;
  _frio = false;
  st.aro.forEach(function(nx) { if (!_est.has(nx)) _neutro.add(nx); });
  _mira('');
}
function _vuelve() {
  if (Date.now() - _abre >= 0 && Date.now() - _abre < REUSA_MS) { _mira(''); if (_neutro.size) _espera(); return; } // se abrió hace nada: vale lo último
  _abre = Date.now(); _medida = {}; _frio = false;
  _est.forEach(function(e, nx) { clearTimeout(e.t); _neutro.add(nx); });
  _est.clear(); _mira('');
  var bi = window.bleInterface;
  try { if (bi && bi.net) bi.net._probeRelays('al volver a la app'); } catch (e) {} // i18n-ok: registro; la pregunta mínima de siempre (no es un sobre)
  try { if (bi && bi.lan && typeof bi.lan.confirma === 'function') bi.lan.confirma().catch(function() {}); } catch (e) {}
  _espera();
}
function _seVa() {
  var bi = window.bleInterface, st = _estado(); if (!st || !bi.net._saveState) return;
  var ya = Array.from(_est.keys()).concat(Array.from(_neutro)).sort();
  if (JSON.stringify(ya) !== JSON.stringify(st.aro || [])) { st.aro = ya; try { bi.net._saveState(); } catch (e) {} }
}

// La lista acaba de crear la fila de un contacto (ble_ui.js; los grupos no pasan por aquí). texto(): repinta el «por dónde» de debajo
export function aroFila(row, foto, nx, texto) {
  row._aroNx = nx; row._aroFoto = foto; row._aroTexto = texto || null;
  if (_frio) { if (!_sondeo) _espera(); _deCero(); }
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
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') _seVa(); else _vuelve(); });
  window.NEXO_aro = { mira: function() { _mira(''); } }; // pruebas
}
