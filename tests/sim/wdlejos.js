// Auditoría 06-12, hallazgo 1: Wi-Fi Direct se daba por alcanzable con un contacto que solo está por INTERNET (lejos).
// Causa: canReach() y big_file._dev(nx,'wd') usaban _resolveDeviceIdForNexoId (el camino de los mensajes), que con el contacto solo por
// internet devuelve «net:nx», y ese enlace virtual está «listo para chatear» → _directReady('net:nx') daba true. El archivo grande se
// ofrecía por internet («wq» por net:), el otro montaba un grupo de Wi-Fi Direct para nadie y todo esperaba y fallaba.
//  L1  solo internet: canReach()===false, route()===null, ningún «wq» sale.
//  L2  un «wq» que llega por net: o lan: se rechaza («wn» sin enlace directo) y no se monta grupo.
//  C1  contraprueba: con Bluetooth directo listo sigue 'wd' y se negocia por el enlace Bluetooth (aunque el camino de mensajes sea internet).
//  C2  el aviso «gf» (ya lo tengo) sigue pudiendo ir por internet.
// Uso: node wdlejos.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');

global.window = global.window || { Capacitor: { Plugins: {} }, addEventListener() {}, dispatchEvent() {} };
global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };
try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}

const NX = 'nxaaaaaaaa', MAC = 'aabbccddeeff';
function fakeBle(bt) {
  const sent = [];
  const states = new Map([['netnxaaaaaaaa', { state: 'ready_to_chat', net: true }]]);
  if (bt) states.set(MAC, { state: 'ready_to_chat' });
  return {
    sent, localNexoId: 'nxbbbbbbbb',
    _resolveDeviceIdForNexoId: () => 'net:' + NX,               // el camino de los mensajes: internet
    _bleReadyFor: (nx) => (bt && nx === NX ? MAC : null),
    _getDeviceState: (d) => states.get(String(d).toLowerCase().replace(/[:-]/g, '')) || { state: 'disconnected' },
    _macToNexoId: new Map([[MAC, NX], ['netnxaaaaaaaa', NX]]),
    _sendMessageNative: (dev, s) => { sent.push({ dev, p: JSON.parse(s) }); return Promise.resolve(); },
    ackSystem: { _peerKey: () => 'A'.repeat(88) },
    _contactKey: () => 'A'.repeat(88),
  };
}
function mkWd(W, ble) {
  const wd = new W.WifiDirect(ble);
  wd.status = { supported: true, granted: true, wifiOn: true }; wd._statusAt = Date.now() + 3600000;
  wd.peers.add(NX);
  return wd;
}
function mkBig(B, ble, wd) {
  const bf = new B.BigFiles(ble);
  bf.peers.add(NX); ble.wifiDirect = wd; ble.bigFiles = bf;
  return bf;
}

(async () => {
  const r = { prueba: 'wdlejos' };
  const fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const W = await importSrc('ui/wifi_direct.js');
  const B = await importSrc('ui/big_file.js');
  // L1
  const b1 = fakeBle(false), wd1 = mkWd(W, b1), bf1 = mkBig(B, b1, wd1);
  ok('L1_canReach_lejos_false', wd1.canReach(NX) === false && wd1.canReach(NX, true) === false);
  ok('L1_route_null', bf1.route(NX) === null, 'route=' + bf1.route(NX));
  ok('L1_dev_wd_no_net', !/^net/.test(String(bf1._dev(NX, 'wd') || '')), 'dev=' + bf1._dev(NX, 'wd'));
  // L2: «wq» por internet y por Wi-Fi local
  const b2 = fakeBle(false), wd2 = mkWd(W, b2);
  b2.bigFiles = { saved: {}, _set() {} };
  wd2.handle({ type: 'wq', id: 'f1', size: 300000, meta: {}, from: NX }, 'net:' + NX);
  wd2.handle({ type: 'wq', id: 'f2', size: 300000, meta: {}, from: NX }, 'lannxaaaaaaaa');
  await new Promise((res) => setTimeout(res, 20));
  const wn = b2.sent.filter((x) => x.p.type === 'wn').map((x) => x.p.id + ':' + x.p.why);
  ok('L2_wq_por_net_rechazado', wn.includes('f1:sin enlace directo') && wn.includes('f2:sin enlace directo') && !wd2.busy && !b2.sent.some((x) => x.p.type === 'wk'), JSON.stringify(b2.sent.map((x) => x.p)));
  // C1: con Bluetooth directo
  const b3 = fakeBle(true), wd3 = mkWd(W, b3), bf3 = mkBig(B, b3, wd3);
  ok('C1_canReach_cerca', wd3.canReach(NX) === true);
  ok('C1_route_wd', bf3.route(NX) === 'wd', 'route=' + bf3.route(NX));
  ok('C1_dev_es_bt', bf3._dev(NX, 'wd') === MAC, 'dev=' + bf3._dev(NX, 'wd'));
  // C2
  ok('C2_gf_por_cualquier_camino', bf1._anyDev && bf1._anyDev(NX) === 'net:' + NX);
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('WDLEJOS ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('WDLEJOS ' + JSON.stringify({ prueba: 'wdlejos', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
