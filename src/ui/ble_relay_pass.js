/**
 * ble_relay_pass.js (3024) — la espera por fallos de las conexiones «de paso» (Jump). Sacado de ble_relay.js (tope de 1000 líneas).
 * F-31 (S24 21-12, 21 «sin éxito» en un día): cada intento cuenta UNA vez (antes, el reintento tras la espera sumaba otro fallo sin haber
 * llamado) y la cuenta va por NEXO ID cuando se sabe (antes por dirección Bluetooth, que cambia: la espera volvía a empezar).
 */
import { PASS_MIN_RSSI, PASS_FAIL_BASE_MS, PASS_FAIL_MAX_MS, PASS_RETRY_WINDOW_MS } from './ble_relay_conf.js';

var PASS_NO_MARCADO_MS = 30000;
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
// De quién es la cuenta: su NEXO ID si se sabe; si no, la dirección
function _clave(rel, deviceId, nx) {
  var m = _mac(deviceId), mapa = rel.ble && rel.ble._macToNexoId;
  return nx || (mapa && mapa.get(m)) || m;
}

// ¿Se puede intentar una conexión «de paso» con este teléfono ahora? (señal suficiente y sin espera por fallos)
export function passOk(rel, deviceId, rssi, nx) {
  if (typeof rssi === 'number' && rssi > -100 && rssi <= PASS_MIN_RSSI) return false; // (−100 = sin medida)
  var k = _clave(rel, deviceId, nx), f = rel._passFail && rel._passFail.get(k);
  if (!f) return true;
  if (rel._isReady(deviceId)) { rel._passFail.delete(k); return true; }
  return !(f.until > Date.now());
}

// Se va a intentar; si el intento anterior (hace < 2 min) no llegó a conectar, cuenta como fallo y crece la espera.
// Devuelve false si con eso queda en espera (no se intenta ahora). f.last = el intento aún sin juzgar (0 = ninguno).
export function passTry(rel, deviceId, nx) {
  rel._passFail = rel._passFail || new Map();
  var k = _clave(rel, deviceId, nx), now = Date.now(), f = rel._passFail.get(k) || { n: 0, until: 0, last: 0 };
  // pedirla no es intentarlo: si el nativo no llegó a marcarla, no es un fallo suyo: sin contarlo, deja 30 s su hueco a otros candidatos
  if (f.last && rel.ble && typeof rel.ble.linkPassMarcado === 'function' && !rel.ble.linkPassMarcado(f.dev, f.last)) {
    f.last = 0; f.until = now + PASS_NO_MARCADO_MS; _guarda(rel, k, f);
    return false;
  }
  if (f.last && now - f.last < PASS_RETRY_WINDOW_MS && !rel._isReady(deviceId)) {
    f.n++; f.last = 0; f.until = now + Math.min(PASS_FAIL_MAX_MS, PASS_FAIL_BASE_MS * Math.pow(2, f.n - 1));
    if (f.n === 1 || f.n % 5 === 0) console.log('[JUMP] Conexión de paso con ' + k.slice(-4) + ' sin éxito: vuelvo a probar en ' + Math.round((f.until - now) / 60000) + ' min');
    _guarda(rel, k, f);
    return false;
  }
  f.last = now; f.dev = deviceId; _guarda(rel, k, f);
  return true;
}
function _guarda(rel, k, f) {
  rel._passFail.delete(k); rel._passFail.set(k, f); // al final: si hay que soltar una, la que lleva más sin tocarse
  if (rel._passFail.size > 200) rel._passFail.delete(rel._passFail.keys().next().value);
}

// Conectó y dijo quién es: su cuenta se borra (por dirección y por NEXO ID)
export function passDone(rel, deviceId, nx) {
  if (!rel._passFail) return;
  rel._passFail.delete(_mac(deviceId)); if (nx) rel._passFail.delete(nx);
}

var NECESITO_MS = 3 * 60000; // como GW_NEED_MS (gw_link.js)
// ¿Hay algo (mío o de paso) buscando camino ahora?
function _buscando(rel) { return rel.discoveries.size > 0 || rel.rqFrom.size > 0 || rel.queue.length > 0 || Date.now() - (rel.needAt || 0) < NECESITO_MS; }
// F-120: la conexión de paso busca un camino: en cuanto esté lista se le pregunta quién es (_linkReadyUnknown); si ya lo está, ahora.
// Antes nadie se lo preguntaba: no servía de camino y a los 60 s se cerraba «sin uso». Solo con algo buscando camino: sin eso no se dice quién soy.
export function pasoPregunta(rel, deviceId) {
  var b = rel.ble, m = _mac(deviceId);
  if (!b || !m || typeof b._askWho !== 'function' || !_buscando(rel)) return;
  b._pasoWant = b._pasoWant || new Map();
  b._pasoWant.delete(m); b._pasoWant.set(m, Date.now());
  if (b._pasoWant.size > 200) b._pasoWant.delete(b._pasoWant.keys().next().value);
  if (rel._isReady(deviceId)) b._linkReadyUnknown(deviceId);
}
// Las que ya estaban abiertas sin saber de quién son (p. ej. la búsqueda de internet sin nada pendiente)
export function pasoPreguntaAbiertas(rel) {
  rel.transient.forEach(function(t) { if (t && t.deviceId && !(rel.ble && rel.ble._macToNexoId && rel.ble._macToNexoId.get(_mac(t.deviceId))) && rel._isReady(t.deviceId)) pasoPregunta(rel, t.deviceId); });
}

// El nativo sigue con ese intento (marca, prepara y verifica: hasta 24 s): ni se cuenta ni se suelta
export function passVivo(rel, deviceId) {
  return !!(rel.ble && typeof rel.ble.linkPassVivo === 'function' && rel.ble.linkPassVivo(deviceId));
}
