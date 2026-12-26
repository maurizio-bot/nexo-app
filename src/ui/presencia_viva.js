/**
 * D-10 (dueño 17-11 y 22-12): «escribiendo…», «en línea» y «última vez» debajo del nombre, en los chats de dos. Encendido de entrada, se
 * apaga en Ajustes → Privacidad y es RECÍPROCO: apagado, ni sale nada mío ni veo lo de nadie.
 *
 * Cómo: al abrir un chat se le pregunta al otro teléfono (q:1). Solo contesta si lo tiene encendido y la app a la vista (v:1), y durante
 * OYE_MS avisa a quien preguntó cuando deja de estarlo (v:0). Si lo tiene apagado contesta no:1 y aquí se olvida lo que se sabía. No se avisa
 * a todos los contactos cada vez que se abre la app: solo a quien tiene mi chat abierto. «Escribiendo» (e:1) sale como mucho cada CADA_MS y
 * solo a quien preguntó o contestó hace poco. F-204 (dueño 26-12: «si dejo de escribir sigue ahí tecleando»): a los PARA_MS sin teclas, al
 * borrarlo todo o al salir del chat sale «ya no» (e:0) y allí se quita enseguida; ESCRIBE_MS queda por si ese aviso se pierde.
 * Va como paquete de CONTROL sellado para él ({ type:'pv', c: C1 }, e2e_ctl.js: prueba quién lo manda y no se puede repetir), no como un
 * mensaje: sin ✓✓, sin reintentos, sin buzón (por internet caduca en 2 min y no da el toque) y solo por el camino directo que elegiría un
 * texto ahora mismo. Si no sale, se pierde. Solo a quien dice entenderlo (kx «pv»).
 */
import { t, getLang } from './i18n.js';
import { _normId, _getBLEContacts, _saveBLEContacts } from './ble_helpers.js';
import { _getCurrentContactId } from './chat_format.js';
import { isBlocked } from './bloqueo.js';
import { e2eOpenControl, e2ePeerC1, e2eSealControl } from '../vault/e2e_proto.js';

var KEY = 'nexo_presencia', FILE = 'nexo_presencia.json', NX_RE = /^nx[0-9a-z]{8}$/;
export var CADA_MS = 8000, CADA_NET_MS = 15000, PARA_MS = 3000, OTRA_NET_MS = 10000, ESCRIBE_MS = 20000, OYE_MS = 10 * 60000, LINEA_MS = 3 * 60000, PREGUNTA_MS = 60000, SABE_MS = 100000, VIEJO_MS = 45000;
var LIMITE_MS = 120000; // con los relés limitando, lo de aquí calla: cada «no» retrasaba 60 s mi aviso de presencia (simulador.js S5, rev/eb381bd)
var MTU_MIN = 100; // con el Bluetooth más lento un aviso ocuparía ~1 s de radio y retrasaría los mensajes
var _de = new Map();    // contacto → { v: hora en que dijo estar, esc: escribiendo hasta, at: última vez, sabe: hora de su última señal, no }
var _oye = new Map();   // contacto → cuándo me preguntó (le aviso de lo mío durante OYE_MS)
var _escAt = new Map(), _pregAt = new Map();
var _tec = { nx: '', t: null }, _e1At = new Map(), _finT = null; // F-204: en qué chat ven que escribo, la espera de la última tecla, y cuándo salió el último e:1
var _preg = new Map();  // contacto → marca de mi última pregunta: la respuesta la repite (r) y así se sabe que es de ahora, sin mirar su reloj
var _noDicho = new Set(); // con lo mío apagado, a quién ya se lo dije (una vez: contestar cada pregunta diría que la app está viva)
var _leido = false, _puesto = false, _saveT = null, _mandados = 0;

export function presenciaOn() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
function _bi() { return typeof window !== 'undefined' ? window.bleInterface : null; }
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _vista() { return typeof document === 'undefined' || document.visibilityState !== 'hidden'; }
function _d(nx) { var d = _de.get(nx); if (!d) { d = { v: 0, esc: 0, at: 0, sabe: 0, no: 0 }; _de.set(nx, d); } return d; }
function _pinta() { try { if (typeof window.NEXO_pintaSubtitulo === 'function') window.NEXO_pintaSubtitulo(); } catch (e) {} }

// La última vez de cada uno queda en el teléfono, cifrada como lo demás (archivo del plugin)
function _guarda() {
  if (_saveT) return;
  _saveT = setTimeout(function() {
    _saveT = null;
    var p = _pl(), o = {};
    _de.forEach(function(d, nx) { if (d.at && !d.no) o[nx] = d.at; });
    if (_leido && p && typeof p.saveToFile === 'function') Promise.resolve(p.saveToFile({ filename: FILE, content: JSON.stringify({ at: o }) })).catch(function() {});
  }, 2000);
}

