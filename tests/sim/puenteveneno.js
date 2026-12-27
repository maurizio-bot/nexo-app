// Seguridad (07-12, malla BLE y confirmaciones):
// 3. Envenenamiento de la caché del puente: la clave de «ya visto» era tipo + msgId (en claro). Un vecino adelantaba un paquete FALSO con
//    el msgId real → el real se tomaba por repetido, se le daba custodia ('rk') al emisor legítimo sin guardarlo y el mensaje se perdía.
//    Lo mismo con un flujo (texto largo o archivo): el ack final (= custodia) salía sin guardar el real. Ahora la clave lleva destino +
//    huella del contenido; un falso no bloquea ni sustituye al real, y tras fallar una variante la otra pasa delante.
// 4. Un 'ack' que pasa por el puente (sin firma que el puente pueda comprobar) liberaba el salto pendiente aunque viniera de cualquiera.
//    Ahora solo si llega por el enlace al que se entregó ese salto (en ble_relay y en processIncomingAck para los saltos 'raw').
// 5. Hermano: un 'rp' («llego a X por mí») se creía su 'from' en claro sin mirar el enlace; ahora como 'rt', solo del enlace de ese vecino.
// 6. (prueba destructiva 3248) Una dirección que no probó ser de un contacto (firma de pareja) no cuenta como ese vecino para la malla.
// Uso: node puenteveneno.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const r = { prueba: 'puenteveneno' };
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  const files = new Map();
  global.Capacitor = { Plugins: { NexoBLE: {
    saveToFile: async (o) => { files.set(o.filename, o.content); return {}; },
    loadFromFile: async (o) => (files.has(o.filename) ? { exists: true, content: files.get(o.filename) } : { exists: false }),
    deleteFile: async (o) => { files.delete(o.filename); return {}; },
  } } };
  const { BleRelay } = await importSrc('ui/ble_relay.js');
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');

  const ORIG = 'AA:AA:AA:AA:AA:01', EVIL = 'EE:EE:EE:EE:EE:09', NEXT = 'CC:CC:CC:CC:CC:03', DST = 'nxdestino1';
  const sent = [], hopResolved = [];
  const ackS = { pendingAcks: new Map(), handleCustody: noop, resolveHopQuiet: (id) => hopResolved.push(id) };
  const ble = { localNexoId: 'nxpuente01', _macToNexoId: new Map([['aaaaaaaaaa01', 'nxorigen01'], ['cccccccccc03', 'nxsiguien3'], ['eeeeeeeeee09', 'nxmalo0009']]),
    _sendMessageNative: (dev, pkt) => { sent.push({ dev, pkt: JSON.parse(pkt) }); return Promise.resolve(); }, ackSystem: ackS, getBLEContacts: () => [] };
  const rel = new BleRelay(ble);
  rel.discover = noop; rel._connectNearby = noop; rel._seenRecently = () => false;
  rel.nextHop = () => null; // sin camino: todo queda en la cola
  const custodyTo = (dev, id) => sent.filter((s) => s.pkt.type === 'rk' && s.pkt.msgId === id && s.dev === dev).length;
  const inQueue = (id, txt) => rel.queue.filter((q) => q.id === id && String(q.data || q._data || '').indexOf(txt) >= 0).length;

  // (3a) paquete: el falso llega ANTES que el real
  const real = { v: 1, type: 'chat', msgId: 'mreal0001', to: DST, from: 'nxorigen01', hp: 0, c: 'CIFRADO-REAL' };
  const falso = Object.assign({}, real, { c: 'CIFRADO-FALSO' });
  rel.intercept(Object.assign({}, falso), '', EVIL); await sleep(20);
  rel.intercept(Object.assign({}, real), '', ORIG); await sleep(20);
  r.real_guardado_tras_falso = inQueue('mreal0001', 'CIFRADO-REAL') === 1;
  r.custodia_al_real_con_real_guardado = custodyTo(ORIG, 'mreal0001') === 1 && r.real_guardado_tras_falso;
  // el falso otra vez (después del real) no lo sustituye; el real repetido no se duplica y recibe custodia otra vez
  rel.intercept(Object.assign({}, falso), '', EVIL); await sleep(20);
  rel.intercept(Object.assign({}, real, { hp: 0 }), '', ORIG); await sleep(20);
  r.falso_no_sustituye = inQueue('mreal0001', 'CIFRADO-REAL') === 1;
  r.repetido_identico_custodia = custodyTo(ORIG, 'mreal0001') === 2;
  // en la cola: el real una vez y el falso una vez (ni duplicados ni sustituciones)
  r.sin_duplicados = inQueue('mreal0001', 'CIFRADO') === 2;

  // (3b) tras fallar la variante falsa, la real va primero (antes la falsa acaparaba el turno)
  const tried = [];
  rel.nextHop = () => ({ deviceId: NEXT, direct: false, via: 'nxsiguien3', hops: 2 });
  ackS.sendRawWithRetry = (dev, data) => { tried.push(JSON.parse(data).c); return Promise.reject(new Error('ACK timeout')); };
  const fItem = rel.queue.find((q) => q.id === 'mreal0001' && /FALSO/.test(q.data));
  rel.queue.splice(rel.queue.indexOf(fItem), 1); rel.queue.unshift(fItem); // la falsa delante
  rel._sending.clear(); rel._trySend(fItem); await sleep(20);
  if (rel._hopFail) { rel._hopFail.forEach((v) => { if (v.timer) clearTimeout(v.timer); }); rel._hopFail.clear(); }
  // (desde el 27-12 la real, que aún no había salido, sale ya, sin esperar a la vuelta siguiente: la primera vez no espera por lo que falló)
  rel._flushQueue(); await sleep(20);
  r.real_no_se_queda_detras = tried[0] === 'CIFRADO-FALSO' && tried[1] === 'CIFRADO-REAL';
  if (rel._hopFail) { rel._hopFail.forEach((v) => { if (v.timer) clearTimeout(v.timer); }); rel._hopFail.clear(); }
  rel.nextHop = () => null; delete ackS.sendRawWithRetry;

  // (3c) flujo (archivo): el falso completo antes que el real
  let finF = null, finR = null;
  rel.onStreamComplete('file', 'sreal0001', 'DATOS-FALSOS', { dst: DST, fr: 'nxorigen01', name: 'a.jpg' }, EVIL, (ok) => { finF = ok; });
  await sleep(20);
  rel.onStreamComplete('file', 'sreal0001', 'DATOS-REALES', { dst: DST, fr: 'nxorigen01', name: 'a.jpg' }, ORIG, (ok) => { finR = ok; });
  await sleep(30);
  const fr = rel.queue.filter((q) => q.id === 'sreal0001');
  r.flujo_real_guardado = finR === true && fr.length === 2 && [...files.values()].some((c) => c === 'DATOS-REALES') && new Set(fr.map((q) => q.ref)).size === 2;

  // (3d) capa de trozos del puente: un flujo de paso ya completo que llega por OTRO enlace se recibe entero (no ack final directo)
  const AS = Object.create(BleAckSystem.prototype);
  AS.outgoingStreams = new Map(); AS.pendingAcks = new Map(); AS.incomingBuffers = new Map(); AS.completedMessages = new Map();
  AS.ble = { _macToNexoId: ble._macToNexoId, getBLEContacts: () => [] };
  const finals = [];
  AS._sendFinalAck = (dev, id) => finals.push(dev);
  AS.completedMessages.set('sreal0002', { total: 1, expireAt: Date.now() + 60000, pending: false, relayDev: EVIL });
  AS.processIncomingFragment({ deviceId: EVIL, content: JSON.stringify({ t: 'f', m: 'sreal0002', i: 0, n: 1, d: 'x' }), ts: Date.now() });
  const finalsSame = finals.length;
  let reRecv = false;
  AS.ble.relay = { onStreamComplete: (k, id, data, meta, dev, done) => { reRecv = dev === ORIG; done(true); return true; } };
  AS._assembleAndDispatch = function (buf, dev) { reRecv = reRecv || dev === ORIG; };
  AS.processIncomingFragment({ deviceId: ORIG, content: JSON.stringify({ t: 'f', m: 'sreal0002', i: 0, n: 1, d: 'x', dt: DST }), ts: Date.now() });
  await sleep(10);
  r.trozos_mismo_enlace_repetido = finalsSame === 1;
  r.trozos_otro_enlace_se_recibe = finals.length === 1 && (reRecv || AS.incomingBuffers.has('sreal0002'));

  // (4a) ack que pasa por el puente: solo libera el salto si llega por el enlace al que se le dio
  ackS.pendingAcks.set('mhop0001', { msgId: 'mhop0001', deviceId: NEXT, quiet: true, raw: true });
  rel.intercept({ v: 1, type: 'ack', msgId: 'mhop0001', to: 'nxorigen01', from: DST }, '', EVIL);
  r.ack_ajeno_no_libera = hopResolved.indexOf('mhop0001') < 0;
  rel.intercept({ v: 1, type: 'ack', msgId: 'mhop0001', to: 'nxorigen01', from: DST }, '', NEXT);
  r.ack_del_salto_libera = hopResolved.indexOf('mhop0001') >= 0;

  // (4b) lo mismo por processIncomingAck (ack sin 'to' / de quien no es contacto) para un salto 'raw'
  const AK = Object.create(BleAckSystem.prototype);
  AK.pendingAcks = new Map(); AK.receivedAcks = new Set(); AK.maxReceivedAcks = 100; AK.outgoingStreams = new Map();
  AK.ble = { _macToNexoId: ble._macToNexoId, getBLEContacts: () => [] };
  AK._dispatchStatus = noop;
  let resolved = false;
  AK.pendingAcks.set('mhop0002', { msgId: 'mhop0002', deviceId: NEXT, raw: true, quiet: true, resolve: () => { resolved = true; }, reject: noop, timer: null, retries: 0 });
  AK.processIncomingAck(JSON.stringify({ v: 1, type: 'ack', msgId: 'mhop0002', from: 'nxmalo0009' }), EVIL);
  await sleep(10);
  r.ack_raw_ajeno_no_libera = !resolved && AK.pendingAcks.has('mhop0002');
  AK.processIncomingAck(JSON.stringify({ v: 1, type: 'ack', msgId: 'mhop0002', from: DST }), NEXT);
  await sleep(10);
  r.ack_raw_del_salto_libera = resolved;

  // (5) hermano: un 'rp' («llego a X por mí») con un 'from' que no es el del enlace por el que llega ya no pone ruta
  ble._deviceStates = new Map([[NEXT, { state: 'ready_to_chat' }], [EVIL, { state: 'ready_to_chat' }]]);
  rel._sendRp = noop; rel._onReachChanged = noop;
  rel._handleRp({ v: 1, type: 'rp', id: 'q1', dst: 'nxlejano01', from: 'nxsiguien3', hops: 0 }, EVIL);
  r.rp_ajeno_sin_ruta = !rel.routes.has('nxlejano01');
  rel.discoveries.set('q2', { dst: 'nxlejano01', ts: Date.now(), sent: new Set(['nxsiguien3']), ttl: 4, path: [] }); // S13 (P-4): el rp legítimo responde a una búsqueda propia pendiente
  rel._handleRp({ v: 1, type: 'rp', id: 'q2', dst: 'nxlejano01', from: 'nxsiguien3', hops: 0 }, NEXT);
  r.rp_propio_pone_ruta = !!(rel.routes.get('nxlejano01') && rel.routes.get('nxlejano01').via === 'nxsiguien3');
  // (6) prueba destructiva 3248 (F2-V2/V3/V4): una dirección que NO probó ser de ese contacto (firma de pareja del nativo) no es su vecino:
  // su 'rp' no pone ruta aunque el mapa la apunte como él (kx repetido o anuncio copiado)
  ble._macToNexoId.set('eeeeeeeeee09', 'nxsiguien3');
  ble._linkIdFail = new Map([['eeeeeeeeee09', 'nxsiguien3']]);
  ble._deviceStates = new Map([[EVIL, { state: 'ready_to_chat' }]]);
  rel._handleRp({ v: 1, type: 'rp', id: 'q3', dst: 'nxlejano02', from: 'nxsiguien3', hops: 0 }, EVIL);
  r.rp_sin_probar_sin_ruta = !rel.routes.has('nxlejano02');
  if (rel._adTimer) clearTimeout(rel._adTimer);

  const ok = Object.keys(r).filter((k) => typeof r[k] === 'boolean').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PUENTEVENENO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PUENTEVENENO ' + JSON.stringify({ prueba: 'puenteveneno', error: String(e && e.stack || e).slice(0, 600), resultado: 'FALLO' })); process.exit(1); });
