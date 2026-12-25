/**
 * NEXO — F-103: las opciones del chat salen al tocar el nombre, y nada lo decía. Al abrir un chat, «Ver opciones» ocupa 3 s el sitio de «en línea».
 * En cuanto se tocan una vez, no vuelve a salir. Sin botón ni «›» junto al nombre: el dueño quiere la cabecera despejada (05-11, 04-12).
 */
import { t } from './i18n.js';
import { isGroupId } from './groups.js';

var K = 'nexbeat_opciones_vistas', PISTA_MS = 3000, _fin = null;
function _vistas() { try { return localStorage.getItem(K) === '1'; } catch (e) { return true; } }
function _quita() { clearTimeout(_fin); _fin = null; var i = document.getElementById('chat-contact-info'); if (i) i.classList.remove('nx-pista-op'); }

export function pistaOpcionesInstall() {
  var info = document.getElementById('chat-contact-info');
  if (!info || info._nxPista) return;
  info._nxPista = true;
  info.addEventListener('click', function() { try { localStorage.setItem(K, '1'); } catch (e) {} _quita(); }, true);
  window.addEventListener('nexo:ble:openChat', function(e) {
    _quita();
    if (_vistas() || isGroupId(e && e.detail && e.detail.contactId)) return; // en un grupo, ahí van sus integrantes («6 personas: …»): no se tapan
    info.setAttribute('data-pista', t('chat_pista_op', 'Ver opciones'));
    info.classList.add('nx-pista-op');
    _fin = setTimeout(_quita, PISTA_MS);
  });
  window.addEventListener('nexo:ble:closeChat', _quita);
}
