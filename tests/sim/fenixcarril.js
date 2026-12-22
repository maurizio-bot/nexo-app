// 3448 (diag 17:55, revisora 02:28): un respaldo Fénix por Bluetooth sin confirmar NO cambiaba de camino aunque elegir(h,'archivo') ya
// diera Wi-Fi local o internet listos. Raíz: Fénix era ciego al camino: _readyDevice sin tipo y solo valía un enlace BT; _betterPathNow
// excluía Fénix («sus propias reglas», 3346); y al fallar, 300 s de enfriamiento aunque hubiera otro carril.
//  F1 _readyDevice pregunta con tipo 'archivo' y un Wi-Fi local LISTO vale (antes: null con el BT sin listo)
//  F2 si ese carril no está listo, vuelve al Bluetooth listo de siempre (nunca se cierra un camino)
//  F3 Fénix por BT sin ACK con Wi-Fi listo: _betterPathNow lo SUELTA (pendiente, sin _restartStream: Fénix lo reelige con su inflight)
//  F4 sin otro carril, Fénix sigue en BT (lo de siempre: FENIX_SILENT_RETRIES / _bgShouldYieldBle)
//  F5 un puente (dst) sigue excluido
//  F6 el enfriamiento (segColdMs) es de la CLASE de carril que falló (bt, lan, net, wd, gw): BT con otra dirección sigue frío; BT→net sale
//  F7 histéresis: como mucho un cambio de carril por ventana segColdMs (no oscila BT→Wi-Fi→BT)
//  F8 el carril nuevo es solo para archivos (put/segmentos): sin tipo (kx, fd, fp, _ctl) solo vale el Bluetooth listo
//  G1-G5 (x2 validador) al recibir: solo se guarda lo abierto E2E, de un contacto aceptado que me puso en su lista de guardianes;
//        el emisor es el de la clave que lo abrió (meta.fr), no otro campo de la cabecera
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
  const rd = (ble) => Fenix.prototype._readyDevice.call({ ble }, NX, 'archivo');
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

  // F8: sin tipo, solo el Bluetooth listo (aunque el Wi-Fi esté listo)
  const rd0 = (ble) => Fenix.prototype._readyDevice.call({ ble }, NX);
  // F9 (S-15c, 3.ª lectura en frío): juntos por Bluetooth y además en la misma Wi-Fi (o con internet): el resolvedor da el Wi-Fi, pero el dueño
  // SÍ está en persona: sin esto la prueba salía por la red y los intentos del PIN no volvían a cero nunca
  { const mac = 'aabbccddeeff', b9 = { _resolveDeviceIdForNexoId: () => 'lan:' + NX, _bleReadyFor: () => mac, _getDeviceState: () => ({ state: 'ready_to_chat' }) };
    ok('F9_en_persona_aunque_haya_wifi', rd0(b9) === mac && rd0(Object.assign({}, b9, { _bleReadyFor: () => null })) === null, String(rd0(b9))); }
  ok('F8_sin_tipo_solo_bt', rd0(mkBle(true, false)) === null && rd0(mkBle(true, true)) === MAC, String(rd0(mkBle(true, false))));

  // F6 (conducta): enfriamiento por clase de carril
  const fx6 = Object.create(Fenix.prototype); fx6._segCold = { [NX]: Date.now() + 300000 }; fx6._segColdCarril = { [NX]: 'bt' };
  ok('F6_bt_otra_direccion_sigue_frio', fx6._segFrio(NX, 'AA:BB:CC:DD:EE:99') > Date.now());
  ok('F6_bt_a_net_sale', fx6._segFrio(NX, 'net:' + NX) === 0);
  fx6._segColdCarril = { [NX]: 'net' };
  ok('F6_mismo_relé_net_sigue_frio', fx6._segFrio(NX, 'net:' + NX) > Date.now());

  // F7: histéresis (un cambio por ventana)
  let best = MAC, lanL = true;
  const fx7 = Object.create(Fenix.prototype); fx7.cfg = { segColdMs: 300000 };
  fx7.ble = { _resolveDeviceIdForNexoId: (nx, pref, kind) => (kind === 'archivo' ? best : MAC), _caminoListo: (nx, c) => c === 'lan' && lanL,
    _getDeviceState: (d) => ({ state: d === MAC ? 'ready_to_chat' : 'connected' }) };
  const a1 = fx7._devArchivo(NX); best = 'lan:' + NX; const a2 = fx7._devArchivo(NX); best = MAC; const a3 = fx7._devArchivo(NX);
  best = 'lan:' + NX; const a4 = fx7._devArchivo(NX);
  ok('F7_un_cambio_por_ventana', a1 === MAC && a2 === 'lan:' + NX && a3 === 'lan:' + NX && a4 === 'lan:' + NX, JSON.stringify([a1, a2, a3, a4])); // a3: sigue por el Wi-Fi de antes (listo), no vuelve al BT
  lanL = false; best = MAC; const a5 = fx7._devArchivo(NX);
  ok('F7_carril_de_antes_caido_cambia', a5 === MAC, String(a5));
  fx7._carrilFx[NX].at = Date.now() - 400000; lanL = true; best = 'lan:' + NX;
  ok('F7_tras_ventana_cambia', fx7._devArchivo(NX) === 'lan:' + NX);

  // G1-G4: puertas al recibir (x2)
  const ME = 'nx0000000b', OW = 'nx0000000a', OTRO = 'nx0000000c';
  const cts = [{ nexoId: OW, publicKey: 'pk', proto: 2 }, { nexoId: OTRO, publicKey: 'pk2', pendingKey: 'x' }];
  const fxg = Object.create(Fenix.prototype); fxg.ble = { localNexoId: ME, getBLEContacts: () => cts };
  ok('G1_put_sin_e2e_descartado', fxg._guardaOk(OW, false, { k: 'put', o: OW }) === 'sin_e2e');
  ok('G2_no_contacto_descartado', fxg._guardaOk('nx0000000z', true, { k: 'seg', o: 'nx0000000z' }) === 'no_contacto'
    && fxg._guardaOk(OTRO, true, { k: 'put', o: OTRO }) === 'no_contacto');
  ok('G3_no_me_eligio_descartado', fxg._guardaOk(OW, true, { k: 'put', o: OW, gs: [OTRO] }) === 'no_me_eligio');
  ok('G4_contacto_que_me_eligio_guarda', fxg._guardaOk(OW, true, { k: 'put', o: OW, gs: [ME, OTRO] }) === '' && fxg._guardaOk(OW, true, { k: 'seg', o: OW }) === '');
  // G4b: onFile no llama a _onPut sin E2E ni de un no-contacto; sí del contacto bueno
  const puts = []; fxg.init = () => Promise.resolve(); fxg._onPut = (p, f) => { puts.push(f); };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
  const lw = console.warn; console.warn = () => {};
  fxg.onFile('f1', b64({ k: 'put', o: OW, gs: [ME] }), {}, OW, false);
  fxg.onFile('f2', b64({ k: 'put', o: 'nx0000000z' }), {}, 'nx0000000z', true);
  fxg.onFile('f3', b64({ k: 'put', o: OW, gs: [ME] }), {}, OW, true);
  await new Promise((res) => setTimeout(res, 20)); console.warn = lw;
  ok('G4b_onFile_puertas', puts.length === 1 && puts[0] === OW, JSON.stringify(puts));
  // G5: tras abrir E2E, el emisor que llega a Fénix es meta.fr (la clave que lo abrió), no senderNexoId
  const { ackResume } = await importSrc('ui/ble_ack_resume.js');
  const got = []; const rs = Object.assign(Object.create(ackResume), { ble: { fenix: { onFile: (id, d, m, f, au) => got.push([f, au]) }, _isKnownSender: () => true } });
  rs._dispatchFileComplete('fx_1', b64({ k: 'put' }), { type: 'fenix', fr: OW, senderNexoId: OTRO }, null, true);
  ok('G5_emisor_es_el_de_la_clave', got.length === 1 && got[0][0] === OW && got[0][1] === true, JSON.stringify(got));

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXCARRIL ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXCARRIL ' + JSON.stringify({ prueba: 'fenixcarril', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
