// F-112 (Ciudad, F-98, 23-12): con el enlace Bluetooth muerto y sin otro camino, un texto o archivo en trozos probaba el mismo trozo una vez por
// segundo hasta 120 veces por vuelta. Debe quedar pendiente a los pocos intentos y salir solo al volver el enlace, entero y una sola vez.
// 2 teléfonos, solo Bluetooth, MTU 185. A manda un texto largo; a medias se apaga su Bluetooth 60 s (sin reconexión en curso el nativo rechaza cada
// trozo; con solo alejarse lo encola mientras reconecta y no se veía el fallo); luego lo enciende.
// Uso: node enlacemuerto.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const mk = () => ({ readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, mtu: 185 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function addFound(p) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000); return !!add;
}
async function openChat(p) { let row; for (let i = 0; i < 300 && !row; i++) { row = p.win.document.querySelector('#main-contacts-list .ble-contact-row'); if (!row) await sleep(100); } click(p.win, row); await sleep(500); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(100); } return null; }

(async () => {
  const r = { prueba: 'enlacemuerto' };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; logs.push('ENLACEMUERTO ' + JSON.stringify(r)); console.log('ENLACEMUERTO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_enlacemuerto.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', mk()), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', mk());
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); if (!(await addFound(A))) { r.error = 'no empareja'; return fin(false); } A.win.bleInterface.togglePanel();
  await openChat(A); sendText(A, 'hola'); await sleep(3000);
  const cuantos = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => m.content === t).length;
  r.emparejados = (await waitFor(async () => (await cuantos('hola')) > 0, 30000)) !== null;
  await sleep(2000);
  // Trozos de un texto o archivo: los que salen y los que el nativo rechaza
  const bi = A.win.bleInterface, trozo = { ok: 0, no: 0, codigos: {} };
  let corta = null; // el corte cae DENTRO de una tanda (al salir el 2.º trozo, no por reloj): entre tandas lo resuelve el vencimiento, que ya queda pendiente
  ['_sendMessageNative', '_sendBinaryNative'].forEach((k) => {
    const o = bi[k].bind(bi);
    bi[k] = (d, s, ...x) => { const p = o(d, s, ...x); if (/"t":"[cf]"/.test(String(s))) p.then(() => { trozo.ok++; if (corta && trozo.ok === 2) corta(); }, (e) => { trozo.no++; const c = (e && e.code) || '?'; trozo.codigos[c] = (trozo.codigos[c] || 0) + 1; }); return p; };
  });
  const largo = ('mensaje largo que se queda a medias. '.repeat(1400)).trim();
  let cortado = false; corta = () => { cortado = true; nA.setBt(false); };
  sendText(A, largo);
  r.a_medias_s = await waitFor(() => cortado, 20000);
  await sleep(60000);
  r.salieron = trozo.ok; r.rechazados_60s = trozo.no; r.codigos = trozo.codigos; r.sin_llegar = (await cuantos(largo)) === 0;
  nA.setBt(true);
  r.llega_s = await waitFor(async () => (await cuantos(largo)) > 0, 90000);
  await sleep(3000); r.veces = await cuantos(largo);
  r.errores = logs.filter((l) => /TypeError|undefined is not|No se pudo descifrar/.test(l)).slice(0, 3);
  fin(r.emparejados && r.a_medias_s !== null && r.sin_llegar && r.rechazados_60s <= 15 && r.llega_s !== null && r.veces === 1 && !r.errores.length);
})().catch((e) => { console.log('ENLACEMUERTO {"prueba":"enlacemuerto","resultado":"FALLO","error":"' + String(e && e.message).replace(/"/g, "'") + '"}'); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_enlacemuerto.txt'), logs.join('\n')); process.exit(1); });
