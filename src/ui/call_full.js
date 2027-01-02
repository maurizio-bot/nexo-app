/**
 * F-132 (dueño 23-12): la llamada o videollamada entrante (1 a 1 y de grupo) ocupa TODA la pantalla, siempre.
 *  - Dentro de Nexbeat: las hojas (Ajustes, Perfil, «Acerca de»…) van más arriba que la pantalla de llamada (z-index 2147483646/7) y la
 *    tapaban: sonaba y no se veía. Si al sonar hay algo encima, la llamada sube al frente y ahí se queda hasta que se minimiza o termina;
 *    lo que había abierto sigue abierto debajo. Lo único que nunca queda debajo es el bloqueo de la app (#nexo-lock).
 *  - Bloqueado o en otra app (Kotlin CallFront): el nativo tapa la página hasta que la pantalla de llamada está puesta de verdad, para
 *    que sobre el bloqueo no se vea ni un instante un chat. Aquí se le dice cuándo está puesta y cuándo deja de estarlo.
 */
var TOP = '2147483647';
var IDS = ['nexo-call2-screen', 'nexo-call-screen', 'nexo-gcall-screen']; // la segunda, debajo; se ve sola si la primera ya acabó
var _obs = null, _last = null, _onRing = null;

function _plugin() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; } catch (e) { return null; } }
function _shown(el) { return !!el && el.isConnected && !el.classList.contains('nc-minimized') && !el.classList.contains('nc-gone') && !el.classList.contains('nc-appmini'); }
function _live() { return IDS.map(function(id) { return document.getElementById(id); }).filter(_shown); }
function _ringing() {
  var b = window.bleInterface, g = b && b.gcall && b.gcall.state ? b.gcall.state() : null;
  return !!(g && g.state === 'ringing') || [b && b.calls, b && b.calls2].some(function(c) { return c && c.call && c.call.state === 'ringing'; });
}
function _z(el) { var z = parseInt(window.getComputedStyle(el).zIndex, 10); return isNaN(z) ? 0 : z; }
// Una capa fija que tapa casi toda la pantalla y gana a la llamada (z mayor, o el mismo y más abajo en el DOM)
function _covers(o, el) {
  if (o === el || o.id === 'nexo-lock' || IDS.indexOf(o.id) >= 0 || o.nodeType !== 1) return false;
  var s = window.getComputedStyle(o); if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') return false;
  var r = o.getBoundingClientRect(); if (r.width < window.innerWidth * 0.9 || r.height < window.innerHeight * 0.6) return false;
  var a = _z(o), b = _z(el);
  return a > b || (a === b && !!(el.compareDocumentPosition(o) & 4)); // 4: o va después
}
function _raise() {
  _live().forEach(function(el) {
    var over = Array.prototype.some.call(document.body.children, function(o) { return _covers(o, el); });
    if (!over) return;
    el.style.setProperty('z-index', TOP, 'important');
    document.documentElement.classList.add('nx-call-top'); // lo que abre la propia llamada («Agregar», «Mensaje»), por encima de ella
    if (el.nextElementSibling) document.body.appendChild(el); // aún suena: sin imágenes que se corten al moverla
    var lock = document.getElementById('nexo-lock'); if (lock) document.body.appendChild(lock);
    console.log('[CALL] La pantalla de llamada pasa al frente (había algo encima)');
  });
}
function _lower() {
  document.documentElement.classList.remove('nx-call-top');
  IDS.forEach(function(id) { var el = document.getElementById(id); if (el) el.style.removeProperty('z-index'); });
}
function _style() {
  if (document.getElementById('nx-call-top-css')) return;
  var s = document.createElement('style'); s.id = 'nx-call-top-css';
  s.textContent = 'html.nx-call-top #nexo-contact-picker,html.nx-call-top #nexo-call-reply,html.nx-call-top #nexo-scr-ask,html.nx-call-top #nexo-gscr-ask{z-index:' + TOP + ' !important}';
  document.head.appendChild(s);
}
// Al nativo: ¿se ve ya la llamada? Responde ring:true si el aviso está callado (la app se abrió sola encima de otra) y el tono lo pone la app
function _tell(on) {
  var hidden = document.visibilityState === 'hidden', k = on + '|' + hidden + '|' + _ringing();
  if (k === _last) return; _last = k;
  var pl = _plugin(); if (!pl || typeof pl.callScreenShown !== 'function' || (on && hidden)) return;
  Promise.resolve(pl.callScreenShown({ on: on })).then(function(r) { if (on && r && _ringing() && _onRing && (r.ring || r.suena)) _onRing(!!r.suena); }).catch(function() {});
}
export function callFullSync() {
  if (typeof document === 'undefined' || !document.body) return;
  var ring = _ringing(), live = _live();
  if (ring && live.length) {
    try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (e) {} // el teclado, fuera
    try { if (document.fullscreenElement) document.exitFullscreen().catch(function() {}); } catch (e) {} // un vídeo a pantalla completa va por encima de todo
    _style(); _raise();
    if (!_obs && typeof MutationObserver === 'function') { _obs = new MutationObserver(function() { if (_ringing()) _raise(); }); _obs.observe(document.body, { childList: true }); }
  } else if (_obs) { _obs.disconnect(); _obs = null; }
  if (!live.length) _lower();
  // dos cuadros: cuando el nativo destapa, la llamada ya está pintada
  if (live.length && document.visibilityState !== 'hidden' && typeof requestAnimationFrame === 'function') requestAnimationFrame(function() { requestAnimationFrame(function() { _tell(_live().length > 0); }); });
  else _tell(live.length > 0);
}
/** ¿Suena alguna entrante, en la línea que sea (1 a 1, segunda o grupo)? */
export function suenaEntrante() { return _ringing(); }
/** Lo que enseña contactos desde la llamada pide antes desbloquear el teléfono (sobre el bloqueo solo se ve la llamada). */
export function trasDesbloquear(fn) {
  var pl = _plugin(); if (!pl || typeof pl.callUnlock !== 'function') { fn(); return; }
  Promise.resolve(pl.callUnlock()).then(function(r) { if (!r || r.ok !== false) fn(); }).catch(fn);
}
/** onRing(suena): pone el tono de la entrante (calls_ui.js); suena (F-291): ya lo pone el teléfono, el de la app sobra */
export function installCallFull(onRing) {
  _onRing = onRing;
  var later = function() { setTimeout(callFullSync, 0); };
  ['nexo:call', 'nexo:call2', 'nexo:gcall', 'nexo:gcallRing', 'nexo:gcallEnded', 'nexo:callMin'].forEach(function(n) { window.addEventListener(n, later); });
  // la pantalla que dice «Llamada terminada» se quita sola al rato: entonces se baja la marca
  window.addEventListener('nexo:call', function(e) { if (!e.detail || e.detail.state === 'ended') setTimeout(callFullSync, 5200); });
  document.addEventListener('visibilitychange', function() { _last = null; later(); });
}
