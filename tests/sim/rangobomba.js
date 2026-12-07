// Seguridad (07-12, malla BLE y confirmaciones):
// 1. «Bomba de rangos»: un vecino cualquiera manda {t:'n', m:<id>, r:'0-2000000000'}; _decompressRanges expandía el rango sin tope y
//    ANTES de buscar el envío → la app se congelaba y agotaba la memoria. Ahora se busca primero el envío y su enlace, y se expande
//    solo hasta sus trozos (con tope absoluto MAX_CHUNKS). Lo mismo para 'ba'.
// 2. 'ba' / 'n' / 'a' no ligados al enlace: el msgId va en claro; un 'ba' con f:1 de cualquier vecino daba el envío por completo. Ahora
//    solo vale por el enlace del envío o por OTRO enlace del MISMO teléfono (reanudación / cambio Bluetooth→Wi-Fi, 3080).
// Uso: node rangobomba.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'rangobomba' };
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const sh = await importSrc('ui/ble_ack_shared.js');

  const MAC = 'AA:AA:AA:AA:AA:01', PEER = 'nxbbbbbbbb', EVIL = 'EE:EE:EE:EE:EE:09';
  const AS = Object.create(BleAckSystem.prototype);
  AS.outgoingStreams = new Map(); AS.pendingAcks = new Map();
  AS.ble = { _macToNexoId: new Map([['aaaaaaaaaa01', PEER], ['eeeeeeeeee09', 'nxcccccccc']]), getBLEContacts: () => [] };
  AS.markBin = noop; AS._dispatchFileProgress = noop;
  const mkStream = (id) => {
    const st = { msgId: id, deviceId: MAC, total: 10, ackedMask: [], windowStart: 0, windowSize: 4, type: 'chat', meta: {}, nacks: [], fin: 0,
      handleNack(ix) { this.nacks.push(ix.length); }, handleFinalAck() { this.fin++; } };
    AS.outgoingStreams.set(id, st);
    return st;
  };
  const inject = (dev, obj) => AS.processIncomingFragment({ deviceId: dev, content: JSON.stringify(obj), ts: Date.now() });

  // (1) Bomba sin envío (msgId inventado): no debe expandir nada. 3·10⁷ para que la «roja antes» se vea sin tumbar la máquina.
  let t0 = Date.now();
  inject(EVIL, { t: 'n', m: 'noexiste1', r: '0-30000000' });
  inject(EVIL, { t: 'ba', m: 'noexiste1', r: '0-30000000', n: 30000001 });
  r.bomba_sin_envio_ms = Date.now() - t0;
  // (1b) Bomba contra un envío real, por su enlace: solo cuentan sus 10 trozos
  const s1 = mkStream('real1');
  t0 = Date.now();
  inject(MAC, { t: 'n', m: 'real1', r: '0-30000000' });
  inject(MAC, { t: 'n', m: 'real1', r: '0-9,0-9,0-9,3-30000000' });
  r.bomba_con_envio_ms = Date.now() - t0;
  r.nack_acotado = s1.nacks.length === 2 && s1.nacks.every((n) => n === 10);
  // (1c) la función misma, acotada y sin repetidos
  const dr = sh._decompressRanges;
  r.rangos_acotados = dr('0-2000000000', 10).length === 10 && dr('5,0-3,2-6,9-12', 10).join() === '0,1,2,3,4,5,6,9'
    && dr('-5-3', 10).length === 0 && dr('0-9', 0).length === 10;
  r.rangos_tope_absoluto = dr('0-2000000000').length <= 300000;
  r.bomba_rapida = r.bomba_sin_envio_ms < 150 && r.bomba_con_envio_ms < 150;

  // (2) 'ba' final, 'n' y 'a' por OTRO enlace (otro teléfono que vio el msgId): ignorados
  const s2 = mkStream('real2');
  inject(EVIL, { t: 'ba', m: 'real2', r: '0-9', n: 10, f: 1 });
  inject(EVIL, { t: 'a', m: 'real2', f: 1 });
  inject(EVIL, { t: 'n', m: 'real2', k: [0, 1, 2] });
  inject(EVIL, { t: 'ba', m: 'real2', r: '0-9', n: 10 });
  r.ba_ajeno_ignorado = s2.fin === 0 && s2.nacks.length === 0 && !s2.ackedMask.some(Boolean);
  // sin enlace conocido (deviceId vacío) tampoco
  AS.processIncomingFragment({ content: JSON.stringify({ t: 'ba', m: 'real2', r: '0-9', n: 10, f: 1 }) });
  r.ba_sin_enlace_ignorado = s2.fin === 0;
  // por su enlace: vale
  inject(MAC, { t: 'ba', m: 'real2', r: '0-9', n: 10, f: 1 });
  r.ba_propio_vale = s2.fin === 1;
  // otro enlace del MISMO teléfono (Wi-Fi local del mismo NEXO: cambio de camino legítimo) también vale
  const s3 = mkStream('real3');
  inject('lan:' + PEER, { t: 'ba', m: 'real3', r: '0-9', n: 10, f: 1 });
  const s4 = mkStream('real4');
  inject('net:' + PEER, { t: 'n', m: 'real4', r: '2-3' });
  r.mismo_telefono_otro_enlace_vale = s3.fin === 1 && s4.nacks.join() === '2';

  const ok = Object.keys(r).filter((k) => typeof r[k] === 'boolean').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RANGOBOMBA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('RANGOBOMBA ' + JSON.stringify({ prueba: 'rangobomba', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
