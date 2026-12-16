// L6 F16 (16-12, decidido por el dueño 15-12): tocar la palomita de un mensaje PROPIO de un grupo abre una hoja «Llegó a N de M» con el
// estado de cada miembro (Leído / Entregado / Enviado / Pendiente / No se envió). Sin detalle (reinicio, podado) → aviso corto.
// Solo lee groups.memberStatus; en un chat 1-a-1 no hace nada.
import { t } from './i18n.js';
import { _contactName, _getCurrentContactId } from './chat_format.js';
import { SHEET_CLOSE_SVG } from './share_contacts.js';

var ID = 'nexo-gstatus-sheet';
function _txt(s) { return { read: t('gst_read', 'Leído'), delivered: t('gst_delivered', 'Entregado'), sent: t('gst_sent', 'Enviado'), failed: t('gst_failed', 'No se envió') }[s] || t('gst_pending', 'Pendiente'); }
export function openGroupStatus(msgId) {
  var gs = window.bleInterface && window.bleInterface.groups, d = gs && typeof gs.memberStatus === 'function' ? gs.memberStatus(msgId) : null;
  var old = document.getElementById(ID); if (old) old.remove();
  var box = document.createElement('div'); box.id = ID;
  var head = document.createElement('div'); head.className = 'nx-page-head nx-sheet-head';
  var title = document.createElement('div'); title.className = 'nx-page-title';
  title.textContent = d && d.total ? t('gst_title', 'Llegó a {n} de {m}').replace('{n}', d.entregado).replace('{m}', d.total) : t('gst_none', 'No hay detalle de este mensaje');
  var x = document.createElement('button'); x.className = 'nx-round-btn'; x.setAttribute('aria-label', t('chat_cancel', 'Cancelar'));
  x.innerHTML = SHEET_CLOSE_SVG; x.onclick = function() { box.remove(); };
  head.appendChild(title); head.appendChild(x);
  var list = document.createElement('div'); list.className = 'nx-starred-list';
  box.appendChild(head); box.appendChild(list);
  (d ? d.lista : []).forEach(function(m) {
    var row = document.createElement('div'); row.className = 'nx-gst-row'; row.dataset.estado = m.estado;
    row.style.cssText = 'display:flex;justify-content:space-between;padding:10px 4px;border-bottom:1px solid var(--nx-line);';
    var n = document.createElement('span'); n.textContent = _contactName(m.nx) || t('gst_someone', 'Alguien');
    var s = document.createElement('span'); s.textContent = _txt(m.estado);
    row.appendChild(n); row.appendChild(s); list.appendChild(row);
  });
  document.body.appendChild(box);
  return box;
}
export function installGroupStatusSheet() {
  document.addEventListener('click', function(e) {
    var el = e.target && e.target.closest && e.target.closest('.msg-status[data-msg-id]');
    if (!el) return;
    var gs = window.bleInterface && window.bleInterface.groups, cid = _getCurrentContactId();
    if (!gs || typeof gs.isGroup !== 'function' || !cid || !gs.isGroup(cid)) return;
    openGroupStatus(el.getAttribute('data-msg-id'));
  });
  window.addEventListener('nexo:ble:closeChat', function() { var o = document.getElementById(ID); if (o) o.remove(); });
}
