import { _normMac, _normId, _isLanDevice, _isNetDevice, _isFenixTx, _nxOf } from './ble_ack_shared.js';
// ===== 02-12 (diag. vivo 23:38 y S24 00:27: casi todo texto por Bluetooth con 3 reintentos; btcopias.js) =====
// La espera del acuse era fija (1 s, 1 s, 1,5 s…). Por un enlace lento (MTU 23: el texto cifrado sale en ~110 escrituras y el acuse
// vuelve en ~20) el acuse tarda de verdad varios segundos: cada espera vencía antes, se mandaba otra copia entera y el enlace se llenaba
// de copias. Ahora se APRENDE lo que tarda el acuse por cada enlace Bluetooth (desde que salió la primera copia hasta el acuse; media
// móvil) y la espera no baja de 1,3 veces eso (entre 1 y 8 s). Un enlace rápido sigue en 1 s; uno lento deja de duplicarse.
export const ackBt = {
  _btIsBt(deviceId) { var d = String(deviceId || '').toLowerCase(); return !!d && !_isLanDevice(d) && !_isNetDevice(d) && !/^wd:?nx/.test(d); },
  _btRttNote(deviceId, ms) {
    if (!this._btIsBt(deviceId) || !(ms > 0) || ms > 60000) return;
    var m = this._btRtt || (this._btRtt = new Map()), k = _normMac(deviceId) || String(deviceId), prev = m.get(k);
    var v = prev ? Math.round(prev * 0.7 + ms * 0.3) : ms;
    m.set(k, v);
    if (m.size > 50) m.delete(m.keys().next().value);
    if (v > 1500 && (!prev || Math.abs(v - prev) > 500)) console.log('[BleAckSystem] Acuse por Bluetooth (' + k + ') tarda ≈' + v + ' ms en volver: espero eso antes de mandar otra copia'); // i18n-ok: registro
  },
  _btAckWait(deviceId) {
    if (!this._btIsBt(deviceId) || !this._btRtt) return 0;
    var v = this._btRtt.get(_normMac(deviceId) || String(deviceId));
    return v ? Math.max(1000, Math.min(8000, Math.round(v * 1.3))) : 0;
  },
  // 02-12 (diag. vivo→S24 00:24–00:25, 153 trozos: «ventanas sin ACK ×8» y pendiente hasta que el S24 abrió): un texto LARGO (> 150 car.)
  // iba por Bluetooth en trozos (ChatStream) y cada trozo pide su acuse a la APP del otro. Con su app dormida o congelada solo contesta el
  // NATIVO, y el nativo solo sabe guardar y confirmar mensajes ENTEROS (frozenKeep/closedReceive): los trozos se quedaban sin confirmar.
  // Ahora un texto que cabe en BT_WHOLE_MAX_WRITES escrituras de ese enlace va ENTERO, como un texto corto (el nativo lo rearma solo, lo
  // guarda y da la ✓✓ por la app dormida). Lo que no cabe (MTU mínimo con un texto muy largo, fotos) sigue en trozos. Prueba: btlargo.js.
  _btWholeFits(deviceId, content, meta) {
    if (!this._btIsBt(deviceId) || !content || (meta && (meta.dst || meta.fwd || meta.type || _isFenixTx(meta)))) return false;
    var mtu = 0;
    try { mtu = (this.ble && typeof this.ble.getMtu === 'function') ? Number(this.ble.getMtu(deviceId)) || 0 : 0; } catch (e) {}
    var perWrite = Math.min(Math.max((mtu || 23) - 3, 20), 512);
    var bytes = content.length + 400; // el sobre (cabecera del paquete) y algún carácter de más de un byte
    return Math.ceil(bytes / perWrite) <= BT_WHOLE_MAX_WRITES;
  },
  _btWhole(deviceId, content, meta, messageId, seq) {
    var mid = messageId || ('msg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6));
    var to = meta && _nxOf(meta.to);
    if (to && this.ble) { this.ble._msgDest = this.ble._msgDest || new Map(); this.ble._msgDest.set(mid, to); }
    console.log('[BleAckSystem] Texto largo ' + mid + ' (' + content.length + ' car.) va ENTERO por Bluetooth: así el otro lo guarda aunque su app duerma'); // i18n-ok: registro
    return this._sendWithRetryRaw(deviceId, content, mid, seq, null);
  },
  // ¿un TEXTO del usuario (no un control, ni un paquete de puente) que va por Bluetooth directo?
  _btUserText(entry) { return !!entry && !entry.dst && !entry.quiet && !entry.raw && this._btIsBt(entry.deviceId) && /^(msg|gm)[0-9a-z]+/i.test(String(entry.msgId || '')); },
  // 02-12 (como el 3346 de los textos en trozos, btsinack.js): un texto por Bluetooth que no tiene acuse tras 2 intentos y con internet o el
  // Wi-Fi ya listos para ese contacto sigue por ahí (el mismo sobre cifrado; si no cabe en un paquete de internet, en trozos)
  _btMoveIfBetter(entry) {
    if (!this._btUserText(entry) || !this.ble || typeof this.ble._resolveDeviceIdForNexoId !== 'function') return false;
    var nx = _normId(this._resolveNexoId(entry.deviceId) || ''), best = null;
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return false;
    try { best = this.ble._resolveDeviceIdForNexoId(nx); } catch (e) { return false; }
    if (!best || !(_isNetDevice(best) || _isLanDevice(best))) return false;
    var self = this, mid = entry.msgId;
    clearTimeout(entry.timer);
    this.pendingAcks.delete(mid);
    console.log('[BleAckSystem] ' + mid + ': el Bluetooth no confirma (sin acuse en ' + entry.retries + ' intentos) y ' + (_isLanDevice(best) ? 'el Wi-Fi' : 'internet') + ' está listo con ' + nx + ': sigue por ' + (_isLanDevice(best) ? 'el Wi-Fi' : 'internet')); // i18n-ok: registro
    self.sendChunkedMessage(best, entry.content, { to: nx }, mid, undefined, true).then(entry.resolve, entry.reject);
    return true;
  }
};
// ~110 escrituras es lo que ya ocupa un texto corto cifrado con MTU 23 y sale bien (btcopias.js); a MTU 512 son ~55 KB
var BT_WHOLE_MAX_WRITES = 120;
