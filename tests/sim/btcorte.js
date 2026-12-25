// F-187 (salió midiendo F-101, 25-12): un texto que ya salió por Bluetooth y espera su acuse cuando el enlace se corta seguía esperando por el
// enlace muerto (5 reintentos, unos 12 s; llegó a los 19 s) aunque el contacto estuviera en línea por internet.
// Escenario: A y B en Bluetooth y en internet. A escribe un texto corto, sale por Bluetooth y se pierde; se corta el Bluetooth. En cuanto la app
// sabe del corte, ese texto va por internet: sin otro reintento por el enlace caído, y a B le llega una sola vez.
// Sin plazos: se mira el camino del texto cuando la app apunta el corte, no cuánto tarda.
// Uso: node btcorte.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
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
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); const oS = pl.sendMessage;
      // el Bluetooth «mudo»: con swallow activo, lo grande que A escribe por Bluetooth (trozos del texto) no llega; lo chico (pings, acks) sí
      pl.sendMessage = (a) => { const s = String((a && (a.message || a.data || a.content)) || ''); if (native.swallow && s.length > 250) { native.swallowed = (native.swallowed || 0) + 1; return Promise.resolve({ success: true }); } return oS(a); };
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  return { name, native, win };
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
(async () => {
  const r = { prueba: 'btcorte', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const ports = RELAYS.map((u) => Number(u.split(':').pop()));
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa', noTor: true })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { noTor: true }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('BTCORTE ' + JSON.stringify({ prueba: 'btcorte', resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  const netA = () => A.win.bleInterface.net;
  netA().tick(); B.win.bleInterface.net.tick();
  r.bt_y_internet = await waitFor(() => !!A.win.bleInterface._bleReadyFor(idB) && netA().canReach(idB), 60000) !== null;
  await openChatWith(A, 'B');
  nA.swallow = true; // el Bluetooth de A se traga el texto: sale y no llega
  const texto = 'texto en vuelo al cortarse el bluetooth', antes = new Set(A.win.bleInterface.ackSystem.pendingAcks.keys());
  sendText(A, texto);
  const pend = A.win.bleInterface.ackSystem.pendingAcks; let e = null;
  await waitFor(() => { pend.forEach((x, k) => { if (!antes.has(k) && !x.raw && !x.quiet) e = x; }); return !!(e && nA.swallowed); }, 20000);
  r.sale_por = e ? String(e.deviceId) : null;
  const esBt = (d) => !!d && !/^(net|lan)/i.test(String(d));
  const corte = logs.length;
  radio.block(nA, nB); // desde aquí, solo internet
  const caido = () => logs.findIndex((l, i) => i >= corte && /\[A\]/.test(l) && /Enlace nx\w+ \(\w+\) desconectado/.test(l));
  let k = -1; for (let i = 0; i < 3000 && k < 0; i++) { k = caido(); if (k < 0) await sleep(10); }
  r.corte_visto = k >= 0;
  await waitFor(() => !A.win.bleInterface._bleReadyFor(idB), 20000);
  r.va_por = e ? (e.done || !pend.has(e.msgId) ? 'ya entregado' : String(e.deviceId)) : null;
  r.llega_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === texto), 60000);
  r.reintentos_tras_corte = e ? logs.slice(k).filter((l) => /\[A\]/.test(l) && l.includes('ACK timeout msgId=' + e.msgId)).length : null;
  r.dos_palomitas = await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === texto && /delivered|read/.test(m.status)), 60000) !== null;
  r.copias = (await B.win.vaultLoadMessages(idA)).filter((m) => m.content === texto).length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch|WebSocket/.test(l)).slice(0, 5);
  const ok = r.bt_y_internet && esBt(r.sale_por) && r.corte_visto && !esBt(r.va_por) && r.llega_s !== null && r.dos_palomitas && r.copias === 1 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BTCORTE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_btcorte.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BTCORTE ' + JSON.stringify({ prueba: 'btcorte', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_btcorte.txt'), logs.join('\n')); process.exit(1); });
