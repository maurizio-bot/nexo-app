/**
 * arranque_red.js — F-154 (dueño 24-12: tras actualizar, la pantalla negra con el pulpo y nada más). Red de seguridad del arranque.
 * Si a los TOPE_MS la app no ha terminado de arrancar (el teléfono no contesta, el código no carga), se quita el pulpo y se dice. No guarda,
 * no borra y no reinicia nada: si el arranque acaba más tarde, el aviso se va solo y la app sigue normal. Lo que está a la espera de la persona
 * (la portada, los permisos) o con la app sin verse no cuenta. Va en el primer trozo (entry.js): sirve aunque main.js no cargue.
 * No sirve si es el teléfono el que está parado (hilo principal): ahí no corre nada de esto.
 */
import { t } from './i18n.js';

var TOPE_MS = 15000;
// El pulpo de la pantalla de carga con los ojos en cruz (aprobado por el dueño 24-12): la misma imagen, con los ojos tapados y las cruces encima
var PULPO = '<svg viewBox="205 250 614 524" width="230" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="nxojoA" x1="0" y1="0" x2="1" y2="1"><stop offset=".08" stop-color="rgb(41,141,255)"/><stop offset=".92" stop-color="rgb(51,124,254)"/></linearGradient><linearGradient id="nxojoB" x1="0" y1="0" x2="1" y2="1"><stop offset=".08" stop-color="rgb(47,129,255)"/><stop offset=".92" stop-color="rgb(55,116,255)"/></linearGradient></defs>' +
  '<image href="assets/nexo_splash.jpg" width="1024" height="1024"/><circle cx="469" cy="433" r="28" fill="url(#nxojoA)"/><circle cx="531" cy="420" r="19" fill="url(#nxojoB)"/><path d="M451 415L487 451M487 415L451 451" stroke="#000" stroke-width="11" stroke-linecap="round"/><path d="M519 408L543 432M543 408L519 432" stroke="#000" stroke-width="8.5" stroke-linecap="round"/></svg>';
var _reloj = null, _listo = false;

function _quitaPulpo() { var s = document.getElementById('splash-native'); if (s) s.remove(); }
function _quitaAviso() { var a = document.getElementById('nexo-no-inicia'); if (a) a.remove(); }
function _esperaPersona() { return document.visibilityState === 'hidden' || !!document.getElementById('nx-portada') || !!document.getElementById('nexo-perm-overlay'); }
function _avisa() {
  _reloj = null;
  if (_listo) return;
  if (_esperaPersona()) { vigilaArranque(); return; }
  console.warn('[ARRANQUE] ' + TOPE_MS / 1000 + ' s sin terminar de arrancar: se quita la pantalla de inicio y se dice'); // i18n-ok: registro
  _quitaPulpo();
  if (document.getElementById('nexo-no-inicia')) return;
  // Tapa toda la pantalla: detrás está la lista vacía, y parecería que se perdió todo
  var a = document.createElement('div'); a.id = 'nexo-no-inicia'; a.setAttribute('role', 'alert');
  a.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 32px;text-align:center;box-sizing:border-box;';
  a.innerHTML = PULPO; // dibujo fijo de la app
  var im = a.querySelector('image'), svg = a.firstChild; if (im) im.addEventListener('error', function() { svg.remove(); }); // sin la imagen, solo el texto (no unos ojos sueltos)
  var h = document.createElement('div'); h.style.cssText = 'margin-top:22px;font-size:20px;font-weight:700;color:#fff;'; h.textContent = t('chat_init_error', 'Nexbeat no pudo abrir');
  var p = document.createElement('div'); p.style.cssText = 'margin-top:8px;font-size:15px;line-height:22px;color:#9a9aa5;'; p.textContent = t('chat_init_body', 'Reinicia tu teléfono y vuelve a abrirla. No la desinstales: ahí están tus chats.');
  a.appendChild(h); a.appendChild(p); document.body.appendChild(a);
}
/** Empieza (o vuelve a empezar) la cuenta. */
export function vigilaArranque() { if (_listo) return; clearTimeout(_reloj); _reloj = setTimeout(_avisa, TOPE_MS); }
/** La app arrancó, o falló y ya lo dice ella: fuera el reloj y el aviso. */
export function arranqueHecho() { _listo = true; clearTimeout(_reloj); _reloj = null; _quitaAviso(); }
