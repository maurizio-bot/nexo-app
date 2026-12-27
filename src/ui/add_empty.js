import { t } from './i18n.js';
import { shareInvite } from './invite.js';
import { getPermissionShim } from '../core/NexoPermissionShim.js';
import { _showToast } from './ble_helpers.js';

// 04-12 (revisión externa de la 3213, aprobado por el dueño): «Agregar» ya no se queda callado.
//  (1) Quien entró con «Seguir sin Bluetooth» ve por qué no aparece nadie cerca («solo por ID o enlace») y un botón para darlo:
//      antes el salto no dejaba rastro ni volvía a preguntar.
//  (2) Una búsqueda del usuario que acaba sin nadie dice qué revisar y ofrece Reintentar e Invitar por enlace (antes: nada).
// PORQUÉ: con 0 filas el usuario no sabe si es su Bluetooth, que no hay nadie con la app, o que el otro la tiene cerrada.

var SKIP_KEY = 'nexo_bt_skipped';

export function markBtSkipped(on) {
  try { if (on) localStorage.setItem(SKIP_KEY, '1'); else localStorage.removeItem(SKIP_KEY); } catch (e) {}
}
export function btSkipped() {
  try { return localStorage.getItem(SKIP_KEY) === '1'; } catch (e) { return false; }
}

function btn(label, cls, onClick) {
  var b = document.createElement('button');
  b.textContent = label;
  b.className = cls;
  b.style.cssText = 'margin:4px;padding:8px 14px;border-radius:18px;border:1px solid var(--nx-line);background:var(--nx-sheet);color:var(--nx-text,#fff);font-size:13px;';
  b.addEventListener('click', function(e) { e.stopPropagation(); onClick(); });
  return b;
}

// <section> y no <div>: no es una fila de teléfono (las filas son los <div> hijos de la barra, y así las cuentan otras partes y pruebas)
function box(cls, text) {
  var d = document.createElement('section');
  d.className = cls;
  d.style.cssText = 'width:100%;text-align:center;padding:8px 4px;';
  var p = document.createElement('p');
  p.textContent = text;
  p.style.cssText = 'margin:0 0 6px;font-size:13px;color:var(--nx-muted);line-height:1.35;';
  d.appendChild(p);
  return d;
}

/** Lo que va en la barra de «Agregar» cuando no hay filas (o null si no toca decir nada). `ble` = la interfaz Bluetooth. */
export function addEmptyNote(ble) {
  if (btSkipped()) {
    var s = box('nx-add-nobt', t('add_nobt', 'Sin Bluetooth: no verás a quién tienes cerca ni podrás hablar sin internet. Puedes agregar por ID o enlace.'));
    s.appendChild(btn(t('add_nobt_btn', 'Activar Bluetooth'), 'nx-add-nobt-btn', function() {
      Promise.resolve(getPermissionShim().request()).then(function(ok) {
        if (!ok) { _showToast(t('add_nobt_denied', 'Sin el permiso no se puede. Puedes darlo en Ajustes > Aplicaciones > Nexbeat > Permisos.'), 'warn'); return; }
        markBtSkipped(false);
        // La app arrancó sin Bluetooth: se vuelve a abrir para que lo arranque con el permiso ya dado
        try { location.reload(); } catch (e) {}
      }).catch(function() {});
    }));
    return s;
  }
  if (!ble || ble.isScanning || !ble._userScanEmptyAt) return null;
  var d = box('nx-add-empty', t('add_empty', 'Aún no hay nadie con Nexbeat cerca. Si la otra persona está a tu lado, que abra la app; revisa también que tu Bluetooth esté encendido.'));
  d.appendChild(btn(t('add_empty_retry', 'Reintentar'), 'nx-add-empty-retry', function() {
    ble._userScanEmptyAt = 0;
    try { ble._startUserScan(); } catch (e) {}
  }));
  d.appendChild(btn(t('add_empty_invite', 'Invitar por enlace'), 'nx-add-empty-invite', function() {
    shareInvite('more', ble.localNexoId, ble.localDeviceName, true).then(function(via) {
      if (via === 'copiado') _showToast(t('invite_copied', 'Invitación copiada: pégala donde quieras.'), 'info');
    }).catch(function(e) { _showToast((e && e.message) || t('invite_copied', 'Invitación copiada: pégala donde quieras.'), 'info'); });
  }));
  return d;
}
