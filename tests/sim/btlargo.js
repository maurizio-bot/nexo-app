// 02-12 (diag. vivo→S24 00:24–00:25: un texto largo al S24 con su app dormida, 153 trozos, «ventanas sin ACK ×8» y pendiente hasta que el
// S24 abrió; M10c 03-12): un texto de más de 150 caracteres iba por Bluetooth en TROZOS y cada trozo pide su acuse a la APP del otro; con la app
// dormida o congelada solo contesta el NATIVO, que solo guarda y confirma mensajes ENTEROS. Ahora, si el otro no confirma ni un trozo
// en 2 ventanas, el texto que cabe en ~120 escrituras va UNA vez entero: el nativo dormido lo guarda y da la ✓✓ (lo normal, en trozos).
// A y B solo por Bluetooth (MTU 185, ritmo de radio real 40/80 ms). B guarda el teléfono (app oculta y JS congelado). A le manda 2 textos
// largos (1 500 y 8 000 caracteres):
//  C1  A ve la ✓✓ de los dos con B dormido (≤ 75 s), sin que B abra NEXO;
//  C2  B abre NEXO: los dos están en su chat, una sola vez cada uno.
// 22-12 (F-37): el nativo dormido de ahora guarda y confirma también los TROZOS. Se prueban los dos teléfonos:
//  ahora     B con F-37: los trozos se confirman, no hace falta mandar nada entero;
//  anterior  B sin actualizar (sinTrozosDormida): sigue valiendo el rescate, el texto va ENTERO una vez.
// Contraprueba: la build de antes (texto en trozos): con B dormido no hay ✓✓.
// Uso: node btlargo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [40, 80], ioDelay: 25, asymmetric: true, noL2: true, mtu: 185, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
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
async function corre(caso) {
  const r = { caso };
  logs.length = 0;
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { sinTrozosDormida: caso === 'anterior' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) return Object.assign(r, { resultado: 'FALLO', error: 'no empareja' });
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  r.enlace = await waitFor(() => !!A.win.bleInterface._bleReadyFor(idB), 60000) !== null;
  await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000);
  await sleep(2000);
  B.setActive(false); await sleep(500); nB.setFrozen(true); // B guarda el teléfono: Android congela su app
  const nlog0 = logs.length;
  const largo = (n, tag) => (tag + ' ' + 'texto largo por bluetooth a una app dormida. ').repeat(Math.ceil(n / 46)).slice(0, n).trim() + '.';
  const textos = [largo(1500, 'uno'), largo(8000, 'dos')];
  await openChatWith(A, 'B');
  for (const t of textos) { sendText(A, t); await sleep(600); }
  const tEnv = Date.now();
  r.C1_dos_acuses_s = await waitFor(async () => { const ms = await A.win.vaultLoadMessages(idB); return textos.every((t) => ms.some((m) => m.content === t && (m.status === 'delivered' || m.status === 'read'))); }, 75000);
  r.entero = logs.slice(nlog0).filter((l) => /\[A\]/.test(l) && /va ENTERO por el mismo Bluetooth/.test(l)).length;
  r.ventanas = logs.slice(nlog0).filter((l) => /\[A\]/.test(l) && /ventana|Window/i.test(l) && /timeout|sin ACK|reintento/i.test(l)).length;
  nB.setFrozen(false); B.setActive(true); await sleep(1500);
  await openChatWith(B, 'A');
  r.C2_en_b_s = await waitFor(async () => { const ms = await B.win.vaultLoadMessages(idA); return textos.every((t) => ms.filter((m) => m.content === t).length === 1); }, 30000);
  const msB = await B.win.vaultLoadMessages(idA);
  r.copias_en_b = textos.map((t) => msB.filter((m) => m.content === t).length);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch|WebSocket/.test(l)).slice(0, 5);
  const ok = r.enlace && r.C1_dos_acuses_s !== null && (caso === 'anterior' ? r.entero >= 1 : r.entero === 0) && r.C2_en_b_s !== null && r.copias_en_b.every((c) => c === 1) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  todo.push('== ' + caso, ...logs);
  A.win.close(); B.win.close();
  return r;
}
// Cada caso en su proceso, a la vez: nada compartido entre los dos pares de teléfonos y la prueba tarda la mitad
const CASO = process.argv[3], todo = [];
(async () => {
  if (CASO) {
    const r = await corre(CASO);
    fs.writeFileSync(path.join(__dirname, 'last_logs_btlargo_' + CASO + '.txt'), todo.concat(todo.length ? [] : logs).join('\n'));
    fs.writeSync(1, 'CASO ' + JSON.stringify(r) + '\n');
    process.exit(0);
  }
  const casos = await Promise.all(['ahora', 'anterior'].map((caso) => new Promise((fin) => {
    require('child_process').execFile(process.execPath, [__filename, buildDir, caso], { maxBuffer: 1 << 26 }, (e, out, err) => {
      const l = String(out).split('\n').find((x) => x.startsWith('CASO '));
      fin(l ? JSON.parse(l.slice(5)) : { caso, resultado: 'FALLO', errores: [String(err || (e && e.message)).slice(0, 300)] });
    });
  })));
  const logsDe = (c) => { const f = path.join(__dirname, 'last_logs_btlargo_' + c + '.txt'); try { const t = fs.readFileSync(f, 'utf8'); fs.unlinkSync(f); return t; } catch (e) { return ''; } };
  fs.writeFileSync(path.join(__dirname, 'last_logs_btlargo.txt'), casos.map((c) => logsDe(c.caso)).join('\n'));
  const ok = casos.every((c) => c.resultado === 'OK');
  console.log('BTLARGO ' + JSON.stringify({ prueba: 'btlargo', build: path.basename(buildDir), casos, errores: casos.flatMap((c) => c.errores || [c.error]), resultado: ok ? 'OK' : 'FALLO' }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BTLARGO ' + JSON.stringify({ prueba: 'btlargo', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_btlargo.txt'), logs.join('\n')); process.exit(1); });