function _c(nx) { return NX_RE.test(nx) && !isBlocked(nx) ? (_getBLEContacts() || []).find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }) || null : null; }
// Su kx dice que lo entiende: se recuerda en el contacto
export function presenciaSabe(from, si) {
  var l = _getBLEContacts() || [], nx = _normId(from), c = l.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
  if (!c || !!c.pv === !!si) return;
  if (si) c.pv = 1; else delete c.pv;
  _saveBLEContacts(l);
  if (si && nx === _normId(_getCurrentContactId())) setTimeout(function() { _pregunta(nx, true); }, 500);
}

// El enlace directo por el que saldría un texto ahora ({ id, net }), o null
function _camino(nx) {
  var b = _bi();
  try {
    var r = b && typeof b._rutaElegir === 'function' ? b._rutaElegir(nx, 'text') : null, car = r && r.e.orden[0];
    if (!r || !r.id || !/^(lan|ble|net)$/.test(car) || (car === 'net' && (b.net.viaBridge(nx) || b.net.todosLimitan(LIMITE_MS)))) return null;
    if (car === 'ble') { var m = typeof b.getMtu === 'function' ? b.getMtu(r.id) : 0; if (m > 0 && m < MTU_MIN) return null; }
    return { id: r.id, net: car === 'net' };
  } catch (e) { return null; }
}
function _manda(nx, campos) {
  var b = _bi(), c = _c(nx), cam = c && c.pv && c.publicKey && !c.pendingKey && !c.netHold && !c.pkConflict ? _camino(nx) : null, yo = _normId(b && b.localNexoId);
  if (!cam || !yo || (cam.net && !_vista())) return false; // oculta y por internet, nada: llegaría tras el «me voy» y me dejaría en línea (presenciae2e.js E2)
  _mandados++;
  e2eSealControl('pv', yo, nx, c.publicKey, campos).then(function(s) { return b._sendMessageNative(cam.id, JSON.stringify({ v: 1, type: 'pv', from: yo, c: s }), null); }).catch(function() {});
  return true;
}

// Llega un paquete 'pv' (ble_receive): vale solo si lo selló, para mí, la clave guardada de ese contacto
export function presenciaRecibe(p) {
  var nx = _normId(p && p.from), c = _c(nx), b = _bi();
  if (!c || !c.publicKey || typeof p.c !== 'string') return;
  e2eOpenControl('pv', nx, _normId(b && b.localNexoId), p.c, { fromPub: c.publicKey, c1: e2ePeerC1(nx), noE1: true }).then(function(r) { presenciaLlega(nx, r.obj || {}, r.ts); }).catch(function() {});
}

function _pregunta(nx, forzar) {
  var now = Date.now();
  if (!presenciaOn() || !_vista() || !_c(nx) || (!forzar && (_hace(_pregAt.get(nx), now) < PREGUNTA_MS || _apagado(nx)))) return;
  // F-191: por internet cada pregunta y su respuesta son sobres en cada relé: si sé que está (lo dijo o preguntó él hace < SABE_MS) no hace falta otra,
  // salvo cada OYE_MS / 2 (para que me siga avisando de lo suyo). Sin respuesta, al minuto como siempre: antes de que «en línea» se apague (LINEA_MS)
  var d = _de.get(nx);
  if (!forzar && d && d.v && _hace(d.sabe, now) < SABE_MS && _hace(_pregAt.get(nx), now) < OYE_MS / 2) { var cam = _camino(nx); if (cam && cam.net) return; }
  var n = Math.floor(Math.random() * 1e9) + 1;
  if (_manda(nx, { q: 1, n: n })) { _pregAt.set(nx, now); _preg.set(nx, n); }
}
// Lo que pasó desde entonces; con el reloj de este teléfono atrasado después, como si fuera hace mucho (si no, callaría hasta alcanzarlo)
function _hace(at, now) { return at && now >= at ? now - at : Infinity; }
function _apagado(nx) { var d = _de.get(nx); return !!(d && d.no); } // lo tiene apagado: nada mío para él
function _diNo(nx) { if (!_noDicho.has(nx) && _manda(nx, { no: 1 })) _noDicho.add(nx); }
function _aQuienOye(campos) { var now = Date.now(); _oye.forEach(function(at, nx) { if (now - at < OYE_MS && !_apagado(nx)) _manda(nx, campos); else _oye.delete(nx); }); }

