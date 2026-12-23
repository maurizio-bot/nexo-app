/**
 * Nexbeat — Selector de adornos de Navidad (D-22): el «+» sobre mi foto en Perfil y la hoja para elegir. Se ve sobre mi propia foto antes
 * de aceptar; hasta «Listo» no se guarda ni se manda nada (un solo aviso por cambio). Lógica y dibujos: adornos.js.
 */
import { t } from './i18n.js';
import { ADORNOS, adornoDe, adornoTemporada, ponerAdorno, setMiAdorno } from './adornos.js';

function _nombre(a) {
  if (a === 'gorro') return t('ad_gorro', 'Gorro');
  if (a === 'reno') return t('ad_reno', 'Reno');
  if (a === 'copos') return t('ad_copos', 'Copos');
  if (a === 'barba_verde') return t('ad_barba_v', 'Barba verde');
  if (a === 'barba_blanca') return t('ad_barba_b', 'Barba blanca');
  return t('ad_nada', 'Ninguno');
}

/** El «+» junto al círculo de Perfil (solo en temporada). circulo(el): pinta mi círculo en el; alCambiar(): se eligió otro. */
export function ponerBotonAdorno(caja, circulo, alCambiar) {
  if (!caja || !adornoTemporada()) return;
  var b = document.createElement('button');
  b.type = 'button'; b.id = 'nexo-ad-mas'; b.textContent = '+';
  b.setAttribute('aria-label', t('ad_titulo', 'Adorno de Navidad'));
  b.onclick = function(e) { e.stopPropagation(); _abrir(circulo, alCambiar); };
  caja.appendChild(b);
}

function _abrir(circulo, alCambiar) {
  var old = document.getElementById('nexo-adornos'); if (old) old.remove();
  var sel = adornoDe('me'), o = document.createElement('div');
  o.id = 'nexo-adornos'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'nexo-ad-t');
  o.innerHTML = '<div class="ad-caja"><h2 id="nexo-ad-t"></h2><p></p><div class="ad-rejilla" role="radiogroup" aria-labelledby="nexo-ad-t"></div><button type="button" id="nexo-ad-listo" class="nx-btn nx-btn-primary"></button></div>';
  o.querySelector('h2').textContent = t('ad_titulo', 'Adorno de Navidad');
  o.querySelector('p').textContent = t('ad_sub', 'Tus contactos lo verán sobre tu foto. Se quita solo el 7 de enero.');
  var listo = o.querySelector('#nexo-ad-listo'), rej = o.querySelector('.ad-rejilla'), ops = [];
  listo.textContent = t('ad_listo', 'Listo');
  var marca = function() { ops.forEach(function(x) { x.setAttribute('aria-checked', x.getAttribute('data-adorno') === sel ? 'true' : 'false'); }); };
  [''].concat(ADORNOS).forEach(function(a) {
    var x = document.createElement('button'), c = document.createElement('div'), n = document.createElement('span');
    x.type = 'button'; x.className = 'ad-op'; x.setAttribute('role', 'radio'); x.setAttribute('data-adorno', a);
    circulo(c); ponerAdorno(c, a);
    n.className = 'ad-nombre'; n.textContent = _nombre(a);
    x.appendChild(c); x.appendChild(n);
    x.onclick = function() { sel = a; marca(); };
    ops.push(x); rej.appendChild(x);
  });
  marca();
  o.__nexoClose = function() { o.remove(); };                  // atrás de Android (chat_nav.js) o tocar fuera: sin cambios
  o.addEventListener('click', function(e) { if (e.target === o) o.__nexoClose(); });
  listo.onclick = function() { o.remove(); if (setMiAdorno(sel) && alCambiar) alCambiar(); };
  document.body.appendChild(o);
}
