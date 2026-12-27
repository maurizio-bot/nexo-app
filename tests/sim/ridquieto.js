// F-206 (S24 3907, 26-12): un teléfono quieto seguía anunciando por Bluetooth el código de hace rato (lo cambia un reloj que no corre con el
// teléfono dormido; el chip sigue anunciando) y sus contactos, que solo admiten una época de margen, no lo reconocían.
// B duerme cuatro épocas (40 s aquí; en la app, una hora) sin enlace; A le escribe por Bluetooth.
//  Q1 el código de B en el aire es de los que A admite; Q2 A lo reconoce y el mensaje llega; Q3 dormido también cambia de código.
// Uso: node tests/sim/zona.js ridquieto.js
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const dir = path.join(path.resolve(process.argv[2]), 'dist'), E = 10;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const espera = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };
class DL extends ResourceLoader { fetch(u) { const f = path.join(dir, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, mac, radio) {
  const native = new NativePhone(name, mac, { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], noTor: true, wifi: null });
  radio.add(native); native.load();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const win = new JSDOM(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.NEXO_RID_EPOCH_S = E; w.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; w.HTMLElement.prototype.scrollTo = function () {}; } }).window;
  await espera(() => win.NEXO && win.NEXO.initialized, 15000); await sleep(500);
  return { native, win, bi: win.bleInterface };
}
(async () => {
  const r = { prueba: 'ridquieto' }, radio = new Radio();
  const [A, B] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio), boot('B', 'BB:BB:BB:BB:BB:02', radio)]);
  const nx = (p) => p.bi.localNexoId.toLowerCase(), b = nx(B);
  A.bi.togglePanel(); await espera(() => { if (!A.bi.isScanning) A.bi.toggleScan(); return A.bi.foundDevices.has(b); }, 20000);
  A.bi._addNewDevice(b); r.contactos = await espera(() => A.bi.getBLEContacts().length && B.bi.getBLEContacts().length, 20000) !== null;
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.bi.togglePanel();
  r.oculto = await espera(() => !B.native.advertisedVisible() && !A.native.advertisedVisible(), 20000) !== null;
  const antes = B.native.advertised(); B.native.setOffline(true); B.native.setAppActive(false); B.native.setScreenOff(true);
  r.dormido = await espera(() => B.native.cpuAsleep, 20000) !== null;
  await sleep(E * 4000); r.sigue_dormido = !!B.native.cpuAsleep;
  await A.bi._ridBook.refresh(A.win.vaultLoadContacts(), true);
  const aire = B.native.advertised(); r.Q3_cambia_dormido = aire !== antes; r.Q1_admitido = !!A.bi._ridBook.lookup(aire);
  B.native.setOffline(false);
  const id = 'msg' + Date.now() + 'quieto00'; A.win.vaultAppendMessage(b, { msgId: id, messageId: id, contactNexoId: b, content: 'hola quieto', _own: true, status: 'pending', timestamp: Date.now(), seq: A.bi.getNextSeq() });
  A.bi.sendChatMessage(b, 'hola quieto', id).catch(() => {});
  let n = 0; r.Q2_llega_s = await espera(() => { if (n++ % 25 === 0) try { A.bi._autoScanForKnownContacts(); } catch (e) {} return A.bi.ackSystem.isDone(id); }, 25000);
  r.resultado = r.contactos && r.oculto && r.dormido && r.sigue_dormido && r.Q1_admitido && r.Q3_cambia_dormido && r.Q2_llega_s !== null ? 'OK' : 'FALLO';
  fs.writeFileSync(path.join(__dirname, 'last_logs_ridquieto.txt'), logs.join('\n'));
  console.log('RIDQUIETO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RIDQUIETO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 400) })); process.exit(1); });
