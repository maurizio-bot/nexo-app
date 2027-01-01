/**
 * NEXO — D-17: cuánta gente con Nexbeat hay cerca.
 *  - La línea de encima de la lista de chats dice cuántos hay por Bluetooth AHORA. Solo lee lo que la app ya sabe (enlaces, avisos
 *    oídos y teléfonos encontrados): no escanea ni pregunta nada, y sin nadie cerca no sale.
 *  - Al tocarla se abre el panel de siempre del «+», sin nada en medio (dueño 25-12).
 */
import { t } from './i18n.js';
import { _getBLEContacts, _normId } from './ble_helpers.js';
import { nearInfo } from './find_near.js';
import { isBlocked } from './bloqueo.js';

export var CERCA_VISTO_MS = 6 * 60000;        // sin enlace se le cuenta hasta 6 min después de oírlo: sin internet se busca cada 5 (scan_cal.js)
var REPASO_MS = 5000, _tick = null, _prisa = null;
var _oido = new Map();                        // desconocido → última vez oído (cada búsqueda vacía foundDevices)

function _ventana() { return typeof window.NEXO_CERCA_MS === 'number' ? window.NEXO_CERCA_MS : CERCA_VISTO_MS; } // pruebas
function _bi() { return window.bleInterface || null; }

function _oye(bi) {
  [bi.foundDevices, bi._recentFound].forEach(function(m) { if (m) m.forEach(function(d) {
    var nx = _normId(d && d.deviceUUID), at = (d && d.lastSeen) || 0;
    if (nx && at > (_oido.get(nx) || 0) && nx !== _normId(bi.localNexoId)) _oido.set(nx, at);
  }); });
}
/** Cuántos hay cerca ahora, contactos o no (los bloqueados no cuentan). */
export function cercanos(now) {
  var bi = _bi(), n = 0, hay = {}; now = now || Date.now();
  if (!bi) return 0;
  _getBLEContacts().forEach(function(c) {
    var nx = _normId(c.nexoId || c.deviceUUID);
    if (!nx || hay[nx]) return;
    hay[nx] = 1;
    if (isBlocked(nx)) return;
    var v = now - nearInfo(nx, now).lastAt < _ventana();
    try { v = v || !!bi._bleReadyFor(nx); } catch (e) {} // el enlace Bluetooth, aunque se hable por otro camino
    if (v) n++;
  });
  _oye(bi);
  _oido.forEach(function(at, nx) {
    if (now - at > _ventana()) { _oido.delete(nx); return; }
    if (!hay[nx] && !isBlocked(nx)) n++;
  });
  return n;
}
function _cuantos(n) { return n === 1 ? t('pri_cerca_uno', '1 persona con Nexbeat cerca de ti') : t('pri_cerca_n', '{n} personas con Nexbeat cerca de ti').replace('{n}', String(n)); }

function _pinta(vuelve) {
  if (document.visibilityState === 'hidden' || (vuelve !== true && document.body.classList.contains('chat-view-active'))) return;
  var list = document.getElementById('main-contacts-list'), host = list && list.parentNode, p = document.getElementById('nx-cerca');
  if (!host) return;
  // con la lista vacía ya lo dice su tarjeta «Cerca de ti» (primeros.js); buscando en la lista, estorba
  var n = list.classList.contains('nx-vacia') || host.classList.contains('nx-cs-filtering') ? 0 : cercanos();
  if (!n) { if (p) p.remove(); return; }
  if (!p) {
    p = document.createElement('button'); p.id = 'nx-cerca'; p.type = 'button'; p.className = 'nx-cerca-pill';
    p.onclick = function() { var bi = _bi(); if (bi) bi.togglePanel(); }; // lo mismo que el «+» (ble_ui.js)
    host.insertBefore(p, list);
  }
  var s = _cuantos(n); if (p.textContent !== s) p.textContent = s;
}

function _pronto() { if (!_prisa) _prisa = setTimeout(function() { _prisa = null; _pinta(); }, 100); }
export function cercanosInstall() {
  if (_tick) return;
  _tick = setInterval(_pinta, REPASO_MS);
  window.addEventListener('nexo:lista:vuelve', function() { _pinta(true); }); // F-272
  ['nexo:ble:linkChange', 'nexo:ble:contactAdded', 'nexo:ble:closeChat', 'visibilitychange'].forEach(function(e) { (e === 'visibilitychange' ? document : window).addEventListener(e, _pronto); });
  _pinta();
}
