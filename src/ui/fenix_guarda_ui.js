/**
 * fenix_guarda_ui.js — SEG-M2 (dueño 25-12): lo que se ve de un cambio pendiente del respaldo (el motor: fenix/fenix_guarda.js).
 *  - tras borrar o bloquear a quien guardaba una parte, y solo si algo queda pendiente: una tarjeta, «Contestar» o «Ahora no»;
 *    si mientras tanto no habría partes suficientes para recuperar, lo dice («Contesta ahora…»);
 *  - en Ajustes, junto a la pregunta: cuánto falta, y cuántos contactos nuevos podrían guardar una parte.
 */
import { nombreO } from './sin_nombre.js'; // F-222
import { t, getLang } from './i18n.js';
import { _showInfoToast } from './ui_bits.js';
import { isBlocked } from './bloqueo.js';
import { _el, _tarjeta, _nombre, fenixPuerta } from './fenix_pregunta_ui.js';

var CARD = 'nexo-fenix-guarda';
function _fx() { return (typeof window !== 'undefined' && window.bleInterface && window.bleInterface.fenix) || null; }
function _dias(n) { try { return new Intl.NumberFormat(getLang(), { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(n); } catch (e) { return n + ' d'; } }

function _contestar(hecho) {
  fenixPuerta('guarda').then(function(ok) {
    var fx = _fx(); if (!ok || !fx) return;
    fx._pase = null; // contestó para esto: no deja abierta otra cosa
    _showInfoToast(t('fxg_ya', 'Listo: tu respaldo cambia ahora'), 3000); if (hecho) hecho();
  });
}
function _avisa(nx, nombre, n) {
  var fx = _fx(); if (!fx || typeof fx.gdEstado !== 'function' || !fx._gdHay()) return;
  if (fx._busy && n < 60) { setTimeout(function() { _avisa(nx, nombre, n + 1); }, 250); return; } // a mitad de una vuelta del respaldo
  fx.gdEstado(nx).then(function(e) {
    if (!(e.le || (e.corto && e.fue)) || !(e.dias || e.nadie)) return;
    var box = _tarjeta(CARD, e.nadie ? t('fxg_t2', 'Tu respaldo sigue como estaba') : t('fxg_t', 'Tu respaldo cambia en {d}').replace('{d}', _dias(e.dias)), [
      (e.nadie ? t('fxg_x2', '{n} guardaba una parte y no queda nadie de antes que la guarde. Tu respaldo cambiará cuando contestes tu pregunta.')
        : t('fxg_x', '{n} guardaba una parte. Hasta entonces, si pierdes este teléfono podrías necesitar su ayuda para recuperar tu cuenta. Si contestas tu pregunta, cambia ahora.')).split('{n}').join(nombre)
    ].concat(e.corto ? [t('fxg_ya_x', 'Contesta ahora para no quedarte sin respaldo estos días.')] : []), [{ label: t('ci_ahora_no', 'Ahora no'), cls: 'guarda-no' }, { label: t('fxg_si', 'Contestar'), primary: true, cls: 'guarda-si', go: function() { box.remove(); _contestar(); } }]);
  }).catch(function() {});
}

// Ajustes, debajo de la pregunta puesta
export function fenixGuardaAjustes(cont, otra) {
  var fx = _fx(), e = fx && typeof fx.gdResumen === 'function' ? fx.gdResumen() : null; if (!e) return;
  var l = []; if (e.dias) l.push(t('fxg_pend', 'Cambio pendiente: {d}').replace('{d}', _dias(e.dias))); else if (e.nadie) l.push(t('fxg_pend2', 'Cambio pendiente: cuando contestes tu pregunta'));
  if (e.nuevos) l.push(t('fxg_nuevos', 'Contactos nuevos que pueden guardar tu respaldo: {n}').replace('{n}', e.nuevos));
  if (!l.length) return;
  l.forEach(function(x) { cont.appendChild(_el('div', 'nx-sub guarda-linea', x)); });
  var b = _el('button', 'nx-btn', t('fxg_si', 'Contestar')); b.id = 'nexo-fenix-guarda-si'; b.onclick = function() { _contestar(otra); }; cont.appendChild(b);
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('nexo:fenix:apartado', function(ev) { var d = (ev && ev.detail) || {}; if (d.nexoId) _avisa(d.nexoId, nombreO(d.name), 0); });
  window.addEventListener('nexo:block', function(ev) { var d = (ev && ev.detail) || {}, nx = String(d.id || '').toLowerCase(); if (d.blocked && nx && isBlocked(nx)) _avisa(nx, _nombre(nx), 0); });
}