// Se está escribiendo en el chat abierto (lo llama la caja de texto)
export function presenciaEscribe(nx, texto) {
  nx = _normId(nx);
  if (!presenciaOn() || !NX_RE.test(nx)) return;
  var now = Date.now(), d = _de.get(nx), sabe = (d && !d.no && now - d.sabe < OYE_MS) || now - (_oye.get(nx) || 0) < OYE_MS;
  if (!sabe) return;
  if (!texto) { _escAt.delete(nx); _para(nx, 700); return; } // enviado: allí lo quita el mensaje (nexo:msg:sent lo cancela); borrado: se dice
  if (_tec.nx === nx) _para(nx, PARA_MS);
  var net = !!(_camino(nx) || {}).net;
  if (_hace(_escAt.get(nx), now) < (net ? CADA_NET_MS : CADA_MS) || (net && _hace(_e1At.get(nx), now) < OTRA_NET_MS)) return; // por internet, sin cansar a los relés
  if (_manda(nx, { e: 1 })) { if (_tec.nx && _tec.nx !== nx) _yaNo(); _escAt.set(nx, now); _e1At.set(nx, now); _tec.nx = nx; _para(nx, PARA_MS); }
}
// Una sola espera, que empieza de nuevo con cada tecla
function _para(nx, ms) { if (_tec.nx !== nx) return; clearTimeout(_tec.t); _tec.t = setTimeout(_yaNo, ms); }
function _yaNo() { var nx = _tec.nx; clearTimeout(_tec.t); _tec.nx = ''; if (!nx) return; _escAt.delete(nx); if (presenciaOn()) _manda(nx, { e: 0 }); }
function _nada() { clearTimeout(_tec.t); _tec.nx = ''; } // ya lo sabe de otra forma (el mensaje, o que salí de la app)

// act: lo que dice; ts: la hora de SU reloj. La diferencia entre los dos relojes se aprende cuando contesta a mi última pregunta (r) y de su
// paquete más rápido desde entonces; sin haberla aprendido, lo que llega no dice nada de ahora (pudo salir hace rato)
export function presenciaLlega(nx, act, ts) {
  var now = Date.now();
  if (!_c(nx)) return;
  if (!presenciaOn()) { if (act.q === 1) _diNo(nx); return; }
  var d = _d(nx), suya = Number(ts) || now, dif = now - suya, contesta = !!act.r && act.r === _preg.get(nx);
  if (act.no === 1) { d.no = 1; d.v = d.esc = d.at = d.sabe = 0; _oye.delete(nx); _escAt.delete(nx); _guarda(); _pinta(); return; }
  if (act.q !== 1 && act.v !== 0 && act.v !== 1 && act.e !== 1 && act.e !== 0) return;
  if (contesta) { d.dif = dif; d.ts = suya; _preg.delete(nx); } else if (d.dif !== undefined && dif < d.dif) d.dif = dif;
  var tardo = d.dif === undefined ? Infinity : dif - d.dif, fresco = tardo < VIEJO_MS, at = now - tardo;
  d.no = 0; d.sabe = now;
  if (at > d.at) { d.at = at; _guarda(); }
  if (suya >= (d.ts || 0)) { // lo que llega desordenado no deshace lo último que dijo
    d.ts = suya;
    if (act.v === 0) d.v = d.esc = 0; else if (fresco) d.v = now;
    if (act.e === 0) d.esc = 0; else if (fresco && act.e === 1) { d.esc = now + ESCRIBE_MS; clearTimeout(_finT); _finT = setTimeout(_pinta, ESCRIBE_MS + 50); } // sin el «ya no», se quita a su hora y no en la vuelta de 5 s
  }
  if (act.q === 1) { _oye.set(nx, now); if (_vista()) _manda(nx, { v: 1, r: Number(act.n) || 0 }); }
  // no se sabe si es de ahora (cambió su reloj o el mío, o aún no contestó a nada): con su chat abierto se le pregunta ya, no al minuto
  if (!fresco && nx === _normId(_getCurrentContactId()) && _hace(_pregAt.get(nx), now) > 5000) _pregunta(nx, true);
  _pinta();
}

