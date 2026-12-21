// F-11b2 (21-12): la vuelta de PRUEBA no desordena lo pendiente. En ble_messages.js (3058, «la prueba es lo más corto») la vuelta
// que sigue a una que no confirmó nada (bo.n ≥ 1) ordenaba lo pendiente por TAMAÑO: el otro recibía los textos fuera del orden en que
// se escribieron (el corto primero). Lo deseado: la prueba es el texto MÁS VIEJO sin adjunto y el resto va en orden de escritura.
// Camino real, solo Bluetooth directo (sin internet ni relés): A y B se conocen en persona. La radio de B pasa a «vuelta perdida»
// (native_mock setLoseRx: recibe los trozos y se pierden, sin acuse). A escribe 3 textos de largo a corto (PRIMERO, SEGUNDO, TERCERO).
// Se espera a que una vuelta de A no confirme nada (espera de reenvío n ≥ 1); se quita la pérdida en B y la vuelta de prueba entrega.
//  O0  hubo vuelta de PRUEBA en A («primero una prueba»): si no, el escenario no prueba nada (falla como montaje);
//  O1  llegan los 3 a B;
//  O2  B los recibe en el orden en que se escribieron: PRIMERO, SEGUNDO, TERCERO (orden de LLEGADA: primera vez que cada uno aparece
//      guardado en B, mirando su almacén cada 20 ms).
// Uso: solo por zona.js / CI (node pruebaorden.js <dir_build>)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const TAG = 'PRUEBAORDEN';
const LOGF = path.join(__dirname, 'last_logs_pruebaorden.txt');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
// sin internet: ninguna conexión a relés abre
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      const WS = function (u) { return new NoNetWS(u); }; WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; win.WebSocket = WS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const fila = (p, n) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === n);
async function openChatWith(p, name) { const row = fila(p, name); click(p.win, row); await sleep(500); return !!row; }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(200); } return null; }
const sale = (r, code) => { console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(code); };

(async () => {
  const r = { prueba: 'pruebaorden', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  // emparejado en persona por Bluetooth
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired || await waitFor(() => !!fila(A, 'B'), 90000) === null) sale(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }), 1);
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2500);
  await waitFor(() => !!fila(B, 'A'), 60000); await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2500);
  r.enlace = await waitFor(async () => !!A.win.bleInterface._bleReadyFor(idB) && (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 60000) !== null;
  if (!r.enlace) sale(Object.assign(r, { resultado: 'FALLO', error: 'sin enlace Bluetooth tras emparejar' }), 1);
  await sleep(3000);
  // orden de LLEGADA a B: la primera vez que cada texto aparece guardado en el chat con A
  const TEXTOS = ['PRIMERO-' + 'x'.repeat(300), 'SEGUNDO-' + 'y'.repeat(100), 'TERCERO'];
  const nombre = (c) => String(c).split('-')[0];
  const llegada = [];
  let mirando = true;
  (async () => {
    while (mirando) {
      try { (await B.win.vaultLoadMessages(idA)).forEach((m) => { if (!m._own && TEXTOS.indexOf(m.content) >= 0 && llegada.indexOf(nombre(m.content)) < 0) llegada.push(nombre(m.content)); }); } catch (e) {}
      await sleep(20);
    }
  })();
  // B en «vuelta perdida»: lo que A le mande se pierde
  nB.setLoseRx(true);
  const nlog0 = logs.length;
  for (const t of TEXTOS) { sendText(A, t); await sleep(400); }
  // la espera de reenvío de A con B tiene que llegar a n ≥ 1 (una vuelta que no confirmó nada); la siguiente vuelta es la de prueba
  const boB = () => { const m = A.win.bleInterface._resendBackoff; if (!m) return null; for (const [k, v] of m) if (String(k).toLowerCase() === idB) return v; return null; };
  // …y que NADA de lo nuestro siga en vuelo (ni flujo por trozos ni reintento con acuse): si no, el acuse de lo que aún sale quita la
  // espera y la vuelta siguiente ya no es de prueba
  const misIds = async () => (await A.win.vaultLoadMessages(idB)).filter((m) => TEXTOS.indexOf(m.content) >= 0).map((m) => m.msgId || m.id);
  const enVuelo = async () => { const k = A.win.bleInterface.ackSystem || {}, ids = await misIds(); return ids.filter((id) => (k.outgoingStreams && k.outgoingStreams.has(id)) || (k.pendingAcks && k.pendingAcks.has(id)) || A.win.bleInterface._isMsgInFlight(id)); };
  r.vuelta_fallida_s = await waitFor(async () => { const bo = boB(); return !!(bo && bo.n >= 1) && (await misIds()).length === 3 && (await enVuelo()).length === 0; }, 300000);
  r.perdidos_en_B = nB.stats.lostRx || 0;
  r.llegaron_durante_perdida = llegada.slice();
  if (r.vuelta_fallida_s === null) { mirando = false; sale(Object.assign(r, { resultado: 'FALLO', error: 'A nunca llegó a una vuelta sin confirmar (n ≥ 1)' }), 1); }
  { const bo = boB(); r.espera_al_quitar = { n: bo.n, falta_s: Math.round((bo.until - Date.now()) / 1000), dormido: !!bo.dormido }; }
  nB.setLoseRx(false);
  r.O1_llegan_s = await waitFor(() => llegada.length === 3, 240000);
  await sleep(500); mirando = false;
  r.llegada_B = llegada.slice();
  r.vuelta_de_prueba = logs.slice(nlog0).some((l) => /\[A\]/.test(l) && /primero una prueba/.test(l));
  r.vueltas_A = logs.slice(nlog0).filter((l) => /\[A\]/.test(l) && /Reenviando \d+ pending|no confirma/.test(l)).map((l) => l.trim().slice(0, 160)).slice(0, 8);
  r.O1_llegan_los_3 = r.O1_llegan_s !== null;
  r.O2_orden_de_escritura = r.O1_llegan_los_3 && llegada.join(',') === 'PRIMERO,SEGUNDO,TERCERO';
  r.O0_hubo_vuelta_de_prueba = r.vuelta_de_prueba;
  const conds = ['O0_hubo_vuelta_de_prueba', 'O1_llegan_los_3', 'O2_orden_de_escritura'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k + (k === 'O2_orden_de_escritura' ? ' (llegada en B: ' + llegada.join(', ') + ')' : '')));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  const ok = conds.every((k) => r[k] === true) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  sale(r, ok ? 0 : 1);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ prueba: 'pruebaorden', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
