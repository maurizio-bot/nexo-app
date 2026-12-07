// Seguridad 07-12 (DoS pendiente del plan de ataque: «`seen` de `rq`»): las búsquedas de camino (`rq`) de un extraño se apuntaban en el
// MISMO registro de «ya visto» (`seen`, tope 5000, sale el más viejo) que los mensajes y flujos de paso del puente; y el freno por enlace
// (30 por minuto) se olvidaba al pasar de 200 direcciones (el Bluetooth de un atacante cambia de dirección cuando quiere). Con miles
// de `rq` de direcciones distintas se borraban los «ya vistos» de los mensajes y una copia repetida de uno viejo volvía a pasar por el
// puente (y a gastar su radio). PURA (ble_relay.js con un teléfono de mentira):
//  V1  6000 `rq` de 300 direcciones nuevas NO sacan del registro un mensaje de paso ya visto (base: sale);
//  V2  ni pasan del total de búsquedas atendidas por minuto (todas las direcciones juntas; base: las 6000);
//  V3  una búsqueda ya vista no se atiende dos veces; una nueva de un vecino normal sí (contraprueba).
// Uso: node rqvisto.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const noop = () => {};
  global.window = global.window || global; window.addEventListener = window.addEventListener || noop; window.dispatchEvent = window.dispatchEvent || (() => true);
  try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
  const ow = console.warn, ol = console.log; console.warn = noop; console.log = noop;
  const { BleRelay } = await importSrc('ui/ble_relay.js');
  const ble = { localNexoId: 'nxaaaaaaaa', _getDeviceState: () => ({}), _sendMessageNative: () => Promise.resolve(), _macToNexoId: new Map() };
  const R = new BleRelay(ble);
  R.canRelay = () => true; R._distanceTo = () => null; R._scanIfNeeded = noop; R.requestScan = noop;
  let atendidas = 0; const orig = R._handleRq.bind(R);
  const r = { prueba: 'rqvisto' };
  // un mensaje de paso ya visto (clave como la de _handlePacket/_handleFlow: tipo, id, destino y huella)
  const KEY = 'chat:msg_viejo|nxbbbbbbbb|h1'; R._seenAdd(KEY);
  const antes = R.rqFrom.size;
  for (let i = 0; i < 6000; i++) {
    const dev = 'AA:BB:CC:' + ((i % 300) >> 8).toString(16).padStart(2, '0') + ':' + ((i % 300) & 255).toString(16).padStart(2, '0') + ':01';
    orig({ type: 'rq', id: 'rq' + i, dst: 'nxcccccccc', from: 'nxdddddddd', ttl: 3, path: [] }, dev);
  }
  atendidas = (R._rqAtendidas !== undefined) ? R._rqAtendidas : Array.from(R.seen.keys()).filter((k) => /^rq:/.test(k)).length + (R._rqSeen ? R._rqSeen.size : 0);
  r.V1_mensaje_sigue_visto = R.seen.has(KEY);
  r.V2_busquedas_atendidas = atendidas;
  r.V2_ok = atendidas <= 600;
  // V3: un vecino normal, una búsqueda nueva → se atiende; la misma otra vez → no
  const R2 = new BleRelay(ble); R2.canRelay = () => true; R2._distanceTo = () => null; R2._scanIfNeeded = noop; R2.requestScan = noop;
  R2._handleRq({ type: 'rq', id: 'rqN', dst: 'nxcccccccc', from: 'nxdddddddd', ttl: 3, path: [] }, 'AA:AA:AA:AA:AA:09');
  const una = R2.rqFrom.has('rqN'); R2.rqFrom.delete('rqN');
  R2._handleRq({ type: 'rq', id: 'rqN', dst: 'nxcccccccc', from: 'nxdddddddd', ttl: 3, path: [] }, 'AA:AA:AA:AA:AA:09');
  r.V3_nueva_se_atiende = una; r.V3_repetida_no = !R2.rqFrom.has('rqN');
  console.warn = ow; console.log = ol;
  const ok = r.V1_mensaje_sigue_visto && r.V2_ok && r.V3_nueva_se_atiende && r.V3_repetida_no;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RQVISTO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('RQVISTO {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 500) + '"}'); process.exit(1); });
