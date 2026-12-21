// F-11b (dueño 21-12, PRIORIDAD 1): lo que el EMISOR tuvo en cola sale, al volver el camino, en el ORDEN en que se escribió y SIN
// RÁFAGA (una pausa entre uno y otro), para que el receptor lo vea en orden y los relés no lo corten por ritmo.
// Camino real: A y B se conocen en persona, se corta el Bluetooth y hablan por internet (relés Nostr locales). A se queda SIN RED,
// escribe 5 textos (de más largo a más corto, para que un orden por tamaño se note) y vuelve la red.
//  O1  todos llegan a B;
//  O2  B los recibe en el orden en que A los escribió;
//  O3  entre una llegada y la siguiente pasan al menos GAP_MIN ms (no salen todos de golpe).
// Uso: node colaorden.js <dir_build>
'use strict';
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
const TAG = 'COLAORDEN';
const LOGF = path.join(__dirname, 'last_logs_colaorden.txt');
const PTAG = (p) => 'p=' + p.name + '_';
const GAP_MIN = 350; // la app espera 500 ms entre pendientes; margen por el reloj de la prueba
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }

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
  const r = { prueba: 'colaorden', build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  await sleep(500);
  // A sin red: escribe 5 textos, de más largo a más corto
  offline(A); await sleep(3000);
  const T = ['C1 el primero que escribi es el mas largo de todos los de la cola', 'C2 el segundo es algo mas corto', 'C3 el tercero', 'C4 cuarto', 'C5'];
  for (const t of T) { sendText(A, t); await sleep(1200); }
  await sleep(2000);
  const llegada = {};
  const mira = async () => { const l = await B.win.vaultLoadMessages(idA); const now = Date.now(); T.forEach((t) => { if (!llegada[t] && l.some((m) => !m._own && m.content === t)) llegada[t] = now; }); return T.every((t) => llegada[t]); };
  await mira(); r.antes_de_volver_en_B = Object.keys(llegada).length;
  online(A);
  { const t0 = Date.now(); r.O1_todos_llegan_s = null; while (Date.now() - t0 < 90000) { if (await mira()) { r.O1_todos_llegan_s = Math.round((Date.now() - t0) / 100) / 10; break; } await sleep(50); } } // cada 50 ms: los huecos se miden fino
  const orden = T.slice().filter((t) => llegada[t]).sort((a, b) => llegada[a] - llegada[b]);
  r.orden_en_B = orden.map((t) => t.slice(0, 2));
  r.huecos_ms = orden.slice(1).map((t, i) => llegada[t] - llegada[orden[i]]);
  r.O1_todos = r.O1_todos_llegan_s !== null && r.antes_de_volver_en_B === 0;
  r.O2_en_orden = r.O1_todos && orden.every((t, i) => t === T[i]);
  r.O3_sin_rafaga = r.O1_todos && r.huecos_ms.every((h) => h >= GAP_MIN);
  const conds = ['O1_todos', 'O2_en_orden', 'O3_sin_rafaga'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  const okAll = r.en_linea_por_internet_s !== null && conds.every((k) => r[k] === true);
  r.resultado = okAll ? 'OK' : 'FALLO';
  console.log(TAG + ' ' + JSON.stringify(r));
  fs.writeFileSync(LOGF, logs.join('\n'));
  try { await r1.stop(); await r2.stop(); } catch (e) {}
  process.exit(okAll ? 0 : 1);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
