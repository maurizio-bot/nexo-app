/**
 * D-9 (dueño 22-12): LÁTIGO. Un botón con un tentáculo le da un latigazo al chat del otro: su conversación se sacude, suena y vibra. Solo
 * uno a uno. Va como un mensaje más (mismo cifrado, mismos caminos, su aviso normal): una versión vieja lee «🐙 ¡Latigazo!».
 *  - Topes en los DOS lados: quien lo da, uno cada 30 s y 5 por hora por contacto; quien lo recibe no se fía de eso: como mucho una
 *    sacudida cada 20 s por contacto (lo demás se queda en texto);
 *  - se calla por contacto (Información → «Látigo sin sacudida ni sonido») y con el chat silenciado o el teléfono en silencio no suena ni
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

export var LAT_CADA_MS = 30000, LAT_HORA = 5, LAT_RX_MS = 20000, LAT_AL_ABRIR_MS = 10 * 60000;
var _dados = {};    // contacto → horas de los que le di (última hora)
var _sentido = {};  // contacto → cuándo se sacudió su chat por última vez
var _espera = {};   // contacto → { id, at }: llegó con el chat cerrado
var NX_RE = /^nx[0-9a-z]{8}$/;

export function esLatigo(content) { var k = _chatKind(content); return !!(k && k.type === 'nexo_txt' && k.lat === 1); }
export function latigoCallado(cid) { var c = vaultFindContactByNexoId(cid); return !!(c && c.latOff); }
export function ponLatigoCallado(cid, on) { var c = vaultFindContactByNexoId(cid); if (!c) return; c.latOff = on ? 1 : 0; vaultSaveContacts(vaultLoadContacts()); }

/** Cuánto falta (ms) para poder dar otro; 0 = ya. */
export function latigoFalta(cid, ahora) {
  var l = (_dados[cid] || []).filter(function(x) { return x <= ahora && ahora - x < 3600000; }); // de una hora futura: el reloj se atrasó
  _dados[cid] = l;
  var f = l.length ? LAT_CADA_MS - (ahora - l[l.length - 1]) : 0;
  if (l.length >= LAT_HORA) f = Math.max(f, 3600000 - (ahora - l[l.length - LAT_HORA]));
  return Math.max(0, f);
}

export function daLatigo(cid) {
  cid = _normId(cid || _getCurrentContactId());
  if (!NX_RE.test(cid) || !vaultFindContactByNexoId(cid)) { _showInfoToast(t('lat_uno', 'El látigo es entre dos personas (abre el chat de un contacto)'), 2500); return null; }
  var ahora = Date.now(), f = latigoFalta(cid, ahora);
  if (f > 0) {
    _showInfoToast(f > 60000 ? t('lat_min', 'Ya le diste bastante: prueba en {n} min').replace('{n}', Math.ceil(f / 60000)) : t('lat_seg', 'Espera {n} s para otro latigazo').replace('{n}', Math.ceil(f / 1000)), 2500);
    return null;
  }
  _dados[cid].push(ahora);
  haptic('confirm'); if (!_quieto() && !_ocupado()) sacaTentaculo(null); // el suyo también sale, sin sonar ni sacudir
  var txt = t('lat_txt', '🐙 ¡Latigazo!');
  return _sendTextTo(cid, JSON.stringify({ type: 'nexo_txt', t: txt, lat: 1 }), txt);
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
function _ocupado() {
  try { var b = window.bleInterface, s = b && b.calls && typeof b.calls.state === 'function' ? b.calls.state() : null; return _isRecording || !!(s && s.nx) || !!(b && b.gcall && b.gcall.gc); } catch (e) { return false; }
}
function _sacude(cid) {
  var ahora = Date.now();
  if (latigoCallado(cid) || Math.abs(ahora - (_sentido[cid] || 0)) < LAT_RX_MS) return false;
  _sentido[cid] = ahora;
  var libre = !_ocupado(), sale = !_quieto() && libre && sacaTentaculo(function() { _mueve(cid); }); // con menos movimiento, en llamada o grabando: sin tentáculo
  if (libre && !isMuted(cid)) _suena(sale ? TRUENO_MS : 0);
  if (!sale) _mueve(cid);
  console.log('[LATIGO] El chat de ' + cid + ' se sacude'); // i18n-ok: registro
  return true;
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
  if (_aLaVista(cid)) _sacude(cid); else _espera[cid] = Date.now();
}
function _alAbrir() {
  var cid = _normId(_getCurrentContactId()), at = _espera[cid];
  if (!at || !_aLaVista(cid)) return;
  delete _espera[cid];
  if (Date.now() - at < LAT_AL_ABRIR_MS) setTimeout(function() { if (_aLaVista(cid)) _sacude(cid); }, 350);
}
// El botón (dueño 24-12 21:07 UTC): dentro de la barra de escribir, junto al micrófono. Se va al escribir algo (CSS, con la caja vacía o no) y no
// sale en grupos, notas, ni respondiendo, editando o grabando. Los topes son los de daLatigo: un toque de más no manda otro.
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
  document.addEventListener('visibilitychange', _alAbrir);
}
