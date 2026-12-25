// F-184: los topes de lo que un teléfono presta al día (la hoja «Internet prestado»: por persona y en total) son UNO para la app y para el puente
// nativo que presta con la app cerrada. A sin internet, B1 le presta, C lejos (solo internet). Por el camino real (elegir un archivo y enviar):
//   1. Lo que presta la app queda apuntado en el nativo: por persona, por enlace y en total, y solo una vez.
//   2. A ya gastó su día con la app de B1 cerrada: al volver la app no hay otro tanto; el archivo espera, sin ✗, y los textos salen.
//   3. Al día siguiente (el nativo ya no lo tiene apuntado, y la app tampoco) el archivo sale solo.
//   4. Lo mismo con el total del día de B1 gastado con otros.
//   5 y 6. Una respuesta de ayer no cuenta como de hoy, y un reloj adelantado que se corrige no deja puesto el tope por hora.
// Contraprueba: la build anterior no apunta nada y presta otra vez el día entero. Uso: node gwtopes.js <dir_build>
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

async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b;
}
async function findMsg(p, from, b64, own) {
  const list = await p.win.vaultLoadMessages(from);
  return list.find((m) => !!m._own === !!own && m.attachmentType && !m.deleted && (m.attachmentPayload || p.native.files.get(m.attachmentRef)) === b64) || null;
}
(async () => {
  const r = { prueba: 'gwtopes', build: path.basename(buildDir) }, fallos = [];
  const { GwRecip } = await importSrc('net/gw_recip.js'), { GwCuenta } = await importSrc('net/gw_cuenta.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB1 = new NativePhone('B1', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', base);
  [nA, nB1, nC].forEach((n) => { n.recip = { regla: GwRecip, texto: new GwRecip('').texto(), dia: 20003, ops: [], topes: { q: {}, t: 0 }, cuenta: { regla: GwCuenta, texto: '', mes: 24000 } }; radio.add(n); n.load(); });
  const A = await boot('A', nA, true), B1 = await boot('B1', nB1), C = await boot('C', nC);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idB1 = id(B1), idC = id(C);
  const sal = (x) => { r.fallos = fallos.concat(x || []); r.resultado = r.fallos.length ? 'FALLO' : 'OK'; console.log('GWTOPES ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gwtopes.txt'), logs.join('\n')); [A, B1, C].forEach(shutdown); process.exit(r.fallos.length ? 1 : 0); };
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info === undefined ? '' : ' ' + JSON.stringify(info))); };
  A.win.bleInterface.togglePanel();
  const paired = (await addFound(A, 'B1')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  if (!paired) return sal(['no empareja']);
  for (const n of ['B1', 'C']) { await openChatWith(A, n); sendText(A, 'hola ' + n); await sleep(1500); }
  radio.block(nA, nC); radio.block(nB1, nC);
  [B1, C].forEach((p) => p.win.bleInterface.net.tick());
  const netA = A.win.bleInterface.net, gB = B1.win.bleInterface.net.gw, MB = 1024 * 1024;
  const puente = () => netA.gw && netA.gwOnly() && netA.gw.bridges.has(idB1) && netA.canReach(idC);
  r.puente_s = await waitFor(puente, 90000);
  await waitFor(() => { const rt = A.win.bleInterface.relay.routes.get(idC); return !rt || rt.net; }, 90000);
  const manda = async (nombre, bytes) => { await openChatWith(A, 'C'); return (await sendFile(A, nombre, bytes)).toString('base64'); };
  const llego = (b64) => async () => !!(await findMsg(C, idA, b64, false));
  const texto = async (t) => { sendText(A, t); return (await waitFor(async () => (await C.win.vaultLoadMessages(idA)).some((m) => !m._own && String(m.content).trim() === t), 60000)) !== null; };
  const T = nB1.recip.topes, dia = (k) => (T.q[k] || [0, 0, 0])[2];
  // B1 cerró la app y la volvió a abrir: su memoria empieza vacía y la sesión de A se abre otra vez
  const reabre = async () => {
    gB.blobBytes.clear(); gB.totals.clear();
    const antes = gB.stats.sessions; Array.from(gB.sess.keys()).forEach((k) => gB._srvClose(k, 'prueba', false));
    return waitFor(() => { netA.gw.asked.clear(); return gB.stats.sessions > antes && puente(); }, 90000);
  };
  // 1
  const uno = await manda('uno.bin', 60000);
  r.uno_s = await waitFor(llego(uno), 60000); ok('P1_llega', r.uno_s !== null); if (r.uno_s === null) return sal();
  await waitFor(() => dia(idA) >= 80000, 5000);
  r.apuntado = { persona: dia(idA), enlace: dia('link|' + idA), total: T.t };
  ok('P1_apuntado_por_persona', dia(idA) >= 80000 && dia(idA) < 170000, r.apuntado);
  ok('P1_por_enlace_y_total_lo_mismo', dia('link|' + idA) === dia(idA) && T.t === dia(idA), r.apuntado);
  // 2
  T.q[idA] = [Date.now() - 2 * 3600000, 0, 100 * MB];
  r.reabre2_s = await reabre();
  const dos = await manda('dos.bin', 50000);
  ok('P2_los_textos_salen', await texto('este sí sale'));
  await sleep(8000);
  const mio = await findMsg(A, idC, dos, true);
  ok('P2_no_hay_otro_tanto', !(await llego(dos)())); ok('P2_espera_sin_x', !!mio && ['pending', 'queued', 'sending'].includes(mio.status), mio && mio.status);
  // 3
  T.q = {}; r.reabre3_s = await reabre();
  r.dos_s = await waitFor(llego(dos), 120000); ok('P3_sale_al_dia_siguiente', r.dos_s !== null);
  // 4
  T.t = 400 * MB; r.reabre4_s = await reabre();
  const tres = await manda('tres.bin', 50000); ok('P4_los_textos_salen', await texto('y este también'));
  await sleep(8000);
  ok('P4_el_total_es_uno', !(await llego(tres)()));
  // 5: la respuesta del nativo es de ayer (cruzó la medianoche): no cuenta como gasto de hoy
  T.q = { [idA]: [Date.now() - 2 * 3600000, 0, 100 * MB] }; T.dia = Math.floor(Date.now() / 86400000) - 1; r.reabre5_s = await reabre();
  r.tres_s = await waitFor(llego(tres), 60000); ok('P5_lo_de_ayer_no_es_de_hoy', r.tres_s !== null);
  // 6: el reloj iba adelantado y se corrigió: la hora que empezó «en el futuro» no deja el tope puesto
  T.q = {}; T.t = 0; delete T.dia; r.reabre6_s = await reabre();
  gB.blobBytes.set(idA, { h0: Date.now() + 5 * 3600000, h: 100 * MB, day: new Date().toISOString().substring(0, 10), d: 0 });
  const cuatro = await manda('cuatro.bin', 50000);
  r.cuatro_s = await waitFor(llego(cuatro), 60000); ok('P6_reloj_corregido', r.cuatro_s !== null);
  sal();
})().catch((e) => { console.log('GWTOPES ' + JSON.stringify({ prueba: 'gwtopes', resultado: 'FALLO', fallos: [String(e && e.stack).slice(0, 400)] })); process.exit(1); });
