// M1 del paquete multimedia (TABLERO privado §3b, 06-12): TIEMPOS POR ETAPA de un envío largo. El dueño ve envíos que «se congelan a
// cierto %» (fallo de TRANSPORTE) y el diagnóstico solo decía «A MEDIAS 60 %», sin el porqué.
// A y B solo por Bluetooth (sin L2CAP). A manda 600 KB; al pasar del 50 % B deja de confirmar (su app no escribe nada por Bluetooth;
// el enlace sigue vivo). A los ~22 s los dos entran al mismo Wi-Fi.
//  E1  el diagnóstico v2 de A dice dónde y por qué se paró: `ARCH … ev=para pct=50–70 causa=calla` (antes: nada);
//  E2  dice el cambio de camino a mitad (`ev=camb de=BT cam=WL`) y el final (`ev=fin`), y el archivo llega a B;
//  E3  la línea del archivo en el cuadre dice «se paró en X % por el otro no confirma; terminó por WL»;
//  E4  las etapas: `ev=ini` (con tamaño) y al menos 5 `ev=pct` (cada 10 %).
// Contraprueba: la build de antes (sin etapas_archivo.js) → FALLO (E1, E3 y E4 sin nada).
// Uso: node etapasarchivo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true }; // noL2: sin canal L2CAP (como la tablet del dueño): un archivo > 5 MB va por el flujo normal, no por big_file.js
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
// onReady(win): se llama en cuanto existe bleInterface (antes de que la app termine de arrancar) para enganchar espías
async function boot(name, native, onReady) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); const pl = native.plugin(); const oS = pl.sendMessage; pl.sendMessage = (a) => { if (native.callar) { native.callados = (native.callados || 0) + 1; return Promise.resolve({ success: true }); } return oS(a); }; win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  let hooked = false;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) {
    if (!hooked && onReady && win.bleInterface) { hooked = true; onReady(win); }
    await sleep(10);
  }
  if (!hooked && onReady && win.bleInterface) onReady(win);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b;
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const vaultMsgs = (p, from) => p.win.vaultLoadMessages(from);
// el mensaje del vault cuyo adjunto es exactamente este archivo (el historial puede guardarlo aparte: attachmentRef)
async function findMsg(p, from, b64, own) {
  const list = await vaultMsgs(p, from);
  return list.find((m) => !!m._own === !!own && m.attachmentType && !m.deleted && (m.attachmentPayload || p.native.files.get(m.attachmentRef)) === b64) || null;
}
const statusOf = (p, msgId) => { const s = p.win.document.querySelector('.msg-status[data-msg-id="' + msgId + '"]'); const m = s && (s.className || '').match(/status-([a-z]+)/); return m ? m[1] : null; };

function pickFile(p, name, b) {
  p.win.document.querySelector('.attach-menu-item[data-type="file"]').dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
(async () => {
  const r = { prueba: 'etapasarchivo', build: path.basename(buildDir) };
  RELAYS = [];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: null, noTor: true }));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: null, noTor: true }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('ETAPASARCHIVO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  r.solo_bluetooth = !!A.win.bleInterface._bleReadyFor(idB) && !A.win.bleInterface.net.canReach(idB) && !(A.win.bleInterface.lan && A.win.bleInterface.lan.canReach(idB));
  await openChatWith(A, 'B');
  const mark = logs.length;
  let pctA = 0;
  A.win.addEventListener('nexo:ble:fileProgress', (e) => { const d = e.detail || {}; if (d.direction === 'out' && d.status === 'sending' && d.percent > pctA) pctA = d.percent; });
  pickFile(A, 'largo.bin', Buffer.alloc(600000, 7));
  r.llega_a_50_s = await waitFor(() => pctA >= 50, 90000);
  nB.callar = true; r.callo_en_pct = pctA;
  const tCalla = Date.now();
  await sleep(22000); // ventana de 8 s: a la 2.ª sin confirmar (~16 s) se sabe que el otro calla
  r.durante_callado = nB.callados || 0;
  nA.setWifi('casa'); nB.setWifi('casa');
  await sleep(3000); nB.callar = false; // B ya no calla por Bluetooth (el archivo ya debe ir por el Wi-Fi)
  r.llega_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.attachmentType && !m._own && (m.attachmentMeta || {}).name === 'largo.bin'), 120000);
  if (r.llega_s !== null) r.llega_s = Math.round((Date.now() - tCalla) / 100) / 10;
  // S-20: A apunta «fin» al recibir la confirmación final, después de que B ya tiene el archivo: se espera la línea, no un rato fijo
  await waitFor(() => logs.slice(mark).some((l) => /\[A\] log: \S+ ARCH .* ev=fin /.test(l)), 15000);
  await sleep(1500);
  const arch = logs.slice(mark).filter((l) => /\[A\] log: \S+ ARCH /.test(l)).map((l) => l.replace(/^.*\[A\] log: /, ''));
  r.lineas = arch.slice(0, 20);
  const para = arch.find((l) => / ev=para /.test(l) && / causa=calla/.test(l));
  const pp = para && /pct=(\d+)/.exec(para);
  r.E1_para = !!pp && +pp[1] >= 50 && +pp[1] <= 75;
  r.E2_camb = arch.some((l) => / ev=camb /.test(l) && / de=BT/.test(l) && / cam=WL /.test(l)) && arch.some((l) => / ev=fin /.test(l)) && r.llega_s !== null;
  let fl = [];
  try { fl = A.win.__nexoCuadre && typeof A.win.__nexoCuadre.files === 'function' ? A.win.__nexoCuadre.files() : []; } catch (e) {}
  r.cuadre = fl.slice(0, 3);
  r.E3_cuadre = fl.some((l) => /se paró en \d+ % por el otro no confirma; terminó por WL/.test(l));
  r.E4_etapas = arch.some((l) => / ev=ini .*tam=\d+KB/.test(l)) && arch.filter((l) => / ev=pct /.test(l)).length >= 5;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.solo_bluetooth && r.E1_para && r.E2_camb && r.E3_cuadre && r.E4_etapas && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ETAPASARCHIVO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_etapasarchivo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ETAPASARCHIVO ' + JSON.stringify({ prueba: 'etapasarchivo', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_etapasarchivo.txt'), logs.join('\n')); process.exit(1); });
