// CAMINOS §6 (apuntado 1, 07-12): lan.canReach tenía su propia preferencia: con el Wi-Fi degradado (rango MALO) cedía a CUALQUIER otro
// camino listo, aunque también estuviera MALO. elegir() dice «un camino MALO se salta si hay otro que no lo esté; todos malos → el de
// siempre», así que con todo MALO el Wi-Fi quedaba escondido (lo nuevo y big_file.route) cuando elegir() lo habría dejado primero.
// PURA (un teléfono; enlace Wi-Fi y calidad puestos a mano):
//  M1  Wi-Fi MALO y Bluetooth listo y BUENO → canReach = false (cede, como antes);
//  M2  Wi-Fi MALO y Bluetooth listo pero MALO también → canReach = true (base: false);
//  M3  Wi-Fi MALO, internet BUENO → false; internet MALO → true;
//  M4  big_file.route con todo MALO → 'lan' (base: null).
// Uso: node lanmalo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  native.btCalls = native.btCalls || [];
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin();
      // espía: toda llamada Bluetooth hacia un dispositivo (escritura de texto, trozo binario o conexión)
      ['sendMessage', 'sendBinary', 'connectToDevice'].forEach((k) => {
        const o = pl[k]; if (typeof o !== 'function') return;
        pl[k] = (a) => { try { native.btCalls.push({ t: Date.now(), k, id: String((a && (a.deviceId || a.address)) || ''), off: !!native.btOff }); } catch (e) {} return o(a); };
      });
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  return { name, native, win };
}

(async () => {
  const nat = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  const radio = new Radio(); radio.add(nat); nat.load();
  const A = await boot('A', nat);
  const bi = A.win.bleInterface, lan = bi.lan, nx = 'nxpruebab01';
  const r = { prueba: 'lanmalo' };
  lan.links.set(nx, { up: true, routable: true, degraded: true });
  const malos = {};
  bi.calidad = bi.calidad || {}; bi.calidad.malo = (n, c) => !!malos[c];
  const bleReady = bi._bleReadyFor; let bt = true, net = false;
  bi._bleReadyFor = (n) => (bt && String(n) === nx ? 'b10000000001' : null);
  const netObj = bi.net; const fakeNet = { canReach: (n) => net && String(n) === nx };
  bi.net = fakeNet;
  malos.lan = true; malos.ble = false; r.M1_cede = lan.canReach(nx) === false;
  malos.ble = true; r.M2_queda = lan.canReach(nx) === true;
  bt = false; net = true; malos.net = false; r.M3a_cede = lan.canReach(nx) === false;
  malos.net = true; r.M3b_queda = lan.canReach(nx) === true;
  // M4: archivo grande con todo MALO
  bt = true; malos.ble = true; malos.net = true; bi.bigFiles.peers.add(nx);
  r.M4_route = bi.bigFiles.route(nx);
  bi._bleReadyFor = bleReady; bi.net = netObj;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const ok = r.M1_cede && r.M2_queda && r.M3a_cede && r.M3b_queda && r.M4_route === 'lan' && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('LANMALO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_lanmalo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_lanmalo.txt'), logs.join('\n')); process.exit(1); });
