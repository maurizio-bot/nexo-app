// Puente que insiste de más (S24, 26-12, build 3939): 4 mensajes de otros, guardados en este teléfono, salieron 30 veces cada uno en el día («ACK
// timeout» ×120) y uno más 27 («Contacto no disponible»). La espera era del CAMINO, no del mensaje: tope de 10 min y vuelta a 15 s cada vez que ese
// camino entregaba otra cosa. Ahora cada mensaje lleva la suya, que crece hasta 2 h, y sale en cuanto algo cambia. BleRelay de verdad, con su
// reloj de 30 s y su cola; solo la hora y la radio son de mentira.
//  G1 un día sin confirmar, con el otro siempre enlazado: pocas salidas;  G2 lo mismo entregándole otras cosas cada 5 min;  G3 el enlace va y viene
//  G4 (F-247, 28-12, 3981: 14 por mensaje) un día entero con el enlace que va y viene cada 10, 30 o 60 min: 54, 54 y 31 salidas; ahora, como con el enlace fijo
//  G5 un día con su app hablando cada minuto y sin confirmar nunca: igual;  P9 tras ese día, falta 3 h y vuelve: sale ya;  P10 tras un día de idas y
//     venidas del enlace, la primera señal de su app: sale en la vuelta siguiente
//  P1 la primera vez sale al momento;  P2 el enlace vuelve: sale ya, aunque le quedaran 2 h;  P3 su app da señal: sale en la vuelta siguiente
//  P4 aparece otro camino: sale ya;  P5 nunca se descarta antes de sus 24 h;  P6 lo nuevo no espera por lo viejo que no se confirma, tras un cambio
//  P7 la espera se guarda con la cola: tras reiniciar no empieza de cero;  P8 el cambio de hora del teléfono no lo deja parado
// Uso: node puenteinsiste.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const noop = () => {};
const D = 'nx6lpqjpl0', O = 'nx1e50c95d', V = 'nx0g6ef54e', YO = 'nx1n36c283';

