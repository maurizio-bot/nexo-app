/**
 * ble_relay_anon.js (3303, diagnóstico S24 23-11 08:27) — NEXO «anónimos» (código rotativo que no reconozco) que ya dijeron quién son.
 * El S24 sondeaba «de paso» una dirección anónima que resultaba ser Alex, al que ya tenía enlazado por otra dirección: quedaba un
 * 2.º enlace que el desempate cerraba 1–2 min después, y se volvía a sondear la misma dirección (08:22:49, 08:25:07, 08:27:31).
 * Ahora: (1) al identificarse, la dirección → NEXO ID se recuerda 15 min y no se vuelve a sondear (cuenta como «visto» con su
 * NEXO ID); (2) si era un contacto ya enlazado por otra dirección, esa conexión de paso se cierra en el acto.
 */
import { ANON_KNOWN_MS, PROBE_MARK_MS, NEARBY_TTL_MS, ANON_MAX, ANON_KEEP, ANON_SWEEP_MS } from './ble_relay_conf.js';
import { passDone, passOido } from './ble_relay_pass.js';

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }

// ¿Hay otro enlace Bluetooth listo con este NEXO ID por una dirección distinta de exceptMac?
export function otherReadyLink(rel, nx, exceptMac) {
  var ble = rel.ble, map = ble && ble._macToNexoId, found = false;
  if (!ble || !ble._deviceStates || typeof ble._deviceStates.forEach !== 'function') return false;
  ble._deviceStates.forEach(function(v, dev) {
    if (found || /^(lan|net)/i.test(String(dev)) || _mac(dev) === exceptMac) return;
    if (rel._closedT && Date.now() - (rel._closedT.get(_mac(dev)) || 0) < 5000) return; // 3332: uno que acabo de cerrar ya no cuenta
    if (_nid(map && map.get(_mac(dev))) === nx && rel._isReady(dev)) found = true;
  });
  return found;
}

// Lo llama relay.identify (al llegar el kx). wasProbe: la conexión la abrí yo «de paso» para saber quién era.
export function anonIdentified(rel, deviceId, nx, wasProbe) {
  var m = _mac(deviceId);
  if (!wasProbe) wasProbe = wasProbed(rel, m); // 3332
  rel.anonKnown.set(m, { nx: nx, ts: Date.now() });
  passDone(rel, deviceId, nx); // F-31
  if (rel.anonKnown.size > 300) rel.anonKnown.delete(rel.anonKnown.keys().next().value);
  if (!wasProbe || !rel._isContact(nx) || !otherReadyLink(rel, nx, m)) return false;
  rel._closedT = rel._closedT || new Map();
  rel._closedT.set(m, Date.now()); if (rel._closedT.size > 100) rel._closedT.delete(rel._closedT.keys().next().value);
  if (rel.probeMacs) rel.probeMacs.delete(m);
  console.log('[JUMP] El NEXO de paso era ' + nx + ', ya enlazado por otra dirección: cierro esta conexión');
  if (rel.ble) rel.ble._linkPassDrop(deviceId, 'repetido');
  return true;
}

// Lo llama relay.noteAnon: si esta dirección ya dijo quién es (hace < 15 min), es él → «visto» con su NEXO ID y no se sondea.
export function anonAlreadyKnown(rel, m, deviceId, rssi) {
  var k = rel.anonKnown.get(m);
  if (!k) return false;
  if (Date.now() - k.ts >= ANON_KNOWN_MS) { rel.anonKnown.delete(m); return false; }
  rel.anon.delete(m);
  rel.noteSeen(k.nx, deviceId, rssi);
  return true;
}

// 3332 (diagnóstico S24 24-11 17:23, build 3150: 4 enlaces con Alex): las conexiones de paso que se identificaron por el NATIVO con la app
// detrás perdían su marca «de paso» (el repaso las quitaba) y al volver la app no se cerraban. La marca vive aparte, unos minutos.
export function noteProbe(rel, m) {
  rel.probeMacs = rel.probeMacs || new Map();
  rel.probeMacs.set(m, Date.now());
  if (rel.probeMacs.size > 100) rel.probeMacs.delete(rel.probeMacs.keys().next().value);
}
export function wasProbed(rel, m) {
  var t = rel.probeMacs && rel.probeMacs.get(m);
  return !!t && Date.now() - t < PROBE_MARK_MS;
}

// EDC (cambio 9 y límites, 07-12): apunta un anónimo visto (al final: el orden del mapa = el más reciente atrás). Los viejos (> NEARBY_TTL)
// se quitan cada ANON_SWEEP_MS (antes: un recorrido entero con CADA aviso); por encima de ANON_MAX quedan los ANON_KEEP de mejor señal.
export function anonPut(rel, m, rec, now) {
  rel.anon.delete(m); rel.anon.set(m, rec); passOido(rel, m, rec.tok, now);
  if (now - (rel._anonSweepAt || 0) < ANON_SWEEP_MS && rel.anon.size <= ANON_MAX) return;
  rel._anonSweepAt = now;
  rel.anon.forEach(function(a, k) { if (now - a.ts > NEARBY_TTL_MS) rel.anon.delete(k); });
  if (rel.anon.size <= ANON_MAX) return;
  var l = []; rel.anon.forEach(function(a, k) { l.push([k, a.rssi]); });
  l.sort(function(x, y) { return x[1] - y[1]; }); // los más débiles primero
  for (var i = 0; i < l.length - ANON_KEEP; i++) rel.anon.delete(l[i][0]);
}
