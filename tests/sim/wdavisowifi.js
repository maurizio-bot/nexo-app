// Wi-Fi Direct y el Wi-Fi del OTRO (01-12; diagnósticos 24-11: 9 de 17 y 28-11: 0 de 6, casi todos con el Wi-Fi del otro APAGADO).
// Antes A solo sabía que B «tiene» Wi-Fi Direct (kx wd:1), no si su Wi-Fi estaba encendido: en cada archivo le ofrecía, esperaba su
// «no» y salía por Bluetooth. Ahora B avisa al encender/apagar (aviso del nativo → «ws» por el enlace; «wo» en el kx):
//  V1  B apaga el Wi-Fi: A se entera en segundos (sin mandar nada);
//  V2  el archivo siguiente va por Bluetooth SIN ninguna oferta de Wi-Fi Direct; llega;
//  V3  B lo enciende: A se entera y el siguiente va YA por Wi-Fi Direct (nada por Bluetooth);
//  V4  si el aviso no llegó (Wi-Fi apagado sin aviso), como mucho UNA oferta en vano: su «no» lo marca y el siguiente ya no ofrece.
// Uso: node wdavisowifi.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { wifiDirect: true, readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const air = [];
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { air.push(String(chunk)); return orig.call(this, from, chunk, source); };
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function pickFile(p, file) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(300);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { value: [file], configurable: true });
  fin.dispatchEvent(new p.win.Event('change'));
}
const bytes = (n, k) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * k + 7) & 255; return b; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }

(async () => {
  const r = { prueba: 'wdavisowifi', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts));
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) throw new Error('no empareja');
  click(A.win, add); await sleep(2500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  click(A.win, A.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500);
  const idA = A.win.bleInterface.localNexoId, idB = B.win.bleInterface.localNexoId, nxB = idB.toLowerCase();
  const wdA = A.win.bleInterface.wifiDirect;
  r.A_sabe_que_B_tiene = await waitFor(() => wdA.peers.has(nxB), 20000) !== null;
  const has = async (b64) => (await B.win.vaultLoadMessages(idA)).some((m) => m.attachmentPayload === b64 || (m.attachmentRef && nB.files.get(m.attachmentRef) === b64));
  const chunksOf = (id) => air.filter((x) => x.indexOf('"m":"' + id) >= 0).length;
  const lastAttId = async () => ((await A.win.vaultLoadMessages(idB)).filter((m) => m.attachmentType).pop() || {}).msgId;
  const offers = () => air.filter((x) => x.indexOf('"type":"wq"') >= 0).length;
  const avisos = [];
  A.win.addEventListener('nexo:wd:wifiOff', (e) => avisos.push(e && e.detail && e.detail.peer ? 'otro' : 'yo'));
  const logA = (re) => logs.some((l) => l.startsWith('[A]') && re.test(l));
  const castigo = () => Math.round(((wdA.failUntil[nxB] || 0) - Date.now()) / 1000);
  const send = async (n, k, name) => { const f = bytes(n, k); await pickFile(A, new A.win.File([f], name, { type: 'application/octet-stream' })); const s = await waitFor(() => has(f.toString('base64')), 300000); return { s, id: await lastAttId() }; };
  const SIZE = 130000;


  // ---- V1: B apaga el Wi-Fi (aviso del nativo) ----
  nB.opts.wifiOff = true; nB.emit('onWifiStateChanged', { wifiOn: false });
  r.V1_A_se_entera_s = await waitFor(() => wdA._peerOff(nxB), 10000);
  // ---- V2: archivo con su Wi-Fi apagado: sin oferta ----
  let of0 = offers();
  let x = await send(SIZE, 13, 'uno.bin');
  r.V2_llega_s = x.s;
  r.V2_por_bluetooth = chunksOf(x.id) > 10;
  r.V2_ofertas = offers() - of0;
  // ---- V3: B lo enciende ----
  nB.opts.wifiOff = false; nB.emit('onWifiStateChanged', { wifiOn: true });
  r.V3_A_se_entera_s = await waitFor(() => !wdA._peerOff(nxB), 10000);
  const wd0 = nA.stats.wdBytes || 0;
  x = await send(SIZE, 17, 'dos.bin');
  r.V3_llega_s = x.s;
  r.V3_por_wifi_direct = (nA.stats.wdBytes || 0) > wd0;
  r.V3_trozos_por_bluetooth = chunksOf(x.id);
  // ---- V4: Wi-Fi apagado SIN aviso: una oferta, y ya no más ----
  await sleep(4500);
  nB.opts.wifiOff = true;
  of0 = offers();
  x = await send(SIZE, 19, 'tres.bin');
  r.V4a_llega_s = x.s;
  r.V4a_ofertas = offers() - of0;
  of0 = offers();
  x = await send(SIZE, 23, 'cuatro.bin');
  r.V4b_llega_s = x.s;
  r.V4b_ofertas = offers() - of0;
  r.V4_castigo_s = castigo();
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  r.diag_A = logs.filter((l) => l.startsWith('[A]') && /WIFI-DIRECT/.test(l)).map((l) => l.replace(/^\[A\] \w+: /, '').substring(0, 130)).slice(0, 14);
  const ok = r.A_sabe_que_B_tiene && r.V1_A_se_entera_s !== null && r.V2_llega_s !== null && r.V2_por_bluetooth && r.V2_ofertas === 0 &&
    r.V3_A_se_entera_s !== null && r.V3_llega_s !== null && r.V3_por_wifi_direct && r.V3_trozos_por_bluetooth === 0 &&
    r.V4a_llega_s !== null && r.V4a_ofertas === 1 && r.V4b_llega_s !== null && r.V4b_ofertas === 0 && r.V4_castigo_s <= 0 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('WDAVISOWIFI ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_wdavisowifi.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('WDAVISOWIFI ' + JSON.stringify({ prueba: 'wdavisowifi', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_wdavisowifi.txt'), logs.join('\n')); process.exit(1); });
