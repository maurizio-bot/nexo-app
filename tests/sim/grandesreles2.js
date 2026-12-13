// Archivos grandes por relés — casos hermanos del arreglo (diseño APROBADO 13-12 10:43; la roja es grandesreles.js, sin tocar):
//  U1 umbral sin datos de los relés ni ritmo medido = techo (~12 MB); U2 con solo un relé de tope 6/min (lo pesado usa 3) = piso (~5 MB:
//     lo mediano no cambia); U3 ritmo medido de internet (10 KB/s × 10 min ≈ 8 M letras; NEXO_recentSpeed da KB/s) baja el umbral entre piso y techo; U4 NIP-11: un relé que
//     no deja escribir o no admite un trozo (max_message_length < 64 KB) no cuenta, uno sin anuncio sí; U5 todos en pausa para lo pesado = piso
//  H1 `_netArchivo` (el mando único que usan la cola del Bluetooth ocupado, la subida a internet de un envío por Bluetooth y el cambio de
//     camino de un flujo) dice NO a lo grande sin Tor directo y SÍ con Tor directo; lo mediano sigue igual
//  H2 `_upgradeQueued`: un archivo grande en la cola del Bluetooth NO pasa a internet sin Tor; con el Wi-Fi local sí, en el acto
//  F1 la fila sabe por qué espera (NEXO_esperaPor: 'grande_sin_tor'); con Tor apagado en Ajustes, 'grande_sin_tor_apagado'; al salir por
//     el Wi-Fi local se borra
//  N1 `limitesNip11` lee el documento NIP-11 (limitation) y tolera basura
// Uso: node grandesreles2.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'grandesreles2' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const NX = 'nx0v74707a';
  global.window = { crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const log0 = console.log, warn0 = console.warn; if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  const G = await importSrc('core/ruta/grandes_reles.js');
  const S = await importSrc('ui/ble_ack_shared.js');
  const { ackFiles } = await importSrc('ui/ble_ack_files.js');
  const T = G.GRANDE.TECHO, P = G.GRANDE.PISO;
  // U
  ok('U1_sin_datos_techo', G.umbralGrande({}) === T, G.umbralGrande({}));
  ok('U2_damus_6_min_piso', G.umbralGrande({ reles: [{ cap: 6, lim: null }] }) === P, G.umbralGrande({ reles: [{ cap: 6 }] }));
  const u3 = G.umbralGrande({ kBs: 10 });
  ok('U3_ritmo_medido_entre_piso_y_techo', u3 > P && u3 < T, u3);
  ok('U3_internet_rapido_techo', G.umbralGrande({ kBs: 1000 }) === T);
  ok('U4_nip11_no_escribe_no_cuenta', G.umbralGrande({ reles: [{ cap: 6 }, { cap: 0, lim: { noEscribe: true } }] }) === P);
  ok('U4_nip11_trozo_no_cabe_no_cuenta', G.umbralGrande({ reles: [{ cap: 6 }, { cap: 0, lim: { maxMsg: 32768 } }] }) === P);
  ok('U4_sin_anuncio_cuenta', G.umbralGrande({ reles: [{ cap: 6 }, { cap: 0, lim: null }] }) === T);
  ok('U4_anuncio_grande_cuenta', G.umbralGrande({ reles: [{ cap: 0, lim: { maxMsg: 131072 } }] }) === T);
  // N1
  const n = G.limitesNip11({ name: 'x', limitation: { max_message_length: 65536, restricted_writes: true } });
  ok('N1_lee_limitation', !!n && n.maxMsg === 65536 && n.noEscribe === true, JSON.stringify(n));
  ok('N1_tolera_basura', G.limitesNip11(null) === null && G.limitesNip11('x') === null && G.limitesNip11({ limitation: { max_message_length: 'mucho' } }).maxMsg === 0);
  // H1
  const mkNet = (torOk, extra) => Object.assign({ canReach: () => true, filesOk: () => true, mailboxFilesOk: () => false, peers: new Map([[NX, { torUp: torOk, torOk }]]) }, extra || {});
  ok('H1_grande_sin_tor_no', S._netArchivo(mkNet(false), NX, { len: 34000000, tope: 56000000 }) === false);
  ok('H1_grande_con_tor_si', S._netArchivo(mkNet(true), NX, { len: 34000000, tope: 56000000 }) === true);
  ok('H1_via_tor_manda', S._netArchivo(mkNet(false, { via: () => 'tor' }), NX, { len: 34000000, tope: 56000000 }) === true);
  ok('H1_mediano_igual', S._netArchivo(mkNet(false), NX, { len: 4000000, tope: 56000000 }) === true);
  ok('H1_sin_len_igual', S._netArchivo(mkNet(false), NX, { soloEnLinea: true }) === true);
  // U5: relés abiertos pero todos en pausa para lo pesado → piso (un 6 MB espera; 3 MB sigue)
  const cool = mkNet(false, { relays: new Map([['wss://a', { open: true, url: 'wss://a' }], ['wss://b', { open: true, url: 'wss://b' }]]), relayCooling: () => true });
  ok('U5_todos_en_pausa_piso', S._umbralGrandeNet(cool) === P, S._umbralGrandeNet(cool));
  ok('U5_mediano_sigue', S._netArchivo(cool, NX, { len: 4000000, tope: 56000000 }) === true);
  ok('U5_8MB_espera', S._netArchivo(cool, NX, { len: 11000000, tope: 56000000 }) === false);
  // H2
  function cola(lanOk, torOk) {
    const moved = [];
    const self = Object.assign({}, ackFiles, { ble: { net: mkNet(torOk) }, _resolveNexoId: () => NX,
      _startQueued: (dev, id) => moved.push(dev), _fileStartQueue: new Map([['f1', { deviceId: 'AA:BB:CC:DD:EE:FF', data: 'A'.repeat(34000000), meta: { type: 'file' }, waiters: [] }]]) });
    self._upgradeQueued(NX, lanOk, 'prueba');
    return moved;
  }
  ok('H2_cola_grande_sin_tor_no_va_a_internet', cola(false, false).length === 0);
  ok('H2_cola_grande_con_tor_si', cola(false, true).length === 1);
  ok('H2_cola_grande_wifi_local_si', JSON.stringify(cola(true, false)) === JSON.stringify(['lan:' + NX]));
  // F1
  async function envia(fileId, torOff, lanUp) {
    const net = mkNet(false, { state: torOff ? { tor: false } : {}, preferTorFor() {} });
    const self = Object.assign({}, ackFiles, { ble: { net, lan: { canReach: () => !!lanUp } }, _resolveNexoId: () => NX, _sendFileJS: () => Promise.resolve() });
    try { await self._sendFileBest('net:' + NX, fileId, 'A'.repeat(34000000), { type: 'file', to: NX }); } catch (e) {}
    const m = window.NEXO_esperaPor && window.NEXO_esperaPor.get(fileId);
    return m ? m.motivo : null;
  }
  ok('F1_motivo_grande', (await envia('f_a', false)) === 'grande_sin_tor');
  ok('F1_motivo_tor_apagado', (await envia('f_b', true)) === 'grande_sin_tor_apagado');
  await envia('f_c', false);
  ok('F1_wifi_borra_motivo', (await envia('f_c', false, true)) === null);
  console.log = log0; console.warn = warn0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('GRANDESRELES2 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GRANDESRELES2 ' + JSON.stringify({ prueba: 'grandesreles2', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
