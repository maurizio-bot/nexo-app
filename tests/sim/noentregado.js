// F-11c (dueño 21-12 06:39 UTC, PRIORIDAD 1): lo pendiente de MÁS de 24 h desde que se escribió (la hora del msgId) no sale solo:
// queda con la ✕ quieta (07-12) que al tocarla dice «No entregado» con «Intentar ya», y solo sale si el usuario lo toca; entonces B lo coloca por su hora de escritura con
// «Llegó tarde» (F-11a), nunca al final. Lo de menos de 24 h sí se reenvía solo.
// Camino real: A y B se conocen en persona, se corta el Bluetooth y hablan por internet (relés Nostr locales). A se queda SIN RED,
// escribe VIEJO (con su reloj 25 h atrás solo al escribirlo: es como si llevara 25 h en cola) y NUEVO (ahora), y vuelve la red.
// Antes de volver la red, A cierra y vuelve a abrir la app sin red (en la vida real, 25 h: nada sigue en vuelo).
//  N1  NUEVO llega solo a B;
//  N2  VIEJO NO llega solo (se espera NUEVO + 25 s);
//  N3  la burbuja de VIEJO en A: ✕ quieta; al tocarla, «No entregado» con «Intentar ya» (dueño 21-12 ~12:39 UTC);
//  N4  al tocar «Intentar ya», VIEJO llega a B, antes que NUEVO en el chat y con la marca .msg-late.
// Uso: node noentregado.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      // Cada conexión a un relé lleva la etiqueta del teléfono (el relé de prueba corta, calla o rechaza las de uno solo);
      // sin internet (p.noNet) ninguna conexión nueva abre
      const Real = win.WebSocket;
      const tagged = (u) => { try { const x = new URL(String(u)); if (x.hostname === '127.0.0.1') { x.searchParams.set('p', p.name + '_'); return x.toString(); } } catch (e) {} return u; };
      const WS = function (u, pr) { if (p.noNet) return new NoNetWS(u); return pr ? new Real(tagged(u), pr) : new Real(tagged(u)); };
      WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype;
      win.WebSocket = WS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  p.win = win;
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => [].concat(name).indexOf((r.querySelector('.ble-contact-name') || {}).textContent) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
const TAG = 'NOENTREGADO';
const LOGF = path.join(__dirname, 'last_logs_noentregado.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
const HORAS25 = 25 * 3600 * 1000;

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'noentregado', build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  await sleep(500);
  const VIEJO = 'VIEJO escrito hace 25 horas', NUEVO = 'NUEVO de ahora';
  offline(A); await sleep(3000);
  const realNow = A.win.Date.now;
  A.win.Date.now = function () { return realNow.call(A.win.Date) - HORAS25; };
  try { sendText(A, VIEJO); } finally { A.win.Date.now = realNow; }
  await sleep(1500);
  sendText(A, NUEVO); await sleep(2000);
  // Como en la vida real (25 h sin red): lo que estaba en vuelo ya no lo está; la app de A se cerró y se vuelve a abrir, aún sin red
  A.win.close(); A.native.destroyActivity(); await sleep(1500); A.native.load();
  await boot(A); await openChatWith(A, ['B', 'A']); await sleep(1500);
  r.A_reabre = true;
  const enB = async (t) => (await B.win.vaultLoadMessages(idA)).find((m) => !m._own && m.content === t) || null;
  online(A);
  r.N1_nuevo_llega_s = await waitFor(async () => !!(await enB(NUEVO)), 90000);
  await sleep(25000);
  r.N1_nuevo_llega = r.N1_nuevo_llega_s !== null;
  r.N2_viejo_no_sale_solo = r.N1_nuevo_llega && !(await enB(VIEJO));
  const bubblesA = () => Array.from(A.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const bA = () => bubblesA().find((m) => m.textContent.indexOf(VIEJO) >= 0) || null;
  const boton = () => { const b = bA(); return b ? Array.from(b.querySelectorAll('.nx-env-fail button')).find((x) => /Intentar ya/.test(x.textContent)) || null : null; };
  const muerto = !!(bA() && bA().classList.contains('nx-env-dead'));
  const sinTocar = !!(bA() && !bA().querySelector('.nx-env-info'));
  click(A.win, bA() && bA().querySelector('.nx-envio')); await sleep(300);
  r.N3_burbuja_A = bA() ? bA().textContent.replace(/\s+/g, ' ').slice(-120) : null;
  r.N3_cruz_y_no_entregado = muerto && sinTocar && !!(bA() && /No entregado/.test(bA().textContent) && !/Reintentar/.test(bA().textContent) && boton());
  click(A.win, boton());
  r.N4_viejo_llega_s = await waitFor(async () => !!(await enB(VIEJO)), 60000);
  await sleep(1500);
  const bubblesB = () => Array.from(B.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const iB = (t) => bubblesB().findIndex((m) => m.textContent.indexOf(t) >= 0);
  const bV = bubblesB().find((m) => m.textContent.indexOf(VIEJO) >= 0);
  r.N4_orden_B = { viejo: iB(VIEJO), nuevo: iB(NUEVO) };
  r.N4_reintentar_llega_en_su_lugar = r.N4_viejo_llega_s !== null && r.N4_orden_B.viejo >= 0 && r.N4_orden_B.viejo < r.N4_orden_B.nuevo && !!(bV && bV.querySelector('.msg-late'));
  const conds = ['N1_nuevo_llega', 'N2_viejo_no_sale_solo', 'N3_cruz_y_no_entregado', 'N4_reintentar_llega_en_su_lugar'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  const okAll = r.en_linea_por_internet_s !== null && conds.every((k) => r[k] === true);
  r.resultado = okAll ? 'OK' : 'FALLO';
  console.log(TAG + ' ' + JSON.stringify(r));
  fs.writeFileSync(LOGF, logs.join('\n'));
  try { await r1.stop(); await r2.stop(); } catch (e) {}
  process.exit(okAll ? 0 : 1);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
