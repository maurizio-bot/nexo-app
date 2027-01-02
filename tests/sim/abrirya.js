// F-292 (dueño 1-01: «llega la notificación… pero en el chat se tardan en aparecer… si ya había llegado, debe de estar ahí presente, no cargar después»).
// S24 1-01 13:27:48, 151 sobres guardados por el teléfono: el primer texto a los 1,9 s de volver y el último de 16 a los 4,7 s. Dos causas: los textos
// esperaban detrás de saludos y demás, y cada uno esperaba a que el cifrado del anterior se guardara en disco (dos escrituras, ~180 ms).
// Prueba: B con el chat de A abierto, a segundo plano; llegan muchos saludos y luego 16 textos; escribir el estado del cifrado cuesta 90 ms por archivo;
// B vuelve sin relés. Los 16, en orden, en menos de 1,2 s; el cifrado queda guardado en disco antes de la ✓✓.
// Uso: node abrirya.js <dir_build>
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
  const oS = pl.saveToFile;
  pl.saveToFile = (a) => { const f = String((a && a.filename) || ''); if (!/^nexo_ratchet/.test(f) || !native.lento) return oS(a); native.escr = (native.escr || 0) + 1; return sleep(90).then(() => oS(a)); };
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

(async () => {
  const r = { prueba: 'abrirya', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('ABRIRYA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  const got = (t) => async () => (await B.win.vaultLoadMessages(idA)).some((m) => !m._own && String(m.content).trim() === t);
  await openChatWith(A, 'B'); sendText(A, 'antes'); r.antes_llega_s = await waitFor(got('antes'), 30000);
  await openChatWith(B, 'A');
  setVisible(B, false); shutdown(B);
  const netB = B.win.bleInterface.net, realConnect = netB._connect; netB._connect = function () {};
  await sleep(1000);
  const k1 = r1.events.length, k2 = r2.events.length, netA = A.win.bleInterface.net;
  for (let i = 0; i < 120; i++) { try { await netA._hello(idB, 1); } catch (e) {} await sleep(15); }
  await sleep(1500);
  const n1 = r1.events.length, n2 = r2.events.length;
  const textos = Array.from({ length: 16 }, (_, k) => 'texto ' + String(k + 1).padStart(2, '0'));
  for (const t of textos) { sendText(A, t); await sleep(250); }
  await sleep(4000);
  const ids = new Set(), evs = [], mete = (l, av) => l.forEach((e) => { if (e && !ids.has(e.id)) { ids.add(e.id); evs.push(JSON.stringify(e).slice(0, -1) + ',"_rx":' + Date.now() + (av ? ',"_av":1' : '') + '}'); } });
  const esAviso = (e) => avisos.has(e.id);
  // como NetBg.onEvent: lleva la marca lo que da aviso (un mensaje con «n» dentro del sobre)
  const avisos = new Set(), todos = r1.events.slice(k1).concat(r2.events.slice(k2));
  for (const e of todos) { const o = await netB._open(idA, e.content); if (o && (o.n || (Array.isArray(o.pp) && o.pp.some((x) => x && x.n)))) avisos.add(e.id); }
  [r1.events.slice(k1, n1), r2.events.slice(k2, n2), r1.events.slice(n1), r2.events.slice(n2)].forEach((l) => l.forEach((e) => mete([e], esAviso(e))));
  r.sobres = evs.length; r.con_aviso = avisos.size;
  await r1.stop(); await r2.stop();
  nB.netBgInbox = evs; nB.lento = true; nB.escr = 0;
  const enChat = () => Array.from(B.win.document.querySelectorAll('#messages-container .message')).map((e) => (/texto \d\d/.exec(e.textContent || '') || [''])[0]).filter(Boolean);
  const t0 = Date.now(); netB._connect = realConnect;
  setVisible(B, true);
  let primero = null, ultimo = null;
  while (Date.now() - t0 < 15000 && ultimo === null) { const n = new Set(enChat()).size; if (n && primero === null) primero = Date.now() - t0; if (n >= textos.length) ultimo = Date.now() - t0; await sleep(10); }
  r.primero_ms = primero; r.ultimo_ms = ultimo; r.escrituras_cifrado = nB.escr;
  await sleep(2500);
  r.en_orden = enChat().join() === textos.join();
  r.guardados = (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && textos.includes(String(m.content).trim())).length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.antes_llega_s !== null && r.sobres >= 60 && r.con_aviso >= 1 && ultimo !== null && ultimo <= 1200 && r.en_orden && r.guardados === 16 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ABRIRYA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_abrirya.txt'), logs.join('\n'));
  shutdown(A); shutdown(B);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ABRIRYA ' + JSON.stringify({ prueba: 'abrirya', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); process.exit(1); });
