import { _isFenixTx, _normId, _normMac, _isLanDevice, _isNetDevice } from './ble_ack_shared.js';
// ===== 02-12 (diag. vivo 23:38 y S24 00:27: casi todo texto por Bluetooth con 3 reintentos; btcopias.js) =====
// La espera del acuse era fija (1 s, 1 s, 1,5 s…). Por un enlace lento (MTU 23: el texto cifrado sale en ~110 escrituras y el acuse
// vuelve en ~20) el acuse tarda de verdad varios segundos: cada espera vencía antes, se mandaba otra copia entera y el enlace se llenaba
// de copias. Ahora se APRENDE lo que tarda el acuse por cada enlace Bluetooth (desde que salió la primera copia hasta el acuse; media
// móvil) y la espera no baja de 1,3 veces eso (entre 1 y 15 s). Un enlace rápido sigue en 1 s; uno lento deja de duplicarse.
// 03-12 (btcopias inestable ~½ de las veces, también en la 3213): el tope era 8 s; con 3 textos seguidos por MTU 23 el 3.º acuse vuelve a
// los ~9 s (espera detrás de los otros dos) y aunque lo aprendido decía ~20 s, a los 8 s salía otra copia de cada uno. Tope 15 s: si el
// Bluetooth de verdad murió, no lo detecta esta espera sino el nativo (onWriteDropped → _markBleDead, ~6 s) y la prueba de vida.
export const ackBt = {
  _btIsBt(deviceId) { var d = String(deviceId || '').toLowerCase(); return !!d && !_isLanDevice(d) && !_isNetDevice(d) && !/^wd:?nx/.test(d); },
  _btRttNote(deviceId, ms) {
    if (!this._btIsBt(deviceId) || !(ms > 0) || ms > 60000) return;
    var m = this._btRtt || (this._btRtt = new Map()), k = _normMac(deviceId) || String(deviceId), prev = m.get(k);
    if (ms <= 1500) { try { var q = this.ble && this.ble.calidad, nq = typeof this._resolveNexoId === 'function' ? this._resolveNexoId(deviceId) : null; if (nq && q && typeof q.okBle === 'function') q.okBle(nq, ms); } catch (e) {} } // 05-12: el enlace va bien (calidad)
    var v = prev ? Math.round(prev * 0.7 + ms * 0.3) : ms;
    m.set(k, v);
    if (m.size > 50) m.delete(m.keys().next().value);
    if (v > 1500 && (!prev || Math.abs(v - prev) > 500)) console.log('[BleAckSystem] Acuse por Bluetooth (' + k + ') tarda ≈' + v + ' ms en volver: espero eso antes de mandar otra copia'); // i18n-ok: registro
  },
  // 15-12 (validador y2b, RFC 6298 §5.7): el margen doblado tras «already-queued» se guarda POR ENLACE: el texto siguiente por el mismo
  // enlace lento empieza donde quedó el anterior (si no, volvía a 2 s y repetía la copia de más); la 1.ª muestra limpia (una sola copia,
  // sin esperas) lo borra y se vuelve a lo medido.
  _btQLvl(deviceId, lvl) {
    if (!this._btIsBt(deviceId)) return 0;
    var m = this._btQBack || (this._btQBack = new Map()), k = _normMac(deviceId) || String(deviceId);
    if (lvl === undefined) return m.get(k) || 0;
    if (lvl > 0) { m.set(k, Math.min(4, lvl)); if (m.size > 50) m.delete(m.keys().next().value); } else m.delete(k);
    return lvl;
  },
  _btAckWait(deviceId) {
    if (!this._btIsBt(deviceId) || !this._btRtt) return 0;
    var v = this._btRtt.get(_normMac(deviceId) || String(deviceId));
    return v ? Math.max(1000, Math.min(15000, Math.round(v * 1.3))) : 0;
  },
  // M10c: el texto rescatado ENTERO (chat_stream_path._btWholeRescue) sin acuse tras 2 intentos y con internet o el Wi-Fi ya listos para
  // ese contacto sigue por ahí (el mismo sobre cifrado, en trozos a su medida), como el 3346 de los textos en trozos (btsinack.js)
  _btMoveIfBetter(entry) {
    if (!entry || !entry.rescue || !this.ble || typeof this.ble._resolveDeviceIdForNexoId !== 'function') return false;
    var nx = _normId(this._resolveNexoId(entry.deviceId) || ''), best = null;
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return false;
    try { best = this.ble._resolveDeviceIdForNexoId(nx); } catch (e) { return false; }
    if (!best || !(_isNetDevice(best) || _isLanDevice(best))) return false;
    var mid = entry.msgId;
    clearTimeout(entry.timer);
    this.pendingAcks.delete(mid);
    console.log('[BleAckSystem] ' + mid + ': el Bluetooth no confirma (sin acuse en ' + entry.retries + ' intentos) y ' + (_isLanDevice(best) ? 'el Wi-Fi' : 'internet') + ' está listo con ' + nx + ': sigue por ' + (_isLanDevice(best) ? 'el Wi-Fi' : 'internet')); // i18n-ok: registro
    this.sendChunkedMessage(best, entry.content, { to: nx }, mid, undefined, true).then(entry.resolve, entry.reject);
    return true;
  },
  // M10c (chat_stream_path._btWholeRescue): ¿este texto cabe ENTERO en BT_WHOLE_MAX_WRITES escrituras de ese enlace? (el nativo lo rearma
  // solo, lo guarda y confirma aunque la app duerma). Ni puentes, ni reenvíos, ni paquetes con tipo, ni respaldo Fénix.
  _btWholeFits(deviceId, content, meta) {
    if (!this._btIsBt(deviceId) || !content || (meta && (meta.dst || meta.fwd || meta.type || _isFenixTx(meta)))) return false;
    var mtu = 0;
    try { mtu = (this.ble && typeof this.ble.getMtu === 'function') ? Number(this.ble.getMtu(deviceId)) || 0 : 0; } catch (e) {}
    var perWrite = Math.min(Math.max((mtu || 23) - 3, 20), 512);
    return Math.ceil((content.length + 400) / perWrite) <= BT_WHOLE_MAX_WRITES; // +400: el sobre del paquete
  }
};
// M10c: ~110 escrituras es lo que ya ocupa un texto corto cifrado con MTU 23 y sale bien (btcopias.js); a MTU 512 son ~55 KB
var BT_WHOLE_MAX_WRITES = 120;
