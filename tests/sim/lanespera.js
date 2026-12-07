// CAMINOS §6 (apuntado 3, 07-12): un archivo grande «esperando el Wi-Fi» se reintentaba solo cada 15 s y NO al quedar listo el Wi-Fi local
// con el contacto (sí al encender el otro su Wi-Fi Direct). Ahora sale al momento en que el camino aparece.
//  W1  A (en la red «casa») manda un archivo grande a B (sin Wi-Fi, solo Bluetooth sin L2CAP): queda «Esperando el Wi-Fi del otro»;
//  W2  B entra a «casa»: desde que A tiene el Wi-Fi con B listo hasta que empieza a mandarlo ≤ 2 s (base: hasta 15 s, el reloj);
//  W3  llega a B una sola vez e idéntico.
// Uso: node lanespera.js <build> [--mb=60] (60 MB: más que el tope de un archivo normal, va como archivo grande)
// (base copiada de wdesperawifi.js:) Archivo grande con el Wi-Fi del OTRO apagado (dueño 24-11, capturas 21:40-21:50, PENDIENTES 3b). Por Wi-Fi Direct (sin red).
// Antes: la tarjeta decía «No se pudo enviar» (y ✓✓ azul, que era del puntero), el aviso decía «se envía por Bluetooth» (el archivo
// grande no va por Bluetooth) y el usuario lo mandaba varias veces (6 copias). Ahora:
//  E1  B con el Wi-Fi apagado: la tarjeta de A dice «Esperando el Wi-Fi del otro» (NUNCA «No se pudo enviar»);
//  E2  el aviso es «Pídele que encienda el Wi-Fi … se manda solo al encenderlo» (no menciona Bluetooth);
//  E3  la marca del mensaje no pasa a ✓✓ mientras el archivo no llegó (aunque B ya confirmó el puntero);
//  E4  B enciende el Wi-Fi: el archivo llega SOLO (sin tocar nada), una sola copia, idéntico; y entonces sí ✓✓;
//  E5  un toque en la tarjeta mientras espera no la rompe (reintenta ya).
// Uso: node wdesperawifi.js <build> [--mb=24]
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const WD = false, L2 = false;
// --b-no-l2: solo Bluetooth, A con L2CAP y B sin (Android 9): no hay camino, como --no-route
const B_NO_L2 = false, NOROUTE = true;
const MB = Number((process.argv.find((a) => a.startsWith('--mb=')) || '--mb=60').split('=')[1]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, address, radio) {
  const o = { readsContentFallback: true, mtu: 512, pace: [15, 15], retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown', 'onBigDone'], asymmetric: true };
  if (name === 'A') o.wifi = 'casa';
  if (WD) o.wifiDirect = true;
  o.noL2 = true;
  const native = new NativePhone(name, address, o);
  radio.add(native); native.load();
  const vc = new VirtualConsole(); ['log', 'info', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChat(p) { let row; for (let i = 0; i < 300 && !row; i++) { row = p.win.document.querySelector('#main-contacts-list .ble-contact-row'); if (!row) await sleep(100); } click(p.win, row); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendFile(p, name, type, bytes) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { value: [new p.win.File([bytes], name, { type })] }); fin.dispatchEvent(new p.win.Event('change'));
}
const card = (p, label, own) => Array.from(p.win.document.querySelectorAll('#messages-container .message' + (own ? '.own' : ':not(.own)'))).map((m) => m.querySelector('.file-attachment')).find((c) => c && c.textContent.indexOf(label) >= 0);
const sub = (c) => (c && c.querySelector('.file-sub') || {}).textContent || '';
const got = (p, label) => !!card(p, label, false) || Array.from(p.win.document.querySelectorAll('#messages-container .message:not(.own)')).some((m) => m.textContent.indexOf(label) >= 0);
const rnd = (n, s) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 7919 + s) & 255; return b; };
const wait = async (c, s) => { for (let i = 0; i < s * 5 && !c(); i++) await sleep(200); return !!c(); };

process.on('SIGTERM', () => { fs.writeFileSync(path.join(__dirname, 'last_logs_lanespera.txt'), logs.join('\n')); process.exit(2); });
(async () => {
  const radio = new Radio();
  const [A, B] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio), boot('B', 'BB:BB:BB:BB:BB:02', radio)]);
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  await openChat(A); await sendText(A, 'hola'); await sleep(3000); await openChat(B); await sleep(500);
  const nxB = B.win.bleInterface.localNexoId, bf = A.win.bleInterface.bigFiles;
  await wait(() => bf.peers.has(String(nxB).toLowerCase()), 30);
  const r = { prueba: 'lanespera', mb: MB, camino_antes: bf.route(nxB) };
  const big = rnd(MB * 1024 * 1024, 9);
  const sha = crypto.createHash('sha256').update(big).digest('hex');
  await sendFile(A, 'grande.apk', 'application/vnd.android.package-archive', big);
  r.W1_espera = await wait(() => /Esperando el Wi-Fi del otro/.test(sub(card(A, 'grande.apk', true))), 60);
  // que pase el primer reintento del reloj: el Wi-Fi aparecerá a mitad de su espera
  await sleep(17000);
  const nEnv = () => logs.filter((l) => /^\[A\] log: \[BIG\] Enviando .* por Wi-Fi /.test(l)).length;
  const env0 = nEnv();
  B.native.setWifi('casa');
  let tRuta = null, tEnv = null; const t0 = Date.now();
  for (let i = 0; i < 600 && tEnv === null; i++) {
    if (tRuta === null && bf.route(nxB) === 'lan') tRuta = Date.now();
    if (nEnv() > env0) tEnv = Date.now();
    await sleep(50);
  }
  r.wifi_listo_s = tRuta === null ? null : Math.round((tRuta - t0) / 100) / 10;
  r.W2_sale_tras_wifi_s = tRuta !== null && tEnv !== null ? Math.round((tEnv - tRuta) / 100) / 10 : null;
  r.W3_llega = await wait(() => /Toca para abrir/.test(sub(card(B, 'grande.apk', false))), 90);
  await sleep(1000);
  r.W3_una_copia = Array.from(B.win.document.querySelectorAll('#messages-container .message:not(.own)')).filter((m) => m.textContent.indexOf('grande.apk') >= 0).length === 1;
  const cb = card(B, 'grande.apk', false); if (cb) click(B.win, cb); await sleep(1000);
  const ob = (B.native.opened || []).find((o) => o.big);
  r.W3_identico = !!(ob && ob.sha === sha);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const ok = r.W1_espera && r.W2_sale_tras_wifi_s !== null && r.W2_sale_tras_wifi_s <= 2 && r.W3_llega && r.W3_una_copia && r.W3_identico && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('LANESPERA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_lanespera.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_lanespera.txt'), logs.join('\n')); process.exit(1); });
