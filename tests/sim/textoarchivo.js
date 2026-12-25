// F-162 (medido con cargarele.js, 24-12: textos de 0,4 s a 26–42 s mientras se manda un archivo con los relés al tope): el «rate-limited» a un TROZO
// de archivo ponía al relé en pausa para todo y los textos esperaban con él.
//  R1  por la app de verdad: A manda un archivo a B, los relés rechazan los trozos por ritmo y A escribe 4 textos: llegan en < 5 s, y con ✓✓
//  Con NetLink de verdad y relés de prueba:
//  R2  tras el «no» a lo pesado sale UN mensaje de prueba; lo acepta → los siguientes salen; lo pesado sigue en pausa, sin mandarle nada
//  R3  también rechaza el mensaje: UN rechazo más por relé y por pausa, y nada más hasta que acabe; la pausa no se alarga
//  R4  si el relé dice cuánto esperar, se respeta para todo: ningún mensaje de prueba
//  R5  el «no» fue a un mensaje: pausa entera, sin prueba (como antes)     R6  con otro relé libre, el mensaje va por ese; el que limita no recibe nada
//  R7  (F-163) el diagnóstico dice a qué clase de sobre fue cada «no» de ritmo, cómo salió la prueba y cuánto se frenaron los mensajes
// Uso: node textoarchivo.js <dir_build>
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

const esPesado = (ev) => ev.kind === 1064 || String(ev.content || '').length >= 4000, OCUPADO = 'rate-limited: servidor ocupado';

