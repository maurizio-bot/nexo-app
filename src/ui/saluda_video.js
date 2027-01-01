/**
 * F-281 parte 1 (idea del dueño 30-12; visto bueno 1-01): al quedar agregado alguien, un letrero en medio de su chat que propone saludar por video. Discreto:
 * sale una vez por contacto, tras el primer mensaje que le escribo (F-269, Mau 1-01: al abrirse el chat salían tres avisos juntos), dura lo que los demás letreros (toast.js, LETRERO_MS), se quita al escribir, y no toca los botones del chat ni tapa la barra
 * de texto. Tocarlo llama por video, como el botón de arriba.
 */
import { t } from './i18n.js';
import { ponLetrero } from './toast.js';
import { _getBLEContacts, _normId } from './ble_helpers.js';
import { _getCurrentContactId } from './chat_format.js';

var KEY = 'nexo_saluda_video', CADUCA_MS = 86400000, MIRA_MS = 1500, VECES = 14; // se mira unos 20 s: el camino puede tardar en estar listo
var _t = null, _el = null;
function _lee() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function _guarda(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
function _contacto(nx) { return (_getBLEContacts() || []).filter(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; })[0]; }
function _hecho(nx) { var o = _lee(); if (o[nx]) { delete o[nx]; _guarda(o); } }
function _quita() { if (_el) { _el.remove(); _el = null; } }

function _pon(nx, c) {
  var el = _el = document.createElement('div'), txt = document.createElement('span');
  el.id = 'nexo-saluda'; el.setAttribute('role', 'button');
  el.style.cssText = 'position:fixed;top:50%;bottom:auto;left:50%;transform:translate(-50%,-50%);width:max-content;max-width:min(300px,80vw);box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:14px 18px;' +
    'border-radius:18px;background:var(--nx-surface,#15181d);border:1px solid var(--nx-line,#262b33);color:var(--nx-text,#e8eaed);font-size:14px;line-height:1.4;z-index:40;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.45)'; // bottom:auto: toast.js no lo sube bajo la cabecera
  txt.textContent = t('saluda_video', 'Ya agregaste a {n}. Si quieres, saluda por video.').replace('{n}', function() { return String(c.name || 'Nexbeat').slice(0, 40); });
  var v = document.querySelector('#nexo-video-btn svg'); // el mismo dibujo del botón de videollamada
  el.appendChild(txt); if (v) { v = v.cloneNode(true); v.setAttribute('aria-hidden', 'true'); v.style.cssText = 'width:24px;height:24px;flex:none'; el.appendChild(v); }
  el.addEventListener('click', function() { _el = null; if (_normId(_getCurrentContactId()) === nx && typeof window.NEXO_startCall === 'function') window.NEXO_startCall(nx, true); });
  ponLetrero(el);
}

function _mira(n) {
  clearTimeout(_t); _t = null;
  var nx = _normId(_getCurrentContactId()), o = _lee(), at = o[nx]; if (!nx || !at) return;
  var c = _contacto(nx), b = window.bleInterface;
  var mios = document.querySelectorAll('#messages-container .message.own').length;
  if (!c || Date.now() - at > CADUCA_MS || mios > 3) { _hecho(nx); return; } // ya platican: no hace falta
  if (!mios) return; // tras el primer mensaje (nexo:msg:sent)
  // con la tarjeta «está cerca: prueben sin internet» puesta, no: una propuesta a la vez
  if (document.visibilityState !== 'hidden' && !document.getElementById('nx-prueba') && b && b.calls && !b.calls.call && b.calls.canCall(nx)) { _hecho(nx); _pon(nx, c); return; }
  if (n > 0) _t = setTimeout(function() { _mira(n - 1); }, MIRA_MS);
}

var _on = false;
export function saludaVideoInstall() {
  if (_on || typeof window === 'undefined') return; _on = true;
  window.addEventListener('nexo:ble:contactAdded', function(e) {
    var nx = _normId(e && e.detail && e.detail.nexoId), c = nx && _contacto(nx); if (!c || !c.isNewShared) return; // los que vuelven de un respaldo no cuentan
    var o = _lee(); Object.keys(o).forEach(function(k) { if (Date.now() - o[k] > CADUCA_MS) delete o[k]; }); o[nx] = Date.now(); _guarda(o);
    if (_normId(_getCurrentContactId()) === nx) { clearTimeout(_t); _t = setTimeout(function() { _mira(VECES); }, MIRA_MS); }
  });
  window.addEventListener('nexo:ble:openChat', function() { _quita(); clearTimeout(_t); _t = setTimeout(function() { _mira(VECES); }, MIRA_MS); });
  window.addEventListener('nexo:ble:closeChat', function() { _quita(); clearTimeout(_t); });
  window.addEventListener('nexo:msg:sent', function(e) { if (_el || _normId(e && e.detail && e.detail.cid) !== _normId(_getCurrentContactId())) return; clearTimeout(_t); _t = setTimeout(function() { _mira(VECES); }, MIRA_MS); });
  document.addEventListener('input', function(e) { if (_el && e.target && e.target.id === 'message-input') _quita(); });
}
