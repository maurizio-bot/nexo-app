/**
 * Nexbeat — AVISO DE BLUETOOTH APAGADO al buscar cerca (dueño 05-12, «Sí»). Antes, al tocar «Buscar» con el Bluetooth apagado, salía
 * un toast suelto («Bluetooth apagado: actívalo para buscar.», solo en español) y no pasaba nada más. Ahora sale un aviso claro con
 * «Activar Bluetooth» (el diálogo de Android, ACTION_REQUEST_ENABLE: un toque) y la búsqueda arranca SOLA al encenderse, lo encienda
 * desde el diálogo o desde los ajustes rápidos (aviso nativo onBluetoothStateChanged, ble_connections.js _onBtState). Vale para todo lo
 * que busca: «Buscar» de «Agregar», «Cerca de ti» de la lista vacía y el paso «cerca» de la guía (todos pasan por toggleScan).
 * Prueba: tests/sim/btaviso.js.
 */
import { t } from './i18n.js';

var ESPERA_MS = 2 * 60000; // la búsqueda pendiente vale 2 min: encenderlo mucho después no lanza una búsqueda que nadie pidió

function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _styles() {
  if (document.getElementById('nx-btaviso-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-btaviso-styles';
  s.textContent = [
    '#nx-btaviso{position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147483646;background:var(--nx-sheet,#141526);border:1px solid var(--nx-line,#2a2b40);border-radius:18px;padding:16px;color:var(--nx-text,#fff);box-shadow:0 10px 40px rgba(0,0,0,.5);max-width:440px;margin:0 auto;}',
    '#nx-btaviso .bt{font-size:16px;font-weight:700;margin:0 0 6px;}',
    '#nx-btaviso .bs{font-size:13.5px;line-height:1.45;color:var(--nx-muted,#aab);margin:0 0 12px;}',
    '#nx-btaviso .bp{display:block;width:100%;padding:14px;border:none;border-radius:14px;font-size:16px;font-weight:700;color:#fff;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);font-family:inherit;}',
    '#nx-btaviso .bn{display:block;width:100%;margin-top:8px;padding:10px;border:none;background:transparent;color:var(--nx-muted,#aab);font-size:14px;cursor:pointer;font-family:inherit;}'
  ].join('\n');
  document.head.appendChild(s);
}

export function btAvisoCerrar() { var o = document.getElementById('nx-btaviso'); if (o && o.parentNode) o.parentNode.removeChild(o); }

/** ¿Hay una búsqueda esperando a que se encienda el Bluetooth? (la consume: solo arranca una vez) */
export function btBuscarAlEncender(bi) {
  if (!bi || !bi._btScanWanted) return false;
  var ok = Date.now() - bi._btScanWanted < ESPERA_MS;
  bi._btScanWanted = 0;
  btAvisoCerrar();
  return ok;
}

/** ¿Hay un «Visible» esperando a que se encienda el Bluetooth? (gemela de btBuscarAlEncender: la consume, misma espera) */
export function btAdvAlEncender(bi) {
  if (!bi || !bi._advWantedAt) return false;
  var ok = Date.now() - bi._advWantedAt < ESPERA_MS;
  bi._advWantedAt = 0;
  btAvisoCerrar();
  return ok;
}

/** Bluetooth apagado al buscar: aviso con «Activar Bluetooth»; al encenderse, se busca sola. vis: lo pidió «Visible» (dueño 13-12 21:14:
 *  el texto dice «me hago visible» en lugar de «empiezo a buscar»). */
export function btOffAviso(bi, vis) {
  if (!bi || typeof document === 'undefined') return;
  bi._btScanWanted = Date.now();
  try { bi.updateStatusBar(t('bt_aviso_t', 'El Bluetooth está apagado')); } catch (e) {}
  console.log('[BT_AVISO] Bluetooth apagado al buscar: aviso con «Activar Bluetooth» (al encenderse se busca sola)');
  if (document.getElementById('nx-btaviso')) return;
  _styles();
  var ov = _el('div'); ov.id = 'nx-btaviso'; ov.setAttribute('role', 'dialog');
  ov.appendChild(_el('div', 'bt', t('bt_aviso_t', 'El Bluetooth está apagado')));
  ov.appendChild(_el('div', 'bs', vis ? t('bt_aviso_s_vis', 'Enciéndelo para encontrar a quien está cerca, aunque no haya internet. En cuanto se encienda, me hago visible.') : t('bt_aviso_s', 'Enciéndelo para encontrar a quien está cerca, aunque no haya internet. En cuanto se encienda, empiezo a buscar.')));
  var on = _el('button', 'bp', t('bt_aviso_on', 'Activar Bluetooth')); on.id = 'nx-btaviso-on';
  var no = _el('button', 'bn', t('bt_aviso_no', 'Ahora no')); no.id = 'nx-btaviso-no';
  ov.append(on, no);
  no.onclick = function() { bi._btScanWanted = 0; bi._advWantedAt = 0; btAvisoCerrar(); }; // «Ahora no» vale para buscar y para «Visible»
  on.onclick = function() {
    var pl = bi.nativePlugin;
    if (!pl || typeof pl.requestEnableBluetooth !== 'function') { // APK sin el método: que lo encienda a mano (el aviso nativo hace el resto)
      on.disabled = true; on.textContent = t('bt_aviso_manual', 'Enciéndelo desde los ajustes rápidos');
      return;
    }
    on.disabled = true;
    Promise.resolve(pl.requestEnableBluetooth({})).then(function(r) {
      if (r && r.enabled) { console.log('[BT_AVISO] El usuario encendió el Bluetooth desde el aviso'); return; } // onBluetoothStateChanged → busca
      on.disabled = false;
      console.log('[BT_AVISO] El diálogo de Android se cerró sin encender el Bluetooth');
    }).catch(function() { on.disabled = false; });
  };
  document.body.appendChild(ov);
}
