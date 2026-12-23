/**
 * NEXO — Navegación del chat (sacada de main.js en la ronda 2752, sin cambios): abrir y cerrar el chat, botón atrás,
 * deslizar desde el borde para volver y vaciar los mensajes en pantalla.
 */
import { _cancelReply, _renderedMessageIds } from './chat_actions.js';
import { _cleanupObjectURLs } from './media_limits.js';
import { t } from './i18n.js';


export function _clearMessageContainer() {
  // M2 (auditoría 28-10): al salir o cambiar de chat, parar una nota de voz que esté sonando (su Audio y sus timers
  // viven en el cierre de la burbuja; al vaciar el contenedor seguían sonando sobre nodos ya desprendidos del DOM).
  try { if (typeof window.__nexoStopVoice === 'function') window.__nexoStopVoice(); } catch (e) {}
  var container = document.getElementById('messages-container');
  if (container) container.innerHTML = '';
  _renderedMessageIds.clear();
}

export function _setupBackButton() {
  try {
    var backBtn = document.getElementById('chat-back-btn');
    if (!backBtn) return;
    window.addEventListener('nexo:ble:openChat', function(e) {
      _chatNavToken++;
      backBtn.classList.add('visible');
      document.body.classList.add('chat-view-active');
      _clearMessageContainer();
      var detail = e.detail || {};
      if (detail.contactId && window.NEXO.app && !window.NEXO.app.activeContact) {
        window.NEXO.app.activeContact = { nexoId: detail.contactId, name: detail.name || 'NEXO' };
      }
    });
    window.addEventListener('nexo:ble:closeChat', function() {
      backBtn.classList.remove('visible');
      document.body.classList.remove('chat-view-active');
    });
    backBtn.addEventListener('click', function() {
      _doChatBack();
    });
    _setupSwipeBack();
    _setupPullToClose();
    // S1 (sincronía por tramos, dueño 27-11): al ENTRAR a un chat se comparan los dos lados (un resumen chico; solo si difiere se
    // intercambia más). 02-12 (dueño: «la sincronía debe ser cada vez que pongo la app en primer plano y con la app abierta cada 15 s»):
    // también cada 15 s con el chat abierto y la app a la vista, y al volver a primer plano con TODOS los contactos que tienen camino
    // (antes: solo al entrar, una vez por minuto, y al volver solo los de Bluetooth; los de internet no se comparaban hasta abrir su chat)
    window.addEventListener('nexo:ble:openChat', function(e) {
      try {
        var d = e && e.detail, c = d && d.contact;
        _syncWith(String((d && d.contactId) || (c && (c.nexoId || c.deviceUUID)) || '').toLowerCase(), true); // entrar al chat: siempre (salvo < 15 s)
      } catch (x) {}
    });
    setInterval(function() { try { if (!document.hidden) _syncWith(_openChatNx()); } catch (x) {} }, SYNC_TICK_MS);
    document.addEventListener('visibilitychange', function() { try { if (!document.hidden) _syncAllOnResume(); } catch (x) {} });
    window.__nexoSyncAllOnResume = _syncAllOnResume; // M3b: también al volver por el aviso nativo (ble_startup._onAppResumed); cada contacto, 1 vez / 15 s
    // Ronda 2801 (pedido del dueño #101): el «atrás» del sistema Android (botón o gesto de borde) lo maneja el
    // MainActivity nativo llamando a esta función. Cierra lo que esté arriba (en orden) y devuelve true si manejó
    // el «atrás»; si devuelve false, el nativo hace lo de siempre (mandar la app a segundo plano). Así deslizar-atrás
    // o el botón cierran primero el visor/estado/cámara y luego el chat, en vez de salir de la app de golpe.
    window.__nexoHandleBack = function() {
      try {
        // 3155 (dueño 16-11): con la pantalla de una llamada a la vista, «atrás» la minimiza (barra arriba, call_bar.js)
        if (typeof window.__nexoCallBack === 'function' && window.__nexoCallBack()) return true;
        // 3035 (dueño 13-11: «¿los gestos de regreso están en todas las pantallas?»): faltaban la guía de bienvenida, el aviso
        // de batería, los menús (mensaje, grupo, adjuntar), las hojas (reenviar, compartir contactos, elegir contacto, cobrar,
        // ficha del grupo, fondo de pantalla), el juego NEXO y la búsqueda del chat. Las llamadas NO se cierran con atrás.
        // 03-12 (dueño: «no quiero "x" en ninguna pantalla», salir con gestos): modo concierto y buscar a alguien (las de más arriba)
        var flight = document.getElementById('nexo-find-light');
        if (flight) { flight.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; } // pantalla de luz: como tocarla
        var ccc = document.getElementById('nexo-cc-call') || document.getElementById('nexo-cc-ask');
        if (ccc) { ccc.remove(); return true; } // «te buscan» / «¿12 horas más?»: atrás = después (el aviso del modo sigue en la barra)
        var ffound = document.getElementById('nexo-find-found');
        if (ffound) { ffound.remove(); return true; }
        var ffind = document.getElementById('nexo-find');
        if (ffind) { if (typeof ffind.__nexoClose === 'function') ffind.__nexoClose(); else ffind.remove(); return true; }
        var ccall = document.getElementById('nexo-cc-all');
        if (ccall) { if (typeof ccall._nxShut === 'function') ccall._nxShut(); else ccall.remove(); return true; }
        var wel = document.getElementById('nexo-welcome-overlay');
        if (wel) { var wsk = document.getElementById('nexo-welcome-skip'); if (wsk) wsk.click(); else wel.remove(); return true; }
        var bat = document.getElementById('nexo-bat-overlay');
        if (bat) { var bsk = document.getElementById('nexo-bat-skip'); if (bsk) bsk.click(); else bat.remove(); return true; }
        var sted = document.getElementById('sticker-editor');
        if (sted) { sted.remove(); return true; } // 2878: editor de stickers (el modal más alto)
        var pedit = document.getElementById('nexo-photo-edit'); // 03-12: editor de fotos (encima de la revisión) = salir sin cambios
        if (pedit) { if (typeof pedit.__nexoClose === 'function') pedit.__nexoClose(); else pedit.remove(); return true; }
        var grev = document.getElementById('nexo-gallery-review'); // 3160: revisión de la galería = Cancelar (no manda nada)
        if (grev) { if (typeof grev.__nexoClose === 'function') grev.__nexoClose(); else grev.remove(); return true; }
        var smalls = ['nexo-member-card', 'nexo-msg-menu', 'nexo-group-menu', 'nexo-contact-picker', 'cobro-sheet', 'nexo-forward-sheet', 'nexo-share-sheet', 'nexo-group-sheet', 'nexo-wp-sheet', 'nexo-sendto-sheet', 'nexo-mute-menu', 'nexo-chat-menu', 'nexo-starred-sheet']; // 3161: «Enviar a…» (share_in.js); 3219: silenciar, opciones del chat, destacados
        for (var si = 0; si < smalls.length; si++) {
          var sm = document.getElementById(smalls[si]);
          if (!sm) continue;
          // 28-11: el menú de un mensaje va dentro de la barra de la selección (msg_select.js): atrás cierra la selección entera
          if (smalls[si] === 'nexo-msg-menu' && typeof window.__nexoEndSelect === 'function' && window.__nexoEndSelect()) return true;
          sm.remove(); return true;
        }
        var rmenu = document.querySelector('.ble-contact-menu'); // revisión visual 28-11: el menú ⋮ de una fila de la lista no se cerraba con atrás
        if (rmenu) { rmenu.remove(); return true; }
        // Dueño 26-11 (3160): Ajustes del grupo y sus pantallas (.nx-panel, sin botón X): atrás cierra la de más arriba
        var panels = document.querySelectorAll('.nx-panel');
        if (panels.length) { panels[panels.length - 1].remove(); return true; }
        if (typeof window.__nexoEndSelect === 'function' && window.__nexoEndSelect()) return true; // 3206: la selección de mensajes
        var amenu = document.getElementById('attach-menu');
        if (amenu && amenu.classList.contains('visible')) { amenu.classList.add('hidden'); amenu.classList.remove('visible'); return true; }
        var ngame = document.getElementById('nexo-game-overlay');
        if (ngame) { if (typeof ngame.__nexoClose === 'function') ngame.__nexoClose(); else ngame.remove(); return true; }
        var gpick = document.getElementById('game-picker-overlay');
        if (gpick) { if (typeof window.__nexoCloseGamePicker === 'function') window.__nexoCloseGamePicker(); else gpick.remove(); return true; } // salón de juegos
        var grank = document.getElementById('game-rank-overlay');
        if (grank) { if (typeof window.__nexoCloseGamePicker === 'function') window.__nexoCloseGamePicker(); else grank.remove(); return true; } // #dueño 05-11: hoja de ranking
        var ttt = document.getElementById('ttt-overlay');
        if (ttt) { if (typeof window.__nexoCloseTtt === 'function') window.__nexoCloseTtt(); else ttt.remove(); return true; } // 2830: juego
        var c4 = document.getElementById('c4-overlay');
        if (c4) { if (typeof window.__nexoCloseC4 === 'function') window.__nexoCloseC4(); else c4.remove(); return true; } // Conecta 4
        var tet = document.getElementById('tetris-overlay');
        if (tet) { if (typeof window.__nexoCloseTetris === 'function') window.__nexoCloseTetris(); else tet.remove(); return true; } // Tetris
        var tvs = document.getElementById('tvs-overlay');
        if (tvs) { if (typeof window.__nexoCloseTvs === 'function') window.__nexoCloseTvs(); else tvs.remove(); return true; } // Tetris versus
        var stk = document.getElementById('sticker-sheet');
        if (stk) { stk.remove(); return true; } // 2829: hoja de stickers
        var fs = document.getElementById('fullscreen-media-overlay');
        if (fs) { if (typeof window.__nexoCloseMedia === 'function') window.__nexoCloseMedia(); else fs.remove(); return true; }
        var eo = document.getElementById('estado-overlay');
        if (eo) { eo.remove(); return true; }
        var cam = document.getElementById('camera-preview-overlay');
        if (cam && !cam.classList.contains('hidden')) { if (typeof window.__nexoHideCamera === 'function') window.__nexoHideCamera(); return true; }
        // #dueño 01-11 (atrás SOLO por gestos): el gesto del sistema también cierra las pantallas a pantalla completa cuyo
        // botón de «atrás» se quitó (Ajustes, Perfil, panel Agregar). Van ANTES que el chat porque están por encima de él.
        // Ajustes abierto desde Perfil (su atajo) lo reemplaza, así que el gesto vuelve a Perfil; abierto con la ruedita, a Contactos.
        var ador = document.getElementById('nexo-adornos'); if (ador) { ador.remove(); return true; } // D-22: selector de adornos, encima de Perfil
        var cprof = document.getElementById('nexo-contact-profile'); // #dueño 05-11: la ficha del contacto se cierra por gesto/atrás (se le quitó el botón), como el resto
        if (cprof) { cprof.remove(); return true; }
        var settings = document.getElementById('nexo-settings-sheet');
        if (settings && typeof settings.__nexoSecBack === 'function' && settings.__nexoSecBack()) return true; // 3142: desde una sección vuelve a la lista de Ajustes
        // 3218: desde la lista de Ajustes vuelve a donde estabas: a Contactos si se abrió con la ruedita de la cabecera, a Perfil si
        // se abrió con su atajo (profile.js __nexoBack; antes siempre a Perfil, que era el único camino)
        if (settings) { if (typeof settings.__nexoBack === 'function') settings.__nexoBack(); else settings.remove(); return true; }
        var profile = document.getElementById('nexo-profile-sheet'); if (profile) { profile.remove(); return true; }
        var blePanel = document.getElementById('ble-panel');
        if (blePanel && blePanel.classList.contains('active')) {
          try { if (window.bleInterface && typeof window.bleInterface.togglePanel === 'function') window.bleInterface.togglePanel(); else { blePanel.classList.remove('active'); var _bov = document.getElementById('ble-overlay'); if (_bov) _bov.classList.remove('active'); } } catch (e) {}
          return true;
        }
        if (typeof window.__nexoCloseSearch === 'function' && window.__nexoCloseSearch()) return true; // 3035: búsqueda del chat
        if (typeof window.__nexoEstadosBack === 'function' && window.__nexoEstadosBack()) return true; // 3169: pantalla Estados → Contactos
        if (typeof window.__nexoCloseContactSearch === 'function' && window.__nexoCloseContactSearch()) return true; // 3196: buscador de Contactos (vuelve la lista completa)
        // 03-12: sin ✕ en las barras de responder/editar: atrás las quita antes de salir del chat
        var rcan = document.querySelector('#edit-bar .edit-cancel') || document.querySelector('#reply-bar .reply-cancel');
        if (rcan && document.body.classList.contains('chat-view-active')) { rcan.click(); return true; }
        if (document.body.classList.contains('chat-view-active')) { _doChatBack(); return true; }
        return false;
      } catch (e) { return false; }
    };
  } catch (e) {
    console.warn('[MAIN] _setupBackButton error:', e);
  }
}

