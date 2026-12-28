/**
 * llamada_wifi.js — F-255 (dueño 28-12): la llamada va por Bluetooth y el Wi-Fi de ESTE teléfono está apagado: se dice en la pantalla de la llamada,
 * una vez por llamada, con un botón que abre el Wi-Fi del sistema (una app no puede encenderlo sola desde Android 10). No hace falta internet: al
 * encenderlo, aware_enlace.js sube solo la llamada. Se carga solo cuando hace falta. El aspecto, el de la tarjeta de los archivos (wifi_tarjeta.js).
 */
import { t } from './i18n.js';

var ICONO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a14.5 14.5 0 0 1 20 0"/><circle cx="12" cy="19.5" r=".6"/><path d="M3 3l18 18"/></svg>';
var dichas = new Set();

function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _pantalla() { return document.getElementById('nexo-call-screen'); }
function _quita() { var v = document.getElementById('nx-wifi-llamada'), p = _pantalla(); if (v) v.remove(); if (p) p.classList.remove('nc-wifiav'); }

export function avisaWifi(id) {
  var sc = document.querySelector('#nexo-call-screen .nc-bottom');
  if (!sc || dichas.has(id)) return;
  dichas.add(id);
  _quita();
  var c = _el('div', 'nx-wifi-aviso'), ic = _el('span', 'ic'), tx = _el('div', 'tx'), no = _el('button', 'no', '×'), si = _el('button', 'si', t('wt_encender', 'Encender'));
  c.id = 'nx-wifi-llamada'; c.setAttribute('role', 'status');
  ic.innerHTML = ICONO;
  tx.append(_el('div', 'tt', t('wt_yo_t', 'Tu Wi-Fi está apagado')), _el('div', 'ts', t('wt_llamada_s', 'Enciéndelo y la llamada irá mejor. No hace falta internet.')));
  no.type = si.type = 'button'; no.setAttribute('aria-label', t('wt_cerrar', 'Cerrar'));
  no.onclick = function(e) { e.stopPropagation(); _quita(); };
  si.onclick = function(e) { e.stopPropagation(); var pl = _plugin(); if (pl && typeof pl.openAlertSetting === 'function') try { pl.openAlertSetting({ what: 'wifi' }).catch(function() {}); } catch (x) {} };
  c.append(ic, tx, no, si);
  sc.insertBefore(c, sc.firstChild);
  // Con los dos círculos de la videollamada por Bluetooth, se achican para que el aviso no tape ninguno (chat_tools.css)
  var p = _pantalla(); p.style.setProperty('--nb', sc.offsetHeight + 'px'); p.classList.add('nc-wifiav');
}
/** El Wi-Fi ya está encendido: el aviso sobra */
export function yaHayWifi() { _quita(); }
