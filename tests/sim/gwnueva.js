// F-150 — CUENTA NUEVA: los mismos 50 KB al día de textos por internet prestado, entre todos los que le presten, hasta su primer préstamo o
// siete días. PORQUÉ: borrar los datos y crear otra cuenta devolvía el internet sin tope. Por el camino real (primer arranque, escribir, enviar):
//   1. A arranca sin cuenta: se crea y queda apuntada como nueva. Un texto por el puente llega y gasta.
//   2. Pasados los 50 KB (sumando lo que ya gastó con otros), el siguiente no sale: espera sin perderse.
//   3. Presta por primera vez: sale solo.
//   4. V ya tenía cuenta (sus archivos están): al actualizar NO es nueva, sin tope.
// Contraprueba: la build anterior no apunta nada y el texto de 2 sale.
// Uso: node gwnueva.js <dir_build>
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
async function boot(name, native, noNet) {
  native.listeners = new Map();
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      if (noNet) win.WebSocket = NoNetWS;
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
  const r = { prueba: 'gwnueva', build: path.basename(buildDir) };
  const { GwRecip, GW_RECIP } = await importSrc('net/gw_recip.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', base), nV = new NativePhone('V', 'DD:DD:DD:DD:DD:05', base);
  const DIA = 20003;
  nA.recip = { regla: GwRecip, texto: '', dia: DIA, ops: [] }; nV.recip = { regla: GwRecip, texto: '', dia: DIA, ops: [] };
  nV.files.set('nexo_advertising_id.json', JSON.stringify({ nexoId: 'NXABCDEF12', createdAt: 1 }));
  const queda = () => new GwRecip(nA.recip.texto).queda(DIA);
  [nA, nB, nC, nV].forEach((n) => { radio.add(n); n.load(); });
  const V = await boot('V', nV, true);
  r.v_su_cuenta = V.win.bleInterface.localNexoId === 'NXABCDEF12';
  r.v_no_es_nueva = (await nV.plugin().gwRecip({ op: '' })).recortado === false && nV.recip.ops.indexOf('nace') < 0;
  shutdown(V); radio.block(nV, nA); radio.block(nV, nB); radio.block(nV, nC);
  const A = await boot('A', nA, true), B = await boot('B', nB), C = await boot('C', nC);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idB = id(B), idC = id(C);
  r.apuntada_nueva = queda() === GW_RECIP.BYTES_DIA;
  A.win.bleInterface.togglePanel();
  const paired = (await addFound(A, 'B')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  if (!paired) throw new Error('no empareja');
  for (const n of ['B', 'C']) { await openChatWith(A, n); sendText(A, 'hola ' + n); }
  const llega = (P, other, t) => async () => (await P.win.vaultLoadMessages(other)).some((m) => !m._own && String(m.content).trim() === t);
  r.hola_s = await waitFor(llega(C, idA, 'hola C'), 30000);
  radio.block(nA, nC); radio.block(nB, nC);
  [B, C].forEach((p) => p.win.bleInterface.net.tick());
  const netA = A.win.bleInterface.net;
  r.puente_s = await waitFor(() => netA.gw && netA.gwOnly() && netA.gw.bridges.has(idB), 90000);
  r.sin_ruta_s = await waitFor(() => { const rt = A.win.bleInterface.relay.routes.get(idC); return netA.canReach(idC) && (!rt || rt.net); }, 90000);
  await openChatWith(A, 'C');
  sendText(A, 'soy nueva');
  r.texto_llega_s = await waitFor(llega(C, idA, 'soy nueva'), 90000);
  r.pesa_un_texto = queda() < 0 ? 0 : GW_RECIP.BYTES_DIA - queda();
  // lo que ya gastó hoy con otros que le prestaron
  const g = new GwRecip(nA.recip.texto); g.gasta(DIA, 'otros', GW_RECIP.BYTES_DIA); nA.recip.texto = g.texto();
  netA.gw.rec._at = 0; // que lo lea ya, sin esperar sus 30 s
  r.lo_sabe_s = await waitFor(() => netA.gw.rec.agotado(), 40000);
  sendText(A, 'este espera');
  // una vuelta entera de otro lado prueba que el puente seguía vivo mientras el texto esperaba
  await openChatWith(C, 'A'); sendText(C, 'te contesto');
  r.vuelta_s = await waitFor(llega(A, idC, 'te contesto'), 60000);
  await sleep(8000); // por el puente un texto tarda ~1 s
  const hoja = () => A.win.document.getElementById('nx-gwaviso');
  r.sin_hoja_de_recorte = !hoja();
  click(A.win, A.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(A.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new A.win.File([Buffer.alloc(3000, 7)], 'nota.bin', { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new A.win.Event('change'));
  // F-178: la cuenta nueva tiene límite en sus textos, no en sus archivos: sale, sin aviso
  r.archivo_s = await waitFor(async () => (await C.win.vaultLoadMessages(idA)).some((m) => !m._own && m.attachmentType === 'file'), 60000);
  r.sin_hoja_archivo = !hoja();
  r.espera_no_llega = !(await llega(C, idA, 'este espera')());
  const g1 = new GwRecip(nA.recip.texto); g1.presto(DIA, idB); nA.recip.texto = g1.texto();
  r.tras_prestar_s = await waitFor(llega(C, idA, 'este espera'), 150000);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.v_su_cuenta && r.v_no_es_nueva && r.apuntada_nueva && r.hola_s !== null && r.puente_s !== null && r.sin_ruta_s !== null && r.texto_llega_s !== null && r.pesa_un_texto > 0 && r.lo_sabe_s !== null &&
    r.vuelta_s !== null && r.espera_no_llega && r.sin_hoja_de_recorte && r.archivo_s !== null && r.sin_hoja_archivo && r.tras_prestar_s !== null && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GWNUEVA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_gwnueva.txt'), logs.join('\n'));
  [A, B, C].forEach(shutdown);
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GWNUEVA ' + JSON.stringify({ prueba: 'gwnueva', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_gwnueva.txt'), logs.join('\n')); process.exit(1); });
