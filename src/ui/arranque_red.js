/**
 * arranque_red.js — F-154 (dueño 24-12: tras actualizar, la pantalla negra con el pulpo y nada más). Red de seguridad del arranque.
 * Si a los TOPE_MS la app no ha terminado de arrancar (el teléfono no contesta, el código no carga), se quita el pulpo y se dice. No guarda,
 * no borra y no reinicia nada: si el arranque acaba más tarde, el aviso se va solo y la app sigue normal. Lo que está a la espera de la persona
 * (la portada, los permisos) o con la app sin verse no cuenta. Va en el primer trozo (entry.js): sirve aunque main.js no cargue.
 * No sirve si es el teléfono el que está parado (hilo principal): ahí no corre nada de esto.
 */
import { t } from './i18n.js';

var TOPE_MS = 15000;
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
  a.style.cssText = 'position:fixed;inset:0;z-index:999999;background:var(--nx-bg,#000);color:var(--nx-text,#f4f5fb);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;box-sizing:border-box;';
  var h = document.createElement('div'); h.style.cssText = 'font-size:20px;font-weight:700;'; h.textContent = '⚠ ' + t('chat_init_error', 'Nexbeat no pudo abrir');
  var p = document.createElement('div'); p.style.cssText = 'font-size:15px;line-height:1.45;max-width:320px;color:var(--nx-muted,#a0a3b1);'; p.textContent = t('chat_init_body', 'Reinicia tu teléfono y vuelve a abrirla. No la desinstales: ahí están tus chats.');
  a.appendChild(h); a.appendChild(p); document.body.appendChild(a);
}
/** Empieza (o vuelve a empezar) la cuenta. */
export function vigilaArranque() { if (_listo) return; clearTimeout(_reloj); _reloj = setTimeout(_avisa, TOPE_MS); }
/** La app arrancó, o falló y ya lo dice ella: fuera el reloj y el aviso. */
export function arranqueHecho() { _listo = true; clearTimeout(_reloj); _reloj = null; _quitaAviso(); }
