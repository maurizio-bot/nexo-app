// F-233 (dueño 27-12, con captura: datos móviles y el otro fuera del alcance del Bluetooth): lo contestado en un aviso con la app CERRADA, por INTERNET.
//  1) dos respuestas seguidas llegan en el momento y en orden, sin abrir la app;
//  2) sin red, dos más esperan en el teléfono y salen al volver la red, en orden y sin abrir la app;
//  3) al abrir la app no se repite nada y quedan en su chat, con el id que puso el teléfono.
// La subida es la del nativo (netbg_mock.pumpOutbox, gemelo de NetBg.pumpOutbox) y el cifrado, el gemelo de RespLlaves.kt. Uso: node respinternet.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { pumpOutbox } = require('./netbg_mock');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_respinternet.txt'), logs.join('\n'));

(async () => {
  const r = { prueba: 'respinternet', build: path.basename(buildDir) }, r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB), idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('RESPINTERNET ' + JSON.stringify(r)); save(); process.exit(ok ? 0 : 1); };
  A.win.bleInterface.togglePanel(); const par = await addFound(A, 'B'); A.win.bleInterface.togglePanel(); if (!par) { r.error = 'no empareja'; fin(false); }
  const tiene = async (p, id, t) => (await p.win.vaultLoadMessages(id)).some((m) => m.content === t);
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await waitFor(() => tiene(B, idA, 'hola B'), 20000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(() => tiene(A, idB, 'hola A'), 20000);
  radio.block(nA, nB); A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick(); // el Bluetooth ya no llega: solo internet
  r.internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  A.setActive(false); r.llaves_s = await waitFor(() => { const q = nA._respLl().quedan()[idB]; return q && q.n >= 4; }, 15000);
  A.win.bleInterface.net._closeAll(); A.win.close(); nA.destroyActivity(); await sleep(500); // la app, cerrada: solo queda el servicio
  let red = true, sube = false; const reloj = setInterval(async () => { if (!red || sube || !((nA.outbox && nA.outbox.items) || []).some((x) => !x.okAt)) return; sube = true; try { await pumpOutbox(nA); } catch (e) { r.sube_error = String(e && e.message); } sube = false; }, 300);
  const enB = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && /^R\d/.test(String(m.content))).map((m) => m.content).join();
  const ids = ['R1 ya', 'R2 entrando'].map((t) => nA.tocaResponder(idB, t));
  r.dos_s = await waitFor(async () => (await enB()) === 'R1 ya,R2 entrando', 20000);
  red = false; ['R3 sin red', 'R4 tampoco'].forEach((t) => ids.push(nA.tocaResponder(idB, t))); await sleep(4000); r.sin_red = await enB();
  red = true; r.vuelve_s = await waitFor(async () => (await enB()) === 'R1 ya,R2 entrando,R3 sin red,R4 tampoco', 20000); r.app_cerrada = nA.destroyed === true;
  r.por_bluetooth = nA.stats.outboxBle || 0; clearInterval(reloj); await sleep(500);
  nA.load(); A = await boot('A', nA); await waitFor(() => !nA._pend().resp.size, 30000); await sleep(4000);
  r.al_abrir = await enB(); r.en_A = (await A.win.vaultLoadMessages(idB)).filter((m) => m._own && /^R\d/.test(String(m.content))).map((m) => m.msgId).join() === ids.join();
  fin(r.internet_s !== null && r.llaves_s !== null && r.dos_s !== null && r.sin_red === 'R1 ya,R2 entrando' && r.vuelve_s !== null && r.app_cerrada && r.por_bluetooth === 0 && r.al_abrir === 'R1 ya,R2 entrando,R3 sin red,R4 tampoco' && r.en_A);
})().catch((e) => { console.log('RESPINTERNET ' + JSON.stringify({ prueba: 'respinternet', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); save(); process.exit(1); });
