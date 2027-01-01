// F-278 (diag. del S24 29-12, 4021): un texto escrito al reabrir la app tardó 52 min con el otro teléfono al lado y el Bluetooth abierto:
// la página se durmió a los 5 s, el teléfono lo tomó a su cargo y el mensaje se supo entregado al volver a abrir.
// A (sin relés) con el enlace listo: la app detrás un rato, se abre, se escribe a los 280 ms y a los 5 s se vuelve a ocultar y se duerme.
//  → le llega a B en segundos, una sola copia, y al abrir A la ✓✓ se ve enseguida.
//  1) B a la vista; 2) B también dormido. Uso: node bandejaabierta.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, noOutboxBle: process.argv.includes('--sin-bandeja'), noOutboxDial: process.argv.includes('--sin-llamar') };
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bandejaabierta.txt'), logs.join('\n'));

(async () => {
  const sinBandeja = process.argv.includes('--sin-bandeja');
  const r = { prueba: 'bandejaabierta', build: path.basename(buildDir), sin_bandeja: sinBandeja };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { noOutboxBle: false }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; r.resultado = 'FALLO'; console.log('BANDEJAABIERTA ' + JSON.stringify(r)); save(); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  const has = async (p, from, f) => (await p.win.vaultLoadMessages(from)).some(f);
  const count = async (p, from, text) => (await p.win.vaultLoadMessages(from)).filter((m) => m.content === text && !m._own).length;
  const vaultStatus = async (p, to, text) => { const m = (await p.win.vaultLoadMessages(to)).find((x) => x.content === text && x._own); return m ? m.status : null; };
  const sinSalir = (st) => st === 'pending' || st === 'sending';
  const linked = (p, nx) => { const l = p.win.bleInterface.linkOf(nx); return !!l && l !== 'none'; };
  r.base_llega = await waitFor(() => has(B, idA, (m) => m.content === 'hola B'), 20000) !== null;
  // las claves de firma del ✓✓ ya están en los dos nativos (la app las da al conocer al contacto)
  r.claves_firma = await waitFor(() => !!(nA.ackKeys && nA.ackKeys.get(idB)) && !!(nB.ackKeys && nB.ackKeys.get(idA)), 30000) !== null;

  const caso = async (k, bDormido) => {
    const t = 'abierta-' + k;
    await waitFor(() => linked(A, idB), 60000);
    if (bDormido) { B.setActive(false); await sleep(500); nB.setFrozen(true); }
    A.setActive(false); await sleep(1200); nA.setFrozen(true); await sleep(20000); // la app detrás, la página dormida
    nA.setFrozen(false); A.setActive(true); await sleep(280);
    sendText(A, t); const t0 = Date.now();
    await sleep(4700); A.setActive(false); await sleep(1200); nA.setFrozen(true);
    r[k + '_enlace'] = nA.clients.size + nA.serverConnected.size > 0;
    r[k + '_bandeja'] = nA.outbox ? nA.outbox.items.length : -1;
    const avis = nB.notifLog.length;
    if (bDormido) { r[k + '_confirmado_nativo_s'] = await waitFor(() => !nA.outbox || nA.outbox.items.length === 0, 30000); nB.setFrozen(false); B.setActive(true); }
    const s = await waitFor(() => has(B, idA, (m) => m.content === t && !m._own), 30000);
    r[k + '_llega_s'] = s === null ? null : Math.round((Date.now() - t0) / 100) / 10;
    nA.setFrozen(false); A.setActive(true);
    r[k + '_visto_al_abrir_s'] = await waitFor(async () => ['delivered', 'read'].includes(await vaultStatus(A, idB, t)), 15000);
    await sleep(3000);
    r[k + '_copias'] = await count(B, idA, t);
  };
  await caso('v', false);
  await caso('d', true);
  r.fallan = ['base_llega', 'claves_firma', 'v_enlace', 'd_enlace'].filter((k) => r[k] !== true)
    .concat(['v_llega_s', 'd_llega_s', 'v_visto_al_abrir_s', 'd_visto_al_abrir_s', 'd_confirmado_nativo_s'].filter((k) => r[k] === null || r[k] === undefined))
    .concat(['v_copias', 'd_copias'].filter((k) => r[k] !== 1));
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('BANDEJAABIERTA ' + JSON.stringify(r));
  save();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); save(); console.log('BANDEJAABIERTA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
