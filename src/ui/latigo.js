/**
 * D-9 (dueño 22-12): LÁTIGO. Un botón con un tentáculo le da un latigazo al chat del otro: su conversación se sacude, suena y vibra. Solo
 * uno a uno. Va como un mensaje más (mismo cifrado, mismos caminos, su aviso normal): una versión vieja lee «🐙 ¡Sacudida!».
 *  - Ritmo (dueño 24-12 19:26 MX: «uno cada 0.3 segundos, hasta 3 segundos, y después una pausa de 5»): 10 en cualquier tramo de 8 s, sin
 *    límite por hora; se sienten y suenan todos. Quien los recibe pone el mismo freno (con holgura), por si el otro lleva la app cambiada;
 *  - por internet, los de una ráfaga salen juntos cada 1,5 s (un sobre), para que los relés no nos frenen; de cerca, uno a uno;
 *  - se calla por contacto (Información → «Sacudida: sin movimiento ni sonido») y con el chat silenciado o el teléfono en silencio no suena ni
 *    vibra; con «reducir movimiento» del teléfono no se mueve nada;
 *  - con el chat cerrado no pasa nada raro: es un mensaje nuevo, y al abrir el chat se sacude una vez si llegó hace poco.
 */
import { t } from './i18n.js';
import { _chatKind, _getCurrentContactId, _normId } from './chat_format.js';
import { _showInfoToast } from './ui_bits.js';
import { _sendTextTo } from './send.js';
import { isMuted } from './chat_mute.js';
import { sacaTentaculo, TRUENO_MS } from './latigo_tentaculo.js'; import { esNotas } from './notas.js';
import { haptic } from './haptics.js'; import { _isRecording } from './voice.js';
import { vaultFindContactByNexoId, vaultLoadContacts, vaultSaveContacts } from '../vault/vault_manager.js';

export var LAT_CADA_MS = 300, LAT_RAFAGA = 10, LAT_TRAMO_MS = 8000, LAT_JUNTA_MS = 1500, LAT_AL_ABRIR_MS = 10 * 60000;
var _dados = {};    // contacto → horas de los que le di (último tramo)
var _porSalir = {}; // contacto → { n, t }: los de esta ráfaga que esperan a salir juntos por internet
var _sentido = {};  // contacto → horas de los que sentí de él (último tramo)
var _fila = [], _andando = false; // los que llegan a la vez se sienten uno tras otro
var _espera = {};   // contacto → { id, at }: llegó con el chat cerrado
var NX_RE = /^nx[0-9a-z]{8}$/;

export function esLatigo(content) { var k = _chatKind(content); return !!(k && k.type === 'nexo_txt' && k.lat === 1); }
export function latigoCallado(cid) { var c = vaultFindContactByNexoId(cid); return !!(c && c.latOff); }
export function ponLatigoCallado(cid, on) { var c = vaultFindContactByNexoId(cid); if (!c) return; c.latOff = on ? 1 : 0; vaultSaveContacts(vaultLoadContacts()); }

/** Cuánto falta (ms) para poder dar otro; 0 = ya. */
export function latigoFalta(cid, ahora) {
  var l = _dados[cid] = _tramo(_dados[cid], ahora);
  return Math.max(0, l.length ? LAT_CADA_MS - (ahora - l[l.length - 1]) : 0, l.length >= LAT_RAFAGA ? LAT_TRAMO_MS - (ahora - l[l.length - LAT_RAFAGA]) : 0);
}
function _tramo(l, ahora) { return (l || []).filter(function(x) { return x <= ahora && ahora - x < LAT_TRAMO_MS; }); } // de una hora futura: el reloj se atrasó

