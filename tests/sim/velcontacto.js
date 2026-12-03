// M4b (CALIDAD_CAMINOS.md, hueco 2 de Bluetooth; 03-12): la velocidad medida POR CONTACTO. Antes el canal rápido de Bluetooth (L2CAP)
// solo iba antes que Wi-Fi Direct si lo medido HOY en este teléfono (con cualquiera) lo decía, y el montaje de Wi-Fi Direct se comparaba
// con el Bluetooth «del día»: con un contacto de teléfono viejo y otro nuevo, uno decidía por el otro. Un teléfono, dos contactos:
//  A: canal rápido 300 KB/s, Wi-Fi Direct 100 KB/s (con A gana el canal rápido); B (medido después): 20 y 400 (con B gana Wi-Fi Direct).
//  Debe: fasterThanWd con A → sí, con B → no (antes, con A también «no»: mandaba lo último del día, que era B); un contacto sin medidas
//  usa lo del día; la medida por contacto caduca a los 7 días; Bluetooth por contacto también para el montaje de Wi-Fi Direct.
// Uso: node velcontacto.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base);
  radio.add(nA); nA.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[A] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nA.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const bi = win.bleInterface;
  const r = { prueba: 'velcontacto', build: path.basename(buildDir) };
  const A = 'nxaaaaaa01', B = 'nxbbbbbb02', C = 'nxcccccc03', macA = 'a1a1a1a1a1a1', macB = 'b2b2b2b2b2b2';
  bi._macToNexoId.set(macA, A); bi._macToNexoId.set(macB, B);
  const note = win.NEXO_noteSpeed, rs = win.NEXO_recentSpeed;
  // (velocidad = KB / s: 300 KB en 1 s = 300 KB/s)
  note('l2', 'out', 300 * 1024, 1000, 'A1:A1:A1:A1:A1:A1');
  note('wifi-direct', 'out', 100 * 1024, 1000, 'wd:' + A);
  note('bluetooth', 'out', 5 * 1024, 1000, A);
  note('l2', 'out', 20 * 1024, 1000, 'B2:B2:B2:B2:B2:B2');
  note('wifi-direct', 'out', 400 * 1024, 1000, B);
  note('bluetooth', 'out', 50 * 1024, 1000, B);
  r.v1_l2_A = rs('l2', 'out', A); r.v1_wd_A = rs('wifi-direct', 'out', A);
  r.v1_por_contacto = r.v1_l2_A === 300 && r.v1_wd_A === 100 && rs('l2', 'out', B) === 20;
  r.v2_rapido_con_A = bi.l2Fast.fasterThanWd('A1:A1:A1:A1:A1:A1') === true;
  r.v3_wd_con_B = bi.l2Fast.fasterThanWd('B2:B2:B2:B2:B2:B2') === false;
  r.v4_sin_medida_usa_el_dia = rs('l2', 'out', C) === rs('l2', 'out') && rs('l2', 'out') === 20;
  r.v5_bluetooth_por_contacto = rs('bluetooth', 'out', 'A1:A1:A1:A1:A1:A1') === 5 && rs('bluetooth', 'out', 'lan:' + B) === 50;
  note('l2', 'out', 100 * 1024, 1000, A); // media con la anterior: (300 + 100) / 2
  r.v6_media_movil = rs('l2', 'out', A) === 200;
  const realNow = win.Date.now; win.Date.now = () => realNow.call(win.Date) + 8 * 86400000;
  r.v7_caduca_7_dias = win.NEXO_recentSpeed('l2', 'out', A) !== 200;
  win.Date.now = realNow;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = Object.keys(r).filter((k) => /^v\d_/.test(k) && typeof r[k] === 'boolean').every((k) => r[k] === true) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('VELCONTACTO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
