// F-150, un SALTO (Jump) que acaba en mi internet es internet prestado y gasta de los mismos 50 KB. PORQUÉ: a quien se le acabó el puente le
// bastaba con dejarle el texto a un vecino con internet. Por el camino real (A sin internet; B1 con internet, contacto de C; B1 no hace de
// puente, así que lo de A solo puede ir por salto; C lejos de los dos):
//   1. El texto de A llega a C por el salto; B1 lo apunta en la cuenta de A y anota el préstamo, con quién fue.
//   2. Textos hasta el tope: al pasar de 50 KB el siguiente espera en B1, sin perderse y sin «no entregado». Lo que C contesta sí llega a A.
//   3. C vuelve al alcance de B1: lo que esperaba sale por Bluetooth, que es libre, y no suma a la cuenta.
// Contraprueba: la build anterior no cuenta nada y sube todo. Uso: node gwsalto.js <dir_build>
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
  const r = { prueba: 'gwsalto', build: path.basename(buildDir) };
  const { GwRecip, GW_RECIP } = await importSrc('net/gw_recip.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB1 = new NativePhone('B1', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'casa' })), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', Object.assign({}, base, { wifi: 'oficina' }));
  const { GwCuenta } = await importSrc('net/gw_cuenta.js'), pon = (n) => { n.recip = { regla: GwRecip, texto: '', dia: 20003, ops: [], gente: {}, cuenta: { regla: GwCuenta, texto: '', mes: 24000 } }; }, cta = (n) => new GwCuenta(n.recip.cuenta.texto);
  pon(nB1); pon(nA);
  // por internet, un archivo pasa de B1 a C solo con los dos en Wi-Fi (net.filesOk); cada uno en la suya
  [nA, nB1, nC].forEach((n) => { radio.add(n); n.load(); });
  const [A, B1, C] = await Promise.all([boot('A', nA, { hay: false }), boot('B1', nB1), boot('C', nC)]);
  // nadie hace de puente, desde el principio (si no, A se engancha mientras se emparejan): solo queda el salto
  [A, B1, C].forEach((p) => { const g = p.win.bleInterface.net.gw; g._srvAsk = g._srvOpen = function() {}; });
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const idA = id(A), idC = id(C);
  A.win.bleInterface.togglePanel();
  let paired = (await addFound(A, 'B1')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  B1.win.bleInterface.togglePanel(); paired = (await addFound(B1, 'C')) && paired; B1.win.bleInterface.togglePanel();
  if (!paired) { console.log('GWSALTO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  const llega = (P, other, t) => async () => (await P.win.vaultLoadMessages(other)).some((m) => !m._own && String(m.content).trim() === t);
  for (const [P, n] of [[A, 'B1'], [A, 'C'], [B1, 'C']]) { await openChatWith(P, n); sendText(P, 'hola ' + n); await sleep(1500); }
  await waitFor(llega(C, idA, 'hola C'), 30000);
  radio.block(nA, nC); radio.block(nB1, nC);
  // A ya sabe que B1 llega a C por internet
  r.ruta_net_s = await waitFor(() => { const h = A.win.bleInterface.relay.relayHop(idC); return !!(h && h.net); }, 120000);
  const presto = () => nB1.recip.ops.filter((x) => x === 'presto').length;
  const cuenta = () => nB1.recip.gente[idA] || 0;
  // 1. el salto se cuenta y es un préstamo
  r.antes = [cuenta(), presto()];
  await openChatWith(A, 'C'); sendText(A, 'por salto');
  r.texto_llega_s = await waitFor(llega(C, idA, 'por salto'), 90000);
  r.cuenta_s = await waitFor(() => cuenta() > r.antes[0], 5000);
  r.presto_s = await waitFor(() => presto() > 0, 5000);
  r.presto_a_quien = nB1.recip.prestoA === idA;
  // 2. hasta el tope
  let n = 0;
  const largo = (k) => 'n' + k + ' ' + 'abcdefgh '.repeat(330).trim();
  for (; n < 25; n++) { sendText(A, largo(n)); if ((await waitFor(llega(C, idA, largo(n)), 15000)) === null) break; }
  const ult = largo(n), topado = cuenta(); // (lo de A, en la cuenta de textos de B1)
  r.textos_largos = n; r.cuenta = topado;
  r.pasa_del_tope = topado >= GW_RECIP.BYTES_DIA && topado < GW_RECIP.BYTES_DIA + 16384;
  r.lo_dice = logs.some((l) => /\[B1\].*\[JUMP\].*gastó lo que le presto hoy/.test(l));
  const m = (await A.win.vaultLoadMessages(idC)).find((x) => x._own && String(x.content).trim() === ult);
  r.espera_estado = m ? m.status : null;
  await openChatWith(C, 'A'); sendText(C, 'te contesto');
  r.vuelta_s = await waitFor(llega(A, idC, 'te contesto'), 60000);
  r.espera_no_llega = n < 25 && !(await llega(C, idA, ult)());
  // F-178: con los textos agotados, un archivo por el mismo salto pasa, gasta de la cuenta de archivos (no de la de textos) y A lo paga igual
  const pre = B1.win.bleInterface.net.gw.pre, t0 = cuenta();
  click(A.win, A.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(A.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new A.win.File([Buffer.alloc(15000, 7)], 'nota.bin', { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new A.win.Event('change'));
  r.archivo_s = await waitFor(async () => (await C.win.vaultLoadMessages(idA)).some((x) => !x._own && x.attachmentType === 'file'), 60000);
  await waitFor(() => cta(nB1).prestado() > 0 && cta(nA).usado() > 0, 5000);
  r.archivo_cuentas = [cta(nB1).prestado(), cta(nA).usado(), cta(nB1).bolsaHoy(20003), cuenta() - t0];
  r.archivo_bien = r.archivo_s !== null && r.archivo_cuentas[0] >= 20000 && r.archivo_cuentas[0] < 24000 && Math.abs(r.archivo_cuentas[1] - r.archivo_cuentas[0]) < 2000 && r.archivo_cuentas[3] === 0; void pre;
  // 3. C vuelve al alcance de B1 (A sigue lejos de C)
  radio.unblock(nB1, nC);
  // (con internet los dos, B1 no busca a C por Bluetooth por su cuenta: la persona abre el panel y busca)
  B1.win.bleInterface.togglePanel();
  r.bt_vuelve_s = await waitFor(() => { if (!B1.win.bleInterface.isScanning) click(B1.win, B1.win.document.getElementById('ble-scan-btn')); return B1.win.bleInterface._bleReadyFor(idC); }, 90000);
  B1.win.bleInterface.togglePanel();
  r.luego_llega_s = await waitFor(llega(C, idA, ult), 120000);
  r.bluetooth_no_cuenta = cuenta() === topado;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.archivo_bien && r.ruta_net_s !== null && r.texto_llega_s !== null && r.cuenta_s !== null && r.presto_s !== null && r.presto_a_quien && r.textos_largos >= 3 && r.pasa_del_tope && r.lo_dice &&
    r.espera_no_llega && r.espera_estado && r.espera_estado !== 'failed' && r.vuelta_s !== null && r.bt_vuelve_s !== null && r.luego_llega_s !== null && r.bluetooth_no_cuenta && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GWSALTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_gwsalto.txt'), logs.join('\n'));
  [A, B1, C].forEach(shutdown);
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GWSALTO ' + JSON.stringify({ prueba: 'gwsalto', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_gwsalto.txt'), logs.join('\n')); process.exit(1); });
