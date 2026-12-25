/**
 * F-150: lo que se le dice a la persona cuando el internet que le prestan otros va limitado (gw_recorte.js). Dos momentos: la primera vez que
 * usa internet prestado con un recorte puesto (una vez por recorte) y al mandar un archivo que solo podría salir por ahí. El archivo se queda
 * esperando otro camino, no se pierde.
 */
import { t } from './i18n.js';
import { hojaEstilos } from './bt_aviso.js';

var ID = 'nx-gwaviso';
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _rec() { var bi = window.bleInterface, net = bi && bi.net; return (net && net.gw && net.gw.rec) || null; }

function _hoja(lineas, alCerrar) {
  if (document.getElementById(ID)) return false;
  hojaEstilos(ID);
  var ov = _el('div'); ov.id = ID; ov.setAttribute('role', 'dialog');
  ov.appendChild(_el('div', 'bt', t('gw_lim_t', 'Internet prestado limitado')));
  lineas.forEach(function(x) { ov.appendChild(_el('div', 'bs', x)); });
  var ok = _el('button', 'bp', t('gw_lim_ok', 'Entendido')); ok.id = ID + '-ok';
  ok.onclick = function() { if (ov.parentNode) ov.parentNode.removeChild(ov); if (alCerrar) alCerrar(); };
  ov.appendChild(ok); document.body.appendChild(ov);
  return true;
}
function _porque(nueva) {
  return nueva
    ? t('gw_lim_n', 'Tu cuenta es nueva: durante 7 días, por el internet de otros solo salen mensajes de texto (unos 50 KB al día). Se quita antes si prestas el tuyo una vez.')
    : t('gw_lim_s', 'Te pidieron internet cerca y tu teléfono no lo prestó. Por ahora, por el internet de otros solo salen mensajes de texto (unos 50 KB al día). Se quita en cuanto prestes el tuyo.');
}
/** Al mandar un archivo que hoy solo podría salir por el internet de otro. */
export function gwAvisoArchivo() {
  var rec = _rec(); if (!rec || !rec.recortado) return false;
  return _hoja([t('gw_lim_f', 'Este archivo espera: saldrá cuando tengas internet propio, o Bluetooth o Wi-Fi con esa persona.'), _porque(rec.nueva)], function() { if (!rec.nueva) rec.visto(); });
}
if (typeof window !== 'undefined') window.addEventListener('nexo:gwlimite', function() { var rec = _rec(); if (rec) _hoja([_porque(false)], function() { rec.visto(); }); });