(async () => {
  const r = { prueba: 'textoarchivo' };
  // ---- NetLink ----
  const S = await importSrc('net/net_link_shared.js');
  const mundo = async (dice, n) => { // dice(i, ev) → el «no» del relé i, o null
    const no = [], vistos = [], rs = Array.from({ length: n || 2 }, (_, i) => new NostrRelay({ refuse: (ev) => { const q = dice(i, ev); vistos.push([i, esPesado(ev)]); if (q) no.push([i, esPesado(ev)]); return q || null; } })), U = []; for (const x of rs) U.push(await x.start());
    global.window = { NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [] };
    const { NetLink } = await importSrc('net/net_link.js'), net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
    U.forEach((u) => net._connect(u)); for (let i = 0; i < 100 && net.openRelayUrls().length < U.length; i++) await sleep(50);
    const pub = (len) => { const e = S.netMakeEvent(net.randomKey(), S.KIND, [['p', 'ab'.repeat(32)], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(len)); return net._publishNow(e, null).then(() => true, (x) => String((x && x.message) || x)); };
    return { net, no, vistos, rel: (i) => net.relays.get(U[i]), pub, ligeros: () => no.filter((x) => !x[1]).length, fin: async () => { try { net._closeAll(); clearInterval(net._timer); } catch (e) {} for (const x of rs) await x.stop(); } };
  };
  { const m = await mundo((i, ev) => (esPesado(ev) ? OCUPADO : null)); await m.pub(5000); await sleep(200);
    const t = []; for (let i = 0; i < 4; i++) { t.push(await m.pub(40)); await sleep(100); }
    const v = m.vistos.length, p = await m.pub(5000); await sleep(200);
    r.R2_info = { t, pesado: p, llega: m.vistos.length - v }; r.R2 = t.every((x) => x === true) && p !== true && m.vistos.length === v; await m.fin(); }
  { const m = await mundo(() => OCUPADO); await m.pub(5000); await sleep(200); const h0 = [0, 1].map((i) => m.rel(i).coolUntil);
    const t = []; for (let i = 0; i < 5; i++) { t.push(await m.pub(40)); await sleep(100); }
    r.R3_info = { ligeros: m.ligeros(), alarga: [0, 1].map((i) => m.rel(i).coolUntil - h0[i]) }; r.R3 = m.ligeros() === 2 && r.R3_info.alarga.every((x) => x === 0) && t.every((x) => x !== true); await m.fin(); }
  { const m = await mundo((i, ev) => (esPesado(ev) ? 'rate-limited: slow down, try again in 45 seconds' : null)); await m.pub(5000); await sleep(200); const x = await m.pub(40);
    r.R4_info = { texto: x, pausa_s: Math.round((m.rel(0).coolUntil - Date.now()) / 1000), ligeros: m.vistos.filter((q) => !q[1]).length }; r.R4 = x !== true && r.R4_info.ligeros === 0 && r.R4_info.pausa_s >= 43 && r.R4_info.pausa_s <= 45; await m.fin(); }
  { let corta = true; const m = await mundo(() => (corta ? OCUPADO : null)); await m.pub(40); await sleep(200); corta = false; const v = m.vistos.length, x = await m.pub(40); r.R5 = x !== true && m.vistos.length === v; await m.fin(); }
  { const m = await mundo((i, ev) => (i === 0 && esPesado(ev) ? OCUPADO : null)); await m.pub(5000); await sleep(200); const v = m.vistos.length, x = await m.pub(40); await sleep(200); r.R6 = x === true && m.vistos.slice(v).every((q) => q[0] === 1); await m.fin(); }
  { let corta = true; const m = await mundo((i, ev) => (corta ? OCUPADO : null)); await m.pub(40); await sleep(200); await m.pub(40); corta = false; // frenado: todos en pausa
    [0, 1].forEach((i) => { m.rel(i).coolUntil = Date.now() - 1; }); await sleep(1200); await m.pub(40); await sleep(200); corta = true; await m.pub(5000); await sleep(200); corta = false; await m.pub(40); await sleep(200);
    r.R7_info = (m.net.pubLine().split('\n').find((l) => /ritmo/.test(l)) || '').trim(); r.R7 = /^Límites de ritmo desde que abrió la app: otro 4 \(prueba con un mensaje: 2 sí, 0 no\) · mensajes frenados 1 vez: mediana 1 s, peor 1 s$/.test(r.R7_info); await m.fin(); }
  delete global.window;
  // ---- la app ----
  let lleno = false; const no = { pesado: 0, ligero: 0 }, rs = [0, 1, 2].map(() => new NostrRelay({ connectDelayMs: 200, latencyMs: 100, refuse: (ev) => { if (!lleno || !esPesado(ev)) return null; no.pesado++; return OCUPADO; } }));
  for (const x of rs) CFG.pubs.push(await x.start());
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB), idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); r.empareja = await addFound(A, 'B'); A.win.bleInterface.togglePanel(); await openChatWith(A, 'B'); sendText(A, 'hola B');
  r.en_linea_s = await waitFor(() => A.win.bleInterface.net.canReach(idB) && B.win.bleInterface.net.canReach(idA), 40000);
  radio.block(nA, nB); await sleep(2000);
  lleno = true; await sendFile(A, 'grande.bin', 300 * 1024, 7); r.rechazan_trozos_s = await waitFor(() => no.pesado > 0, 20000);
  const sale = new Map(), llega = new Map(); for (let i = 0; i < 4; i++) { const x = 'texto ' + i; sale.set(x, Date.now()); sendText(A, x); for (let k = 0; k < 10; k++) { await sleep(100); await mira(); } }
  async function mira() { (await B.win.vaultLoadMessages(idA)).forEach((m) => { if (sale.has(m.content) && !llega.has(m.content)) llega.set(m.content, Date.now() - sale.get(m.content)); }); return llega.size === 4; }
  await waitFor(mira, 60000); r.R1_tarda_ms = Array.from(llega.values());
  r.R1_palomitas_s = await waitFor(async () => (await A.win.vaultLoadMessages(idB)).filter((m) => sale.has(m.content) && /delivered|read/.test(m.status)).length === 4, 20000);
  lleno = false; r.R1_archivo_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.attachmentType && JSON.stringify(m.attachmentMeta || {}).includes('grande.bin') && (m.attachmentPayload || nB.files.get(m.attachmentRef))), 120000, 500);
  r.R1 = r.rechazan_trozos_s !== null && llega.size === 4 && Math.max(...r.R1_tarda_ms) < 5000 && r.R1_palomitas_s !== null && r.R1_archivo_s !== null;
  r.resultado = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('TEXTOARCHIVO ' + JSON.stringify(r)); if (r.resultado !== 'OK') fs.writeFileSync(path.join(__dirname, 'last_logs_textoarchivo.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('TEXTOARCHIVO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e) })); process.exit(1); });