export function _setupSwipeBack() {
  try {
    var SWIPE_EDGE_WIDTH = 40;
    var SWIPE_THRESHOLD = 0.30;
    var startX = 0;
    var startY = 0;
    var currentX = 0;
    var isDragging = false;
    var isHorizontal = false;
    var winWidth = window.innerWidth;
    var app = document.getElementById('app');
    if (!app) return;
    function onTouchStart(e) {
      if (!document.body.classList.contains('chat-view-active')) return;
      var touch = e.touches[0];
      if (touch.clientX > SWIPE_EDGE_WIDTH) return;
      // 3223 (dueño 17-11: «al deslizar un mensaje para contestarlo no aparece en la barra»): las burbujas recibidas empiezan a
      // 14 px del borde, dentro de esta franja de 40 px; deslizar a la derecha desde su parte izquierda CERRABA el chat (medido en
      // Chromium real a 393 px: chat cerrado y sin «Respondiendo a»). Sobre un mensaje manda el gesto de responder.
      var tg = e.target && e.target.closest ? e.target.closest('#messages-container .message') : null;
      if (tg) return;
      startX = touch.clientX;
      startY = touch.clientY;
      currentX = startX;
      isDragging = true;
      isHorizontal = false;
      winWidth = window.innerWidth;
    }
    function onTouchMove(e) {
      if (!isDragging) return;
      var touch = e.touches[0];
      currentX = touch.clientX;
      var deltaX = currentX - startX;
      var deltaY = touch.clientY - startY;
      if (!isHorizontal) {
        if (Math.abs(deltaX) > Math.abs(deltaY) && deltaX > 10) {
          isHorizontal = true;
          document.body.classList.add('chat-swipe-dragging');
          e.preventDefault();
        } else if (Math.abs(deltaY) > 10) {
          isDragging = false;
          return;
        }
      }
      if (!isHorizontal) return;
      var translateX = Math.max(0, Math.min(deltaX, winWidth));
      var progress = translateX / winWidth;
      if (progress > 0.5) {
        translateX = winWidth * 0.5 + (translateX - winWidth * 0.5) * 0.4;
      }
      app.style.transform = 'translateX(' + translateX + 'px)';
      app.style.opacity = Math.max(0.4, 1 - (progress * 0.5));
      var contactsView = document.getElementById('contacts-view');
      if (contactsView) {
        contactsView.style.display = 'flex';
        contactsView.style.opacity = Math.min(1, progress * 2);
        contactsView.style.transform = 'translateX(' + (-20 + progress * 20) + '%)';
      }
      e.preventDefault();
    }
    function onTouchEnd(e) {
      if (!isDragging || !isHorizontal) {
        isDragging = false;
        isHorizontal = false;
        return;
      }
      var deltaX = currentX - startX;
      var progress = deltaX / winWidth;
      var threshold = winWidth * SWIPE_THRESHOLD;
      document.body.classList.remove('chat-swipe-dragging');
      if (deltaX > threshold) {
        document.body.classList.add('chat-swipe-complete');
        document.body.classList.add('chat-swipe-transition');
        setTimeout(function() {
          _doChatBack();
          app.style.transform = '';
          app.style.opacity = '';
          document.body.classList.remove('chat-swipe-complete');
          document.body.classList.remove('chat-swipe-transition');
          var contactsView = document.getElementById('contacts-view');
          if (contactsView) {
            contactsView.style.transform = '';
            contactsView.style.opacity = '';
          }
        }, 350);
      } else {
        document.body.classList.add('chat-swipe-rebound');
        document.body.classList.add('chat-swipe-transition');
        setTimeout(function() {
          document.body.classList.remove('chat-swipe-rebound');
          document.body.classList.remove('chat-swipe-transition');
          app.style.transform = '';
          app.style.opacity = '';
          var contactsView = document.getElementById('contacts-view');
          if (contactsView) {
            contactsView.style.transform = '';
            contactsView.style.opacity = '';
          }
        }, 250);
      }
      isDragging = false;
      isHorizontal = false;
    }
    function onTouchCancel(e) {
      if (!isDragging) return;
      isDragging = false;
      isHorizontal = false;
      document.body.classList.remove('chat-swipe-dragging');
      app.style.transform = '';
      app.style.opacity = '';
      var contactsView = document.getElementById('contacts-view');
      if (contactsView) {
        contactsView.style.transform = '';
        contactsView.style.opacity = '';
      }
    }
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: true });
    document.addEventListener('touchcancel', onTouchCancel, { passive: true });
  } catch (e) {
    console.warn('[MAIN] _setupSwipeBack error:', e);
  }
}