export function daLatigo(cid) {
  cid = _normId(cid || _getCurrentContactId());
  if (!NX_RE.test(cid) || !vaultFindContactByNexoId(cid)) { _showInfoToast(t('lat_uno', 'La sacudida es entre dos personas (abre el chat de un contacto)'), 2500); return false; }
  var ahora = Date.now(), f = latigoFalta(cid, ahora);
  if (f > LAT_CADA_MS) _showInfoToast(t('lat_seg', 'Espera {n} s para otra sacudida').replace('{n}', Math.ceil(f / 1000)), 1500);
  if (f > 0) return false;
  _dados[cid].push(ahora);
  haptic('confirm'); if (!_quieto() && !_ocupado()) sacaTentaculo(null); // el suyo también sale, sin sonar ni sacudir
  var p = _porSalir[cid];
  if (p) { p.n++; return true; }
  _manda(cid);
  if (!_deCerca(cid)) _porSalir[cid] = { n: 0, t: setTimeout(function() { _salen(cid); }, LAT_JUNTA_MS) };
  return true;
}
function _manda(cid) { var txt = t('lat_txt', '🐙 ¡Sacudida!'); return _sendTextTo(cid, JSON.stringify({ type: 'nexo_txt', t: txt, lat: 1 }), txt); }
function _deCerca(cid) { try { return /^(bluetooth|wifi)/.test(window.bleInterface.linkOf(cid) || ''); } catch (e) { return false; } }
function _salen(cid) {
  var p = _porSalir[cid]; if (!p) return;
  clearTimeout(p.t); delete _porSalir[cid];
  if (!p.n) return;
  for (var i = 0; i < p.n; i++) _manda(cid); // en el mismo instante: la capa de internet los junta en un sobre
  _porSalir[cid] = { n: 0, t: setTimeout(function() { _salen(cid); }, LAT_JUNTA_MS) };
}

function _quieto() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
// El sonido que eligió el dueño (24-12: aire grave, palmada mojada en 0,40 s y burbujas), tal cual: assets/latigo.wav. Arranca con la animación;
// si tardó en cargar, entra ya empezado para que la palmada caiga en el golpe.
var _wav = null;
function _sonido(desde) {
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    var c = new AC(), fin = function() { try { c.close(); } catch (e) {} };
    if (!_wav) _wav = fetch('assets/latigo.wav').then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); });
    _wav.then(function(b) { return c.decodeAudioData(b.slice(0)); }).then(function(buf) {
      var tarde = Math.max(0, (Date.now() - desde) / 1000); if (tarde > 1) { fin(); return; }
      var s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination); s.onended = fin; s.start(0, tarde);
    }).catch(function(e) { _wav = null; fin(); console.warn('[LATIGO] sin sonido: ' + (e && e.message)); }); // i18n-ok: registro
  } catch (e) {}
}
// Como esté el teléfono (dueño 24-12): con sonido, suena Y vibra; en vibración, solo vibra; en silencio o No molestar, solo se ve.
// La vibración va en el golpe (`falta` ms); el sonido, desde el principio.
function _suena(falta) {
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE, desde = Date.now();
  var ya = function(m) {
    if (m === 'silent') return; if (m !== 'vibrate') _sonido(falta ? desde : desde - 380); // sin tentáculo que esperar, directo a la palmada
    setTimeout(function() { if (_ocupado()) return; haptic('reject'); setTimeout(function() { haptic('reject'); }, 180); }, Math.max(0, falta - (Date.now() - desde)));
  };
  if (!pl || typeof pl.ringerMode !== 'function') { ya('normal'); return; }
  Promise.resolve(pl.ringerMode()).then(function(r) { ya(r && r.dnd ? 'silent' : (r && r.mode) || 'normal'); }, function() { ya('normal'); });
}

