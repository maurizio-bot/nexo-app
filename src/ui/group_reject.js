/**
 * group_reject.js (dueño 05-12) — «Solo los administradores escriben» sin engaños.
 * Quien no se enteró a tiempo del cambio (su teléfono iba atrasado) podía escribir; los demás descartaban el mensaje en
 * silencio y él lo veía «enviado» (hasta ✓✓, que da el nativo al recibirlo). Ahora quien lo descarta le contesta con el
 * estado del grupo y el id del mensaje (nk, group_admin.js) y aquí ese mensaje pasa a «No se entregó» (rojo, fijo, guardado).
 */
import { vaultPatchMessage } from '../vault/vault_manager.js';
import { t } from './i18n.js';

export function rejectText() { return t('grp_rej_msg', 'No se entregó: solo los administradores pueden escribir en este grupo'); }

// La burbuja (div .message) marcada: estado «!» rojo y la línea que explica por qué. Sin pulpito ni «Intentar ya» (no saldría).
export function paintRejected(div) {
  if (!div || typeof document === 'undefined') return;
  div.classList.remove('status-pending', 'status-queued', 'status-sending', 'status-sent', 'status-delivered', 'status-read');
  div.classList.add('status-failed', 'nx-rej');
  var st = div.querySelector('.msg-status');
  if (st) {
    st.classList.remove('status-pending', 'status-queued', 'status-sending', 'status-sent', 'status-delivered', 'status-read');
    st.classList.add('status-failed'); st.textContent = '✕';
  }
  Array.prototype.forEach.call(div.querySelectorAll('.nx-pulpito, .nx-pulp-x, .nx-pulp-info, .nx-pulp-fail'), function(r) { r.remove(); }); // 07-12: sin pulpito
  div.classList.remove('nx-stuck', 'nx-pulp-dead'); div._nxStuck = false;
  if (!div.querySelector('.nx-rej-note')) {
    var n = document.createElement('div');
    n.className = 'nx-rej-note';
    n.textContent = rejectText();
    div.appendChild(n);
  }
}

// Un mensaje mío del grupo `gid` que los demás descartaron: en pantalla (si está) y guardado (rej = 1, sigue al reabrir)
export function markGroupRejected(gid, msgId) {
  if (!gid || !msgId) return;
  try {
    var st = typeof document !== 'undefined' && document.querySelector('.msg-status[data-msg-id="' + String(msgId).replace(/"/g, '') + '"]');
    if (st) paintRejected(st.closest('.message'));
  } catch (e) {}
  vaultPatchMessage(gid, msgId, { status: 'failed', rej: 1 }).catch(function() {});
  console.warn('[GROUP] ' + msgId + ' en ' + gid + ': no se entregó (solo los administradores escriben)');
}

var _on = false;
export function installGroupReject() {
  if (_on || typeof window === 'undefined') return;
  _on = true;
  window.addEventListener('nexo:groups:rejected', function(e) { var d = (e && e.detail) || {}; markGroupRejected(d.gid, d.msgId); });
}
