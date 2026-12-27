/**
 * Nexbeat — AVISO DE BLUETOOTH APAGADO al buscar cerca (dueño 05-12, «Sí»). Antes, al tocar «Buscar» con el Bluetooth apagado, salía
 * un toast suelto («Bluetooth apagado: actívalo para buscar.», solo en español) y no pasaba nada más. Ahora sale un aviso claro con
 * «Activar Bluetooth» (el diálogo de Android, ACTION_REQUEST_ENABLE: un toque) y la búsqueda arranca SOLA al encenderse, lo encienda
 * desde el diálogo o desde los ajustes rápidos (aviso nativo onBluetoothStateChanged, ble_connections.js _onBtState). Vale para todo lo
 * que busca: «Buscar» de «Agregar», «Cerca de ti» de la lista vacía y el paso «cerca» de la guía (todos pasan por toggleScan).
 * Prueba: tests/sim/btaviso.js.
 *
 * F-207 (dueño 26-12): EL LETRERO DE LA LISTA («Enciende el Bluetooth para hablar con teléfonos cercanos»), TAMBIÉN EN EL CHAT. Con el
 * Bluetooth apagado y (sin internet, o con un mensaje mío a ese contacto sin ✓✓ pasado el margen de siempre, _calAckWaitMs) sale arriba del
 * chat, con el mismo aspecto (.nx-aviso-warn). No flota: ocupa su sitio entre la cabecera y los mensajes, así no tapa nada. Se queda hasta
 * que se encienda, la persona lo cierre (cerrado, no vuelve en esa visita) o lo que esperaba llegue (✓✓, dueño 27-12: se quita solo). El estado ya se sabe (_btOffLogged): no se escanea para esto.
 * En un grupo sale solo sin internet; en «Notas» nunca. Prueba: tests/sim/btchat.js.
 */
import { t } from './i18n.js';
import { isBlocked } from './bloqueo.js';

var ESPERA_MS = 2 * 60000; // la búsqueda pendiente vale 2 min: encenderlo mucho después no lanza una búsqueda que nadie pidió

