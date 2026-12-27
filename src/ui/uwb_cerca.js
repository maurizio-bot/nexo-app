/**
 * D-19: UWB PARA LOS ÚLTIMOS METROS del modo concierto (docs/MODO_CONCIERTO.md). ENCENDIDO (dueño 27-12 05:39 UTC) en la APK de GitHub;
 * la de la tienda va sin el permiso y ahí todo queda como antes. El permiso se pide al ENTRAR al modo (uwbAsk), nunca al abrir la app.
 * Quien busca (find_ui.js, uwbTick cada segundo) lo pide solo cuando ya hay señal de Bluetooth cerca; el buscado contesta solo si de
 * verdad lo está buscando y tiene la app a la vista. Va por las acciones ocultas del modo (cifradas, como la ubicación):
 *   {op:'uwb', p:1, s, a, k, c, q}  te propongo medir: sesión, mi dirección, clave, canal y preámbulo (nuevos cada vez, no se guardan)
 *   {op:'uwb', p:2, s, a}           sí, y esta es mi dirección      {op:'uwb', p:0, s}  no puedo, o ya terminé
 * Un teléfono que no lo entiende no contesta: a los tres intentos se deja, y la búsqueda sigue con Bluetooth y GPS como siempre.
 * Aquí no se pinta nada. La radio la lleva UwbSesion.kt, que además se apaga sola.
 */
import { ccSeeking, ccSoughtBy, ccSetUwb, ccUwbSend } from './concierto.js';

export var UWB_ON = true;
var ESPERA_MS = 20000, OTRA_MS = 30000, INTENTOS = 3, FRESCA_MS = 3000;
var HEX4 = /^(?!0000|ffff)[0-9a-f]{4}$/, HEX32 = /^[0-9a-f]{32}$/;
var _ses = null;            // la única sesión: { nx, g, s, busca, abierta, hasta, p (lo acordado), med }
var _tries = new Map();     // a quién busco → { n, luego, t0 (de esa búsqueda) }
var _oye = false;
var _dg = null;              // para el diagnóstico: { no: por qué no se midió } o { m, az }, lo último

