// F-36, bordes (lectura en frío 22-12): entregar un archivo grande al teléfono tarda (tandas, disco lento) y mientras:
//  1) un TEXTO escrito a la vez no espera detrás: con el teléfono bloqueado enseguida, el texto ya está en la bandeja;
//  2) BORRARLO a mitad de la entrega la corta: no entra nunca en la bandeja y no deja trozos en el disco.
// Uso: node bandejagrande2.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { pumpOutbox } = require('./netbg_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, noOutboxBig: process.argv.includes('--sin-grandes') };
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
      try { Object.keys(native.ls || {}).forEach((k) => win.localStorage.setItem(k, native.ls[k])); } catch (e) {} // el del teléfono sigue tras cerrar y reabrir (en jsdom cada ventana empieza vacía)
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
async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b;
}
function cierra(p) { const ls = {}; for (let i = 0; i < p.win.localStorage.length; i++) { const k = p.win.localStorage.key(i); ls[k] = p.win.localStorage.getItem(k); } p.native.ls = ls; p.win.close(); }
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bandejagrande2.txt'), logs.join('\n'));

(async () => {
  const r = { prueba: 'bandejagrande2', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const NUMS = [], BOOLS = [];
  const ok = (k, v) => { r[k] = v; BOOLS.push(k); }, num = (k, v) => { r[k] = v; NUMS.push(k); };
  const fin = () => {
    r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar|Puntero rechazado|BLOB_HASH|BLOB_GCM/.test(l)).slice(0, 3);
    r.fallan = (r.fallan || []).concat(BOOLS.filter((k) => r[k] !== true), NUMS.filter((k) => r[k] === null || r[k] === undefined), r.errores.length ? ['errores'] : []);
    r.resultado = r.fallan.length ? 'FALLO' : 'OK'; console.log('BANDEJAGRANDE2 ' + JSON.stringify(r)); save(); process.exit(r.resultado === 'OK' ? 0 : 1);
  };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.fallan = ['no empareja']; return fin(); }
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A');
  await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);
  radio.block(nA, nB); // cada uno a su casa: sin Bluetooth
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  num('en_linea_s', await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000));
  const got = async (buf) => (await B.win.vaultLoadMessages(idA)).filter((m) => m.attachmentType && !m._own && (m.attachmentPayload || nB.files.get(m.attachmentRef)) === buf.toString('base64')).length;
  const own = async (name) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.attachmentType && ((m.attachmentMeta || {}).name === name || String(m.content || '').indexOf(name) >= 0));
  const ownId = async (name) => { await waitFor(async () => !!(await own(name)), 20000); const m = await own(name); return m && (m.msgId || m.messageId || m.id); };
  const confirmado = (name) => waitFor(async () => { const m = await own(name); return !!m && ['delivered', 'read'].includes(m.status); }, 120000);
  const cutNet = (p) => { const net = p.win.bleInterface.net; net.relays.forEach((rl) => { try { if (rl.ws) rl.ws.close(); } catch (e) {} }); return sleep(400).then(() => { net.relays.forEach((rl) => { rl.open = false; rl.ws = null; rl.retryAt = Date.now() + 9e6; }); }); };
  const holdNet = (p) => { p.win.bleInterface.net.relays.forEach((rl) => { if (!rl.open) rl.retryAt = Date.now() + 9e6; }); };

  const enBandeja = (id) => !!nA.outbox && nA.outbox.items.some((x) => x.id === id);
  await cutNet(A);
  nA.opts.outboxPutMs = 700;
  // 1) texto junto a un grande
  await sendFile(A, 'lento_uno.bin', 2500000); const id1 = await ownId('lento_uno.bin');
  num('t_empieza_s', await waitFor(() => !!(nA.bigChunks && nA.bigChunks.get(id1)), 20000));
  sendText(A, 'texto al lado');
  let idT = null; await waitFor(async () => { const m = (await A.win.vaultLoadMessages(idB)).find((x) => x.content === 'texto al lado'); idT = m && (m.msgId || m.messageId || m.id); return !!idT; }, 10000);
  A.setActive(false); holdNet(A);
  const antes = await waitFor(() => enBandeja(idT) || enBandeja(id1), 20000);
  r.t_texto_s = antes; ok('t_texto_no_espera_al_grande', enBandeja(idT) && !enBandeja(id1));
  num('t_grande_entra_s', await waitFor(() => enBandeja(id1), 40000)); ok('t_texto_sigue', enBandeja(idT));
  // 2) borrar a mitad de la entrega (lo mismo que hace «Eliminar para mí»: chat_actions._deleteForMe)
  A.setActive(true); holdNet(A);
  await sendFile(A, 'lento_dos.bin', 2000000); const id2 = await ownId('lento_dos.bin');
  num('b_a_medias_s', await waitFor(() => { const g = nA.bigChunks && nA.bigChunks.get(id2); return !!g && g.length >= 16; }, 30000));
  A.win.bleInterface._outboxDrop(id2, true); await A.win.vaultDeleteMessage(idB, id2);
  A.setActive(false); holdNet(A);
  let entro = false; const t0 = Date.now();
  while (Date.now() - t0 < 9000) { if (enBandeja(id2)) entro = true; await sleep(100); }
  ok('b_borrado_no_entra', !entro); ok('b_sin_trozos_en_el_disco', !nA.bigChunks.has(id2)); ok('b_lo_demas_sigue', enBandeja(id1) && enBandeja(idT));
  fin();
})().catch((e) => { console.error('FALLO:', e.stack); save(); console.log('BANDEJAGRANDE2 ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