// ¿Está escribiendo? El pulpito junto al nombre (pulpito.js); debajo del nombre sigue «en línea»
export function presenciaEscribiendo(nx, now) {
  nx = _normId(nx);
  var d = _de.get(nx);
  return !!(presenciaOn() && d && !d.no && d.esc > (now || Date.now()) && !isBlocked(nx));
}
// Lo que va debajo del nombre ('' = nada)
export function presenciaTexto(nx, now) {
  nx = _normId(nx); now = now || Date.now();
  var d = _de.get(nx);
  if (!presenciaOn() || !d || d.no || isBlocked(nx)) return '';
  var q = _bi(), p = q && q.net && q.net.peers && q.net.peers.get(nx);
  if (d.v && now - d.v < LINEA_MS && !(p && p.presFue >= d.v)) return t('viva_linea', 'en línea');
  return d.at ? t('viva_ultima', 'última vez: {t}').replace('{t}', _cuando(d.at, now)) : '';
}
function _cuando(at, now) {
  var d = new Date(at), l = getLang() === 'pt' ? 'pt-BR' : getLang(), hoy = d.toDateString() === new Date(now).toDateString(), h = { hour: '2-digit', minute: '2-digit' };
  try { return hoy ? d.toLocaleTimeString(l, h) : d.toLocaleString(l, Object.assign({ day: 'numeric', month: 'short' }, h)); } catch (e) { return d.toLocaleTimeString(); }
}

export function setPresencia(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
  _noDicho.clear();
  if (!on) {
    _pregAt.forEach(function(at, nx) { if (!_oye.has(nx)) _oye.set(nx, at); });
    var now = Date.now(); _oye.forEach(function(at, nx) { if (now - at < OYE_MS && !_apagado(nx)) _diNo(nx); });
    [_oye, _de, _escAt, _pregAt, _preg].forEach(function(m) { m.clear(); }); _guarda();
  } else _pregunta(_normId(_getCurrentContactId()), true);
  _pinta();
  try { window.dispatchEvent(new CustomEvent('nexo:presencia')); } catch (e) {} // F-165: busca_mio.js
}

export function presenciaInit() {
  if (_puesto) return;
  _puesto = true;
  var p = _pl();
  if (p && typeof p.loadFromFile === 'function') Promise.resolve(p.loadFromFile({ filename: FILE })).then(function(r) {
    _leido = true;
    var o = r && r.exists && r.content ? JSON.parse(r.content) : null;
    if (o && o.at && presenciaOn()) Object.keys(o.at).forEach(function(nx) { if (NX_RE.test(nx)) { var d = _d(nx); if (!d.no && Number(o.at[nx]) > d.at) d.at = Number(o.at[nx]); } });
  }).catch(function() {});
  var abierto = function() { return _normId(_getCurrentContactId()); };
  window.addEventListener('nexo:ble:openChat', function(e) { var nx = _normId(e && e.detail && e.detail.contactId); setTimeout(function() { if (abierto() === nx) _pregunta(nx, true); }, 300); });
  window.addEventListener('nexo:ble:peerReady', function(e) { var nx = _normId(e && e.detail && e.detail.nexoId); if (nx && nx === abierto()) setTimeout(function() { _pregunta(nx, true); }, 1500); });
  window.addEventListener('nexo:ble:messageReceived', function(e) { var d = e && e.detail; var v = d && !d.groupId && String(d.content || '').indexOf('"nexo_act"') < 0 ? _de.get(_normId(d.senderNexoId || d.deviceUUID)) : null; if (v && v.esc) { v.esc = 0; _pinta(); } }); // ya lo mandó
  var olvida = function(nx) { [_oye, _de, _escAt, _pregAt, _preg].forEach(function(m) { m.delete(nx); }); _guarda(); };
  window.addEventListener('nexo:ble:closeChat', _yaNo); // F-204: salió del chat a medias
  window.addEventListener('nexo:block', function(e) { olvida(_normId(e && e.detail && e.detail.id)); });
  window.addEventListener('nexo:ble:contactRemoved', function(e) { olvida(_normId(e && e.detail && e.detail.nexoId)); });
  window.addEventListener('nexo:msg:sent', function(e) { _nada(); _e1At.clear(); _escAt.delete(_normId(e && e.detail && e.detail.cid)); }); // sigue escribiendo: que se vea enseguida
  document.addEventListener('visibilitychange', function() { if (!_vista()) _nada(); if (!presenciaOn()) return; _pregAt.forEach(function(at, nx) { if (!_oye.has(nx) && !_apagado(nx)) _oye.set(nx, at); }); _aQuienOye({ v: _vista() ? 1 : 0 }); if (_vista()) _pregunta(abierto()); });
  // con un chat abierto: sigue en línea mientras contesta, y lo que caduca («escribiendo…») se quita
  setInterval(function() { var nx = abierto(); if (!nx || !_vista() || !document.body.classList.contains('chat-view-active')) return; _pregunta(nx); _pinta(); }, 5000);
  window.NEXO_vivaLlega = function(nx, act, ts) { presenciaLlega(_normId(nx), act, ts); }; window.NEXO_vivaMandados = function() { return _mandados; }; // pruebas
}