function _pl() { var p = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; return p && typeof p.uwb === 'function' ? p : null; }
function _hex(n) { var b = crypto.getRandomValues(new Uint8Array(n)); return Array.from(b, function(x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
function _dir(no) { var a; do { a = _hex(2); } while (!HEX4.test(a) || a === no); return a; }
function _oculta() { return typeof document !== 'undefined' && document.hidden === true; }
function _puede() { return _pl().uwb({ op: 'puede' }).then(function(r) { if (r && r.ok) return r; _no((r && r.why) || 'error'); return null; }, function() { _no('error'); return null; }); }
function _no(why) { if (!_dg || _dg.no) _dg = { no: why }; } // si alguna vez midió, eso es lo que se cuenta
function _tiene(l, x) { return Array.isArray(l) && l.indexOf(x) >= 0; }

function _escucha() {
  if (_oye) return;
  _oye = true;
  _pl().addListener('onUwb', function(e) {
    if (!_ses || !e || e.s !== _ses.s) return;
    if (e.fin) { _fin(false, true); return; }
    if (typeof e.m === 'number' && e.m >= 0) _ses.med = { m: e.m, az: typeof e.az === 'number' ? e.az : null, at: Date.now() };
    else return;
    _dg = { m: e.m, az: !!(_dg && _dg.az && _dg.s === e.s) || typeof e.az === 'number', s: e.s };
  });
  document.addEventListener('visibilitychange', function() { if (_oculta()) _fin(); });
  window.addEventListener('nexo:cc', _revisa); // terminó la búsqueda, por lo que sea
}
function _vale(x) { return x.busca ? !!ccSeeking(x.nx) : ccSoughtBy().some(function(b) { return b.nx === x.nx; }); }
function _revisa() { if (_ses && !_vale(_ses)) _fin(); }
// Apaga y se lo dice al otro (callado: el que ya se fue fue él). ya: el nativo ya cerró
function _fin(callado, ya) {
  var x = _ses; if (!x) return;
  _ses = null;
  if (x.busca) { var i = _tries.get(x.nx); if (i) { i.luego = Date.now() + OTRA_MS; if (x.med) i.n = 0; } } // ya se midieron: si se separan o se apaga la pantalla, al volver se intenta de nuevo
  if (x.abierta && !ya) { try { _pl().uwb({ op: 'cerrar', s: x.s }).catch(function() {}); } catch (e) {} }
  if (!callado) ccUwbSend(x.nx, x.g, { p: 0, s: x.s });
}
function _abre(x, suya) {
  x.abierta = true;
  var p = x.p; x.p = null; // la clave no se queda aquí
  return _pl().uwb({ op: 'abrir', s: x.s, inicia: x.busca, mia: x.mia, suya: suya, k: p.k, c: p.c, q: p.q, az: !!p.az })
    .then(function(r) { if (!(r && r.ok)) _no((r && r.why) || 'error'); return !!(r && r.ok); }, function() { _no('error'); return false; })
    .then(function(ok) { if (!ok && _ses === x) { x.abierta = false; _fin(); } return ok && _ses === x; });
}

/** Cada segundo, con la pantalla de buscar abierta. cerca: ya llega su señal de Bluetooth. */
export function uwbTick(nx, g, cerca) {
  if (!UWB_ON || !_pl()) return;
  var now = Date.now();
  if (_ses) { if (!_ses.abierta && now >= _ses.hasta) { _no('no contesta'); _fin(); } return; }
  var b = ccSeeking(nx), i = _tries.get(nx); if (!b) return;
  if (!i || i.t0 !== b.t0) i = { n: 0, luego: 0, t0: b.t0 }; // otra búsqueda: de cero
  if (!cerca || _oculta() || i.n >= INTENTOS || now < i.luego) return;
  _tries.set(nx, i); i.n++; i.luego = now + OTRA_MS;
  _escucha();
  var x = _ses = { nx: nx, g: g, s: 1 + (parseInt(_hex(4), 16) % 0x7ffffffe), busca: true, abierta: false, hasta: now + ESPERA_MS, mia: _dir(), p: null, med: null };
  _puede().then(function(h) {
    if (_ses !== x) return;
    var c = h && (_tiene(h.c, 9) ? 9 : _tiene(h.c, 5) ? 5 : 0), qs = h && Array.isArray(h.q) ? h.q.filter(function(q) { return q >= 9 && q <= 12; }) : [];
    if (!c || !qs.length) { if (h) _no('canal'); _ses = null; i.n = INTENTOS; return; } // este teléfono no puede: no se vuelve a mirar en esta búsqueda
    x.p = { k: _hex(16), c: c, q: qs[parseInt(_hex(1), 16) % qs.length], az: h.az };
    ccUwbSend(nx, g, { p: 1, s: x.s, a: x.mia, k: x.p.k, c: x.p.c, q: x.p.q });
  });
}
/** La última medida, si es de ahora: { m: metros, az: grados a la derecha de donde apunta el teléfono (o null), at } */
export function uwbNow(nx) { var d = _ses && _ses.nx === nx && _ses.med; return d && Date.now() - d.at < FRESCA_MS ? d : null; }

// Lo que llega del otro (concierto.ccOnAction: ya comprobado que es del grupo y que los dos estamos en el modo)
function _llega(nx, g, m) {
  if (!UWB_ON || !_pl() || !(m.s > 0)) return;
  var mia = _ses && _ses.nx === nx && _ses.s === m.s;
  if (m.p === 0) { if (mia) { if (_ses.busca && !_ses.abierta) { _tries.get(nx).n = INTENTOS; _no('el otro no puede'); } _fin(true); } return; } // i18n-ok: diagnóstico
  if (m.p === 2) { if (mia && _ses.busca && !_ses.abierta && _ses.p && HEX4.test(m.a) && m.a !== _ses.mia) _abre(_ses, m.a); return; }
  if (m.p !== 1 || mia || !HEX4.test(m.a) || !HEX32.test(m.k)) return;
  var x = { nx: nx, g: g, s: m.s, busca: false, abierta: false, hasta: Date.now() + ESPERA_MS, mia: _dir(m.a), p: { k: m.k, c: m.c, q: m.q }, med: null };
  if (!_vale(x)) return; // no me está buscando
  if (_ses && _ses.nx === nx && !_ses.busca) _fin(true); // empieza otra vez: vale la nueva
  if (_ses || _oculta()) { ccUwbSend(nx, g, { p: 0, s: m.s }); return; }
  _escucha(); _ses = x;
  _puede().then(function(h) {
    if (_ses !== x) return;
    if (!h || !_tiene(h.c, m.c) || !_tiene(h.q, m.q)) { _fin(); return; }
    _abre(x, m.a).then(function(ok) { if (ok) ccUwbSend(nx, g, { p: 2, s: x.s, a: x.mia }); });
  });
}
/** Al ENTRAR al modo, tras el de ubicación: el permiso de medir. Solo pregunta con Android 16 o más y el chip; si no, no sale nada. */
export function uwbAsk() {
  if (!UWB_ON || !_pl()) return Promise.resolve();
  return _pl().uwb({ op: 'permiso' }).then(function(r) { if (!(r && r.ok)) _no((r && r.why) || 'error'); }, function() { _no('error'); });
}
function _diag() { return !_dg ? '' : ' · metros: ' + (_dg.no ? 'no (' + _dg.no + ')' : 'midió, ' + _dg.m.toFixed(1) + ' m, ' + (_dg.az ? 'con' : 'sin') + ' ángulo'); } // i18n-ok: diagnóstico
ccSetUwb(_llega, uwbAsk, _diag);

/** [pruebas] */
export function _uwbReset() { _ses = null; _tries.clear(); }
