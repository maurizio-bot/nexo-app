/**
 * Mientras la persona escribe un PIN o una contraseña de Nexbeat, Android no deja que otra app dibuje encima (hideOverlays, Android 12 y después). Solo en ese
 * rato: las burbujas de otras apps vuelven al salir del campo. Antes de Android 12 no hace nada.
 */
var _on = false, _t = null;
function _pide(on) {
  if (on === _on) return; _on = on;
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
  if (pl && typeof pl.hideOverlays === 'function') { try { Promise.resolve(pl.hideOverlays({ on: on })).catch(function() {}); } catch (e) {} }
}
function _es(e) { return !!e && e.tagName === 'INPUT' && e.type === 'password'; }
function _mira() { clearTimeout(_t); _t = null; _pide(_es(document.activeElement)); }
export function tecleaSeguroInstall() {
  if (typeof document === 'undefined' || window.__nexoTeclea) return; window.__nexoTeclea = true;
  document.addEventListener('focusin', _mira);
  document.addEventListener('focusout', function() { clearTimeout(_t); _t = setTimeout(_mira, 150); }); // de un campo al siguiente no se apaga
  // un campo que se quita de la pantalla no siempre avisa
  setInterval(function() { if (_on) _mira(); }, 1000);
}
