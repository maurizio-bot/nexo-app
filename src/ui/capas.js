/**
 * NEXO — Qué pantalla está encima de todas (D-15 parte 1, dueño 24-12; antes, dentro de window.__nexoHandleBack en chat_nav.js).
 *
 * UN solo orden para las dos maneras de regresar: el «atrás» de Android (MainActivity → __nexoHandleBack) y deslizar desde el borde
 * izquierdo (swipe_back.js). capaDeArriba() solo mira; quien la pide decide cuándo cerrar. Una pantalla nueva se añade AQUÍ.
 *
 * Devuelve null (nada abierto) o { el, cerrar, chat?, propio?, fijo? }:
 *   el      lo que se mueve con el dedo (null: no tiene cuerpo propio, p. ej. una búsqueda)
 *   chat    es el chat: su cierre ya trae la animación
 *   propio  la pantalla tiene su gesto desde el borde (Estados)
 *   fijo    ahora no se puede cerrar (una cuenta pasando a otro teléfono)
 */
import { isSelecting, endSelect } from './msg_select.js';

function $(id) { return document.getElementById(id); }
function _quita(el) { return function() { el.remove(); }; }
function _pulsa(el, sel) { return function() { var b = el.querySelector(sel); if (b) b.click(); else el.remove(); }; }
// Cierra con la función de su pantalla (guarda la partida, para el vídeo…); si no la hay, la quita
function _con(el, nombre) { return function() { if (typeof window[nombre] === 'function') window[nombre](); else el.remove(); }; }
function _suyo(el, nombre) { return function() { if (typeof el[nombre] === 'function') el[nombre](); else el.remove(); }; }

// Hojas y menús que solo se quitan (3035, 3160, 3161, 3219)
var SMALLS = ['nx-legal', 'nexo-member-card', 'nexo-msg-menu', 'nexo-group-menu', 'nexo-contact-picker', 'cobro-sheet', 'poll-sheet', 'nexo-forward-sheet', 'nexo-share-sheet', 'nexo-group-sheet', 'nexo-wp-sheet', 'nexo-sendto-sheet', 'nexo-mute-menu', 'nexo-chat-menu', 'nexo-starred-sheet', 'nexo-block-menu', 'nexo-unblock-menu', 'nexo-evid'];
// Salón de juegos, ranking (05-11), tres en raya (2830), Tetris y Tetris versus: [id, su cierre]
var JUEGOS = [['game-picker-overlay', '__nexoCloseGamePicker'], ['game-rank-overlay', '__nexoCloseGamePicker'], ['duelo-overlay', '__nexoCloseDuelo'], ['ttt-overlay', '__nexoCloseTtt'], ['tetris-overlay', '__nexoCloseTetris'], ['tvs-overlay', '__nexoCloseTvs']];

