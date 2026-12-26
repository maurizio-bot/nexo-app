// F-215 (dueño 26-12), lo que quedaba dicho al cerrar el relevo: un contacto con el reloj ATRASADO más que el margen (2 min) y del que hace horas que no
// se oye nada. HECHO: a cada relé se le pide «desde» la fecha de lo último abierto, y el relé aplica ese «desde» también a lo que llega EN VIVO: lo que él
// escribe lleva una hora anterior y no lo entrega. Dos apps reales (jsdom) con dos relés locales; el reloj de A va 10 min atrás.
//  L1 hueco:  A escribe mientras B no está conectado (el cambio de manos) y B vuelve: ¿llega y en cuánto? No escribe nada más.
//  L2 vivo:   recién vuelto B, A escribe con B delante: llega en vivo.
//  L3 una vez: nada repetido en el chat.
// Imprime RELOJATRAS {json}. Uso: node relojatras.js <dir_build> [segundos de espera]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
function instrument(native, pl, who) {
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  if (who !== 'A') return;
  const oS = pl.saveToFile;
  pl.saveToFile = (a) => { const len = String((a && a.content) || '').length; return oS(a); };
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); instrument(native, pl, name);
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
function pickFile(p, name, b) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]'));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function setVisible(p, vis) {
  const d = p.win.document; p._vis = vis ? 'visible' : 'hidden';
  if (!p._visDef) { Object.defineProperty(d, 'visibilityState', { configurable: true, get: () => p._vis }); Object.defineProperty(d, 'hidden', { configurable: true, get: () => p._vis === 'hidden' }); p._visDef = true; }
  d.dispatchEvent(new p.win.Event('visibilitychange'));
}
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }
async function freshB(B) { const net = B.win.bleInterface.net; net._closeAll(); await sleep(300); net.relays.forEach((rl) => { rl.retryAt = 0; }); await net.tick(); return waitFor(() => net._openCount() === RELAYS.length, 20000); }

const ATRAS = 10 * 60000, TOPE = (Number(process.argv[3]) || 45) * 1000;
(async () => {
  const r = { prueba: 'relojatras', build: path.basename(buildDir) };
  const r1 = new NostrRelay({ honraLimit: true }), r2 = new NostrRelay({ honraLimit: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) throw new Error('no empareja');
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB); A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  const mios = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && String(m.content).trim() === t).length;
  const got = (t) => async () => (await mios(t)) > 0;
  sendText(A, 'antes'); r.antes_llega_s = await waitFor(got('antes'), 30000);
  const netB = B.win.bleInterface.net, realConnect = netB._connect;
  const olvida = () => { delete netB.state.lagS; delete netB.state.lagAt; }; // hace más de 12 h que no llega nada con retraso
  // L1: B sin conexión, A (ahora con el reloj 10 min atrás) escribe
  netB._connect = function () {}; shutdown(B); await sleep(500);
  const deA = A.win.Date.now.bind(A.win.Date); A.win.Date.now = () => deA() - ATRAS;
  const n0 = r1.events.length; sendText(A, 'hueco'); r.hueco_en_el_rele = await waitFor(() => r1.events.length > n0, 10000) !== null; await sleep(1500);
  olvida(); netB._connect = realConnect; netB.relays.forEach((rl) => { rl.retryAt = 0; }); await netB.tick();
  r.b_vuelve_s = await waitFor(() => netB._openCount() === 2, 20000);
  r.hueco_llega_s = await waitFor(got('hueco'), TOPE);
  // L2: otra vuelta, sin nada en el hueco, y escribe con B ya delante
  shutdown(B); await sleep(500); olvida(); netB.relays.forEach((rl) => { rl.retryAt = 0; }); await netB.tick(); await waitFor(() => netB._openCount() === 2, 20000); await sleep(1500);
  sendText(A, 'vivo'); r.vivo_llega_s = await waitFor(got('vivo'), TOPE);
  await sleep(1500); r.veces = [await mios('hueco'), await mios('vivo')];
  r.reqs = (r1.reqLog || []).slice(-1).map((q) => q.filters.map((f) => ({ since: f.since && Math.round(Date.now() / 1000 - f.since), limit: f.limit, n: (f['#p'] || f.authors || []).length })));
  const ok = r.antes_llega_s !== null && r.hueco_en_el_rele && r.hueco_llega_s !== null && r.vivo_llega_s !== null && r.vivo_llega_s <= 10 && r.veces.join() === '1,1';
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RELOJATRAS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_relojatras.txt'), logs.join('\n'));
  shutdown(A); shutdown(B); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('RELOJATRAS ' + JSON.stringify({ prueba: 'relojatras', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); fs.writeFileSync(path.join(__dirname, 'last_logs_relojatras.txt'), logs.join('\n')); process.exit(1); });