(async () => {
  const r = { prueba: 'puenteinsiste' }, mal = [];
  const ok = (k, v, info) => { r[k] = v ? (info === undefined ? true : info) : { MAL: info === undefined ? false : info }; if (!v) mal.push(k); };
  global.window = global; window.addEventListener = noop; window.removeEventListener = noop; window.dispatchEvent = noop;
  global.document = { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const disco = {};
  window.Capacitor = { Plugins: { NexoBLE: { saveToFile: async (o) => { disco[o.filename] = o.content; return {}; }, loadFromFile: async (o) => (o.filename in disco ? { exists: true, content: disco[o.filename] } : { exists: false }), deleteFile: async () => ({}) } } };
  const cl = console.log; console.log = noop; console.warn = noop;
  const tic = async () => { for (let i = 0; i < 5; i++) await new Promise((res) => setImmediate(res)); };
  let hora = 1798300000000; Date.now = () => hora;
  global.setTimeout = (f, ms) => { const t = { en: hora + (ms || 0), f }; relojes.add(t); return t; }; global.clearTimeout = (t) => relojes.delete(t);
  let relojes = new Set();
  const m = await importSrc('ui/ble_relay.js'), fr = await importSrc('ui/ble_freno.js');
  const FR = fr.BLE_FRENO_METHODS;

  const nuevo = () => {
    relojes = new Set();
    const sal = [], ble = Object.assign({ localNexoId: YO, _deviceStates: new Map(), _macToNexoId: new Map() }, {
      _appOidaDesde: FR._appOidaDesde, _appOida: FR._appOida, _appDespierta: FR._appDespierta, _appDuerme: () => false,
      _getDeviceState(d) { return this._deviceStates.get(d); }, _resolveDeviceIdForNexoId(nx) { return Array.from(this._deviceStates.keys()).find((k) => k.toLowerCase() === 'net:' + nx || this._macToNexoId.get(k.replace(/:/g, '').toLowerCase()) === nx) || null; },
      confirma: () => false,
    });
    ble.ackSystem = { forwardStream: (dev, id) => { sal.push({ id, dev, t: hora }); return ble.confirma(id) ? Promise.resolve() : Promise.reject(new Error('ACK timeout')); } };
    ble.ackSystem.sendRawWithRetry = (dev, data, id) => ble.ackSystem.forwardStream(dev, id);
    const rel = new m.BleRelay(ble); ble.relay = rel; rel._refreshPower = noop; rel._advertise = noop; rel.discover = noop; rel._connectNearby = noop; rel._loadQueue();
    const t = { rel, ble, sal, de: (id) => sal.filter((x) => x.id === id),
      enlaza: (nx, bt) => { const d = bt ? 'AA:BB:CC:DD:EE:0' + bt : 'net:' + nx; ble._deviceStates.set(d, { state: 'ready_to_chat' }); ble._macToNexoId.set(bt ? 'aabbccddee0' + bt : 'net' + nx, nx); rel.onLinkChange(); },
      suelta: (nx, bt) => { ble._deviceStates.delete(bt ? 'AA:BB:CC:DD:EE:0' + bt : 'net:' + nx); rel.onLinkChange(); },
      mete: (id, clase) => rel._enqueue(clase === 'pkt' ? { id, kind: 'pkt', reliable: true, dst: D, origin: O, data: '{}', h: id, prev: 'x', ts: hora, tries: 0 } : { id, kind: 'chat', dst: D, origin: O, meta: {}, _data: 'x', size: 1, h: id, ref: id + '.dat', prev: 'x', ts: hora, tries: 0 }),
      // pasa el tiempo: relojes pendientes y la vuelta de 30 s de ble_relay
      pasa: async (min, cada) => { for (let i = 0; i < min * 2; i++) { hora += 30000; for (const x of Array.from(relojes)) if (x.en <= hora) { relojes.delete(x); x.f(); await tic(); } if (cada) await cada((i + 1) / 2); rel._periodic(); await tic(); await tic(); } } };
    return t;
  };

  // G1 y G2
  let t = nuevo(); t.enlaza(D); t.mete('m1'); await tic(); await tic();
  ok('P1_primera_ya', t.de('m1').length === 1);
  await t.pasa(24 * 60 - 5); ok('G1_un_dia', t.de('m1').length >= 6 && t.de('m1').length <= 22, t.de('m1').length); ok('P5_sigue', t.rel.queue.some((q) => q.id === 'm1'));
  t = nuevo(); t.enlaza(D); ['m1', 'm2', 'm3', 'm4'].forEach((x) => t.mete(x)); t.mete('p1', 'pkt'); t.ble.confirma = (id) => /^otro/.test(id); let n = 0;
  await t.pasa(5 * 60, async (min) => { if (min % 5 === 0) t.mete('otro' + (++n), 'pkt'); });
  r.otros = n; ok('G2_entrega_otras_cosas', ['m1', 'm2', 'm3', 'm4', 'p1'].every((x) => t.de(x).length >= 4 && t.de(x).length <= 15), ['m1', 'm2', 'm3', 'm4', 'p1'].map((x) => t.de(x).length).join(','));
  ok('G2_otros_llegan', !t.rel.queue.some((q) => /^otro/.test(q.id)), t.rel.queue.length);
  // G3: el enlace cae y vuelve cada 2 min durante 5 h
  t = nuevo(); t.enlaza(D); t.mete('m1'); await tic();
  await t.pasa(5 * 60, async (min) => { if (min % 2 === 1) t.suelta(D); else if (min % 2 === 0) t.enlaza(D); });
  ok('G3_va_y_viene', t.de('m1').length >= 4 && t.de('m1').length <= 25, t.de('m1').length);

  // G4, P9 y P10
  const dia = async (cada) => { t = nuevo(); t.enlaza(D); t.mete('m1'); await tic(); await t.pasa(20 * 60, async (min) => { if (min % cada === cada - 1) t.suelta(D); else if (min % cada === 0) t.enlaza(D); }); return t.de('m1').length; };
  const oye = () => t.ble._appOida('net:' + D, '{"v":1,"type":"kx","from":"' + D + '"}'); let a;
  const g4 = []; for (const cada of [10, 30, 60]) g4.push(await dia(cada)); ok('G4_un_dia_va_y_viene', g4.every((x) => x >= 8 && x <= 28), g4.join(','));
  t.suelta(D); await t.pasa(3 * 60); t.ble.confirma = () => true; a = t.de('m1').length; t.enlaza(D); await tic(); await tic(); ok('P9_vuelve_a_las_3h', t.de('m1').length === a + 1 && !t.rel.queue.length, t.de('m1').length - a);
  await dia(10); t.enlaza(D); await t.pasa(1); t.ble.confirma = () => true; oye(); await t.pasa(0.5); ok('P10_su_app_habla', !t.rel.queue.length);
  // G5
  t = nuevo(); t.enlaza(D); t.mete('m1'); await tic(); await t.pasa(20 * 60, async (min) => { if (min % 1 === 0) oye(); }); ok('G5_app_que_no_confirma', t.de('m1').length >= 8 && t.de('m1').length <= 24, t.de('m1').length);

  // P2: 12 h sin confirmar; el enlace se cae y vuelve: sale en ese momento y, confirmado, se quita
  t = nuevo(); t.enlaza(D); t.mete('m1'); await t.pasa(12 * 60); t.suelta(D); await t.pasa(1);
  t.ble.confirma = () => true; a = t.de('m1').length; t.enlaza(D); await tic(); await tic(); ok('P2_enlace_vuelve', t.de('m1').length === a + 1 && !t.rel.queue.length, t.de('m1').length - a);
  // P3: sin caer el enlace, llega algo de su app
  t = nuevo(); t.enlaza(D); t.mete('m1'); await t.pasa(12 * 60); await t.pasa(20); a = t.de('m1').length; t.ble.confirma = () => true;
  t.ble._appOida('net:' + D, '{"v":1,"type":"kx","from":"' + D + '"}'); r.P3_oida = t.ble._appOidaDesde(D, hora - 1); await t.pasa(0.5); ok('P3_da_senal', !t.rel.queue.length, t.de('m1').length - a);
  // P4: además del enlace por internet, uno por Bluetooth (otro camino)
  t = nuevo(); t.enlaza(D); t.mete('m1'); await t.pasa(12 * 60); t.ble.confirma = () => true; t.ble._deviceStates.clear(); t.enlaza(D, 3); await tic(); await tic(); ok('P4_otro_camino', !t.rel.queue.length);
  // P6: lo viejo falla; vuelve el enlace: lo recién llegado sale al momento
  t = nuevo(); t.enlaza(D); t.mete('m1'); await t.pasa(6 * 60); t.suelta(D); await t.pasa(1); t.enlaza(D); await tic(); await tic(); t.suelta(D); await t.pasa(1); t.enlaza(D); t.mete('m2'); await tic(); await tic(); ok('P6_lo_nuevo_sale', t.de('m2').length === 1, t.de('m2').length);
  // P7: reinicio
  t = nuevo(); t.enlaza(D); t.mete('m1'); await t.pasa(4 * 60); a = t.de('m1').length; await tic(); disco['m1.dat'] = 'x'; const t2 = nuevo(); await tic(); await tic(); t2.enlaza(D); await t2.pasa(60); r.P7_antes = a; r.P7_cola = t2.rel.queue.length; ok('P7_reinicio', t2.de('m1').length >= 1 && t2.de('m1').length <= 3, t2.de('m1').length);
  // P8: la hora del teléfono se atrasa 6 h
  t = nuevo(); t.enlaza(D); t.mete('m1'); await t.pasa(60); hora -= 6 * 3600000; a = t.de('m1').length; await t.pasa(130); ok('P8_hora', t.de('m1').length > a, t.de('m1').length - a);

  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  require('fs').writeFileSync(require('path').join(__dirname, 'last_logs_puenteinsiste.txt'), JSON.stringify(r));
  cl('PUENTEINSISTE ' + JSON.stringify(r)); process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('PUENTEINSISTE ' + JSON.stringify({ prueba: 'puenteinsiste', error: String(e && e.stack || e).slice(0, 600), resultado: 'FALLO' }) + '\n'); process.exit(1); });