// 1) Lo que va por encima de cualquier pantalla: llamada, avisos a pantalla completa, bienvenida, editores
function _encima() {
  // 3155 (dueño 16-11): con la pantalla de una llamada a la vista, «atrás» la minimiza (barra arriba, call_bar.js)
  var call = typeof window.__nexoCallTop === 'function' ? window.__nexoCallTop() : null;
  if (call) return { el: call, cerrar: function() { window.__nexoCallBack(); } };
  return _sobre();
}
function _sobre() {
  var e, b;
  // D-15: estas tapaban la pantalla y atrás cerraba lo de DEBAJO
  if ((e = $('nexo-call-reply'))) return { el: e, cerrar: _quita(e) };
  if ((e = $('nx-pasar'))) return { el: e, cerrar: _pulsa(e, '.nx-pasar-no') }; // F-224: atrás = «Cancelar»
  if ((e = $('nexo-move-screen'))) { // sin botón a la vista, la cuenta está pasando: no se corta
    b = e.querySelector('.move-close');
    return b && b.style.display !== 'none' ? { el: e, cerrar: function() { b.click(); } } : { el: e, cerrar: function() {}, fijo: true };
  }
  if ((e = $('nexo-avatar-crop'))) return { el: e, cerrar: _pulsa(e, '.nexo-av-cancel') };
  if ((e = $('nx-bg-av'))) return { el: e, cerrar: _quita(e) }; // F-165
  if ((e = $('nx-gwaviso')) && !$('nexo-gwhoja')) return { el: e, cerrar: _pulsa(e, '#nx-gwaviso-ok') }; // F-150: atrás = «Entendido»
  if ((e = $('nexo-gwhoja') || $('nexo-thanks') || $('nexo-update-notes-sheet'))) return { el: e, cerrar: _quita(e) };
  if ((e = $('qr-scan-overlay'))) return { el: e, cerrar: _pulsa(e, 'button') }; // su botón suelta la cámara
  if ((e = $('qr-show-overlay'))) return { el: e, cerrar: _quita(e) };
  if ((e = document.querySelector('.nx-vidq'))) return { el: e, cerrar: _pulsa(e, '.nx-vidq-original') };
  if ((e = $('nx-navidad'))) return { el: e, cerrar: _pulsa(e, 'button') };
  // 03-12: modo concierto y buscar a alguien
  if ((e = $('nexo-find-light'))) return { el: e, cerrar: function() { e.dispatchEvent(new MouseEvent('click', { bubbles: true })); } }; // pantalla de luz: como tocarla
  if ((e = $('nexo-cc-call') || $('nexo-cc-ask') || $('nexo-find-found'))) return { el: e, cerrar: _quita(e) }; // «te buscan» / «¿12 horas más?»: atrás = después
  if ((e = $('nexo-find'))) return { el: e, cerrar: _suyo(e, '__nexoClose') };
  if ((e = $('nexo-cc-all'))) return { el: e, cerrar: _suyo(e, '_nxShut') };
  if ((e = $('nexo-welcome-overlay'))) return { el: e, cerrar: _pulsa(e, '#nexo-welcome-skip') };
  if ((e = $('nexo-permisos'))) return { el: e, cerrar: function() { var no = $('nexo-perm-no'); if (no) no.click(); } }; // F-132: «Ahora no»
  // F-95 (dueño 23-12): el nombre (= «Ahora no»), «X te está esperando» y la guía
  var nmo = $('nexo-name-overlay');
  if (nmo && $('nexo-name-later')) return { el: nmo, cerrar: function() { $('nexo-name-later').click(); } };
  if ((e = $('nx-espera')) && !nmo) return { el: e, cerrar: _suyo(e, '__nexoClose') };
  if ((e = $('nx-guia')) && !nmo && window.__nexbeatGuia) return { el: e, cerrar: function() { window.__nexbeatGuia.cerrar(); } };
  if ((e = $('nexo-bat-overlay'))) return { el: e, cerrar: _pulsa(e, '#nexo-bat-skip') };
  if ((e = $('sticker-editor'))) return { el: e, cerrar: _quita(e) }; // 2878
  if ((e = $('nexo-photo-edit') || $('nexo-gallery-review'))) return { el: e, cerrar: _suyo(e, '__nexoClose') }; // salir sin cambios / Cancelar
  return null;
}

