/**
 * Nexbeat — PISTAS DE PRIMER USO (dueño 29-11 «pistas de primer uso SÍ»; 01-12 eligió la opción A: archivo común + 5 pistas).
 * Una burbuja corta que enseña un gesto JUSTO cuando sirve, UNA vez por pista (marca `nexbeat_pista_<id>` en localStorage).
 * Reglas (las mismas que ya cumplía el aviso de los Estados, estados_screen.js):
 *  - Solo se da por vista cuando de verdad se ve: si hay algo encima (guía, nombre, batería, una hoja modal, otra pantalla completa
 *    que no es la suya) o la app no está a la vista, espera y reintenta (hasta ~90 s); si su momento pasó (`cuando()` falso), no se
 *    marca y sale en la próxima ocasión.
 *  - Una a la vez y como mucho UNA nueva cada 2 minutos: las demás esperan a su próxima ocasión (no se amontonan).
 *  - Se cierra con un toque en cualquier parte o sola a los 8 s. Va por encima de su pantalla (`host`: el visor, la llamada).
 * Las 5 pistas (opción A): chat (responder / reenviar / ❤️ / seleccionar), actualizar (deslizar abajo = sincronizar), quitar
 * (deslizar una fila de la lista a la derecha), visor (cerrar / ampliar / pasar de foto) y videollamada (zoom / pantalla completa /
 * botones). Prueba: tests/sim/pistas.js.
 */
import { t } from './i18n.js';

var PRE = 'nexbeat_pista_', GAP_MS = 2 * 60 * 1000, SHOW_MS = 8000, TRY_MS = 1500, TRIES = 60;
var _cur = null, _curT = null, _curV = null, _last = 0, _pend = {};

function _get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function _now() { return Date.now(); }
function _gap() { try { var g = window.NEXO_PISTA_GAP_MS; return typeof g === 'number' ? g : GAP_MS; } catch (e) { return GAP_MS; } } // las pruebas lo acortan

/** ¿Ya se vio esta pista? */
export function pistaVista(id) { return _get(PRE + id) === '1'; }

/** Lógica PURA: ¿puede salir una pista nueva ahora? (no vista, ninguna a la vista, y pasó el hueco desde la última) */
export function pistaPuede(vista, hayOtra, desdeUltima, gap) { return !vista && !hayOtra && desdeUltima >= (gap == null ? GAP_MS : gap); }

/** ¿Hay algo encima o la app no está a la vista? (la usa también el saludo de Navidad, navidad.js) */
export function pistaTapada() { return !!_cur || _blocked(null); }

