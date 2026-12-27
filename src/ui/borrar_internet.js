/**
 * Nexbeat — Ajustes → Copia de seguridad: «Borrar mis datos de internet» (dueño 27-12). Quita la copia de la cuenta en Google
 * (copia_cuenta.nubeBorrar) y el toque guardado en el servicio de avisos (net_wake.avisosBorrar). Lo de este teléfono no se toca. Antes se
 * avisa de qué se pierde, y solo se dice «listo» de lo que de verdad se borró. Prueba: tests/sim/borrainternet.js.
 */
import { t } from './i18n.js';
import { fenixPuerta, _tarjeta } from './fenix_pregunta_ui.js';
import { nubeBorrar, nubeVolver, copiaEstado } from '../fenix/copia_cuenta.js';

var ID = 'nx-bi-aviso', ROJO = '#ff6b6b';
function _el(tag, cls, txt, id) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (id) e.id = id; return e; }
/** ¿Podría recuperar la cuenta solo con sus contactos? (los que hacen falta, sin contar los perdidos) */
function _conContactos() {
  var bi = window.bleInterface, s = bi && bi.fenix && bi.fenix.state, n = (s && s.nodes) || {};
  var vivos = Object.keys(n).filter(function(g) { return !n[g].lost; }).length;
  return vivos > 0 && vivos >= (Number(s.t) || 1);
}
function _quita() { var a = document.getElementById(ID); if (a) a.remove(); }
function _aviso(listo) {
  var fin = function(g, a) { _fin(g, a); if (listo) listo(); };
  var caja = _tarjeta(ID, t('bi_q', '¿Borrar mis datos de internet?'), [
    _conContactos() ? t('bi_con', 'Se borra la copia de tu cuenta en Google. Si pierdes este teléfono, solo podrás recuperarla con tus contactos de confianza.')
      : t('bi_sin', 'Se borra la copia de tu cuenta en Google y no tienes contactos de confianza suficientes: si pierdes este teléfono, no podrás recuperar tu cuenta.'),
    t('bi_resto', 'También se borra el aviso guardado para despertar este teléfono. Quedan unos datos sin tu nombre que se borran solos (160 días como mucho): sirven para que un contacto que quitaste no pueda despertarlo.')
  ], [{ label: t('cancel'), cls: 'bi-no' }, { label: t('bi_borrar', 'Borrar'), cls: 'bi-si', go: function(b) {
    var ov = document.getElementById(ID); b.disabled = true; ov.style.display = 'none'; // la pregunta personal, si la hay, va a la vista
    fenixPuerta('copia').then(function(si) {
      if (!si) return _quita();
      ov.querySelector('.bi-no').hidden = true; b.textContent = t('bi_borrando', 'Borrando…'); ov.style.display = '';
      var net = window.bleInterface && window.bleInterface.net;
      return nubeBorrar().then(function(g) {
        if (g === 'puerta') return _quita();
        return Promise.resolve(net && net.avisosBorrar ? net.avisosBorrar() : 'nada').catch(function() { return 'fallo'; }).then(function(a) { fin(g, a); });
      });
    }).catch(function() { fin('fallo', 'fallo'); });
  } }]);
  caja.querySelector('.bi-si').style.color = ROJO;
}
function _fin(g, a) {
  _tarjeta(ID, t('bi_t', 'Borrar mis datos de internet'), [
    g === 'fallo' ? t('bi_g_no', '⚠️ La copia de Google no se pudo borrar todavía. Nexbeat lo volverá a intentar solo.') : t('bi_g_si', '✅ Ya no hay copia de tu cuenta en Google.'),
    a === 'fallo' ? t('bi_a_no', '⚠️ El aviso guardado no se pudo borrar. Se borra solo en un día; también puedes probar más tarde.') : t('bi_a_si', '✅ Ya no hay ningún aviso guardado para este teléfono.')
  ], [{ label: t('ci_entendido', 'Entendido'), primary: true, cls: 'bi-fin' }]);
}
export function borrarInternetHtml(card) {
  return card('☁️', t('bi_t', 'Borrar mis datos de internet'), '<div id="nx-bi-st" class="nx-sub"></div><div id="nx-bi-bt"></div>');
}
export function borrarInternetPon(sheet) {
  var st = sheet && sheet.querySelector('#nx-bi-st'), bt = sheet && sheet.querySelector('#nx-bi-bt'); if (!st || !bt) return;
  var pinta = function() {
    var sin = copiaEstado().sinNube, b = _el('button', 'nx-btn', t('bi_t', 'Borrar mis datos de internet'), 'nx-bi-btn'), v;
    b.style.color = ROJO; b.onclick = function() { _aviso(pinta); };
    st.textContent = sin ? t('bi_off', 'Tu cuenta ya no se guarda en Google.') : t('bi_s', 'Quita la copia de tu cuenta en Google y el aviso guardado para despertar este teléfono. Tus chats y contactos se quedan aquí.');
    bt.textContent = '';
    if (sin) { v = _el('button', 'nx-btn', t('bi_volver', 'Volver a guardar mi cuenta en Google'), 'nx-bi-volver'); v.onclick = function() { v.disabled = true; nubeVolver().catch(function() {}).then(pinta); }; bt.append(v); }
    bt.append(b);
  };
  pinta();
}
