/**
 * Dueño 25-11 (captura de la cabecera de un grupo con nombre largo): la cabecera del chat se acomoda a lo que cabe.
 *  1. El nombre nunca se mete debajo de los botones de la derecha (llamada, videollamada, ajustes del grupo: 2 o 3 según el chat):
 *     el hueco de la derecha se mide con los botones que hay (antes era fijo para 2 y con 3 se encimaba).
 *  2. Con el hueco ya medido, main.js (_fitContactName, 22-11) ajusta la letra: si cabe en 2 líneas, tamaño normal; si no, baja de a 1 px.
 *  3. La línea de abajo («6 personas: Roberto, Alex…») se corta con «…» antes de los botones (CSS en nexo_theme.css).
 *  3b. D-10: mientras el contacto escribe, el pulpito va al final del nombre o, si no cabe, entre la foto y el nombre.
 *  4. En un grupo, tocar esa línea abre la lista de integrantes («Información» del grupo, en su sección de personas).
 */
import { _getCurrentContactId, _normId } from './chat_format.js';
import { pulpitoOn, pulpitoAlCambiar, pulpitoSitio } from './pulpito.js'; // D-10
import { alTocar } from './ui_bits.js';
import { t } from './i18n.js';

function $(id) { return document.getElementById(id); }

export function fitChatHead(todo) { // todo: medir el nombre aunque no haya cambiado (al abrir el chat o cambiar la pantalla)
  var hdr = $('chat-header'), info = $('chat-contact-info'), nm = $('chat-contact-name'), act = $('chat-head-actions');
  if (!hdr || !info || !nm) return;
  var right = 12;
  if (act && act.offsetWidth) {
    var hr = hdr.getBoundingClientRect(), ar = act.getBoundingClientRect();
    right = Math.max(12, Math.round(hr.right - ar.left + 8));
  }
  info.style.setProperty('padding-right', right + 'px', 'important');
  if (typeof window.NEXO_fitContactName === 'function') window.NEXO_fitContactName(todo === true); // el tamaño de letra lo ajusta main.js (22-11) con el hueco ya medido
  if (pulpitoOn()) pulpitoSitio(Math.max(_finNombre(hdr, nm), _finAbajo(hdr)), hdr.clientWidth - right, _camino(hdr));
}
// el sitio del símbolo del camino (justo después de la foto)
function _camino(hdr) { var a = $('chat-contact-avatar'); return a && a.offsetWidth ? a.getBoundingClientRect().right - hdr.getBoundingClientRect().left + 6 : 62; }
// dónde acaba lo que hay debajo del nombre («en línea»): tampoco se tapa
function _finAbajo(hdr) {
  try { var g = document.createRange(); g.selectNodeContents($('chat-contact-subtitle')); return g.getBoundingClientRect().right - hdr.getBoundingClientRect().left; } catch (e) { return 0; }
}
// dónde acaba el texto del nombre, contado desde la izquierda de la cabecera (en dos líneas, el ancho entero)
function _finNombre(hdr, nm) {
  var cs = getComputedStyle(nm), pi = parseFloat(cs.paddingLeft) || 0, w = nm.clientWidth - pi - (parseFloat(cs.paddingRight) || 0), txt = w;
  try { var c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; txt = c.measureText(nm.value).width + (parseFloat(cs.letterSpacing) || 0) * nm.value.length; } catch (e) {}
  return nm.getBoundingClientRect().left - hdr.getBoundingClientRect().left + pi + Math.min(txt, w);
}

function _todo() { fitChatHead(true); }
function _soon() { setTimeout(_todo, 0); setTimeout(_todo, 350); } // los botones de la derecha se ponen un instante después
// F-191: cambió algo dentro de la cabecera (el pulpito, «en línea», un botón): una sola vez por ráfaga, y el nombre solo se mide si cambió
var _t0 = null, _t1 = null;
function _luego() {
  if (!_t0) _t0 = setTimeout(function() { _t0 = null; fitChatHead(); }, 0);
  clearTimeout(_t1); _t1 = setTimeout(function() { _t1 = null; fitChatHead(); }, 350);
}

export function installChatHeadFit() {
  pulpitoAlCambiar(function() { fitChatHead(); });
  window.addEventListener('nexo:ble:openChat', _soon);
  window.addEventListener('nexo:groups', _soon);
  window.addEventListener('resize', _soon);
  var sub = $('chat-contact-subtitle');
  if (sub && !sub._nxGrp) {
    sub._nxGrp = true;
    sub.addEventListener('click', function(e) {
      var cid = String(_getCurrentContactId() || '').toLowerCase(), bi = window.bleInterface;
      if (!cid || !bi || !bi.groups || !bi.groups.isGroup(cid)) return;
      e.stopPropagation();
      Promise.resolve(openChatInfo(cid)).then(function() { setTimeout(function() { var m = document.querySelector('.gset-member'); if (m && m.scrollIntoView) m.scrollIntoView({ block: 'center' }); }, 60); });
    });
  }
  if (typeof MutationObserver === 'function') new MutationObserver(_luego).observe($('chat-header') || document.body, { childList: true, subtree: true });
}

// F-237: «Información» y el visor de la foto (chat_info.js, group_panel.js) se leen al tocarlos; si mientras tanto se cambió de chat, no salen
function _info(que, cid) {
  var de = _getCurrentContactId();
  return alTocar('chat_info', function() { return import('./chat_info.js'); }, function(m) { var ya = _getCurrentContactId(); return ya === de || (cid && _normId(ya) === _normId(cid)) ? m[que](cid) : null; });
}
export function openChatInfo(cid) { return _info('openChatInfo', cid); }
function openPhotoView() { return _info('openPhotoView'); }
export function installChatInfo() {
  var av = $('chat-contact-avatar');
  if (av && !av._nxInfo) {
    av._nxInfo = true;
    av.setAttribute('role', 'button');
    av.setAttribute('aria-label', t('photo_see', 'Ver foto'));
    av.removeAttribute('aria-hidden');
    av.addEventListener('click', function(e) { e.stopPropagation(); openPhotoView(); });
  }
  var nm = $('chat-contact-name'), info = $('chat-contact-info');
  if (nm && info && !info._nxInfo) {
    info._nxInfo = true;
    nm.readOnly = true; // dueño 27-11: el nombre se cambia en «Información», no al tocarlo
    nm.tabIndex = -1;
    // El botón es el bloque del nombre (nombre + «›» + línea de abajo): un <textarea> no puede llevar la onda de press.js dentro
    info.setAttribute('role', 'button');
    info.setAttribute('aria-label', t('chat_info', 'Información'));
    info.style.cursor = 'pointer';
    info.addEventListener('click', function(e) { e.stopPropagation(); e.preventDefault(); try { nm.blur(); } catch (x) {} openChatInfo(); });
    // Dueño 04-12: sin el «›» gris junto al nombre (se veía como un tercer color pegado al nombre); el nombre sigue siendo el botón
  }
  // Si la foto cambia con el visor abierto (llega la del contacto o la del grupo), se repinta al reabrir; la cabecera ya la repinta main.js
}
