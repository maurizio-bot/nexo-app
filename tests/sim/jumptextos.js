// F-41 (dueño 22-12): en un puente Jump, los textos ajenos pasan antes que las fotos y archivos ajenos.
// A y B por Bluetooth. A guarda para un tercero 25 fotos y, después, un texto corto y uno largo (en trozos); aparece el camino (por B) y A vacía
// la cola. Se mira cuándo le llega cada cosa ENTERA a B. Luego, con una foto grande ya saliendo, entra otro texto: no espera a que acabe.
//  T1 los dos textos llegan antes que cualquier foto;  T2 el texto nuevo llega antes de acabar las fotos;  T3 llega todo.
// Uso: node jumptextos.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const FOTOS = 25;
const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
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
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const biA = A.win.bleInterface, AS = biA.ackSystem;
  const idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'jumptextos', build: path.basename(buildDir) };
  biA.togglePanel(); const paired = await addFound(A, 'B'); biA.togglePanel();
  if (!paired) { console.log('JUMPTEXTOS ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(1200);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(1200);
  r.emparejados_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000);
  const macB = biA._bleReadyFor(idB) || biA._resolveDeviceIdForNexoId(idB);
  const RA = biA.relay, RB = B.win.bleInterface.relay, llega = {}, t0 = () => Math.round((Date.now() - T1) / 100) / 10;
  RA.canRelay = RB.canRelay = () => true;
  RB._trySend = () => {}; // aquí solo se mira el tramo A → B
  const enq = RB._enqueue; RB._enqueue = function (it) { if (!(it.id in llega)) llega[it.id] = t0(); return enq.apply(this, arguments); };
  let T1 = Date.now(), camino = false;
  const nh = RA.nextHop; RA.nextHop = function (dst) { return String(dst).indexOf('nx0000be') === 0 ? (camino ? { deviceId: macB, direct: false, via: idB } : null) : nh.apply(this, arguments); };
  RA.discover = () => {};
  const D = 'nx0000beef', de = 'nx0000aaa', mac = (n) => 'CC:CC:CC:CC:CC:0' + n;
  const foto = (n, kb) => RA.onStreamComplete('file', 'foto' + n, 'F'.repeat(kb * 1024), { dst: D, hp: 1, fr: de + (n % 9) }, mac(n % 9), () => {});
  for (let n = 1; n <= FOTOS; n++) foto(n, 40);
  RA.intercept({ v: 1, type: 'chat', to: D, from: de + '9', msgId: 'corto1', hp: 0, content: 'cifrado' }, '', mac(8));
  RA.onStreamComplete('chat', 'largo1', 'x'.repeat(5000), { dst: D, hp: 1, fr: de + '9' }, mac(8), () => {});
  await sleep(500); r.en_cola = RA.queue.length;
  T1 = Date.now(); camino = true; RA._flushQueue();
  await waitFor(() => Object.keys(llega).some((k) => /^foto/.test(k)) || ('corto1' in llega && 'largo1' in llega), 60000);
  RA.intercept({ v: 1, type: 'chat', to: D, from: de + '9', msgId: 'corto2', hp: 0, content: 'cifrado' }, '', mac(8)); r.corto2_entra = t0();
  await waitFor(() => Object.keys(llega).length >= FOTOS + 3, 200000);
  r.llega = llega;
  const fotos = Object.keys(llega).filter((k) => /^foto/.test(k)).map((k) => llega[k]), pf = Math.min(...fotos), uf = Math.max(...fotos);
  r.T1 = llega.corto1 < pf && llega.largo1 < pf; r.T2 = llega.corto2 - r.corto2_entra < 3 && llega.corto2 < uf; r.T3 = Object.keys(llega).length === FOTOS + 3;
  const ok = r.en_cola === FOTOS + 2 && r.T1 && r.T2 && r.T3;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('JUMPTEXTOS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_jumptextos.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('JUMPTEXTOS ' + JSON.stringify({ prueba: 'jumptextos', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); process.exit(1); });
