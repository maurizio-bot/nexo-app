// chats_ocultos.js — D-11 (dueño 25-12): qué chats están ocultos y con qué dibujo se abren. Es ocultar, no cifrar aparte: los mensajes siguen
// llegando y guardándose como siempre; lo que cambia es que ninguna pantalla los nombra hasta hacer el dibujo.
//  · Cada dibujo abre su grupo de chats. Del dibujo solo se guarda un resumen con sal (Argon2id, el del PIN de Fénix), nunca el trazo ni el lugar.
//  · Un dibujo malo no dice nada; tras 5 seguidos hay una espera que también calla. Los fallos se olvidan a los 10 min sin otro: un garabato
//    hecho sin querer al mover la lista no puede dejar fuera a su dueño.
//  · Abiertos, solo en memoria: al cerrar la app o salir se cierran.
//  · Antes de poder leer el archivo no se afirma que no hay ocultos (ocultosListos) ni se escribe encima. Aquí nunca se escribe un ID en el registro.
import { storeGuard } from '../vault/carga_segura.js';
export var OCULTOS_FILE = 'nexo_ocultos.json';
var ID_RE = /^(nx|gr)[0-9a-z]{8}$/, SAL_RE = /^[0-9a-f]{32}$/, HASH_RE = /^[0-9a-f]{64}$/;
var FALLOS = 5, ESPERA = 30000, ESPERA_MAX = 300000, OLVIDA = 600000, SIN_LEER_MAX = 4;
var _sal, _g, _lk, _ab, _olvida, _guard, _cola, _reloj = Date.now;
function _cero() { _sal = ''; _g = []; _lk = { n: 0, until: 0, seen: 0 }; _ab = null; _olvida = false; _dicho = ''; _cola = Promise.resolve(); _guard = storeGuard(OCULTOS_FILE, function() { _save(); }); }
_cero();
function _n(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _hex(u) { return Array.from(u, function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _save() { // → true si quedó guardado
  var p = _plugin();
  if (!p || typeof p.saveToFile !== 'function' || _guard.hold()) return Promise.resolve(false);
  try {
    return Promise.resolve(p.saveToFile({ filename: OCULTOS_FILE, content: JSON.stringify({ v: 1, s: _sal, g: _g, lk: _lk, savedAt: Date.now() }) })).then(function() { return true; }, function() { return false; });
  } catch (e) { return Promise.resolve(false); }
}
// Lo que sabe la parte nativa, para callarlos también sin la app. Nunca antes de haber leído el archivo: le diría que no hay ninguno.
var _dicho;
function _pushNative() {
  var p = _plugin(); if (!p || typeof p.setMutedChats !== 'function' || !_guard.ok) return;
  var l = []; _g.forEach(function(g) { g.ids.forEach(function(id) { l.push({ id: id, vib: g.vib }); }); });
  var o = { ocultos: l, ocultosAb: _ab ? _ab.ids.slice() : [] }, s = JSON.stringify(o); if (s === _dicho) return;
  _dicho = s; try { Promise.resolve(p.setMutedChats(o)).catch(function() { if (_dicho === s) _dicho = ''; }); } catch (e) { _dicho = ''; }
}
function _avisa() { _pushNative(); try { window.dispatchEvent(new CustomEvent('nexo:ocultos')); } catch (e) {} }
// Los cambios, de uno en uno: el resumen tarda y dos a la vez se pisarían
function _enOrden(f) { var r = _cola.then(f); _cola = r.catch(function() {}); return r; }
async function _resumen(codigo) {
  if (!_sal) _sal = _hex(window.crypto.getRandomValues(new Uint8Array(16)));
  var F = await import('../fenix/fenix_regla.js'), k = await F.fxPinKey('NEXO-OCULTOS|' + codigo, _sal, F.FX_PIN_A2); // aquí y no arriba: a este módulo lo carga también el núcleo de las llamadas
  return k ? _hex(k) : '';
}
function _grupoDe(id) { var k = _n(id); return _g.find(function(g) { return g.ids.indexOf(k) >= 0; }) || null; }
function _saca(k) { _g.forEach(function(g) { g.ids = g.ids.filter(function(x) { return x !== k; }); }); _g = _g.filter(function(g) { return g.ids.length > 0; }); if (_ab && _g.indexOf(_ab) < 0) _ab = null; }
function _copia() { return { g: JSON.stringify(_g), ab: _ab ? _ab.h : '' }; }
function _vuelve(c) { _g = JSON.parse(c.g); _ab = (c.ab && _g.find(function(g) { return g.h === c.ab; })) || null; }

/** ¿Se sabe ya qué chats están ocultos? Mientras no, la lista espera (si el archivo no se deja leer tras varios intentos, no se queda sin lista). */
export function ocultosListos() { return !_guard.started || _guard.ok || _guard.tries >= SIN_LEER_MAX; }
/** ¿Es un chat oculto? (abiertos o no: en las pantallas de siempre nunca sale) */
export function esOculto(id) { return !!_grupoDe(id); }
/** Los que se pueden nombrar en una pantalla. idDe(c): su id (si no se da, el de un contacto o un grupo). */
export function sinOcultos(l, idDe) {
  var listos = ocultosListos();
  return (l || []).filter(function(c) { return listos && !esOculto(idDe ? idDe(c) : c && (c.nexoId || c.deviceUUID || c.id)); });
}
/** ¿Es un chat oculto y los suyos están cerrados? (con ellos cerrados no avisa ni suena) */
export function ocultoCerrado(id) { var g = _grupoDe(id); return !!g && g !== _ab; }
/** Los ids de los que están abiertos, o null si están cerrados. */
export function ocultosAbiertos() { return _ab ? _ab.ids.slice() : null; }
export function cerrarOcultos() { if (!_ab) return; _ab = null; _avisa(); }

/** Oculta el chat con ese dibujo: con uno ya usado va con los de antes; con otro abre un grupo aparte. → true solo si quedó guardado. */
export function ocultarChat(id, codigo) {
  return _enOrden(async function() {
    var k = _n(id); if (!ID_RE.test(k) || !codigo || !_guard.ok) return false;
    var h = await _resumen(codigo); if (!h) return false;
    var c = _copia(), g = _g.find(function(x) { return x.h === h; });
    if (!g) { g = { h: h, ids: [], vib: false }; _g.push(g); }
    if (g.ids.indexOf(k) < 0) { g.ids.push(k); _g.forEach(function(x) { if (x !== g) x.ids = x.ids.filter(function(y) { return y !== k; }); }); _saca(''); }
    if (!(await _save())) { _vuelve(c); return false; }
    _avisa(); return true;
  });
}
/** El dibujo hecho en la app: abre los suyos y devuelve true; si no es de nadie (o toca esperar), false y nada más. */
export function abrirOcultos(codigo) {
  return _enOrden(async function() {
    if (!codigo || !_guard.ok || !_g.length) return false;
    var now = _reloj(); if (_lk.until > Math.max(now, _lk.seen || 0)) return false; // toca esperar (misma regla que fxPinFalta)
    var h = await _resumen(codigo), g = h && _g.find(function(x) { return x.h === h; });
    if (g) { _ab = g; if (_lk.n) { _lk = { n: 0, until: 0, seen: 0 }; _save(); } _avisa(); return true; }
    var n = (_lk.n && now - _lk.seen < OLVIDA ? _lk.n : 0) + 1;
    _lk = { n: n, until: n >= FALLOS ? now + Math.min(ESPERA * Math.pow(2, Math.min(n - FALLOS, 8)), ESPERA_MAX) : 0, seen: now };
    await _save(); return false;
  });
}
/** Con los suyos abiertos: otro dibujo para ese grupo (si ya es el de otro grupo, se juntan). */
export function cambiarDibujo(codigo) {
  return _enOrden(async function() {
    if (!_ab || !codigo || !_guard.ok) return false;
    var h = await _resumen(codigo); if (!h || !_ab) return false;
    var c = _copia(), otro = _g.find(function(x) { return x.h === h && x !== _ab; });
    if (otro) { _ab.ids = _ab.ids.concat(otro.ids); _g = _g.filter(function(x) { return x !== otro; }); }
    _ab.h = h;
    if (!(await _save())) { _vuelve(c); return false; }
    _avisa(); return true;
  });
}
/** Vuelve a la lista de siempre. Un grupo sin chats no deja rastro de su dibujo. */
export function mostrarChat(id) { return _enOrden(async function() { var k = _n(id); if (!_guard.ok || !_grupoDe(k)) return false; _saca(k); var ok = await _save(); _avisa(); return ok; }); }
/** Se borró el contacto o se dejó el grupo: su marca se va con él. [nuevo]: su chat pasó a ese (el mismo teléfono, reinstalado) y ese queda oculto igual. */
export function quitarOculto(id, nuevo) {
  return _enOrden(async function() {
    var k = _n(id), n = _n(nuevo), g = _grupoDe(k); if (!_guard.ok || !g) return false;
    if (ID_RE.test(n) && !_grupoDe(n)) g.ids.push(n);
    _saca(k); var ok = await _save(); _avisa(); return ok;
  });
}
/** Con los suyos abiertos: que un mensaje de ellos dé un toque de vibración, sin nada en pantalla (de fábrica, no). */
export function vibrarAvisos(on) { if (!_ab) return Promise.resolve(false); _ab.vib = !!on; _avisa(); return _save(); }
/** Sin nada en pantalla ni que suene: oculto y cerrado, o la app no está a la vista. */
export function ocultoMudo(id) { return ocultoCerrado(id) || (esOculto(id) && typeof document !== 'undefined' && document.visibilityState === 'hidden'); }
/** Lo que se puede tener en pantalla en este momento: fuera lo oculto que esté cerrado (dentro de «Solo tú» sí sale). */
export function aLaVista(l, idDe) { var listos = ocultosListos(); return (l || []).filter(function(x) { return listos && !ocultoCerrado(idDe(x)); }); }
/** La app abre el selector o la cámara del teléfono: que la tape no es salir de ella (ocultos_ui.js) */
var _propia = 0;
export function salidaPropia() { _propia = Date.now(); }
export function fueSalidaPropia() { var x = Date.now() - _propia; _propia = 0; return x >= 0 && x < 5000; }
export function ocultoVibra(id) { var g = _grupoDe(id); return !!(g && g.vib); }
/** Al recuperar la cuenta con Fénix todos vuelven a la vista: es la única salida de un dibujo olvidado. */
export function olvidarOcultos() { _olvida = true; _g = []; _ab = null; _lk = { n: 0, until: 0, seen: 0 }; _sal = ''; _avisa(); return _save(); }

export function loadOcultos() {
  return _guard.load(_plugin(), function(d) {
    if (d && !_olvida) {
      if (SAL_RE.test(d.s || '')) _sal = d.s;
      if (_sal && Array.isArray(d.g)) d.g.forEach(function(g) {
        if (!g || !HASH_RE.test(g.h || '') || !Array.isArray(g.ids)) return;
        var ids = g.ids.map(_n).filter(function(x) { return ID_RE.test(x); }); if (ids.length) _g.push({ h: g.h, ids: ids, vib: !!g.vib });
      });
      if (d.lk && Number(d.lk.n) > 0) _lk = { n: Number(d.lk.n), until: Number(d.lk.until) || 0, seen: Number(d.lk.seen) || 0 };
    }
    _avisa();
  });
}
export function _resetForTest() { _cero(); }
export function _relojDePrueba(f) { _reloj = f; }