// 2) Hojas, menús, juegos y visores
function _hojas() {
  var e, i;
  for (i = 0; i < SMALLS.length; i++) {
    if (!(e = $(SMALLS[i]))) continue;
    // 28-11: el menú de un mensaje va dentro de la barra de la selección (msg_select.js): atrás cierra la selección entera
    if (SMALLS[i] === 'nexo-msg-menu' && isSelecting()) break;
    return { el: e, cerrar: _quita(e) };
  }
  if (i >= SMALLS.length) {
    if ((e = $('nexo-pin-menu') || document.querySelector('.ble-contact-menu'))) return { el: e, cerrar: _quita(e) };
    var panels = document.querySelectorAll('.nx-panel'); // 3160: Ajustes del grupo y sus pantallas, la de más arriba
    if (panels.length) { e = panels[panels.length - 1]; return { el: e, cerrar: _quita(e) }; }
  }
  if ((e = $('nx-solotu')) && !document.body.classList.contains('chat-view-active')) return { el: e, cerrar: _suyo(e, '__nexoClose') }; // D-11
  if (isSelecting()) return { el: $('nexo-select-bar'), cerrar: function() { endSelect(); } }; // 3206
  if ((e = $('attach-menu')) && e.classList.contains('visible')) return { el: e, cerrar: function() { e.classList.add('hidden'); e.classList.remove('visible'); } };
  if ((e = $('nexo-game-overlay'))) return { el: e, cerrar: _suyo(e, '__nexoClose') };
  for (i = 0; i < JUEGOS.length; i++) if ((e = $(JUEGOS[i][0]))) return { el: e, cerrar: _con(e, JUEGOS[i][1]) };
  if ((e = $('sticker-sheet'))) return { el: e, cerrar: _quita(e) }; // 2829
  if ((e = $('fullscreen-media-overlay'))) return { el: e, cerrar: _con(e, '__nexoCloseMedia') };
  if ((e = $('estado-overlay') || $('nexo-gstatus-sheet'))) return { el: e, cerrar: _quita(e) };
  if ((e = $('camera-preview-overlay')) && !e.classList.contains('hidden')) return { el: e, cerrar: function() { if (typeof window.__nexoHideCamera === 'function') window.__nexoHideCamera(); } };
  return null;
}

// 3) Pantallas enteras (01-11, sin botón de «atrás»): Perfil, Ajustes, Agregar, Estados; y el chat, al final
function _pantallas(cierraChat) {
  var e;
  if ((e = $('nexo-adornos') || $('nexo-contact-profile'))) return { el: e, cerrar: _quita(e) }; // D-22, encima de Perfil · 05-11, ficha
  // 3142: desde una sección, a la lista de Ajustes. 3218: desde la lista, a donde estabas (Contactos o Perfil: __nexoBack)
  if ((e = $('nexo-settings-sheet'))) return { el: e, cerrar: function() { if (typeof e.__nexoSecBack === 'function' && e.__nexoSecBack()) return; _suyo(e, '__nexoBack')(); } };
  if ((e = $('nexo-profile-sheet'))) return { el: e, cerrar: _quita(e) };
  if ((e = $('ble-panel')) && e.classList.contains('active')) {
    return { el: e, cerrar: function() {
      if (window.bleInterface && typeof window.bleInterface.togglePanel === 'function') { window.bleInterface.togglePanel(); return; }
      e.classList.remove('active'); var ov = $('ble-overlay'); if (ov) ov.classList.remove('active');
    } };
  }
  var hay = function(f) { return typeof window[f] === 'function' && window[f](); };
  if (hay('__nexoSearchOn')) return { el: null, cerrar: function() { window.__nexoCloseSearch(); } }; // 3035: búsqueda del chat
  if (hay('__nexoEstadosOn')) return { el: $('estados-screen'), propio: true, cerrar: function() { window.__nexoEstadosBack(); } }; // 3169
  if (hay('__nexoContactSearchOn')) return { el: null, cerrar: function() { window.__nexoCloseContactSearch(); } }; // 3196
  if (!document.body.classList.contains('chat-view-active')) return null;
  // 03-12: sin ✕ en las barras de responder/editar: atrás las quita antes de salir del chat
  var can = document.querySelector('#edit-bar .edit-cancel') || document.querySelector('#reply-bar .reply-cancel');
  if (can) return { el: can.closest('#edit-bar, #reply-bar'), cerrar: function() { can.click(); } };
  return { el: $('app'), chat: true, cerrar: cierraChat };
}

// D-11: todo lo que hay encima del chat, fuera (una llamada en curso no se toca)
export function cierraEncima() {
  for (var i = 0; i < 20; i++) {
    var c = _sobre() || _hojas() || _pantallas(null); if (!c || c.chat || c.fijo) return;
    try { c.cerrar(); } catch (e) { if (c.el) c.el.remove(); }
  }
}
export function capaDeArriba(cierraChat) { return _encima() || _hojas() || _pantallas(cierraChat); }
