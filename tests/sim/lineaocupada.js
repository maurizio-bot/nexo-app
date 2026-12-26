// F-102: con la línea del teléfono OCUPADA (bajando lo atrasado por una red muy lenta) la respuesta de los relés hace cola detrás. Eso no es un
// relé mudo ni una conexión muerta: la app lo daba por malo, cortaba la bajada, lo ponía 60 s en pausa y el texto esperaba. A y B solo por internet:
//  L1  A escribe tres textos con la bajada ocupada: ninguna reconexión «no contesta», ningún relé «no confirma», y llegan los tres;
//  L2  con las conexiones trabadas de verdad (no llega nada) se sigue reconectando y el texto llega.
// Uso: node lineaocupada.js <dir_build>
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
// La bajada de A: una sola cola para todas sus conexiones, a BPS bytes por segundo cuando LINEA.on
const LINEA = { on: false, cola: [], libre: 0, conex: new Set() }, BPS = 6000;
function lineaLenta(win) {
  const WS = win.WebSocket;
  const saca = () => { const x = LINEA.cola.shift(); if (!x) { LINEA.t = null; return; } x.f(); LINEA.t = LINEA.cola.length ? setTimeout(saca, LINEA.cola[0].b / BPS * 1000) : null; };
  const pon = (b, f) => { if (!LINEA.on && !LINEA.cola.length) { f(); return; } LINEA.cola.push({ b, f }); if (!LINEA.t) LINEA.t = setTimeout(saca, b / BPS * 1000); };
  win.WebSocket = class extends WS {
    constructor(...a) { super(...a); LINEA.conex.add(this); this.addEventListener('close', () => LINEA.conex.delete(this)); }
    set onmessage(f) { this._mio = f; super.onmessage = (e) => pon(String(e.data).length, () => { if (this._mio && this.readyState === 1) this._mio(e); }); }
    get onmessage() { return this._mio; }
  };
  LINEA.atrasa = (bytes) => { const l = Array.from(LINEA.conex).filter((w) => w.readyState === 1); for (let i = 0; i < bytes / 1000; i++) { const w = l[i % l.length], data = JSON.stringify(['EVENT', 'atrasado', { id: String(i).padStart(64, '0'), kind: 1059, content: 'x'.repeat(880) }]); pon(data.length, () => { if (w._mio && w.readyState === 1) w._mio({ data }); }); } };
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; if (name === 'A') lineaLenta(win); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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

(async () => {
  const r = { prueba: 'lineaocupada', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('LINEAOCUPADA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  await openChatWith(A, 'B');
  const got = (t) => async () => (await B.win.vaultLoadMessages(idA)).some((m) => !m._own && String(m.content).trim() === t);
  const st = (t) => async () => { const m = (await A.win.vaultLoadMessages(idB)).find((x) => x._own && String(x.content).trim() === t); return m ? m.status : null; };
  sendText(A, 'antes'); r.T0_llega_s = await waitFor(got('antes'), 30000);
  await sleep(3000);

  // ---- L1: la bajada ocupada unos 11 s ----
  const m1 = logs.length, cuenta = (re) => logs.slice(m1).filter((l) => l.includes('[A]') && re.test(l)).length;
  LINEA.on = true; LINEA.atrasa(66000);
  const textos = ['uno con la línea ocupada', 'dos con la línea ocupada', 'tres con la línea ocupada'];
  for (const t of textos) { sendText(A, t); await sleep(400); }
  r.L1_vacia_s = await waitFor(() => !LINEA.cola.length, 60000);
  await sleep(5000); // lo que tardaría en decidir que un relé está mudo
  r.L1_reconexiones = cuenta(/\[NET\] Relé .* no contesta/); r.L1_pausas = cuenta(/no confirma lo que publico/);
  r.L1_llegan = 0; for (const t of textos) if ((await waitFor(got(t), 60000)) !== null) r.L1_llegan++;
  LINEA.on = false;
  await waitFor(() => A.win.bleInterface.net._openCount() === RELAYS.length, 30000); await sleep(3000);

  // ---- L2: trabada de verdad ----
  r1.muteAll(); r2.muteAll();
  r.L2_B = (await freshB(B)) !== null; await sleep(1000);
  const m2 = logs.length; sendText(A, 'trabada de verdad');
  r.L2_llega = (await waitFor(got('trabada de verdad'), 60000)) !== null;
  r.L2_reconecta = logs.slice(m2).some((l) => /\[A\] warn: \[NET\] Relé .* no contesta/.test(l));

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.T0_llega_s !== null && r.L1_vacia_s !== null && r.L1_reconexiones === 0 && r.L1_pausas === 0 && r.L1_llegan === 3 && r.L2_B && r.L2_llega && r.L2_reconecta && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('LINEAOCUPADA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_lineaocupada.txt'), logs.join('\n'));
  shutdown(A); shutdown(B); await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('LINEAOCUPADA ' + JSON.stringify({ prueba: 'lineaocupada', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_lineaocupada.txt'), logs.join('\n')); process.exit(1); });
