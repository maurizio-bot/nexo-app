/**
 * arranque_red.js — F-156 (dueño 24-12: tras actualizar, la pantalla negra con el pulpo y nada más). Vigila el arranque POR PASOS: al tocar el icono
 * hay unos pasos y al final se ve la lista de chats; si uno no cumple, se quita el pulpo y se dice.
 *   idioma → código cargado (main.js) → el teléfono contesta → contactos leídos → app montada → lista de chats pintada
 *  - Un paso que FALLA (arranqueFalla): el aviso, al momento.
 *  - Un paso que no contesta: PARADO_MS sin que cumpla ninguno, desde el último que cumplió, y entonces se COMPRUEBA: ¿la lista ya está? No se dice.
 *    ¿El teléfono contesta una pregunta corta? Está vivo y es el paso el lento: PARADO_MS más. No contesta, o tampoco avanza: se dice. Un arranque
 *    lento que avanza no avisa nunca.
 *  - Hecho = la lista a la vista (pintada y sin el pulpo encima).
 * Lo que espera a la persona (portada, permisos, candado) y la app sin verse no cuentan. No guarda, no borra y no reinicia nada: si la app abre
 * después, el aviso se va solo. Va en el primer trozo (entry.js): sirve aunque main.js no cargue. Si el parado es el teléfono (hilo principal) no
 * corre nada de esto.
 */
import { t } from './i18n.js';

export var PARADO_MS = 5000;
var MIRA_MS = 300; // con la persona delante, cada cuánto se mira si ya terminó
// El pulpo de la pantalla de carga con los ojos en cruz (aprobado por el dueño 24-12): la misma imagen, con los ojos tapados y las cruces encima
var PULPO = '<svg viewBox="205 250 614 524" width="230" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="nxojoA" x1="0" y1="0" x2="1" y2="1"><stop offset=".08" stop-color="rgb(41,141,255)"/><stop offset=".92" stop-color="rgb(51,124,254)"/></linearGradient><linearGradient id="nxojoB" x1="0" y1="0" x2="1" y2="1"><stop offset=".08" stop-color="rgb(47,129,255)"/><stop offset=".92" stop-color="rgb(55,116,255)"/></linearGradient></defs>' +
  '<image href="assets/nexo_splash.jpg" width="1024" height="1024"/><circle cx="469" cy="433" r="28" fill="url(#nxojoA)"/><circle cx="531" cy="420" r="19" fill="url(#nxojoB)"/><path d="M451 415L487 451M487 415L451 451" stroke="#000" stroke-width="11" stroke-linecap="round"/><path d="M519 408L543 432M543 408L519 432" stroke="#000" stroke-width="8.5" stroke-linecap="round"/></svg>';
var PREGUNTA_MS = 1000, GUARDA = 'nexo_arranque';
var _reloj = null, _hecho = false, _gracia = '', _nota = '', _lista = false, _fuera = false, _avisado = false, _pausas = 0;
var _pasos = [], _dur = [], _t0 = Date.now(), _ultimo = _t0;

