// Archivos grandes por relés — casos hermanos del arreglo (diseño APROBADO 13-12 10:43; la roja es grandesreles.js, sin tocar):
//  U1 umbral sin datos de los relés ni ritmo medido = techo (~12 MB); U2 con solo un relé de tope 6/min (lo pesado usa 3) = piso (~5 MB:
//     lo mediano no cambia); U3 ritmo medido de internet (10 KB/s × 10 min ≈ 8 M letras; NEXO_recentSpeed da KB/s) baja el umbral entre piso y techo; U4 NIP-11: un relé que
//     no deja escribir o no admite un trozo (max_message_length < 64 KB) no cuenta, uno sin anuncio sí; U5 todos en pausa para lo pesado = piso
//  H1 `_netArchivo` (el mando único que usan la cola del Bluetooth ocupado, la subida a internet de un envío por Bluetooth y el cambio de
//     camino de un flujo) dice NO a lo grande sin Tor directo y SÍ con Tor directo; lo mediano sigue igual
//  H2 `_upgradeQueued`: un archivo grande en la cola del Bluetooth NO pasa a internet sin Tor; con el Wi-Fi local sí, en el acto
//  F1 la fila sabe por qué espera (NEXO_esperaPor: 'grande_sin_tor'); con Tor apagado en Ajustes, 'grande_sin_tor_apagado'; al salir por
//     el Wi-Fi local se borra
//  U6 (CAMBIOS del coordinador 13-12 13:45) el piso cubre el buzón de archivos: un 4,9 MiB a un contacto AUSENTE con los relés en pausa
//     sigue yendo al buzón (lo mediano nunca cambia); el piso sale de MAILBOX_MAX_BYTES (blob_mailbox.js), no de un número aparte
//  G7 (CAMBIOS del coordinador 13-12 13:45) lo guardado de un envío cortado (`_resumeOut`, sellado para SU destinatario) solo sigue con
//     ESE destinatario: corte a A y el mismo id sale a B (sincronía de grupo, otro llamador) → B recibe lo suyo, de cero; a A sí sigue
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
  // U6: el buzón de archivos admite hasta MAILBOX_MAX_BYTES (5 MiB = 6 990 508 letras): con los relés en pausa (umbral = piso) un 4,9 MiB
  // a un contacto ausente (sin filesOk, con buzón) debe ir al buzón, no quedar «espera Tor directo» (con él ausente nunca llega)
  const B = await importSrc('net/blob_mailbox.js');
  const letrasBuzon = Math.ceil(B.MAILBOX_MAX_BYTES / 3) * 4, len49 = Math.ceil(4.9 * 1048576 / 3) * 4;
  const ausente = mkNet(false, { canReach: () => false, filesOk: () => false, mailboxFilesOk: (nx, l) => !(l > letrasBuzon),
    relays: new Map([['wss://a', { open: true, url: 'wss://a' }]]), relayCooling: () => true });
  ok('U6_piso_cubre_buzon', P >= letrasBuzon, P + ' < ' + letrasBuzon);
  ok('U6_4_9MiB_ausente_relés_en_pausa_va_al_buzon', S._netArchivo(ausente, NX, { len: len49, tope: 56000000 }) === true, 'umbral ' + S._umbralGrandeNet(ausente) + ', len ' + len49);
  ok('U6_tope_del_buzon_justo_va', S._netArchivo(ausente, NX, { len: letrasBuzon, tope: 56000000 }) === true);
  ok('U6_mas_que_el_buzon_espera', S._netArchivo(ausente, NX, { len: letrasBuzon + 4, tope: 56000000 }) === false);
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
  // G7: _startFileStream con un intento cortado guardado (sellado para A) y el mismo fileId saliendo a otro destinatario
  async function corteYReenvio(destReenvio) {
    // corte real: un envío a A que falla con 700 letras confirmadas → _resumeOut; luego el mismo id sale a destReenvio
    const NXA = 'nx0aaaaaaa', NXB = 'nx0bbbbbbb', cont = { A: 'SELLADO_PARA_A'.repeat(100), B: 'SELLADO_PARA_B'.repeat(100) };
    const self = Object.assign({}, ackFiles, { ble: {}, outgoingStreams: new Map(), _resolveNexoId: (d) => String(d).replace(/^(net|lan):/, ''),
      _peerResumes: () => true, _pumpFileQueue() {} });
    const { ChatStream } = await importSrc('ui/chat_stream.js');
    const st0 = ChatStream.prototype.start, ac0 = ChatStream.prototype.ackedChars;
    let n = 0, visto = null;
    ChatStream.prototype.start = function () { n++; if (n === 1) return Promise.reject(new Error('corte')); visto = { c: String(this.content).slice(0, 14), roff: this._roff || 0 }; return new Promise(() => {}); };
    ChatStream.prototype.ackedChars = function () { return 700; };
    try {
      await new Promise((res) => self._startFileStream('net:' + NXA, 'g7', cont.A, { type: 'file' }, res, res));
      self._startFileStream('net:' + (destReenvio === 'A' ? NXA : NXB), 'g7', cont[destReenvio], { type: 'file' }, () => {}, () => {});
    } finally { ChatStream.prototype.start = st0; ChatStream.prototype.ackedChars = ac0; }
    return visto;
  }
  const aB = await corteYReenvio('B');
  ok('G7_otro_destino_recibe_lo_suyo_de_cero', !!aB && aB.c === 'SELLADO_PARA_B' && aB.roff === 0, JSON.stringify(aB));
  const aA = await corteYReenvio('A');
  ok('G7_mismo_destino_sigue_desde_el_trozo', !!aA && aA.c === 'SELLADO_PARA_A' && aA.roff === 700, JSON.stringify(aA));
  // F1
  async function envia(fileId, torOff, lanUp, n) {
    const net = mkNet(false, { state: torOff ? { tor: false } : {}, preferTorFor() {} });
    const self = Object.assign({}, ackFiles, { ble: { net, lan: { canReach: () => !!lanUp } }, _resolveNexoId: () => NX, _sendFileJS: () => Promise.resolve() });
    try { await self._sendFileBest('net:' + NX, fileId, 'A'.repeat(n || 34000000), { type: 'file', to: NX }); } catch (e) {}
    const m = window.NEXO_esperaPor && window.NEXO_esperaPor.get(fileId);
    return m ? m.motivo : null;
  }
  ok('F1_motivo_grande', (await envia('f_a', false)) === 'grande_sin_tor');
  // F14 (lote 2): con Tor apagado, lo que cabe en internet normal (≤ NET_MAX_B64_BYTES, 56 MB) ya NO espera: sale por internet; lo de más espera
  ok('F1_motivo_tor_apagado', (await envia('f_b', true, false, 57000000)) === 'grande_sin_tor_apagado');
  ok('F14_tor_apagado_cabe_sale_por_internet', (await envia('f_b2', true)) === null);
  await envia('f_c', false);
  ok('F1_wifi_borra_motivo', (await envia('f_c', false, true)) === null);
  console.log = log0; console.warn = warn0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('GRANDESRELES2 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GRANDESRELES2 ' + JSON.stringify({ prueba: 'grandesreles2', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
