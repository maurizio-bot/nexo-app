/**
 * F-150: lo que se le dice a la persona cuando el internet que le prestan otros va limitado (gw_recorte.js). Dos momentos: la primera vez que
 * usa internet prestado con un recorte puesto (una vez por recorte) y al mandar un archivo que solo podría salir por ahí. El archivo se queda
 * esperando otro camino, no se pierde.
 */
import { t } from './i18n.js';
import { hojaEstilos } from './bt_aviso.js';
import { gwHoja } from './gw_hoja.js';
import { GW_RECIP } from '../net/gw_recip.js';

var ID = 'nx-gwaviso';
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _rec() { var bi = window.bleInterface, net = bi && bi.net; return (net && net.gw && net.gw.rec) || null; }

function _hoja(lineas, alCerrar) {
  if (document.getElementById(ID)) return false;
  hojaEstilos(ID);
  var ov = _el('div'); ov.id = ID; ov.setAttribute('role', 'dialog');
  ov.style.background = '#0c0e1a'; // opaca, como en el boceto: con el fondo de estas hojas se leía la lista por detrás
  ov.appendChild(_el('div', 'bt', t('gw_lim_t', 'Así funciona el internet prestado')));
  lineas.forEach(function(x) { ov.appendChild(_el('div', 'bs', x)); });
  var cierra = function() { if (ov.parentNode) ov.parentNode.removeChild(ov); if (alCerrar) alCerrar(); };
  var ok = _el('button', 'bp', t('gw_lim_ok', 'Entendido')); ok.id = ID + '-ok'; ok.onclick = cierra;
  var mas = _el('button', 'bn', t('gwp_mas', 'Saber más')); mas.id = ID + '-mas'; mas.onclick = function() { cierra(); gwHoja(); };
  mas.style.cssText = 'padding:13px;border-radius:14px;font-weight:700;color:#fff;background:#1c1c1f;border:1px solid #2c2c30;'; // como en el boceto aprobado
  ov.append(ok, mas); document.body.appendChild(ov);
  return true;
}
function _porque(nueva) {
  return [t('gw_lim_q', 'Los teléfonos cercanos con Nexbeat se prestan internet para que los mensajes lleguen. El tuyo lo presta solo: basta con tener encendidos los datos o el Wi-Fi.'),
    nueva ? t('gw_lim_n', 'Durante tus primeros {n} días, por el internet de otros salen tus mensajes de texto, con un límite al día. Si tu teléfono presta internet antes, el límite de cuenta nueva se quita ese mismo día.').replace('{n}', GW_RECIP.NUEVA_DIAS)
      : t('gw_lim_s', 'Mientras no lo haya prestado, por el internet de otros salen tus mensajes de texto, con un límite al día. Cuando lo preste, también saldrán tus fotos, audios y archivos pequeños.')];
}
/** Al mandar un archivo que hoy solo podría salir por el internet de otro. */
export function gwAvisoArchivo() {
  var rec = _rec(); if (!rec || !rec.recortado) return false;
  return _hoja([t('gw_lim_f', 'Tu archivo está guardado. Saldrá solo cuando tengas internet, o Bluetooth o Wi-Fi con esa persona.')].concat(_porque(rec.nueva)), function() { if (!rec.nueva) rec.visto(); });
}
if (typeof window !== 'undefined') window.addEventListener('nexo:gwlimite', function() { var rec = _rec(); if (rec) _hoja(_porque(false), function() { rec.visto(); }); });
