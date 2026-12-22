// SEG-K (22-12, #79): un mensaje pendiente que el teléfono ya tiene cifrado para un contacto, y ese contacto cambia de clave (la acepto en su
// chat). La copia cifrada con la clave de antes no se queda en la bandeja del teléfono, y el mensaje se vuelve a cifrar para la nueva.
//  K1 la bandeja tiene el mensaje; K2 al aceptar la clave nueva esa copia ya no está; K3 el mensaje sigue pendiente en el chat (no se pierde) y sale
//     cifrado para la nueva cuando ese teléfono salude.
//  Con «vuelo»: la clave cambia mientras la app está dejando la lista en el teléfono (la vuelta ya llevaba la copia vieja).
// Uso: node bandejaclave.js <dir_build> [vuelo]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
require('./srcmod');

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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bandejaclave.txt'), logs.join('\n'));

(async () => {
  const r = { prueba: 'bandejaclave' }, ok = {};
  const r1 = new NostrRelay(); RELAYS = [await r1.start()];
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]), bi = A.win.bleInterface, idB = B.win.bleInterface.localNexoId.toLowerCase();
  bi.togglePanel(); const par = await addFound(A, 'B'); bi.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  // otro teléfono con la misma cuenta y otra clave: un tercer equipo presta su identidad y su paquete de claves
  const nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, base, { wifi: 'otra' })); radio.add(nC); nC.load(); radio.block(nA, nC); radio.block(nB, nC);
  const C = await boot('C', nC);
  radio.block(nA, nB); B.win.close(); nB.destroyActivity(); await r1.stop();
  bi.net.relays.forEach((rl) => { try { if (rl.ws) rl.ws.close(); } catch (e) {} rl.open = false; rl.ws = null; rl.retryAt = Date.now() + 9e6; });
  await sleep(500);
  sendText(A, 'pendiente K'); await sleep(1500);
  const vuelo = process.argv[3] === 'vuelo', pl = A.win.Capacitor.Plugins.NexoBLE, set0 = pl.netOutboxSet; r.vuelo = vuelo;
  let suelta = null, retenido = null;
  if (vuelo) pl.netOutboxSet = async (a) => { const x = ((a && a.items) || []).find((y) => y.nx === idB); if (x && !retenido) { retenido = x; await new Promise((ok2) => { suelta = ok2; }); } return set0.call(pl, a); };
  A.setActive(false);
  const item = () => ((nA.outbox && nA.outbox.items) || []).find((x) => x.nx === idB);
  await waitFor(() => !!item() || !!retenido, 15000);
  const viejo = item() || retenido; ok.K1_en_la_bandeja = !!par && !!viejo;
  if (!vuelo) A.setActive(true);
  const pkC = JSON.parse(nC.files.get('nexo_e2e_identity.json')).pub;
  bi._noteSenderKey(idB, pkC); // lo que hace el saludo de ese teléfono
  bi.acceptContactKey(idB);    // el botón «Aceptar» de su chat
  if (vuelo) { await sleep(600); suelta(); await sleep(3000); } // la lista vieja llega al teléfono después del cambio
  const fuera = await waitFor(() => { const x = item(); return !x || x.p !== (viejo || {}).p; }, 8000);
  ok.K2_la_copia_vieja_no_sigue = fuera !== null;
  const m = (await A.win.vaultLoadMessages(idB)).find((x) => x.content === 'pendiente K');
  ok.K3_sigue_pendiente = !!m && ['pending', 'sending'].includes(m.status);
  r.ok = ok; r.fallan = Object.keys(ok).filter((k) => !ok[k]); r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('BANDEJACLAVE ' + JSON.stringify(r)); save(); process.exit(r.fallan.length ? 1 : 0);
})().catch((e) => { console.log('BANDEJACLAVE ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) })); save(); process.exit(1); });
