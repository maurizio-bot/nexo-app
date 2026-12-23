import { _isLanDevice, _isNetDevice, _isFenixTx, _fenixYieldBle, _netFileAutoRetry, NET_FILE_AUTORETRY_BUDGET_MS } from './ble_ack_shared.js';

// Métodos de ChatStream sobre CEDER y NO REPETIR: respaldo Fénix que cede el camino, trozos de texto que un relé ya guardó (3353) y el
// reintento solo de archivos por internet. 07-12: movidos TAL CUAL desde chat_stream.js (pasaba de 1.000 líneas, tamano.js);
// chat_stream.js los une a la clase (como métodos normales).
var Y = {};
// #dueño 08-11: ¿este stream es un respaldo Fénix de FONDO sobre un Bluetooth atascado y debe rendir la radio YA? (ver
// _fenixYieldBle). Se consulta en el bucle de trozos para que un respaldo en vuelo no siga martillando un enlace que el
// nativo ya marcó muerto (_bleCongested). El usuario (no-Fénix) nunca entra acá.
// 3350: ¿un respaldo Fénix por INTERNET debe ceder? Sí si hace poco algún relé dijo que limita o castiga (net_publish.relayLimitedRecently)
Y._bgShouldYieldNet = function() {
  if (!_isFenixTx(this.meta)) return false;
  // 3352 (dueño 27-11, diag. S24 21:53: Fénix subía ~3 MB de audios justo al volver a la app y gastaba el cupo de los relés): un respaldo
  // YA EN VUELO también se para en cuanto la app vuelve al frente (por cualquier camino); queda pendiente y arranca al salir de la app.
  if (this.ble && this.ble._foreground === true) return true;
  if (!_isNetDevice(this.deviceId)) return false;
  var net = this.ble && this.ble.net;
  try { return !!(net && typeof net.relayLimitedRecently === 'function' && net.relayLimitedRecently()); } catch (e) { return false; }
};
// 3353 (dueño 27-11, diag. S24 23:33 y docs/ENRUTADO_27-11.md §4): por INTERNET, un trozo de texto que un relé YA GUARDÓ no se vuelve a
// publicar (antes: 2 textos pendientes de 4 trozos ×8 ventanas en 85 s → ~70 sobres y damus «banned»). Se recuerda por mensaje y trozo
// (también entre vueltas de pendientes) durante NET_STORED_KEEP_MS; mientras, se espera el ✓✓ con un solo calendario y un toque.
export var NET_STORED_KEEP_MS = 30 * 60 * 1000, NET_STORED_WAIT_FIRST_MS = 15000, NET_STORED_WAIT_CAP_MS = 120000, NET_STORED_WAIT_MAX_MS = 10 * 60 * 1000;
function _netStoredMap(ack) {
  if (!ack) return null;
  if (!ack._netStored) ack._netStored = new Map();
  return ack._netStored;
}
// También lo que este teléfono guarda para otro (puente, meta.dst) si sale por internet: el diag. 23:33 eran justo 2 textos de la cola del
// puente (msg…g2n0x4v7, msg…r8yh2amzl) republicados ×8 por net:. Un puente por Bluetooth no entra (no es un relé que guarde).
Y._netStoreTracked = function() { return this.type === 'chat' && _isNetDevice(this.deviceId); };
Y._noteNetStored = function(idx) {
  if (!this._netStoreTracked() || (this.aborted && this._aMedias())) return; // F-111: tras un corte a medias no se marca
  var m = _netStoredMap(this.ackSystem); if (!m) return;
  var now = Date.now();
  if (m.size > 200) m.forEach(function(v, k) { if (now - v.at > NET_STORED_KEEP_MS) m.delete(k); });
  var r = m.get(this.msgId);
  if (!r || now - r.at > NET_STORED_KEEP_MS) { r = { at: now, idx: {}, corte: r && r.corte, revAt: r && r.revAt, revN: r && r.revN }; m.set(this.msgId, r); }
  r.idx[idx] = now;
};
Y._netStoredRecently = function(idx) {
  if (!this._netStoreTracked()) return false;
  var m = this.ackSystem && this.ackSystem._netStored, r = m && m.get(this.msgId);
  if (r && r.corte) this._netTrasCorte(r);
  return !!(r && r.idx[idx] && Date.now() - r.idx[idx] < NET_STORED_KEEP_MS);
};
// F-111 (Ciudad, 23-12): el otro confirmó una PARTE y lo demás, guardado hace rato, no: está despierto y no le llegó (el que recibe solo pide
// huecos por debajo del último trozo que tiene; del final no sabe). Esa marca «guardado» se olvida y esos trozos salen otra vez; dos veces como
// mucho por envío (si no es eso, sigue la espera de siempre: 3353). Sin nada confirmado no cambia: puede estar dormido y lo guardado le espera.
var MEDIAS_VIVO_MS = 180000;
Y._aMedias = function() { return this.windowStart > 0 || this.ackedMask.some(Boolean); };
// Un envío a medias que se corta: la vuelta siguiente es un flujo nuevo que no sabe qué confirmó y daría todo por «ya guardado» (30 min parado,
// con lo recibido ya tirado al otro lado). El corte se apunta (aunque el envío ya fuera por otro camino) y la vuelta siguiente olvida lo
// guardado antes de él y lo publica otra vez: la primera, enseguida; si se corta más veces, cada 1, 2, 4… hasta 30 min, y nunca con un relé limitando.
Y._netCorteAMedias = function() {
  try {
    var m = this.ackSystem && this.ackSystem._netStored, r = this.type === 'chat' && m && m.get(this.msgId);
    if (r && this._aMedias() && this.ackedMask.some(function(x) { return !x; })) r.corte = Date.now();
  } catch (e) {}
};
Y._netTrasCorte = function(r) {
  var now = Date.now(), n = r.revN || 0;
  if (n && now - r.revAt < Math.min(NET_STORED_KEEP_MS, 60000 * Math.pow(2, n - 1))) return;
  try { if (this.ble.net.relayLimitedRecently()) return; } catch (e) {}
  Object.keys(r.idx).forEach(function(i) { if (r.idx[i] <= r.corte) delete r.idx[i]; });
  r.corte = 0; r.revAt = now; r.revN = n + 1;
};
Y._netAMedias = function() {
  if (!this._netStoreTracked() || !this._aMedias()) return;
  var hechos = this.ackedMask.filter(Boolean).length;
  if (hechos !== this._mediasHechos) { this._mediasHechos = hechos; this._mediasN = 0; } // avanzó: la cuenta empieza de nuevo
  if (this._mediasN >= 2 || !(Date.now() - (this._ackAt || 0) < MEDIAS_VIVO_MS)) return;  // hace rato que no confirma nada: duerme
  try { if (this.ble.net.relayLimitedRecently()) return; } catch (e) {} // un relé está limitando: no se le insiste
  var m = this.ackSystem && this.ackSystem._netStored, r = m && m.get(this.msgId), a = this._windowStartAtSend, b = this._windowEndAtSend, now = Date.now(), viejos = [];
  if (!r) return;
  for (var i = a; i < b; i++) if (!this.ackedMask[i] && r.idx[i] && now - r.idx[i] >= NET_STORED_WAIT_FIRST_MS - 1000) viejos.push(i);
  if (!viejos.length) return;
  this._mediasN++;
  viejos.forEach(function(i) { delete r.idx[i]; });
  console.log('[ChatStream] ' + this.msgId + ': confirmó una parte y ' + viejos.length + ' trozo(s) no le llegaron: salen otra vez'); // i18n-ok: registro
};
// ¿Todos los trozos sin confirmar de la ventana ya los guardó un relé?
Y._netWindowStored = function() {
  if (!this._netStoreTracked()) return false;
  var a = this._windowStartAtSend, b = this._windowEndAtSend, any = false;
  for (var i = a; i < b; i++) { if (this.ackedMask[i]) continue; any = true; if (!this._netStoredRecently(i)) return false; }
  return any;
};
Y._bgShouldYieldBle = function() {
  var dev = this.deviceId;
  var isBle = !_isNetDevice(dev) && !_isLanDevice(dev);
  var cong = false;
  try { cong = !!(this.ble && typeof this.ble._bleCongested === 'function' && this.ble._bleCongested(dev)); } catch (e) {}
  return _fenixYieldBle(this.meta && this.meta.type, isBle, cong);
};
// #dueño 08-11: ¿este archivo por INTERNET debe seguir reintentando SOLO (sin pedir «reintentar» al usuario)? Sí mientras el
// contacto siga alcanzable (_linkUp = canReach) y no se pase el presupuesto. Consultado en los dos puntos donde antes
// abortaba / marcaba ✗ (ver _netFileAutoRetry).
Y._netFileAutoRetryNow = function() {
  try {
    return _netFileAutoRetry(this.type, _isNetDevice(this.deviceId), this._linkUp(),
      Date.now() - Math.max(this.startTime || Date.now(), this.lastAckAt || 0), NET_FILE_AUTORETRY_BUDGET_MS); // 3356: 2 h SIN AVANCE (no desde el inicio)
  } catch (e) { return false; }
};
export { Y as streamYield };
