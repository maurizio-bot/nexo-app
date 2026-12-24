/**
 * D-3 (dueño 22-12): «Teclado privado» en Ajustes → Privacidad, apagado de entrada. Encendido, la parte nativa le PIDE al teclado que no
 * aprenda de lo que se escribe en la app (TecladoPrivado.kt). Cada teclado decide si lo cumple: el texto no promete más.
 */
import { t } from './i18n.js';

var KEY = 'nexo_private_kb';
function _on() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
function _manda(on) {
  try { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; if (p && typeof p.setPrivateKeyboard === 'function') Promise.resolve(p.setPrivateKeyboard({ on: on })).catch(function() {}); } catch (e) {}
}
export function tecladoInit() { if (_on()) _manda(true); }

export function tecladoAjusteHtml() {
  return '<label style="display:flex;align-items:center;gap:10px;font-size:14px;margin-top:14px;"><input type="checkbox" id="nexo-private-kb"> ' + t('kb_priv', 'Teclado privado') + '</label>' +
    '<div class="nx-sub" style="margin-top:6px;">' + t('kb_priv_sub', 'Le pide a tu teclado que no aprenda de lo que escribes en Nexbeat. Cada teclado decide si lo cumple.') + '</div>';
}
export function tecladoAjuste(sheet) {
  var b = sheet.querySelector('#nexo-private-kb'); if (!b) return;
  b.checked = _on();
  b.onchange = function() { try { localStorage.setItem(KEY, b.checked ? '1' : '0'); } catch (e) {} _manda(b.checked); };
}
