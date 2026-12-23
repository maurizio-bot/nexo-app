// M3b (CALIDAD_CAMINOS.md, hueco 1 de Bluetooth; 03-12): la comparación de sesión («ss») al quedar listo un enlace sale UNA vez por vida
// del enlace. Antes, en cada conexión salían dos (la vista del enlace a los 0,3 s y onDeviceConnected a los 2 s) y al volver a la app otras
// dos por contacto (ble_startup._onAppResumed a cada enlace listo + chat_nav._syncAllOnResume, que es la que tiene la calma de 2 min).
// A y B contactos por Bluetooth, sin chat abierto. (1) Se corta el enlace y se rehace: A manda 1 «ss» a B (antes 2). (2) A vuelve a la
// app (aviso nativo + visibilidad): como mucho 1 «ss» a B (antes 2), y si la última comparación salió igual hace < 2 min, ninguna.
// F-80b (dueño 23-12, regla 1): la comparación sola es UNA por contacto y apertura. (1) rehacer el enlace ya no pide ninguna; (2) y (3) cada vuelta a la
// app (aviso nativo + visibilidad) pide exactamente 1, también si la anterior salió igual.
// Uso: node sssaludo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { const t0 = Date.now(); for (let i = 0; i < s * 5; i++) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'sssaludo', build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2500);
  r.contactos = (await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30)) !== null;
  A.win.document.body.classList.remove('chat-view-active'); // sin chat abierto: solo cuentan los saludos del enlace
  const AS = A.win.bleInterface.ackSystem, o = AS.sendSessionSync.bind(AS);
  let ss = [];
  AS.sendSessionSync = function (dev, nx) { ss.push({ t: Date.now(), dev: String(dev), nx: String(nx).toLowerCase() }); return o(dev, nx); };
  const ssB = (t0) => ss.filter((x) => x.t >= t0 && x.nx === idB && !/^(net|lan|wd):/i.test(x.dev)).length;
  await sleep(3000);
  // (1) se corta y se rehace el enlace
  radio.block(nA, nB);
  r.cortado = (await wait(() => A.win.bleInterface.linkOf(idB) !== 'bluetooth', 30)) !== null;
  await sleep(1500);
  radio.unblock(nA, nB);
  const t1 = Date.now();
  r.reconecta_s = await wait(() => A.win.bleInterface.linkOf(idB) === 'bluetooth', 90);
  await sleep(6000);
  r.r1_ss_al_reconectar = ssB(t1);
  // (2) volver a la app: aviso nativo y visibilidad, como en el teléfono
  await sleep(16000); // fuera de los 15 s por contacto de chat_nav
  const t2 = Date.now();
  A.win.bleInterface._lastResumeAt = 0; A.win.bleInterface._onAppResumed('nativo');
  A.win.document.dispatchEvent(new A.win.Event('visibilitychange'));
  await sleep(5000);
  r.r2_ss_al_volver = ssB(t2);
  await sleep(16000);
  const t3 = Date.now();
  A.win.bleInterface._lastResumeAt = 0; A.win.bleInterface._onAppResumed('nativo');
  A.win.document.dispatchEvent(new A.win.Event('visibilitychange'));
  await sleep(5000);
  r.r3_ss_al_volver_igual = ssB(t3);
  sendText(A, 'tras volver'); // y lo de siempre sigue funcionando
  r.texto_llega_s = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'tras volver'), 30);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.contactos && r.cortado && r.reconecta_s !== null && r.r1_ss_al_reconectar === 0 && r.r2_ss_al_volver === 1 && r.r3_ss_al_volver_igual === 1 && r.texto_llega_s !== null && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SSSALUDO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_sssaludo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_sssaludo.txt'), logs.join('\n')); process.exit(1); });
