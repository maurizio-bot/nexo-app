// FILA DE CONEXIONES DE PASO con «Agregar» abierto (regla del dueño 09-12; addlento: C salía a los 2,6 s local y 3,3–4,7 s en el CI).
// PORQUÉ: caben pocas conexiones de paso a la vez (_transientCap, ~6). Antes, el que ya dijo quién es (su kx) se quedaba con su hueco
// ANON_KNOWN_HOLD_MS (700 ms) y el siguiente esperaba además al bombeo (ANON_PUMP_MS, 750 ms) o al próximo escaneo, y _closeIdleTransient
// soltaba UNO por intento. Ahora, en cuanto llega su kx y hay alguien esperando en la fila, suelta YA y el hueco pasa directo al siguiente
// (las filas ya van por señal: _anonRows). No se suelta: si el usuario tocó «+» por él, si algo de la cola va por él o hace de puente
// (releaseTransient lo mira). Sin «Agregar» abierto no hay fila: tope de siempre (MAX_TRANSIENT) sin rotar.
import { _normMac } from './ble_helpers.js';

function _ready(ble, dev) {
  var st = ble._getDeviceState ? ble._getDeviceState(dev) : null;
  return !!(st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready'));
}

// Quiénes esperan su turno: filas «identificando…» sin conexión (ni de paso ni lista), por señal
export function filaEspera(ble) {
  var rel = ble.relay;
  if (!rel || !rel.transient || typeof ble._anonRows !== 'function') return [];
  return ble._anonRows().filter(function(a) { return !rel.transient.has('anon:' + _normMac(a.deviceId)) && !_ready(ble, a.deviceId); });
}

// Llegó el kx de `nx` por `deviceId` (ya identificado: relay.identify corrió antes). true = soltó su hueco y se lo dio a la fila.
export function filaKx(ble, deviceId, nx) {
  if (!(Date.now() < (ble._visibleUntil || 0))) return false;
  var rel = ble.relay, t = rel && rel.transient && rel.transient.get(nx);
  if (!t || _normMac(t.deviceId) !== _normMac(deviceId)) return false;
  if (ble._addPending && ble._addPending.nx === nx) return false;
  var wait = filaEspera(ble);
  if (!wait.length || typeof rel.releaseTransient !== 'function' || !rel.releaseTransient(nx, 'fila')) return false;
  filaEmpuja(ble, wait);
  return true;
}

// El hueco libre va directo a los que esperan (sin el freno de 10 s de _identifyNearby: no se les preguntó; esperaban hueco)
export function filaEmpuja(ble, wait) {
  (wait || filaEspera(ble)).forEach(function(a) {
    if (ble._idAsked) ble._idAsked.delete(a.deviceId);
    try { ble._identifyNearby(a.deviceId, a.tok); } catch (e) {}
  });
}