// 3359 (dueño 27-11): «actualizar» el chat abierto: lo mío pendiente sale ya, se pide al otro lo que me falte (sincronía de sesión,
// por el camino que haya) y a los relés lo reciente. La sincronía completa por tramos (archivos, grupos) es el punto 0 del plan.
// CI 3203 (btonoff B2): la sincronía S1 al entrar al chat o al deslizar abajo se pedía a lo que diera el resolvedor, que sin camino
// listo devuelve la dirección Bluetooth GUARDADA del contacto: con el Bluetooth apagado se escribía por él (y sin enlace no llega a
// nadie). El pedido de sincronía es de control y no se guarda para reintentar: solo sale por un camino que de verdad llega AHORA
// (Wi-Fi, internet o un enlace Bluetooth listo); si no hay, no se manda y la sincronía corre al conectar (ble_link_view/ble_keys).
var SYNC_TICK_MS = 15000, SYNC_EQUAL_MS = 120000;
function _openChatNx() {
  var c = window.NEXO && window.NEXO.app && window.NEXO.app.activeContact;
  if (!c || !document.body.classList.contains('chat-view-active')) return '';
  return String(c.nexoId || c.deviceUUID || '').toLowerCase();
}
// Pide la comparación con un contacto si tiene camino ahora; como mucho una vez cada 15 s por contacto (entrar y salir seguido no repite)
// pull (07-12, dueño: «deslizar para actualizar también debe sincronizar los chats»): se salta la calma de 2 min con el chat igual,
// pero no la de los relés que limitan ni el tope de una vez cada 15 s por contacto
function _syncWith(nx, force, pull) {
  var bi = window.bleInterface;
  if (!bi || !/^nx[0-9a-z]{8}$/.test(nx) || !bi.ackSystem || typeof bi.ackSystem.sendSessionSync !== 'function') return false;
  var last = (window.__nxOpenSync = window.__nxOpenSync || {});
  if (Date.now() - (last[nx] || 0) < SYNC_TICK_MS - 500) return false;
  var dev = _syncDev(bi, nx);
  if (!dev) return false;
  // 02-12 (dueño: «no quiero atascar los relés solo por la sincronía»; un estándar para todos los caminos): con el chat IGUAL en la
  // última comparación, la siguiente a los 2 min; si difiere, cada 15 s hasta que quede igual. Por Bluetooth tampoco cada 15 s sin
  // más: cada pregunta despierta la app del otro y le quita al enlace la calma con la que el nativo prueba que sigue vivo (idle.js,
  // lpvida.js S2). Por internet, además, nada mientras un relé limite o castigue (la calma de net_publish).
  if (!force) {
    var eq = bi.ackSystem._syncEqAt && bi.ackSystem._syncEqAt[nx];
    if (eq && !pull && Date.now() - eq < SYNC_EQUAL_MS) return false;
    if (/^net:/i.test(String(dev))) { try { var net = bi.net; if (net && typeof net.relayLimitedRecently === 'function' && net.relayLimitedRecently()) return false; } catch (x) {} }
  }
  last[nx] = Date.now();
  bi.ackSystem.sendSessionSync(dev, nx);
  return true;
}
// Al volver a primer plano: el chat abierto primero y luego cada contacto con camino. Bluetooth/Wi-Fi de a uno cada 300 ms; por internet
// (sobres a los relés) solo los 10 con mensajes más recientes (últimos 7 días), uno cada 2 s: sin ráfaga que haga limitar a un relé
function _syncAllOnResume(pull) {
  var bi = window.bleInterface;
  if (!bi || typeof bi.getContacts !== 'function') return;
  pull = pull === true;
  _syncWith(_openChatNx(), false, pull);
  Promise.resolve(bi.getContacts()).then(function(list) {
    var now = Date.now(), loc = [], net = [];
    (list || []).forEach(function(c) {
      var nx = String((c && (c.nexoId || c.deviceUUID)) || '').toLowerCase(), dev = null;
      try { dev = /^nx[0-9a-z]{8}$/.test(nx) ? _syncDev(bi, nx) : null; } catch (x) {}
      if (!dev) return;
      if (!/^net:/i.test(String(dev))) loc.push(nx);
      else if (now - (Number(c.lastMessageAt) || 0) < 7 * 86400000) net.push({ nx: nx, at: Number(c.lastMessageAt) || 0 });
    });
    net.sort(function(a, b) { return b.at - a.at; });
    loc.forEach(function(nx, k) { setTimeout(function() { try { _syncWith(nx, false, pull); } catch (x) {} }, 300 * (k + 1)); });
    net.slice(0, 10).forEach(function(o, k) { setTimeout(function() { try { _syncWith(o.nx, false, pull); } catch (x) {} }, 2000 * (k + 1)); });
  }).catch(function() {});
}
export function _syncDev(bi, nx) {
  var dev = typeof bi._resolveDeviceIdForNexoId === 'function' ? bi._resolveDeviceIdForNexoId(nx) : null;
  if (!dev) return null;
  if (/^(lan|net|wd):/i.test(String(dev))) return dev;
  if (typeof bi._btIsOff === 'function' && bi._btIsOff()) return null;
  return typeof bi._bleReadyFor === 'function' && bi._bleReadyFor(nx) === dev ? dev : null;
}
export function _chatPullRefresh() {
  try {
    var bi = window.bleInterface, c = window.NEXO && window.NEXO.app && window.NEXO.app.activeContact;
    var nx = String((c && (c.nexoId || c.deviceUUID)) || '').toLowerCase();
    window.__nexoChatPullAt = Date.now();
    try { if (typeof window.NEXO_toast === 'function') window.NEXO_toast(t('chat_pull_refresh', 'Actualizando el chat…')); } catch (e) {}
    if (!bi || !/^nx[0-9a-z]{8}$/.test(nx)) return;
    try { if (typeof bi._resendPendingMessages === 'function') (typeof bi._avisar === 'function' ? bi._avisar(nx, 'tirar_refrescar') : bi._resendPendingMessages(nx)); } catch (e) {}
    try { if (bi.ackSystem && typeof bi.ackSystem.syncPull === 'function') bi.ackSystem.syncPull(nx); } catch (e) {}
    try { var dev = _syncDev(bi, nx); if (dev && bi.ackSystem && typeof bi.ackSystem.sendSessionSync === 'function') bi.ackSystem.sendSessionSync(dev, nx); } catch (e) {}
    try { if (bi.net && typeof bi.net.resync === 'function') bi.net.resync('deslizar abajo en el chat'); } catch (e) {}
    console.log('[MAIN] Chat actualizado al deslizar hacia arriba al final: ' + nx); // i18n-ok: registro
  } catch (e) {}
}

