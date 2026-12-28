// F-252 (diagnóstico automático 3996, 28-12 02:56:24): un enlace Bluetooth caído a -44 dBm salía en el diagnóstico sin motivo. Dos teléfonos juntos:
//  1  Android corta con un código (8 = dejó de oírse, 19 = lo cerró el otro): la línea ENL- lo dice, y es el de ESE corte, no el de antes
//  2  cortes sin código: lo dice también («sin código»)
//  3  cada uno sabe la banda del Wi-Fi del otro (kx) y sale en el diagnóstico
// Uso: node btmotivo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { wifiDirect: true, readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
let codigo; // lo que Android dice en cada corte
const emit0 = NativePhone.prototype.emit;
NativePhone.prototype.emit = function (ev, d) { return emit0.call(this, ev, ev === 'onDeviceDisconnected' && codigo !== undefined && !(d && d.reason) ? Object.assign({}, d, codigo === null ? {} : codigo === 's0' ? { status: 0, role: 'server' } : { status: codigo }) : d); };
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; }
(async () => {
  const mal = [], chk = (k, v) => { if (!v) mal.push(k); };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts));
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]), bA = A.win.bleInterface;
  bA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !bA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); const nxB = B.win.bleInterface.localNexoId.toLowerCase();
  chk('se_conocen', await waitFor(() => bA.wifiDirect.peers.has(nxB) && bA._bleReadyFor(nxB), 20000));
  chk('banda_del_otro', await waitFor(() => bA._suBanda && bA._suBanda.get(nxB) === 5, 3000)); // el simulador dice 5180 MHz
  chk('en_el_diagnostico', /su Wi-Fi 5 GHz/.test(String(await A.win.NEXO_diagText())));
  const texto = async () => String(await A.win.NEXO_diagText()), lineas = async () => (await texto()).split('\n').filter((l) => /ENL- .*cam=BT/.test(l));
  for (const [c, dice] of [[8, 'dejó_de_oírse_8'], [19, 'lo_cerró_el_otro_19'], [null, 'sin_código'], ['s0', 'sin_código_0']]) {
    chk('listo_' + c, await waitFor(() => bA._bleReadyFor(nxB), 30000)); await sleep(1500);
    const n = (await lineas()).length; codigo = c; radio.block(nA, nB);
    chk('cae_' + c, await waitFor(async () => (await lineas()).length > n, 20000)); const l = (await lineas()).pop() || ''; chk('mot_' + c + ' ' + l.slice(-90), l.includes('mot=' + dice)); radio.unblock(nA, nB);
  }
  if (mal.length) console.log(logs.filter((l) => /ENL|desconectado/.test(l)).slice(-12).join('\n'));
  mal.forEach((m) => console.log('MAL ' + m)); console.log('BTMOTIVO ' + JSON.stringify({ fallos: mal, resultado: mal.length ? 'FALLO' : 'OK' })); process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.log('MAL ' + (e && e.stack)); console.log('BTMOTIVO ' + JSON.stringify({ resultado: 'FALLO' })); process.exit(1); });
