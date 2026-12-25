// F-150 (dueño 25-12): en ROAMING con datos no se presta internet, para que a quien presta no le cobren de más. Con Wi-Fi sí (eso lo mira el
// nativo: GwRoamingTest.kt). Por el camino real (A sin internet; B1 con internet, contacto de A y de C; C lejos de los dos):
//   1. B1 en roaming: el texto de A para C no sale por su puente ni por salto (Jump), y espera sin perderse; a B1 no se le cuenta falla.
//   2. Lo de B1 sí sale: es su internet.
//   3. B1 deja el roaming: lo de A sale solo.
//   4. Prestando, B1 entra en roaming: deja de prestar y lo siguiente de A espera.
// Contraprueba: la build anterior presta igual. Uso: node gwroaming.js <dir_build>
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
// Sin antena: ningún relé contesta (como un teléfono sin datos ni Wi-Fi con salida)
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({}); }, 30); } send() { throw new Error('sin red'); } close() {} }
async function boot(name, native, red) {
  native.listeners = new Map();
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      if (red) { const Real = win.WebSocket; win.WebSocket = function(u, p) { return red.hay ? new Real(u, p) : new NoNetWS(u); }; }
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
  click(p.win, add); await sleep(2500);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }

(async () => {
  const r = { prueba: 'gwroaming', build: path.basename(buildDir) };
  const { GwRecip } = await importSrc('net/gw_recip.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB1 = new NativePhone('B1', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', base);
  nB1.recip = { regla: GwRecip, texto: '', dia: 20003, ops: [], gente: {} };
  const ops = (op) => nB1.recip.ops.filter((x) => x === op).length;
  [nA, nB1, nC].forEach((n) => { radio.add(n); n.load(); });
  const [A, B1, C] = await Promise.all([boot('A', nA, { hay: false }), boot('B1', nB1), boot('C', nC)]);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const idA = id(A), idB1 = id(B1), idC = id(C);
  A.win.bleInterface.togglePanel();
  let paired = (await addFound(A, 'B1')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  B1.win.bleInterface.togglePanel(); paired = (await addFound(B1, 'C')) && paired; B1.win.bleInterface.togglePanel();
  if (!paired) { console.log('GWROAMING ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  const llega = (P, other, t) => async () => (await P.win.vaultLoadMessages(other)).some((m) => !m._own && String(m.content).trim() === t);
  for (const [P, n] of [[A, 'B1'], [A, 'C'], [B1, 'C']]) { await openChatWith(P, n); sendText(P, 'hola ' + n); await sleep(1500); }
  await waitFor(llega(C, idA, 'hola C'), 30000);
  // B1 entra en roaming antes de que A y C se separen
  const gA = A.win.bleInterface.net.gw, gB = B1.win.bleInterface.net.gw;
  const latido = async (v) => { nB1.roaming = v; await B1.win.bleInterface.net.tick(); };
  await latido(true); const antes = [ops('falla'), ops('presto')];
  let preguntas = 0; const ask0 = gB._srvAsk; gB._srvAsk = function() { preguntas++; return ask0.apply(this, arguments); };
  radio.block(nA, nC); radio.block(nB1, nC);
  // 1. A pregunta varias veces con algo que mandar, más de los 15 s de margen de un corte
  await openChatWith(A, 'C'); sendText(A, 'desde lejos');
  const t0 = Date.now(); r.pregunto_s = await waitFor(() => { gA.asked.clear(); return preguntas >= 3 && Date.now() - t0 > 25000; }, 90000);
  r.no_sale = !(await llega(C, idA, 'desde lejos')()) && gB.sess.size === 0;
  r.no_es_falla = ops('falla') === antes[0]; r.no_presto = ops('presto') === antes[1];
  const m = (await A.win.vaultLoadMessages(idC)).find((x) => x._own && String(x.content).trim() === 'desde lejos');
  r.espera_estado = m ? m.status : null;
  // 2. lo de B1 sale por su internet
  await openChatWith(B1, 'C'); sendText(B1, 'es mi internet');
  r.lo_mio_s = await waitFor(llega(C, idB1, 'es mi internet'), 60000);
  // 3. vuelve a su país (o entra en un Wi-Fi)
  await latido(false);
  r.luego_llega_s = await waitFor(() => { gA.asked.clear(); return llega(C, idA, 'desde lejos')(); }, 150000);
  // 4. prestando por el puente, entra en roaming
  r.puente_s = await waitFor(() => { gA.asked.clear(); return gB.sess.size > 0; }, 90000);
  await latido(true);
  r.corta_s = await waitFor(() => gB.sess.size === 0, 5000);
  sendText(A, 'otra vez lejos'); await sleep(15000);
  r.otra_espera = !(await llega(C, idA, 'otra vez lejos')());
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.pregunto_s !== null && r.no_sale && r.no_es_falla && r.no_presto && r.espera_estado && r.espera_estado !== 'failed' && r.lo_mio_s !== null && r.luego_llega_s !== null &&
    r.puente_s !== null && r.corta_s !== null && r.otra_espera && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GWROAMING ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_gwroaming.txt'), logs.join('\n'));
  [A, B1, C].forEach(shutdown);
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GWROAMING ' + JSON.stringify({ prueba: 'gwroaming', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_gwroaming.txt'), logs.join('\n')); process.exit(1); });
