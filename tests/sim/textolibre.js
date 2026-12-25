// F-162 (resto): con todos los relés a los que puede ir un texto en pausa por ritmo, el texto no espera la pausa entera (20 s) ni al archivo.
// Dos apps de verdad con reparto por pares y tres relés locales; A manda un archivo y cuatro textos en cada tramo. Los relés rechazan 4 s y se reponen.
//  L1-L3  acepta un relé y rechazan los otros dos (así le toca a cada par): los textos llegan antes de que acabe la pausa, una vez cada uno
//  L4     rechazan los tres: igual
//  L5     rechazan los tres y dicen «slow down»: en esa pausa no sale NINGÚN texto hacia ellos
//  L6     rechazan los tres sin reponerse: dos pruebas por pausa entre todos
//  L7     a la prueba le contestan «slow down»: no hay segunda
// Uso: node textolibre.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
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
    beforeParse(win) { win.NEXO_NET_RELAYS = CFG.pubs.slice(); win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = CFG.own; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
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


const esPesado = (ev) => ev.kind === 1064 || String(ev.content || '').length >= 4000, NO = 'rate-limited: servidor ocupado';
(async () => {
  const r = { prueba: 'textolibre' }; let rechaza = [], dice = NO, desde = 0; const visto = [], CORTO = 4000; let dura = CORTO; // rechazan esos relés, dura ms desde su primer «no»
  const rs = [0, 1, 2].map((i) => new NostrRelay({ connectDelayMs: 200, latencyMs: 100, refuse: (ev) => { let n = rechaza.includes(i); if (n && !desde) desde = Date.now(); if (n && dice === NO && Date.now() - desde > dura) n = false; visto.push([Date.now(), i, ev.kind === 1059 && !esPesado(ev) ? 'texto' : 'otro', n]); return n ? dice : null; } }));
  for (const x of rs) CFG.pubs.push(await x.start());
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB), net = A.win.bleInterface.net, idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); r.empareja = await addFound(A, 'B'); A.win.bleInterface.togglePanel(); await openChatWith(A, 'B'); sendText(A, 'hola B');
  r.en_linea_s = await waitFor(() => net.canReach(idB) && B.win.bleInterface.net.canReach(idA), 40000);
  radio.block(nA, nB); r.reparto_s = await waitFor(() => net._repToV(idB) && (net.peerReads(idB) || []).length === 3, 40000);
  const deA = [], manda = net._send; // lo que A manda a un relé que ya tiene en pausa
  net._send = function (x, arr) { const ev = arr[0] === 'EVENT' && arr[1]; if (ev && ev.kind === 1059 && !esPesado(ev) && x.coolUntil > Date.now() && Date.now() - x.limitAt > 1500) deA.push(Date.now()); return manda.call(this, x, arr); };
  const calma = async () => { rechaza = []; desde = 0; [A, B].forEach((p) => p.win.bleInterface.net.relays.forEach((x) => { x.coolUntil = 0; x.limitKind = ''; x.sonda = null; })); await sleep(3000); };
  const tramo = async (t, quienes, msg, archivo) => {
    await calma(); rechaza = quienes; dice = msg; const v0 = visto.length, d0 = deA.length, sale = new Map(), llega = new Map();
    if (archivo) { await sendFile(A, 'grande' + t + '.bin', 300 * 1024, 7 + t); await waitFor(() => desde > 0, 15000); }
    const mira = async () => { (await B.win.vaultLoadMessages(idA)).forEach((m) => { if (sale.has(m.content) && !llega.has(m.content)) llega.set(m.content, Date.now() - sale.get(m.content)); }); return llega.size === 4; };
    for (let i = 0; i < 4; i++) { const x = 'texto ' + t + '-' + i; sale.set(x, Date.now()); sendText(A, x); for (let k = 0; k < 6; k++) { await sleep(100); await mira(); } }
    if (msg === NO) await waitFor(mira, 60000); else await sleep(11000);
    const v = visto.slice(v0).filter((q) => q[2] === 'texto' && q[3]), pausas = [A, B].map((p) => Math.max(...Array.from(p.win.bleInterface.net.relays.values()).map((x) => x.limitAt || 0)));
    const cuantos = (await B.win.vaultLoadMessages(idA)).filter((m) => sale.has(m.content)).length;
    return { ms: Array.from(llega.values()), no_a_textos: v.length, tarde: deA.length - d0, copias: cuantos, pausas: pausas.map((x) => x - desde) };
  };
  const bien = (x) => x.ms.length === 4 && Math.max(...x.ms) < 14000 && x.copias === 4;
  for (let k = 0; k < 3; k++) { r['L' + (k + 1) + '_info'] = await tramo(k, [0, 1, 2].filter((i) => i !== k), NO, true); r['L' + (k + 1)] = bien(r['L' + (k + 1) + '_info']); }
  r.L4_info = await tramo(3, [0, 1, 2], NO, false); r.L4 = bien(r.L4_info);
  r.L5_info = await tramo(4, [0, 1, 2], 'rate-limited: slow down', false); r.L5 = r.L5_info.no_a_textos > 0 && r.L5_info.tarde === 0;
  dura = 1e9; const des0 = logs.filter((l) => /se prueba ahora/.test(l)).length; r.L6_info = await tramo(5, [0, 1, 2], NO + ' ', false); r.L6 = r.L6_info.tarde === 2; // dos por pausa
  r.L6_info.despierta = logs.filter((l) => /se prueba ahora/.test(l)).length - des0; r.L6 = r.L6 && r.L6_info.despierta <= 16; // ocho por teléfono y pausa
  setTimeout(() => { dice = 'rate-limited: slow down'; }, 3000 + 2000); r.L7_info = await tramo(6, [0, 1, 2], NO + '  ', false); r.L7 = r.L7_info.tarde === 1; // a la prueba le dijo «slow down»
  r.resultado = r.reparto_s !== null && ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('TEXTOLIBRE ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_textolibre.txt'), 'TEXTOLIBRE ' + JSON.stringify(r) + '\n' + logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('TEXTOLIBRE ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e) })); process.exit(1); });
