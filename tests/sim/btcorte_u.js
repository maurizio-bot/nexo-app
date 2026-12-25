// F-187, lectura en frío 25-12 (compañera de btcorte.js): al cortarse el último Bluetooth de un contacto,
//  U1 un texto de rescate que pasa a internet no deja vivo el reintento ya apuntado por el enlace caído (repetía por él y al agotarse borraba la entrada nueva)
//  U2 también se mueven los textos que salieron por OTRA dirección Bluetooth del mismo contacto, caída antes; lo de otro contacto, lo crudo y lo de un puente, no
// Sin reloj: los temporizadores se apuntan y se disparan a mano. Uso: node btcorte_u.js
'use strict';
const { importSrc } = require('./srcmod');
const NX = 'nx0d1a2b3c', OTRO = 'nx9z9z9z9z', MAC = 'aabbccddeeff', MAC2 = '112233445566', MAC3 = '778899aabbcc', NET = 'net:' + NX;
const r = { prueba: 'btcorte_u' }, fallos = [];
const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info != null ? ' ' + JSON.stringify(info) : '')); };
(async () => {
  const noop = () => {}, log0 = console.log;
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop;
  global.document = { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const real = setTimeout, asienta = () => new Promise((f) => setImmediate(f));
  console.log = console.warn = noop;
  const mk = () => {
    const a = Object.create(BleAckSystem.prototype), sale = [];
    Object.assign(a, { pendingAcks: new Map(), maxRetries: 5, _dispatchStatus: noop, sale });
    a.ble = { _macToNexoId: new Map([[MAC, NX], [MAC2, NX], [MAC3, OTRO]]), _rutaElegir: () => ({ id: NET }), _resolveDeviceIdForNexoId: () => NET,
      _sendMessageNative: (d, c, id) => { sale.push(id + '>' + d); return /^net/.test(d) ? new Promise(noop) : Promise.reject(Object.assign(new Error('sin enlace'), { code: 'NOT_CONNECTED' })); } };
    a.sendChunkedMessage = (d, c, m, id) => { sale.push(id + '>trozos ' + d); a.pendingAcks.set(id, { msgId: id, deviceId: d, nueva: true }); return new Promise(noop); };
    return a;
  };
  const pon = (a, id, d, mas) => { const e = Object.assign({ msgId: id, deviceId: d, content: 'x', retries: 0, resolve: noop, reject: noop }, mas); a.pendingAcks.set(id, e); return e; };
  let timers = []; global.setTimeout = (f) => { const t = { f }; timers.push(t); return t; }; const quita = global.clearTimeout; global.clearTimeout = (t) => { timers = timers.filter((x) => x !== t); };
  try {
    const a = mk(), e = pon(a, 'm1', MAC, { rescue: true });
    a._doSend(e); await asienta();
    ok('U1_habia_un_reintento_apuntado', timers.length === 1);
    a._btCaido(MAC, NX);
    for (let i = 0; i < 12; i++) { const l = timers; timers = []; l.forEach((t) => t.f()); await asienta(); }
    ok('U1_no_repite_por_el_enlace_caido', a.sale.filter((x) => x === 'm1>' + MAC).length === 1, a.sale);
    ok('U1_la_entrada_nueva_sigue', (a.pendingAcks.get('m1') || {}).nueva);
    timers = [];
    const b = mk(); pon(b, 'm1', MAC); pon(b, 'm2', MAC2); pon(b, 'm3', MAC3); pon(b, 'm4', MAC2, { raw: true }); pon(b, 'm5', MAC2, { dst: OTRO });
    b._btCaido(MAC2, NX);
    const va = ['m1', 'm2', 'm3', 'm4', 'm5'].map((k) => b.pendingAcks.get(k).deviceId);
    ok('U2_todas_las_direcciones_del_contacto', va[0] === NET && va[1] === NET, va);
    ok('U2_lo_demas_no_se_toca', va[2] === MAC3 && va[3] === MAC2 && va[4] === MAC2, va);
    b._btCaido(MAC2, NX);
    ok('U2_aviso_repetido_no_repite', b.sale.length === 2, b.sale);
  } finally { global.setTimeout = real; global.clearTimeout = quita; console.log = log0; }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('BTCORTEU ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { process.stdout.write('BTCORTEU ' + JSON.stringify({ prueba: 'btcorte_u', resultado: 'FALLO', error: String(e && e.stack || e) }) + '\n'); process.exit(1); });
