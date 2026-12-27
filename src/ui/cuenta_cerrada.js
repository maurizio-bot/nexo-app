/**
 * cuenta_cerrada.js (dueño 27-12) — la cuenta se recuperó en otro teléfono: aquí solo queda esta pantalla (ni chats ni envíos; la regla y quién la
 * pone: src/fenix/fenix_cierre.js). Tapa toda la app, por encima de cualquier hoja o aviso, también al abrir de nuevo. Nada se borra.
 */
import { t } from './i18n.js';
import { cierreMarca } from '../fenix/fenix_cierre.js';

var _obs = null, _va = false;
function _tapa() { return document.getElementById('nexo-cerrada'); }
function _arriba() { var o = _tapa(); if (o && o.parentNode && o.parentNode.lastElementChild !== o && !document.getElementById('nexo-lock')) o.parentNode.appendChild(o); } // con el bloqueo de Nexbeat puesto, manda él
function _dice(x) { var m = _tapa() && _tapa().querySelector('.nx-cc-dice'); if (m) m.textContent = x; }

function _muestra() {
  if (_tapa() || !document.body) return;
  try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
  var o = document.createElement('div'); o.id = 'nexo-cerrada'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
  o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:var(--nx-bg,#000);color:var(--nx-text,#f4f5fb);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;box-sizing:border-box;text-align:center;';
  var h = document.createElement('div'); h.style.cssText = 'font-size:22px;font-weight:800;letter-spacing:-0.3px;max-width:320px;'; h.textContent = t('cc_titulo', 'Tu cuenta se abrió en otro teléfono');
  var p = document.createElement('div'); p.style.cssText = 'font-size:15px;line-height:1.5;color:var(--nx-muted);max-width:320px;'; p.textContent = t('cc_texto', 'En este teléfono quedó cerrada. No se borró nada.');
  var b = document.createElement('button'); b.className = 'nx-btn nx-cc-no'; b.style.minHeight = '48px'; b.style.padding = '0 24px'; b.textContent = t('fx3_self_no', 'No fui yo');
  var m = document.createElement('div'); m.className = 'nx-cc-dice'; m.setAttribute('aria-live', 'polite'); m.style.cssText = 'font-size:14px;line-height:1.5;max-width:320px;min-height:42px;';
  b.onclick = _noFui;
  [h, p, b, m].forEach(function(x) { o.appendChild(x); });
  document.body.appendChild(o);
  if (!_obs && typeof MutationObserver === 'function') { _obs = new MutationObserver(_arriba); _obs.observe(document.body, { childList: true }); }
}
function _quita() { if (_obs) { _obs.disconnect(); _obs = null; } var o = _tapa(); if (o) o.remove(); }

function _noFui() {
  var fx = window.bleInterface && window.bleInterface.fenix, ent = fx && fx.ent;
  if (_va || !ent) return;
  _va = true; _dice('');
  ent.init().then(function() { return ent.reabrir(); }).then(function(r) {
    if (r === 'espera' || r === 'quitada' || r === 'no_huella') _dice(t('cc_huella', 'Para abrirla aquí hace falta una huella que lleve 3 días en este teléfono.'));
    else if (r === 'no_lock') _dice(t('fe_veto_nolock', 'Para impedirlo, tu teléfono necesita un bloqueo de pantalla (huella, cara, patrón o PIN). Ponlo en los ajustes del teléfono.'));
  }, function(e) { console.warn('[FENIX-E] Abrir la cuenta aquí: ' + (e && e.message)); }).then(function() { _va = false; });
}

export function initCuentaCerrada() {
  if (cierreMarca()) _muestra();
  window.addEventListener('nexo:cuenta:cerrada', function(e) { if (e && e.detail && e.detail.n) _muestra(); else _quita(); });
}
