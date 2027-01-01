/**
 * NEXO — Navegación del chat (sacada de main.js en la ronda 2752, sin cambios): abrir y cerrar el chat, botón atrás,
 * y vaciar los mensajes en pantalla. Deslizar desde el borde para volver: swipe_back.js.
 */
import { _cancelReply, _renderedMessageIds } from './chat_actions.js';
import { _cleanupObjectURLs } from './media_limits.js';
import { t } from './i18n.js';
import { capaDeArriba } from './capas.js';
import { setupSwipeBack, gestoAtras } from './swipe_back.js';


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
    setupSwipeBack(_doChatBack);
    _setupPullToClose();
    // F-80b (dueño 23-12): los chats se comparan solos UNA vez por contacto al abrir la app o volver a ella (sync_apertura.js); ni al entrar a un
    // chat ni cada 15 s (diag. 3706: por datos móviles, sin fin). Este reloj solo mira, sin mandar nada, si a alguien que faltaba ya le llegó camino.
    setInterval(function() { try { if (!document.hidden) _syncFaltan(); } catch (x) {} }, SYNC_TICK_MS);
    document.addEventListener('visibilitychange', function() { try { if (!document.hidden) _syncAllOnResume(); } catch (x) {} });
    window.__nexoSyncAllOnResume = _syncAllOnResume; // M3b: también al volver por el aviso nativo (ble_startup._onAppResumed); cada contacto, 1 vez / 15 s
    // Ronda 2801 (pedido del dueño #101): el «atrás» del sistema Android (botón o gesto de borde) lo maneja el
    // MainActivity nativo llamando a esta función. Cierra lo que esté arriba (en orden) y devuelve true si manejó
    // el «atrás»; si devuelve false, el nativo hace lo de siempre (mandar la app a segundo plano). Así deslizar-atrás
    // o el botón cierran primero el visor/estado/cámara y luego el chat, en vez de salir de la app de golpe.
    // El orden (qué está encima) vive en capas.js, el mismo que usa deslizar desde el borde (swipe_back.js, D-15).
    window.__nexoHandleBack = function() {
      try {
        if (gestoAtras()) return true; // la pantalla que ya salía con el dedo: no se cierra otra
        var capa = capaDeArriba(_doChatBack);
        if (!capa) return false;
        capa.cerrar();
        return true;
      } catch (e) { return false; }
    };
  } catch (e) {
    console.warn('[MAIN] _setupBackButton error:', e);
  }
}

// 3359 (dueño 27-11): «actualizar» el chat abierto: lo mío pendiente sale ya, se pide al otro lo que me falte (sincronía de sesión,
// por el camino que haya) y a los relés lo reciente. La sincronía completa por tramos (archivos, grupos) es el punto 0 del plan.
// CI 3203 (btonoff B2): la sincronía S1 al entrar al chat o al deslizar abajo se pedía a lo que diera el resolvedor, que sin camino
// listo devuelve la dirección Bluetooth GUARDADA del contacto: con el Bluetooth apagado se escribía por él (y sin enlace no llega a
// nadie). El pedido de sincronía es de control y no se guarda para reintentar: solo sale por un camino que de verdad llega AHORA
// (Wi-Fi, internet o un enlace Bluetooth listo); si no hay, no se manda y la sincronía corre al conectar (ble_link_view/ble_keys).
var SYNC_TICK_MS = 15000, SYNC_NET_VEZ = 6;
function _openChatNx() {
  var c = window.NEXO && window.NEXO.app && window.NEXO.app.activeContact;
  if (!c || !document.body.classList.contains('chat-view-active')) return '';
  return String(c.nexoId || c.deviceUUID || '').toLowerCase();
}
// Pide la comparación con un contacto si le toca (una por apertura) y tiene camino ahora. Por internet, nada mientras un relé limite o castigue
function _syncWith(nx) {
  var bi = window.bleInterface, ack = bi && bi.ackSystem;
  if (!ack || !/^nx[0-9a-z]{8}$/.test(nx) || typeof ack.comparaSiToca !== 'function' || !ack.leToca(nx)) return false;
  var dev = _syncDev(bi, nx);
  if (!dev) return false;
  if (/^net:/i.test(String(dev))) { try { if (bi.net && typeof bi.net.relayLimitedRecently === 'function' && bi.net.relayLimitedRecently()) return false; } catch (x) {} }
  return ack.comparaSiToca(dev, nx);
}
// La app se abrió, volvió a primer plano, o (aMano) la persona deslizó la lista: empieza una apertura nueva y se compara con quien tenga camino
function _syncAllOnResume(aMano) {
  var bi = window.bleInterface, ack = bi && bi.ackSystem;
  if (!ack || typeof ack.aperturaNueva !== 'function' || !ack.aperturaNueva(aMano === true)) return;
  _syncFaltan();
}
// Los que faltan por comparar en esta apertura: el chat abierto primero y luego lo más reciente. Bluetooth/Wi-Fi de a uno cada 300 ms; por
// internet (sobres a los relés), SYNC_NET_VEZ por vuelta, uno cada 2 s: sin ráfaga que haga limitar a un relé; los demás, en la siguiente
function _syncFaltan() {
  var bi = window.bleInterface, ack = bi && bi.ackSystem;
  if (!ack || typeof ack.leToca !== 'function' || typeof bi.getContacts !== 'function') return;
  _syncWith(_openChatNx());
  Promise.resolve(bi.getContacts()).then(function(list) {
    var loc = [], net = [];
    (list || []).slice().sort(function(a, b) { return (Number(b && b.lastMessageAt) || 0) - (Number(a && a.lastMessageAt) || 0); }).forEach(function(c) {
      var nx = String((c && (c.nexoId || c.deviceUUID)) || '').toLowerCase(), dev = null;
      try { dev = /^nx[0-9a-z]{8}$/.test(nx) && ack.leToca(nx) ? _syncDev(bi, nx) : null; } catch (x) {}
      if (dev) (/^net:/i.test(String(dev)) ? net : loc).push(nx);
    });
    loc.forEach(function(nx, k) { setTimeout(function() { try { _syncWith(nx); } catch (x) {} }, 300 * (k + 1)); });
    net.slice(0, SYNC_NET_VEZ).forEach(function(nx, k) { setTimeout(function() { try { _syncWith(nx); } catch (x) {} }, 2000 * (k + 1)); });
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
    try { var dev = _syncDev(bi, nx); bi.ackSystem.apManual(nx, !!dev); if (dev && bi.ackSystem && typeof bi.ackSystem.sendSessionSync === 'function') bi.ackSystem.sendSessionSync(dev, nx); } catch (e) {}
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
    try { window.dispatchEvent(new CustomEvent('nexo:lista:vuelve')); } catch (e) {} // F-272: las líneas de encima de la lista se ponen antes de que se vea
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
