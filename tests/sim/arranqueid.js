// F-ROTID (21-12): el arranque no se da por listo sin el NEXO ID propio.
// Causa de la roja de «ID Bluetooth rotativo» (CI 3606): main_chats.js ponía NEXO.initialized = true sin esperar a que
// ble_startup._initNexoId leyera el NEXO ID del almacén; con el almacén lento, «listo» llegaba con localNexoId = null.
// I1: almacén del NEXO ID lento (1,2 s por lectura): cuando NEXO.initialized pasa a true, el NEXO ID ya está.
// I2: lo demás del arranque no espera al ID: la lista de chats ya está pintada antes de que el ID exista.
// I3: almacén del NEXO ID que no se deja leer: el arranque se da por listo igual, con tope (no se queda colgado).
// Uso: node arranqueid.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const ID_RE = /nexo_advertising_id/;
function abrir(name, address, radio, prep) {
  const native = new NativePhone(name, address, { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'] });
  prep(native);
  radio.add(native); native.load();
  const vc = new VirtualConsole();
  ['log', 'info', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  return { name, native, win: dom.window, t0: Date.now() };
}
// Espera al HECHO (cond) mirando cada 20 ms; devuelve los ms que tardó, o -1 si no ocurrió en `max`
async function hasta(p, cond, max) {
  while (Date.now() - p.t0 < max) { let v = false; try { v = cond(p.win); } catch (e) {} if (v) return Date.now() - p.t0; await sleep(20); }
  return -1;
}
const listo = (w) => !!(w.NEXO && w.NEXO.initialized);
const conId = (w) => !!(w.bleInterface && w.bleInterface.localNexoId);

(async () => {
  const radio = new Radio();
  const r = {};
  // I1 + I2: lectura lenta del NEXO ID
  const A = abrir('A', 'AA:AA:AA:AA:AA:01', radio, (n) => { n.slowLoads = { re: ID_RE, ms: 1200 }; });
  const pintado = hasta(A, (w) => !!w.bleInterface && !!w.document.getElementById('main-contacts-list') && !conId(w), 20000);
  r.I1_listo_ms = await hasta(A, listo, 20000);
  r.I1_id_al_estar_listo = A.win.bleInterface ? A.win.bleInterface.localNexoId || null : null;
  r.I1_lecturas_lentas = A.native.stats.slowLoads || 0;
  r.I1_listo_con_id = r.I1_listo_ms >= 0 && !!r.I1_id_al_estar_listo && r.I1_lecturas_lentas >= 1;
  r.I2_interfaz_antes_del_id_ms = await pintado;
  r.I2_arranque_no_espera = r.I2_interfaz_antes_del_id_ms >= 0;
  // I3: el NEXO ID no se deja leer (Keystore caído): listo igual, con tope
  const B = abrir('B', 'BB:BB:BB:BB:BB:02', radio, (n) => { n.failLoads = ID_RE; });
  r.I3_listo_ms = await hasta(B, listo, 20000);
  r.I3_id = conId(B.win);
  r.I3_listo_con_tope = r.I3_listo_ms >= 0 && !r.I3_id;
  const ok = r.I1_listo_con_id && r.I2_arranque_no_espera && r.I3_listo_con_tope;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ARRANQUEID ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_arranqueid.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_arranqueid.txt'), logs.join('\n')); process.exit(1); });