function _blocked(host) {
  if (typeof document === 'undefined' || !document.body || document.visibilityState === 'hidden') return true;
  if (document.querySelector('#nx-portada, #nx-pide-bt, #nx-espera, #nx-prueba, #nexo-welcome-overlay, #nexo-name-overlay, #nexo-bat-overlay, #nexo-permisos, #nx-pri-ask, #nx-pri-toast, #nexo-est-hint, #nexo-settings-sheet, #nexo-profile-sheet')) return true;
  var modal = document.querySelector('[aria-modal="true"]');
  if (modal && !(host && (modal === host || host.contains(modal)))) return true;
  // algo fijo de pantalla completa por encima que no es su pantalla (recortar foto, fondo, juego, bloqueo, otra llamada…)
  var kids = document.body.children;
  for (var i = 0; i < kids.length; i++) {
    var k = kids[i];
    if (k === host || k.id === 'nx-pista' || k.id === 'ble-panel' || k.id === 'ble-overlay' || k.id === 'estados-screen') continue;
    if (host && k.contains(host)) continue;
    var cs = window.getComputedStyle ? window.getComputedStyle(k) : k.style;
    if ((cs.position || k.style.position) !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
    var z = parseInt(cs.zIndex || k.style.zIndex, 10);
    if (isNaN(z) || z <= 2400) continue;
    var st = k.style, full = st.inset === '0px' || st.inset === '0' || /inset\s*:\s*0/.test(k.getAttribute('style') || '') || (st.top === '0px' && st.bottom === '0px');
    if (full || !(st.top || st.bottom || st.width || st.height)) return true;
  }
  return false;
}

function _styles() {
  if (document.getElementById('nx-pista-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-pista-styles';
  s.textContent = [
    '#nx-pista{position:fixed;left:14px;right:14px;top:calc(68px + env(safe-area-inset-top,0px));z-index:2147483646;max-width:440px;margin:0 auto;',
    'pointer-events:none;display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:16px;background:linear-gradient(135deg,rgba(0,200,255,.96),rgba(168,85,247,.96));',
    'color:#fff;font-size:14px;line-height:1.45;box-shadow:0 8px 30px rgba(0,0,0,.45);animation:nxPistaIn .35s ease both;}',
    '#nx-pista.en{position:static;flex-shrink:0;box-sizing:border-box;margin:8px 12px 6px;max-width:none}',
    '#nx-pista .pi{font-size:20px;line-height:1.1;flex-shrink:0;}',
    '#nx-pista .pc{font-size:12px;opacity:.8;display:block;margin-top:4px;}',
    '#nx-pista.out{opacity:0;transform:translateY(-8px);transition:opacity .25s,transform .25s;}',
    '@keyframes nxPistaIn{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}',
    '@media (prefers-reduced-motion:reduce){#nx-pista{animation:none}}'
  ].join('');
  document.head.appendChild(s);
}

function _hide() {
  if (!_cur) return;
  var h = _cur; _cur = null; clearTimeout(_curT); clearInterval(_curV);
  try { document.removeEventListener('pointerdown', _hide, true); document.removeEventListener('touchstart', _hide, true); } catch (e) {}
  h.classList.add('out');
  setTimeout(function() { try { _fuera(h); } catch (e) {} }, 280);
}

// F-269 (Mau 1-01: el consejo tapaba el primer mensaje): los del chat no flotan: van entre los mensajes y la caja de escribir, y los mensajes suben para
// hacerle sitio. Así tampoco tapan el aviso de cifrado (F-127) ni el letrero de Bluetooth apagado (F-207).
var _ojo = null;
function _alFinal(mc) { return !!mc && mc.scrollHeight - mc.scrollTop - mc.clientHeight < 80; }
function _fuera(h) { // al irse, si se estaba al final del chat, el último mensaje sigue a la vista (no queda detrás de la caja de escribir)
  var mc = document.getElementById('messages-container'), abajo = _alFinal(mc), en = h.classList.contains('en');
  h.remove(); if (!mc || !en) return;
  mc.style.transition = 'none'; // su margen crece en 0,25 s (critical.css): se bajaría al final de antes, no al de ahora
  if (!document.getElementById('nx-prueba')) mc.style.paddingBottom = '';
  if (abajo) mc.scrollTop = mc.scrollHeight;
  void mc.offsetHeight; mc.style.transition = '';
}
function _acomoda() {
  var d = _cur, caja = document.getElementById('input-area'); if (!d || !caja || !d.classList.contains('en') || !d.parentNode) return;
  d.style.marginBottom = Math.max(0, Math.round(d.parentNode.getBoundingClientRect().bottom - caja.getBoundingClientRect().top)) + 6 + 'px'; // la caja de escribir flota abajo y crece
}
function _enFila(d) {
  var caja = document.getElementById('input-area'), mc = document.getElementById('messages-container'); if (!caja || !caja.parentNode) return false;
  var abajo = _alFinal(mc);
  d.classList.add('en'); caja.parentNode.insertBefore(d, caja); if (mc) mc.style.paddingBottom = '14px';
  _cur = d; _acomoda(); if (!_ojo && typeof ResizeObserver === 'function') { _ojo = new ResizeObserver(_acomoda); _ojo.observe(caja); }
  if (abajo) mc.scrollTop = mc.scrollHeight; // el último mensaje sigue a la vista
  return true;
}

function _show(id, icono, texto, cuando) {
  _styles();
  var d = document.createElement('div'); d.id = 'nx-pista'; d.setAttribute('role', 'status'); d.setAttribute('data-pista', id);
  var i = document.createElement('span'); i.className = 'pi'; i.textContent = icono || '💡';
  var b = document.createElement('span'); b.textContent = texto;
  var c = document.createElement('span'); c.className = 'pc'; c.textContent = t('pista_cerrar', 'Toca para cerrar');
  b.appendChild(c); d.appendChild(i); d.appendChild(b);
  if (!((id === 'chat' || id === 'actualizar') && _enFila(d))) document.body.appendChild(d);
  _cur = d; _last = _now();
  _set(PRE + id, '1');
  // el toque que la cierra no se come: el gesto que se está enseñando sigue funcionando (CI 3203: la burbuja tapaba la cabecera y
  // se tragaba el toque de la ✕ de la búsqueda o del nombre → pointer-events:none, el toque pasa a lo de abajo y la cierra igual)
  setTimeout(function() { if (_cur === d) { document.addEventListener('pointerdown', _hide, true); document.addEventListener('touchstart', _hide, true); } }, 400);
  _curT = setTimeout(_hide, SHOW_MS);
  // F-127: si su momento pasó (se salió del chat), se va
  clearInterval(_curV);
  _curV = setInterval(function() {
    var ok = true; try { ok = typeof cuando !== 'function' || !!cuando(); } catch (e) {}
    if (!ok) _hide();
  }, 250);
  console.log('[PISTA] ' + id);
}

/**
 * Pide mostrar la pista `id` una vez. opts: icono, host (la pantalla sobre la que va: el visor, la llamada), cuando() (¿sigue siendo
 * su momento?), espera (ms antes del primer intento). Devuelve false si ya se vio o ya está pedida.
 */
export function pista(id, texto, opts) {
  opts = opts || {};
  if (typeof document === 'undefined' || pistaVista(id) || _pend[id]) return false;
  _pend[id] = true;
  var n = 0;
  var go = function() {
    if (pistaVista(id)) { delete _pend[id]; return; }
    if (typeof opts.cuando === 'function') { var ok = false; try { ok = !!opts.cuando(); } catch (e) {} if (!ok) { delete _pend[id]; return; } }
    if (opts.host && !opts.host.isConnected) { delete _pend[id]; return; }
    if (!pistaPuede(false, !!_cur, _now() - _last, _gap()) || _blocked(opts.host)) {
      // otra pista hace poco: esta espera su próxima ocasión (no se amontonan)
      if (!_cur && _now() - _last < _gap()) { delete _pend[id]; return; }
      if (++n > TRIES) { delete _pend[id]; return; }
      setTimeout(go, TRY_MS); return;
    }
    delete _pend[id];
    _show(id, opts.icono, texto, opts.cuando);
  };
  setTimeout(go, opts.espera == null ? 1200 : opts.espera);
  return true;
}

// ── Las pistas de la opción A ────────────────────────────────────────────────────────────────────────────────────────────────────
function _enChat() { return !!document.body && document.body.classList.contains('chat-view-active'); }
function _enLista() { return !!document.body && !document.body.classList.contains('chat-view-active') && !!document.getElementById('contacts-view'); }

// F-269 (Mau 1-01): los trucos, cuando ya se escribieron; al empezar estorban (NN/g, 70 personas: leerlos antes no ayudó y todo pareció más difícil)
var CHAT_MIN = 10;
function _yaHablan() { return _enChat() && document.querySelectorAll('#messages-container .message').length >= CHAT_MIN; }
/** Al abrir un chat 1 a 1 con 10 mensajes o más: primero los gestos del mensaje; en otra ocasión, deslizar abajo para actualizar. */
export function pistasChat() {
  if (!pistaVista('chat')) {
    pista('chat', t('pista_chat', 'Desliza un mensaje a la derecha para responder y a la izquierda para reenviarlo. Dos toques le ponen ❤️; mantenlo para seleccionarlo.'), { icono: '👆', cuando: _yaHablan });
    return;
  }
  pista('actualizar', t('pista_actualizar', 'Al final del chat, desliza hacia arriba para actualizarlo: si a ti o al otro le falta un mensaje, vuelve.'), { icono: '🔄', cuando: _yaHablan });
}

/** Lista de chats con al menos 3 filas: deslizar una a la derecha la quita de la lista. */
export function pistaQuitar(filas) {
  if ((filas | 0) < 3 || pistaVista('quitar')) return false;
  return pista('quitar', t('pista_quitar', 'Desliza un chat a la derecha para quitarlo de la lista; vuelve solo con el próximo mensaje.'), { icono: '👉', cuando: _enLista, espera: 2500 });
}

/** Visor de fotos y vídeos (`deLado` = hay más fotos del chat para pasar). */
export function pistaVisor(host, deLado) {
  var tx = deLado ? t('pista_visor', 'Desliza arriba o abajo para cerrar, de lado para ver la siguiente; dos toques la amplían.')
    : t('pista_visor_1', 'Desliza arriba o abajo para cerrar; dos toques la amplían.');
  return pista('visor', tx, { icono: '🖼️', host: host, espera: 700, cuando: function() { return !!host && host.isConnected; } });
}

/** Primera videollamada conectada. */
export function pistaVideo(host) {
  return pista('video', t('pista_video', 'Dos dedos acercan la imagen; dos toques la ponen en pantalla completa; un toque muestra los botones. La flecha de arriba minimiza la llamada.'),
    { icono: '🎥', host: host, espera: 1500, cuando: function() { return !!host && host.isConnected; } });
}

try { if (typeof window !== 'undefined') window.__nexbeatPistas = { pista: pista, vista: pistaVista, chat: pistasChat, quitar: pistaQuitar, visor: pistaVisor, video: pistaVideo }; } catch (e) {}