function _espera() { return _pausas > 0 || document.visibilityState === 'hidden' || !!document.getElementById('nx-portada') || !!document.getElementById('nexo-perm-overlay') || !!document.getElementById('nexo-lock') || !!document.getElementById('nexo-atrest-lost'); }
function _arma(ms) { clearTimeout(_reloj); if (typeof document === 'undefined') return; var pedido = Date.now() + ms; _reloj = setTimeout(function() { _mira(pedido); }, ms); }
function _mira(pedido) {
  if (_hecho || _avisado) return;
  if (_espera()) { _reloj = setTimeout(_trasEsperar, MIRA_MS); return; }
  if (Date.now() - pedido > 1000) { _arma(PARADO_MS); return; } // el reloj llegó tarde: la página estuvo congelada u ocupada, no es que nadie conteste
  if (_lista) { _quitaPulpo(); _fuera = true; _mirarHecho(); return; } // pintada debajo del pulpo: se enseña
  var n = _pasos.length, tras = '«' + (_pasos[n - 1] || 'nada') + '»'; // i18n-ok: registro
  if (_gracia) { _avisa('no avanza tras ' + tras + '; ' + _gracia); return; } // i18n-ok: registro
  _pregunta().then(function(ms) {
    if (_hecho || _avisado || _pasos.length !== n) return; // mientras se preguntaba, avanzó
    if (_espera()) { _reloj = setTimeout(_trasEsperar, MIRA_MS); return; }
    if (ms < 0) { _avisa('no avanza tras ' + tras + '; el teléfono no contesta en ' + PREGUNTA_MS + ' ms'); return; } // i18n-ok: registro
    _gracia = 'el teléfono sí contestó (' + ms + ' ms) y se esperó otra vez'; // i18n-ok: registro
    console.warn('[ARRANQUE] ' + PARADO_MS / 1000 + ' s sin avanzar tras ' + tras + '; el teléfono contesta (' + ms + ' ms): se espera otra vez'); // i18n-ok: registro
    _arma(PARADO_MS);
  });
}
// ¿El teléfono está vivo? Una pregunta que no lee el disco ni espera a nadie. → los ms que tardó, o -1
function _pregunta() {
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE, t0 = Date.now();
  return new Promise(function(res) {
    setTimeout(function() { res(-1); }, PREGUNTA_MS);
    try { if (pl && typeof pl.isAdvertising === 'function') Promise.resolve(pl.isAdvertising()).then(function() { res(Date.now() - t0); }, function() { res(Date.now() - t0); }); } catch (e) {}
  });
}
function _quitaPulpo() { var s = document.getElementById('splash-native'); if (s) s.remove(); }
// Para el diagnóstico: qué paso no cumplió y qué dijo la comprobación (queda para la siguiente vez que abra)
function _apunta(x) { _nota = x; try { localStorage.setItem(GUARDA, new Date().toISOString().slice(0, 19) + 'Z ' + x); } catch (e) {} }
/** Lo de este arranque y el último que salió mal, para el diagnóstico. */
export function arranqueResumen() {
  var antes = ''; try { antes = localStorage.getItem(GUARDA) || ''; } catch (e) {}
  return (_dur.length ? _dur.join(' · ') : 'sin pasos') + (antes ? '\n  último que no pudo abrir: ' + antes : ''); // i18n-ok: texto del diagnóstico
}
function _trasEsperar() { if (_hecho || _avisado) return; if (_espera()) _reloj = setTimeout(_trasEsperar, MIRA_MS); else _arma(PARADO_MS); }
function _quitaAviso() { _avisado = false; var a = document.getElementById('nexo-no-inicia'); if (a) a.remove(); }
function _avisa(por) {
  clearTimeout(_reloj); _avisado = true; _apunta(por);
  console.warn('[ARRANQUE] ' + por + ': se dice que no pudo abrir'); // i18n-ok: registro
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
function _mirarHecho() {
  if (typeof document === 'undefined' || _hecho || !_lista || !_fuera) return;
  _hecho = true; clearTimeout(_reloj); _quitaAviso();
  if (_nota) _apunta(_nota + '; abrió después, a los ' + Math.round((Date.now() - _t0) / 1000) + ' s'); // i18n-ok: registro
  console.log('[ARRANQUE] Lista a la vista a los ' + (Date.now() - _t0) + ' ms'); // i18n-ok: registro
}
/** Cumplió un paso (cuenta la primera vez de cada uno). */
export function arranquePaso(paso) {
  if (_hecho || _pasos.indexOf(paso) >= 0) return;
  var ahora = Date.now();
  _gracia = ''; _pasos.push(paso); _dur.push(paso + ' ' + (ahora - _ultimo) + ' ms'); console.log('[ARRANQUE] ' + paso + ': +' + (ahora - _ultimo) + ' ms'); _ultimo = ahora; // i18n-ok: registro
  if (paso === 'lista') _lista = true;
  if (!_avisado) _arma(PARADO_MS);
  _mirarHecho();
}
/** Un paso falló y no se puede seguir: se dice ya (si la lista ya está a la vista, no). */
export function arranqueFalla(paso, e) {
  _mirarHecho();
  if (_hecho || _avisado || typeof document === 'undefined') return;
  _avisa('falló «' + paso + '» (' + ((e && e.message) || e) + ')'); // i18n-ok: registro
}
/** Montada la app, la lista aún no se ha puesto (teléfono lento): lo que pueda esperar, espera. Si no pudo abrir, no. */
export function arranqueSinLista() { return !_lista && !_avisado && _pasos.indexOf('interfaz') >= 0; }
/** Se quitó la pantalla de inicio. */
export function arranqueSinPulpo() { _fuera = true; _mirarHecho(); }
/** Mientras Android pregunta algo a la persona. */
export function arranquePausa(si) { _pausas = Math.max(0, _pausas + (si ? 1 : -1)); }
/** ¿Android le está preguntando algo a la persona? */
export function arranqueEnPausa() { return _pausas > 0; }
export function vigilaArranque() { _arma(PARADO_MS); }
/** Ahora le toca a la persona (permisos): fuera el aviso. */
export function arranquePersona() { _quitaAviso(); if (!_hecho) _arma(PARADO_MS); }
