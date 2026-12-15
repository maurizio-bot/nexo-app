// 3448 (diag 17:55, revisora 02:28): un respaldo Fénix por Bluetooth sin confirmar NO cambiaba de camino aunque elegir(h,'archivo') ya
// diera Wi-Fi local o internet listos. Raíz: Fénix era ciego al camino: _readyDevice sin tipo y solo valía un enlace BT; _betterPathNow
// excluía Fénix («sus propias reglas», 3346); y al fallar, 300 s de enfriamiento aunque hubiera otro carril.
//  F1 _readyDevice pregunta con tipo 'archivo' y un Wi-Fi local LISTO vale (antes: null con el BT sin listo)
//  F2 si ese carril no está listo, vuelve al Bluetooth listo de siempre (nunca se cierra un camino)
//  F3 Fénix por BT sin ACK con Wi-Fi listo: _betterPathNow lo SUELTA (pendiente, sin _restartStream: Fénix lo reelige con su inflight)
//  F4 sin otro carril, Fénix sigue en BT (lo de siempre: FENIX_SILENT_RETRIES / _bgShouldYieldBle)
//  F5 un puente (dst) sigue excluido
//  F6 el enfriamiento (segColdMs) es del camino que falló: por otro camino no salta al custodio
// Uso: node fenixcarril.js [dir_build]
'use strict';
const { importSrc, buildDir } = require('./srcmod');

(async () => {
  const r = { prueba: 'fenixcarril' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  global.window = global.window || { addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const NX = 'nx1k1431cb', MAC = 'AA:BB:CC:DD:EE:01';
  const { Fenix } = await importSrc('fenix/fenix.js');
  const mkBle = (lanListo, btListo) => ({
    _resolveDeviceIdForNexoId: (nx, pref, kind) => (kind === 'archivo' ? 'lan:' + nx : MAC),
    _caminoListo: (nx, c) => c === 'lan' && lanListo,
    _getDeviceState: (d) => ({ state: btListo && d === MAC ? 'ready_to_chat' : 'connected' }),
  });
  const rd = (ble) => Fenix.prototype._readyDevice.call({ ble }, NX);
  ok('F1_wifi_listo_vale', rd(mkBle(true, false)) === 'lan:' + NX, rd(mkBle(true, false)));
  ok('F2_wifi_no_listo_vuelve_a_bt', rd(mkBle(false, true)) === MAC, rd(mkBle(false, true)));
  ok('F2_nada_listo_null', rd(mkBle(false, false)) === null, rd(mkBle(false, false)));

  const { streamPath } = await importSrc('ui/chat_stream_path.js');
  const mkStream = (best, meta) => {
    const s = Object.assign(Object.create(streamPath), {
      deviceId: MAC, type: 'file', content: 'x'.repeat(1000), meta, msgId: 'fxs_1', windowRetryCount: 3, _dn: NX,
      _peerNexoId: () => NX, gaveUp: 0, restarts: 0,
      ble: { _resolveDeviceIdForNexoId: () => best, net: null },
    });
    s._giveUpPending = () => { s.gaveUp++; };
    s.ackSystem = { _restartStream: () => { s.restarts++; } };
    return s;
  };
  const log0 = console.log; console.log = () => {};
  const s3 = mkStream('lan:' + NX, { type: 'fenix', fx: 'seg' });
  const v3 = s3._betterPathNow();
  const s4 = mkStream(MAC, { type: 'fenix', fx: 'seg' });
  const v4 = s4._betterPathNow();
  const s5 = mkStream('lan:' + NX, { type: 'fenix', dst: 'nx9k1431cb' });
  const v5 = s5._betterPathNow();
  console.log = log0;
  ok('F3_fenix_sin_ack_con_wifi_suelta', v3 === true && s3.gaveUp === 1 && s3.restarts === 0, JSON.stringify({ v3, g: s3.gaveUp, rs: s3.restarts }));
  ok('F4_sin_otro_carril_sigue', v4 === false && s4.gaveUp === 0, JSON.stringify({ v4, g: s4.gaveUp }));
  ok('F5_puente_excluido', v5 === false && s5.gaveUp === 0);

  // F6 (fuente): el enfriamiento se anota con el camino y se ignora si ahora es otro
  const fs = require('fs'), path = require('path');
  const src = fs.readFileSync(path.join(buildDir, 'src', 'fenix', 'fenix.js'), 'utf8');
  ok('F6_frio_por_camino', /_segColdDev \|\| \(self\._segColdDev = \{\}\)\)\[nx\] = dev/.test(src) && /coldDev && coldDev !== dev \? 0 : self\._segCold\[nx\]/.test(src));

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXCARRIL ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXCARRIL ' + JSON.stringify({ prueba: 'fenixcarril', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
