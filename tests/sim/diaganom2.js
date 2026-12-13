// D1 ANOM/T enganchado a sus hechos (APROBADO de diseño 13-12 10:38; las funciones puras ya las prueba diaganom.js): las líneas T y ANOM
// salen SOLAS del sitio donde pasa cada cosa, no solo de quien llame a mano a diag_v2.
//  Unidad (sin teléfonos):
//   K1 noack: un texto que salió (firstOut) y lleva > 30 s sin confirmación → ANOM tipo=noack con el camino de verdad (NET) y su id
//   K2 envío confirmado → «T flujo=envio id=<8> total=… cifrar=… salir=… ack=…» (ms por etapa)
//   K3 envío que se rinde sin confirmación → «T flujo=envio … fin=ack»
//  Con dos teléfonos (jsdom, native_mock):
//   C1 conexión Bluetooth → «T flujo=conn id=… total=… servicios=… listo=…» al quedar lista
//   E1 un texto real A→B → T flujo=envio en A
//   D1 el MISMO paquete de B llega dos veces a A → ANOM tipo=dup (y una sola copia en el chat)
//   H1 sin ningún camino (Bluetooth cortado, sin Wi-Fi ni internet) y un texto en cola > 20 s → ANOM tipo=hueco cola=1
// Contraprueba: sin el enganche, ninguna de estas líneas sale → FALLO.
// Uso: node diaganom2.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = { prueba: 'diaganom2', build: path.basename(buildDir) }, fallos = [];
const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info != null ? ' ' + String(info).slice(0, 200) : '')); };
const logs = [];
const fin = () => { r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; try { fs.writeFileSync(path.join(__dirname, 'last_logs_diaganom2.txt'), logs.join('\n')); } catch (e) {} console.log('DIAGANOM2 ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0); };

async function unidad() {
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop;
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  const log0 = console.log, warn0 = console.warn, vistas = [];
  console.log = (...a) => vistas.push(a.map(String).join(' ')); console.warn = () => {};
  try {
    await importSrc('ui/ble_startup.js'); // window.NEXO_anom / NEXO_flujoT
    const { BleAckSystem } = await importSrc('ui/ble_ack.js');
    const NX = 'nx0d1a2b3c';
    const mk = () => { const a = Object.create(BleAckSystem.prototype); a.pendingAcks = new Map(); a.receivedAcks = new Set(); a.maxReceivedAcks = 500; a.maxRetries = 5; a._dispatchStatus = noop; a.ble = {}; a.outgoingStreams = new Map(); return a; };
    // K1 + K3: el último reintento sin confirmación, 40 s después de salir por internet
    const a1 = mk(), t = Date.now();
    a1.pendingAcks.set('msg_k1_abcdefgh', { msgId: 'msg_k1_abcdefgh', deviceId: 'net:' + NX, retries: 5, t0: t - 41000, seal: 20, firstOut: t - 40000, reject: noop });
    a1._onAckTimeout('msg_k1_abcdefgh');
    const k1 = vistas.find((l) => / ANOM ctc=\S+ tipo=noack /.test(l));
    ok('K1_noack', !!k1 && / cam=NET /.test(k1) && / id=abcdefgh /.test(k1) && / espera=40s/.test(k1), k1 || vistas.slice(-3).join(' | '));
    const k3 = vistas.find((l) => / T flujo=envio id=abcdefgh /.test(l));
    ok('K3_envio_sin_ack_fin', !!k3 && / fin=ack$/.test(k3), k3);
    // K2: confirmación aplicada
    const a2 = mk();
    a2.pendingAcks.set('msg_k2_zyxwvuts', { msgId: 'msg_k2_zyxwvuts', deviceId: 'net:' + NX, retries: 0, t0: t - 900, seal: 30, outMs: 50, firstOut: t - 800, timer: null, resolve: noop, reject: noop });
    a2._applyAck({ type: 'ack', from: NX }, 'msg_k2_zyxwvuts');
    const k2 = vistas.find((l) => / T flujo=envio id=zyxwvuts /.test(l));
    ok('K2_envio_confirmado', !!k2 && /total=\d+ cifrar=\d+ salir=\d+ ack=\d+$/.test(k2), k2 || vistas.slice(-3).join(' | '));
  } finally { console.log = log0; console.warn = warn0; delete global.window; delete global.document; }
}

async function telefonos() {
  const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
  const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
  const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
  class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
  async function boot(name, native) {
    native.listeners = new Map();
    const vc = new VirtualConsole();
    ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
    const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
      url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
    });
    const win = dom.window;
    for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
    await sleep(800);
    return { name, win };
  }
  const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  const sendText = (p, s) => { const i = p.win.document.getElementById('message-input'); i.value = s; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); };
  const openChat = async (p) => { click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(600); };
  const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };
  const de = (n, re) => logs.filter((l) => l.indexOf('[' + n + '] ') === 0 && re.test(l));
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(2500);
  A.win.bleInterface.togglePanel();
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  ok('emparejados', !!add);
  // C1
  r.C1_s = await waitFor(() => de('A', / T flujo=conn id=\S+ total=\d+ .*listo=\d+/).length || de('B', / T flujo=conn id=\S+ total=\d+ .*listo=\d+/).length, 15000);
  ok('C1_conexion_T', r.C1_s !== null, de('A', / T flujo=/).slice(0, 2).join(' | '));
  // E1
  await openChat(A); sendText(A, 'hola B'); await sleep(500);
  r.E1_s = await waitFor(() => de('A', / T flujo=envio id=\S+ total=\d+ .*ack=\d+$/).length, 20000);
  ok('E1_envio_T', r.E1_s !== null, de('A', /T flujo=envio/).slice(0, 2).join(' | '));
  // D1: lo que B manda a A, capturado en A y vuelto a meter igual (mismo msgId: el aire lo repite, o llega por dos caminos)
  const biA = A.win.bleInterface, caps = [];
  const realPre = biA._prePayload.bind(biA);
  biA._prePayload = function (d) { try { const c = String((d && (d.content || d.data)) || ''); if (c.indexOf('"type":"chat"') >= 0) caps.push(Object.assign({}, d)); } catch (e) {} return realPre(d); };
  biA._setupNativePayloadListener();
  await openChat(B); sendText(B, 'D1-uno'); await sleep(500);
  const mine = async () => (await A.win.vaultLoadMessages(idB)).filter((m) => m.content === 'D1-uno');
  r.D1_llega_s = await waitFor(async () => (await mine()).length === 1, 20000);
  const cap = caps[caps.length - 1];
  if (cap) await realPre(Object.assign({}, cap)).then((d) => { if (d) biA._handlePayload(d); });
  await sleep(2000);
  ok('D1_una_copia', (await mine()).length === 1);
  ok('D1_dup', de('A', / ANOM ctc=\S+ tipo=dup id=\S+/).length >= 1, 'capturado=' + !!cap);
  // H1: sin camino (Bluetooth cortado; sin Wi-Fi ni internet en esta prueba) y un texto en cola
  radio.block(nA, nB);
  r.sin_bt_s = await waitFor(() => !A.win.bleInterface._bleReadyFor(idB), 30000);
  await openChat(A); sendText(A, 'en cola'); await sleep(500);
  r.H1_s = await waitFor(() => de('A', / ANOM ctc=\S+ tipo=hueco sin=\d+s cola=[1-9]/).length, 45000);
  ok('H1_hueco', r.H1_s !== null && r.H1_s >= 15, 'H1_s=' + r.H1_s + ' sin_bt_s=' + r.sin_bt_s);
  r.errores = logs.filter((l) => /TypeError|undefined is not/.test(l)).slice(0, 4);
  ok('sin_errores', !r.errores.length, r.errores.join(' | '));
}

(async () => {
  await unidad();
  await telefonos();
  fin();
})().catch((e) => { r.error = String(e && e.stack || e).slice(0, 600); fallos.push('error'); fin(); });