// Ronda 2783 (pedido del dueño): deslizar el chat hacia ABAJO = cerrarlo (volver a la lista). 3359: ahora ACTUALIZA (ver arriba). Aparte del "volver"
// lateral para no estorbarlo. No pelea con el scroll: solo cuenta si el gesto empieza con los mensajes arriba del
// todo (scrollTop<=2) y es claramente vertical hacia abajo; si no, es scroll normal del historial.
export function _setupPullToClose() {
  try {
    var mc = document.getElementById('messages-container');
    var app = document.getElementById('app');
    if (!mc || !app) return;
    var sY = 0, cY = 0, active = false;
    mc.addEventListener('touchstart', function(e) {
      if (!document.body.classList.contains('chat-view-active') || !e.touches || !e.touches[0]) { active = false; return; }
      // 02-12 (dueño): se actualiza deslizando de abajo hacia ARRIBA al final del chat (lo más reciente, donde se está casi siempre).
      // Antes era hacia abajo arriba del todo: casi nunca se llegaba y al subir rápido por el historial se disparaba sin querer.
      sY = e.touches[0].clientY; cY = sY; active = (mc.scrollHeight - mc.scrollTop - mc.clientHeight <= 2);
    }, { passive: true });
    mc.addEventListener('touchmove', function(e) {
      if (!active || !e.touches || !e.touches[0]) return;
      if (window.__nexoBubbleSwiping) { active = false; app.style.transform = ''; app.style.opacity = ''; return; } // 3143: un desliz de burbuja no es «cerrar el chat»
      cY = e.touches[0].clientY;
      var dy = sY - cY; // hacia arriba
      if (dy <= 0 || mc.scrollHeight - mc.scrollTop - mc.clientHeight > 2) { active = false; app.style.transform = ''; app.style.opacity = ''; return; }
      var ty = Math.min(dy * 0.4, 90); // 3359: solo un tirón corto (actualizar)
      app.style.transform = 'translateY(' + (-ty) + 'px)';
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    var endPull = function() {
      if (!active) return;
      active = false;
      var dy = sY - cY;
      // 3359 (dueño 27-11, docs/PLAN_CAPACIDAD_27-11.md §0): deslizar hacia abajo ya NO cierra el chat: lo ACTUALIZA (como en Contactos)
      if (dy > Math.max(100, window.innerHeight * 0.18)) _chatPullRefresh();
      app.style.transition = 'transform 0.2s ease, opacity 0.2s ease';
      app.style.transform = ''; app.style.opacity = '';
      setTimeout(function() { app.style.transition = ''; }, 250);
    };
    mc.addEventListener('touchend', endPull, { passive: true });
    mc.addEventListener('touchcancel', endPull, { passive: true });
  } catch (e) {
    console.warn('[MAIN] _setupPullToClose error:', e);
  }
}

// v9.9.34: cada apertura de chat incrementa este contador; el cierre diferido de "atrás" solo limpia
// el estado si no se abrió otro chat mientras tanto (antes, atrás + otro chat en <300 ms dejaba el
// chat nuevo sin contacto activo: los mensajes se pintaban pero no se enviaban)
export var _chatNavToken = 0;

export function _doChatBack() {
  try {
    var navToken = ++_chatNavToken;
    _cancelReply();
    _cleanupObjectURLs();
    var app = document.getElementById('app');
    var contactsView = document.getElementById('contacts-view');
    var backBtn = document.getElementById('chat-back-btn');
    if (app) {
      app.style.transition = 'transform 0.3s ease, opacity 0.3s ease';
      app.style.transform = 'translateX(100%)';
      app.style.opacity = '0';
    }
    if (contactsView) {
      contactsView.style.display = 'flex';
      contactsView.style.opacity = '0';
      contactsView.style.transform = 'translateX(-20%)';
      contactsView.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
      void contactsView.offsetWidth;
      contactsView.style.opacity = '1';
      contactsView.style.transform = 'translateX(0)';
    }
    setTimeout(function() {
      if (navToken !== _chatNavToken) {
        // Se abrió otro chat durante la animación: solo deshacer los estilos de la animación
        if (app) { app.style.transition = ''; app.style.transform = ''; app.style.opacity = ''; }
        if (contactsView) { contactsView.style.transition = ''; contactsView.style.transform = ''; contactsView.style.opacity = ''; contactsView.style.display = ''; }
        return;
      }
      if (backBtn) backBtn.classList.remove('visible');
      document.body.classList.remove('chat-view-active');
      var nameInput = document.getElementById('chat-contact-name');
      var subtitle = document.getElementById('chat-contact-subtitle');
      if (nameInput) nameInput.value = 'NEXO';
      if (subtitle) subtitle.textContent = '';
      var blePanel = document.getElementById('ble-panel');
      var bleOverlay = document.getElementById('ble-overlay');
      if (blePanel) blePanel.classList.remove('active');
      if (bleOverlay) bleOverlay.classList.remove('active');
      try {
        window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} }));
      } catch (e) {}
      if (window.NEXO.app) {
        window.NEXO.app.activeContact = null;
      }
      if (window.NEXO.app && window.NEXO.app.bleInterface) {
        window.NEXO.app.bleInterface._activeChatDeviceId = null;
      }
      if (app) {
        app.style.transition = '';
        app.style.transform = '';
        app.style.opacity = '';
      }
      if (contactsView) {
        contactsView.style.transition = '';
        contactsView.style.transform = '';
        contactsView.style.opacity = '';
      }
    }, 300);
  } catch (e) {
    console.warn('[MAIN] _doChatBack error:', e);
  }
}
