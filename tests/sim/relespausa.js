// F-158 (medido con cargarele.js, 24-12): con TODOS los relés diciendo «limitado», cada uno queda en pausa 20 s (40, 80… si repite). El texto
// queda pendiente y, al acabar la pausa, nada lo despertaba: esperaba al repaso general. A y B solo por internet, 3 relés locales:
//  P1  los 3 limitan 5 s mientras A manda 4 textos; ya aceptan. Al acabar la pausa (20 s) los 4 llegan solos, en ≤ 10 s, una vez y en orden
//  P2  durante la pausa no le llega a ningún relé NADA de lo pendiente (la condición: no cargar al que limita)
// Uso: node relespausa.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let CFG = { pubs: [], own: [] };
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
    beforeParse(win) { win.NEXO_NET_RELAYS = CFG.pubs.map((u) => u + '/?p=' + name); win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = CFG.own; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendFile(p, name, bytes, seed) {
  const b = Buffer.alloc(bytes); let x = seed; for (let i = 0; i < b.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x & 255; }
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
async function waitFor(fn, ms, every) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(every || 100); } return null; }
function shutdown(p) {
  try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {}
  try { clearInterval(p.win.bleInterface.net._timer); } catch (e) {}
  p.win.close(); p.native.destroyActivity();
}
const net = (p) => p.win.bleInterface.net;
const sees = (p, nx) => !!(net(p) && net(p).canReach(nx));
// conexiones con la suscripción del buzón (públicas y la propia)
const subs = (p) => { const o = { pub: 0, own: 0, open: 0 }; net(p).relays.forEach((r, u) => { if (!r.open || r.gw) return; if (CFG.own.indexOf(u) >= 0) { if (r.sub) o.own++; return; } o.open++; if (r.sub) o.pub++; }); return o; };
async function hasText(p, from, x) { return (await p.win.vaultLoadMessages(from)).some((m) => m.content === x); }

(async () => {
  const r = { prueba: 'relespausa' }; let limita = false;
  const NO = 'rate-limited: slow down';
  const rs = [0, 1, 2].map(() => new NostrRelay({ latencyMs: 60, refuse: () => (limita ? NO : null) }));
  for (const x of rs) CFG.pubs.push(await x.start());
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB), idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const par = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (par) { await openChatWith(A, 'B'); sendText(A, 'hola B'); }
  r.en_linea_s = par ? await waitFor(() => sees(A, idB) && sees(B, idA), 40000) : null;
  radio.block(nA, nB); await sleep(6000);
  sendText(A, 'antes'); r.antes_s = await waitFor(() => hasText(B, idA, 'antes'), 15000);
  const T = ['uno', 'dos', 'tres', 'cuatro'], t0 = Date.now(); limita = true;
  for (const x of T) { sendText(A, x); await sleep(700); }
  const pausa = () => Array.from(net(A).relays.values()).filter((x) => x.open && !x.gw), enPausa = () => pausa().length === 3 && pausa().every((x) => net(A).relayCooling(x));
  r.P0_todos_en_pausa = (await waitFor(enPausa, 5000)) !== null;
  const hasta = Math.min(...pausa().map((x) => x.coolUntil || 0)); r.pausa_s = Math.round((hasta - t0) / 1000);
  await sleep(Math.max(0, t0 + 5000 - Date.now())); limita = false; // los relés ya aceptan; A aún no lo sabe
  const todos = async () => { const l = (await B.win.vaultLoadMessages(idA)).map((m) => m.content); return T.every((x) => l.includes(x)); };
  await waitFor(async () => Date.now() >= hasta || (await todos()), 60000); r.P2_nada_antes_de_tiempo = !(await todos());
  const f = await waitFor(todos, 150000); r.tras_la_pausa_s = f;
  r.P1_llegan_al_acabar = f !== null && f <= 10;
  await sleep(3000); const l = (await B.win.vaultLoadMessages(idA)).map((m) => m.content).filter((x) => T.includes(x));
  r.P1b_una_vez_en_orden = l.join() === T.join();
  r.resultado = Object.keys(r).filter((k) => /^P\d/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  fs.writeFileSync(path.join(__dirname, 'last_logs_relespausa.txt'), JSON.stringify(r) + '\n' + logs.join('\n'));
  console.log('RELESPAUSA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RELESPAUSA ' + JSON.stringify({ prueba: 'relespausa', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