// En una llamada o grabando una nota de voz, el chasquido se metería en la voz: solo se sacude
export function _ocupado() {
  try { var b = window.bleInterface, s = b && b.calls && typeof b.calls.state === 'function' ? b.calls.state() : null; return _isRecording || !!(s && s.nx) || !!(b && b.gcall && b.gcall.gc); } catch (e) { return false; }
}
function _sacude(cid) {
  var ahora = Date.now(), l = _sentido[cid] = _tramo(_sentido[cid], ahora);
  if (latigoCallado(cid) || l.length >= LAT_RAFAGA * 1.5) return false;
  l.push(ahora); _fila.push(cid); if (!_andando) _sigue();
  return true;
}
function _sigue() {
  var cid = _fila.shift(); while (cid && (!_aLaVista(cid) || latigoCallado(cid))) cid = _fila.shift(); // salió del chat: los que quedaban, no
  _andando = !!cid; if (!cid) return;
  _uno(cid); setTimeout(_sigue, LAT_CADA_MS);
}
function _uno(cid) {
  var libre = !_ocupado(), sale = !_quieto() && libre && sacaTentaculo(function() { _mueve(cid); }); // con menos movimiento, en llamada o grabando: sin tentáculo
  if (libre && !isMuted(cid)) _suena(sale ? TRUENO_MS : 0);
  if (!sale) _mueve(cid);
  console.log('[LATIGO] El chat de ' + cid + ' se sacude'); // i18n-ok: registro
}
function _mueve(cid) {
  var mc = document.getElementById('messages-container');
  if (mc && !_quieto() && _aLaVista(cid)) {
    mc.classList.remove('nx-latigo'); void mc.offsetWidth; mc.classList.add('nx-latigo');
    setTimeout(function() { mc.classList.remove('nx-latigo'); }, 900);
  }
}
function _aLaVista(cid) { return _normId(_getCurrentContactId()) === cid && document.visibilityState !== 'hidden'; }

/** Llegó un mensaje (main_chats._handleIncomingMessage). */
export function latigoLlega(cid, msg) {
  cid = _normId(cid);
  if (!NX_RE.test(cid) || msg.groupId || msg._own || msg._syncOld || !esLatigo(msg.content)) return;
  if (Date.now() - (msg.timestamp || 0) > LAT_AL_ABRIR_MS) return;
  if (_aLaVista(cid)) { _sacude(cid); return true; } // true: sin la nota suave de F-202 (ya suena él, o está callado)
  _espera[cid] = Date.now(); return latigoCallado(cid);
}
function _alAbrir() {
  var cid = _normId(_getCurrentContactId()), at = _espera[cid];
  if (!at || !_aLaVista(cid)) return;
  delete _espera[cid];
  if (Date.now() - at < LAT_AL_ABRIR_MS) setTimeout(function() { if (_aLaVista(cid)) _sacude(cid); }, 350);
}
// El botón (dueño 24-12 21:07 UTC): dentro de la barra de escribir, junto al micrófono. Se va al escribir algo (CSS, con la caja vacía o no) y no
// sale en grupos, notas, ni respondiendo, editando o grabando. El ritmo es el de daLatigo.
export function pintaBotonLatigo() {
  var b = document.getElementById('latigo-btn'); if (!b) return;
  var cid = _normId(_getCurrentContactId()), vb = document.getElementById('voice-bar');
  b.hidden = !NX_RE.test(cid) || esNotas(cid) || !vaultFindContactByNexoId(cid) || !!document.querySelector('#reply-bar, #edit-bar') || _isRecording || !!(vb && vb.style.display !== 'none');
}
export function installLatigo() {
  if (window.__nexoLatigo) return; window.__nexoLatigo = true;
  var b = document.getElementById('latigo-btn');
  if (b) {
    b.addEventListener('mousedown', function(e) { e.preventDefault(); }); // el teclado no se cierra
    b.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); daLatigo(_getCurrentContactId()); });
    ['nexo:ble:openChat', 'nexo:ble:closeChat', 'nexo:barra', 'nexo:ble:contactAdded', 'nexo:ble:contactRemoved'].forEach(function(n) { window.addEventListener(n, function() { setTimeout(pintaBotonLatigo, 0); }); });
    pintaBotonLatigo();
  }
  window.addEventListener('nexo:ble:openChat', function() { setTimeout(_alAbrir, 0); });
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') Object.keys(_porSalir).forEach(_salen); _alAbrir(); });
}
