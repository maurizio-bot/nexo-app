// 24-12 (rojo de rev/58ae51e, y antes inestable: borradocerca.js): sin internet y con un NEXO al lado que ha cambiado varias veces de dirección, a
// la hora de buscar puente se le prueba primero por la dirección que tiene AHORA, no por las que ya no existen (a la misma señal ganaba la
// más vieja, y cada una gasta 5 s o más). La señal sigue mandando: uno más cerca va antes.
// Uso: node direccionvieja.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}

(async () => {
  const radio = new Radio(), r = { prueba: 'direccionvieja' };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts); radio.add(nA); nA.load();
  const A = await boot('A', nA), rel = A.win.bleInterface.relay, gw = A.win.bleInterface.net.gw;
  const pedidas = async (vistas) => {
    rel.anon.clear(); const l = [], c0 = rel._connectAnon; rel._connectAnon = (d) => { l.push(d); return true; };
    for (const [d, rssi, hace] of vistas) { rel.noteAnon(d, 'tok' + d.slice(9, 14), rssi); await sleep(5); if (hace) rel.anon.get(d.replace(/:/g, '').toLowerCase()).ts -= hace; } // como lo cuenta el escaneo (ble_privacy)
    gw._seekStrangers(new Set(), Date.now()); rel._connectAnon = c0; return l.map((d) => d.slice(9, 14));
  };
  const viejas = ['21', '22', '23', '24', '25', '26'].map((h) => ['BB:BB:BB:' + h + ':00:02', -50, 20000]); // ya no se ven
  r.misma_senal = await pedidas(viejas.concat([['BB:BB:BB:2A:00:02', -50]]));
  r.manda_la_senal = await pedidas([['BB:BB:BB:31:00:02', -40], ['BB:BB:BB:32:00:02', -80], ['BB:BB:BB:33:00:02', -45]]);
  // las que ya no se ven no gastan el segundo hueco mientras haya una reciente por probar; si a la reciente le toca esperar, les toca a ellas
  const pass0 = rel._passOk; rel._passOk = (d) => !/2A:00/.test(d);
  r.reciente_en_espera = await pedidas(viejas.slice(0, 3).concat([['BB:BB:BB:2A:00:02', -50]])); rel._passOk = pass0;
  // Lo que se le pide al nativo (llama de una en una, 12 s cada una, y primero a quien más lleva esperando; la petición dura 10 s): con una
  // reciente esperando, la que ya no se ve no va delante; sola, sí se pide
  const bi = A.win.bleInterface, pide = () => (bi._linkPass.forEach((v, k) => { if (!/^bbbbbb/.test(k)) bi._linkPass.delete(k); }), bi._linkWants().map((w) => w.nx).filter((x) => /^a:/.test(x)).join());
  rel.anon.clear(); rel.noteAnon('BB:BB:BB:41:00:02', 'tokv', -50); rel.anon.get('bbbbbb410002').ts -= 20000; bi._linkPassWant('BB:BB:BB:41:00:02');
  r.pide_vieja_sola = pide(); rel.noteAnon('BB:BB:BB:42:00:02', 'tokn', -50); bi._linkPassWant('BB:BB:BB:42:00:02'); r.pide_con_reciente = pide();
  r.resultado = r.pide_vieja_sola === 'a:bbbbbb410002' && r.pide_con_reciente === 'a:bbbbbb420002' && r.misma_senal.join() === '2A:00' && r.reciente_en_espera.filter((x) => x !== '2A:00').length === 2 && r.manda_la_senal.join() === '31:00,33:00' ? 'OK' : 'FALLO';
  console.log('DIRECCIONVIEJA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
