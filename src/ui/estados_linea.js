/**
 * NEXO — F-103: «N estados nuevos», una línea encima de la lista de chats. Tocarla abre la pantalla Estados deslizándola sola, como con el dedo.
 * Solo sale si hay estados de contactos sin ver. No es un botón en la cabecera: ese lo quitó el dueño (01-12). Mismo estilo que «cerca de ti».
 */
import { t } from './i18n.js';
import { activeStatusContacts } from './estados.js';
import { estadosEntraSola } from './estados_screen.js';

var _prisa = null, _puesta = false;
function _sinVer() { return activeStatusContacts().reduce(function(n, c) { return n + (c.unseen || 0); }, 0); }

function _pinta() {
  if (document.visibilityState === 'hidden') return;
  var list = document.getElementById('main-contacts-list'), host = list && list.parentNode, p = document.getElementById('nx-est-linea');
  if (!host) return;
  var n = list.classList.contains('nx-vacia') || host.classList.contains('nx-cs-filtering') ? 0 : _sinVer(); // buscando en la lista, estorba
  if (!n) { if (p) p.remove(); return; }
  if (!p) {
    p = document.createElement('button'); p.id = 'nx-est-linea'; p.type = 'button'; p.className = 'nx-cerca-pill';
    p.onclick = estadosEntraSola;
    host.insertBefore(p, document.getElementById('nx-cerca') || list); // siempre encima de la de «cerca de ti» (cercanos.js pone la suya pegada a la lista)
  }
  var s = n === 1 ? t('est_linea_uno', '1 estado nuevo') : t('est_linea_n', '{n} estados nuevos').replace('{n}', String(n));
  if (p.textContent !== s) p.textContent = s;
}
function _pronto() { if (!_prisa) _prisa = setTimeout(function() { _prisa = null; _pinta(); }, 100); }

export function estadosLineaInstall() {
  if (_puesta) return;
  _puesta = true;
  ['nexo:estado', 'nexo:ble:contactAdded', 'nexo:ble:closeChat'].forEach(function(e) { window.addEventListener(e, _pronto); });
  window.addEventListener('nexo:lista:vuelve', _pinta); // F-272
  document.addEventListener('visibilitychange', _pronto);
  setInterval(_pinta, 60000); // los que cumplen 24 h
  _pronto();
}