function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
/** El aspecto de estas hojas de abajo, para la que tenga ese id (también gw_aviso.js). */
export function hojaEstilos(id) {
  if (document.getElementById(id + '-styles')) return;
  var s = document.createElement('style'); s.id = id + '-styles';
  s.textContent = [
    '#nx-btaviso{position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147483646;background:var(--nx-sheet,#141526);border:1px solid var(--nx-line,#2a2b40);border-radius:18px;padding:16px;color:var(--nx-text,#fff);box-shadow:0 10px 40px rgba(0,0,0,.5);max-width:440px;margin:0 auto;}',
    '#nx-btaviso .bt{font-size:16px;font-weight:700;margin:0 0 6px;}',
    '#nx-btaviso .bs{font-size:13.5px;line-height:1.45;color:var(--nx-muted,#aab);margin:0 0 12px;}',
    '#nx-btaviso .bp{display:block;width:100%;padding:14px;border:none;border-radius:14px;font-size:16px;font-weight:700;color:#fff;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);font-family:inherit;}',
    '#nx-btaviso .bn{display:block;width:100%;margin-top:8px;padding:10px;border:none;background:transparent;color:var(--nx-muted,#aab);font-size:14px;cursor:pointer;font-family:inherit;}'
  ].join('\n').split('#nx-btaviso').join('#' + id);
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

/** El botón «Activar Bluetooth»: el diálogo de Android; con «No» se puede volver a tocar. */
function _alEncender(bi, on) {
  on.onclick = function() {
    var pl = bi.nativePlugin;
    on.disabled = true;
    if (!pl || typeof pl.requestEnableBluetooth !== 'function') { // APK sin el método: que lo encienda a mano (el aviso nativo hace el resto)
      on.textContent = t('bt_aviso_manual', 'Enciéndelo desde los ajustes rápidos');
      return;
    }
    Promise.resolve(pl.requestEnableBluetooth({})).then(function(r) {
      if (r && r.enabled) { console.log('[BT_AVISO] El usuario encendió el Bluetooth desde el aviso'); return; } // onBluetoothStateChanged → busca
      on.disabled = false;
      console.log('[BT_AVISO] El diálogo de Android se cerró sin encender el Bluetooth');
    }).catch(function() { on.disabled = false; });
  };
}

/** Bluetooth apagado al buscar: aviso con «Activar Bluetooth»; al encenderse, se busca sola. */
export function btOffAviso(bi) {
  if (!bi || typeof document === 'undefined') return;
  bi._btScanWanted = Date.now();
  try { bi.updateStatusBar(t('bt_aviso_t', 'El Bluetooth está apagado')); } catch (e) {}
  console.log('[BT_AVISO] Bluetooth apagado al buscar: aviso con «Activar Bluetooth» (al encenderse se busca sola)');
  if (document.getElementById('nx-btaviso')) return;
  hojaEstilos('nx-btaviso');
  var ov = _el('div'); ov.id = 'nx-btaviso'; ov.setAttribute('role', 'dialog');
  ov.appendChild(_el('div', 'bt', t('bt_aviso_t', 'El Bluetooth está apagado')));
  ov.appendChild(_el('div', 'bs', t('bt_aviso_s', 'Enciéndelo para encontrar a quien está cerca, aunque no haya internet. En cuanto se encienda, empiezo a buscar.')));
  var on = _el('button', 'bp', t('bt_aviso_on', 'Activar Bluetooth')); on.id = 'nx-btaviso-on';
  var no = _el('button', 'bn', t('bt_aviso_no', 'Ahora no')); no.id = 'nx-btaviso-no';
  ov.append(on, no);
  no.onclick = function() { bi._btScanWanted = 0; btAvisoCerrar(); };
  _alEncender(bi, on);
  document.body.appendChild(ov);
}

// ---------- F-207: el letrero de la lista, dentro del chat ----------
var _chat = null; // { nx, grupo, cerrado, reloj } del chat abierto

/** El texto del letrero. Lo de «por internet sigues conectado», solo si es verdad. */
export function btOffTexto(bi) {
  return bi._sinInternet() ? t('bt_off_hint_corto', 'Enciende el Bluetooth para hablar con teléfonos cercanos.')
    : t('bt_off_hint', 'Enciende el Bluetooth para hablar con teléfonos cercanos. Por internet sigues conectado.');
}

/** El aviso de ubicación apagada (Android 8–11), con la misma regla. */
export function locOffTexto(bi) {
  return bi && bi._sinInternet && bi._sinInternet() ? t('loc_off_hint_corto', 'Activa la ubicación del teléfono para encontrar teléfonos cercanos por Bluetooth.')
    : t('loc_off_hint', 'Activa la ubicación del teléfono para encontrar teléfonos cercanos por Bluetooth. Por internet sigues conectado.');
}

// Quitarlo o ponerlo cambia el alto de los mensajes: si se estaba viendo el último, se sigue viendo
function _sinMover(fn) {
  var mc = document.getElementById('messages-container'), abajo = mc && mc.scrollHeight - mc.scrollTop - mc.clientHeight < 40;
  fn(mc);
  if (abajo) mc.scrollTop = mc.scrollHeight;
}
function _quitaDelChat() { var e = document.getElementById('nx-btchat'); if (e) _sinMover(function() { e.remove(); }); return !!e; }
function _ponEnChat(bi) {
  if (document.getElementById('nx-btchat')) return;
  var corto = [t('bt_off_hint_corto', 'Enciende el Bluetooth para hablar con teléfonos cercanos.'), t('bt_off_hint', '')];
  Array.prototype.forEach.call(document.querySelectorAll('.nx-aviso-warn'), function(x) { if (corto.indexOf(x.textContent) >= 0) x.remove(); }); // el corto dice lo mismo y taparía la cabecera
  var e = _el('div', 'nx-aviso nx-aviso-warn'); e.id = 'nx-btchat'; e.setAttribute('role', 'status');
  e.appendChild(_el('div', 'bc-t', corto[0]));
  var fila = _el('div', 'bc-b'), on = _el('button', 'bc-on', t('bt_aviso_on', 'Activar Bluetooth')), no = _el('button', 'bc-no', t('close', 'Cerrar'));
  on.id = 'nx-btchat-on'; no.id = 'nx-btchat-no'; on.type = no.type = 'button';
  _alEncender(bi, on);
  no.onclick = function() { if (_chat) _chat.cerrado = true; _quitaDelChat(); };
  fila.append(on, no); e.appendChild(fila);
  _sinMover(function(mc) { if (mc && mc.parentNode) mc.parentNode.insertBefore(e, mc); });
  console.log('[BT_AVISO] Bluetooth apagado: letrero en el chat de ' + _chat.nx); // i18n-ok: registro para el diagnóstico
}

/** ¿Toca el letrero en el chat abierto? Se mira al entrar, al mandar, al cambiar la red y al apagarse o encenderse. true = ya está puesto */
export function btChatMira(bi) {
  var c = _chat;
  if (!c || !bi || typeof document === 'undefined') return false;
  if (!bi._btOffLogged || isBlocked(c.nx)) { _quitaDelChat(); return false; } // a un bloqueado no se le puede hablar: nada que encender para él
  if (c.cerrado) return false;
  if (document.getElementById('nx-btchat')) return true;
  if (bi._sinInternet() && !c.llego) { _ponEnChat(bi); return true; } // ya le llegó por otro camino (Wi-Fi): solo si algo vuelve a no llegar
  if (c.grupo || c.reloj) return false;
  // con internet: solo si algo mío para este contacto no le está llegando; si aún es reciente, se vuelve a mirar al cumplirse el margen
  bi._pendingAgeOf(c.nx).then(function(edad) {
    if (_chat !== c || c.cerrado || c.reloj || !bi._btOffLogged || edad < 0) return;
    var falta = bi._calAckWaitMs() - edad;
    if (falta <= 0) { _ponEnChat(bi); return; }
    c.reloj = setTimeout(function() { c.reloj = 0; if (_chat === c) btChatMira(bi); }, falta + 50);
  });
  return false;
}

/** Dueño 27-12: en cuanto mi mensaje llega (✓✓) y no queda otro esperando de más, el letrero se quita solo. */
function _alLlegar(bi) {
  var c = _chat;
  if (!c || c.grupo || !document.getElementById('nx-btchat')) return;
  bi._pendingAgeOf(c.nx).then(function(edad) {
    if (_chat !== c || edad >= bi._calAckWaitMs()) return;
    c.llego = true; _quitaDelChat();
    btChatMira(bi); // uno recién mandado: se vuelve a mirar al cumplirse su margen
  });
}

/** El contacto del chat abierto (para buscarlo a él al encenderse), o '' */
export function btChatContacto() { return _chat && !_chat.grupo && !isBlocked(_chat.nx) ? _chat.nx : ''; }

export function btChatInstall(bi) {
  window.addEventListener('nexo:ble:openChat', function(e) {
    var d = (e && e.detail) || {}, k = d.contact || {}, nx = String(d.contactId || k.nexoId || k.deviceUUID || '').toLowerCase().trim(), grupo = d.transport === 'group';
    if (_chat && _chat.nx === nx) return; // el mismo chat otra vez: sigue siendo la misma visita
    _sal();
    if (d.source === 'notas' || !(grupo || /^nx[0-9a-z]{8}$/.test(nx)) || nx === String(bi.localNexoId || '').toLowerCase()) return;
    _chat = { nx: nx, grupo: grupo, cerrado: false, reloj: 0 };
    btChatMira(bi);
  });
  window.addEventListener('nexo:ble:closeChat', _sal);
  window.addEventListener('nexo:block', function() { btChatMira(bi); }); // bloquear o desbloquear con su chat abierto
  window.addEventListener('nexo:ble:ackStatus', function(e) { // 0,4 s: el ✓✓ ya guardado; 3 s: si el guardado tardó
    var st = e && e.detail && e.detail.status;
    if ((st === 'delivered' || st === 'read') && document.getElementById('nx-btchat')) [400, 3000].forEach(function(ms) { setTimeout(function() { _alLlegar(bi); }, ms); });
  });
  window.addEventListener('nexo:msg:sent', function() { setTimeout(function() { btChatMira(bi); }, bi._calAckWaitMs() + 100); }); // ya guardado y con su margen cumplido
}
function _sal() { if (_chat) clearTimeout(_chat.reloj); _chat = null; _quitaDelChat(); }
