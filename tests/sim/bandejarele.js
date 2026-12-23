// F-75 (22-12): un archivo grande se prepara sin internet (el puntero que manda el nativo nombra los relés de siempre) y la app sube parte por uno
// de RESERVA, que no está en ese puntero, y se cierra. El nativo daba esos trozos por subidos y mandaba el aviso: el otro no los encontraba.
//  Ahora el trozo cuenta para el nativo solo si quedó en un relé del puntero: sube él los demás (los mismos, sin cifrar otra vez) y B lo baja entero.
// Uso: node bandejarele.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { pumpOutbox } = require('./netbg_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, noOutboxBig: process.argv.includes('--sin-grandes') };
let RELAYS = [], RESERVA = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      try { Object.keys(native.ls || {}).forEach((k) => win.localStorage.setItem(k, native.ls[k])); } catch (e) {} // el del teléfono sigue tras cerrar y reabrir (en jsdom cada ventana empieza vacía)
      win.NEXO_NET_RELAYS = RELAYS; if (name === 'A') win.NEXO_SPARE_RELAYS = RESERVA; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b;
}
function cierra(p) { const ls = {}; for (let i = 0; i < p.win.localStorage.length; i++) { const k = p.win.localStorage.key(i); ls[k] = p.win.localStorage.getItem(k); } p.native.ls = ls; p.win.close(); }
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bandejarele.txt'), logs.join('\n'));

(async () => {
  const r = { prueba: 'bandejarele', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay(), r3 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()]; RESERVA = [await r3.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const NUMS = [], BOOLS = [];
  const ok = (k, v) => { r[k] = v; BOOLS.push(k); }, num = (k, v) => { r[k] = v; NUMS.push(k); };
  const fin = () => {
    r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar|Puntero rechazado|BLOB_HASH|BLOB_GCM/.test(l)).slice(0, 3);
    r.fallan = (r.fallan || []).concat(BOOLS.filter((k) => r[k] !== true), NUMS.filter((k) => r[k] === null || r[k] === undefined), r.errores.length ? ['errores'] : []);
    r.resultado = r.fallan.length ? 'FALLO' : 'OK'; console.log('BANDEJARELE ' + JSON.stringify(r)); save(); process.exit(r.resultado === 'OK' ? 0 : 1);
  };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.fallan = ['no empareja']; return fin(); }
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A');
  await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);
  radio.block(nA, nB); // cada uno a su casa: sin Bluetooth
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  num('en_linea_s', await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000));
  const got = async (buf) => (await B.win.vaultLoadMessages(idA)).filter((m) => m.attachmentType && !m._own && (m.attachmentPayload || nB.files.get(m.attachmentRef)) === buf.toString('base64')).length;
  const own = async (name) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.attachmentType && ((m.attachmentMeta || {}).name === name || String(m.content || '').indexOf(name) >= 0));
  const ownId = async (name) => { await waitFor(async () => !!(await own(name)), 20000); const m = await own(name); return m && (m.msgId || m.messageId || m.id); };
  const confirmado = (name) => waitFor(async () => { const m = await own(name); return !!m && ['delivered', 'read'].includes(m.status); }, 120000);
  const cutNet = (p) => { const net = p.win.bleInterface.net; net.relays.forEach((rl) => { try { if (rl.ws) rl.ws.close(); } catch (e) {} }); return sleep(400).then(() => { net.relays.forEach((rl) => { rl.open = false; rl.ws = null; rl.retryAt = Date.now() + 9e6; }); }); };
  const holdNet = (p) => { p.win.bleInterface.net.relays.forEach((rl) => { if (!rl.open) rl.retryAt = Date.now() + 9e6; }); };
  const enBandeja = (id) => nA.outbox && nA.outbox.items.find((x) => x.id === id && x.chunks && x.chunks.length > 0);
  const N = (bytes) => Math.ceil((bytes + 16) / 40960);
  const trozosDe = (rl) => new Set(rl.events.filter((e) => e && e.kind === 1064).map((e) => e.id));

  // 1) sin internet: el archivo queda preparado en el teléfono, con los relés de siempre en su puntero
  await cutNet(A);
  const G = 1500000, f = await sendFile(A, 'reserva.bin', G), id = await ownId('reserva.bin');
  A.setActive(false); holdNet(A);
  num('preparado_s', await waitFor(() => !!enBandeja(id), 30000));
  // 2) vuelve el internet, pero los de siempre no contestan a A: sube 10 trozos por el de reserva y NEXO se cierra
  const net = A.win.bleInterface.net, pe = net.publishEach, con = net._connect; let enVuelo = 0, cortado = false, intentos = 0, deja = false;
  // F-128: cuentan los trozos GUARDADOS en el de reserva, no los intentos: los que fallaban al cortarse el de siempre contaban y se cerraba antes de
  // los 10. Hasta que los de siempre están cerrados no sale ninguno
  net.publishEach = async function (ev) {
    if (!ev || ev.kind !== 1064) return pe.apply(this, arguments);
    intentos++;
    while (!deja || trozosDe(r3).size + enVuelo >= 10) { if (trozosDe(r3).size >= 10) { cortado = true; return new Promise(() => {}); } await sleep(20); }
    enVuelo++;
    try { return await pe.apply(this, arguments); } finally { enVuelo--; }
  };
  // F-117: uno de los de siempre vuelve a conectar justo antes (en la cobertura pasaba por la carrera; aquí, siempre)
  { const x = net.relays.get(RELAYS[1]); x.retryAt = 0; con.call(net, RELAYS[1]); num('uno_vuelve_s', await waitFor(() => x.open, 10000)); }
  // F-128: y la app ya empezó a subir por él cuando se corta (en la cobertura pasaba según la carga; aquí, siempre)
  num('app_empieza_s', await waitFor(() => intentos > 0, 15000));
  net._connect = function (u) { if (RELAYS.indexOf(u) >= 0) { const x = net.relays.get(u); if (x) { x.fails = 99; x.retryAt = Date.now() + 9e6; } return undefined; } return con.apply(this, arguments); };
  net.relays.forEach((x, u) => { if (RELAYS.indexOf(u) >= 0) { x.fails = 99; try { if (x.ws) x.ws.close(); } catch (e) {} } }); // F-117: también el que ya estaba abierto o abriéndose
  num('cerrados_s', await waitFor(() => RELAYS.every((u) => { const x = net.relays.get(u); return !x || (!x.open && !x.ws); }), 10000));
  deja = true;
  A.setActive(true);
  for (let i = 0; i < 60 && !cortado; i++) { net._spareCheck(); net.tick(); await sleep(1000); }
  ok('app_sube_por_reserva', cortado && trozosDe(r3).size === 10 && trozosDe(r1).size === 0 && trozosDe(r2).size === 0);
  await sleep(1000);
  A.setActive(false); await sleep(500); cierra(A); nA.destroyActivity();
  // 3) el nativo termina con los de siempre; B no tiene el de reserva
  // F-75b: con solo el de reserva abierto, el nativo no da ningún trozo por subido ni manda el aviso
  nA.netBg.relays = RESERVA.slice();
  const p0 = await pumpOutbox(nA);
  ok('reserva_no_cuenta', p0.trozos === 0 && p0.a_medias.includes(id) && !p0.publicados.includes(id));
  nA.netBg.relays = RESERVA.concat(RELAYS);
  ok('B_sin_reserva', !B.win.bleInterface.net.openRelayUrls().includes(RESERVA[0]));
  const p = await pumpOutbox(nA);
  r.sube_nativo = p.trozos;
  ok('nativo_da_el_aviso', p.publicados.includes(id));
  num('llega_entero_s', await waitFor(async () => (await got(f)) === 1, 40000));
  const todos = trozosDe(r1); [r2, r3].forEach((x) => trozosDe(x).forEach((e) => todos.add(e)));
  r.trozos_distintos = todos.size; r.esperados = N(G); // borrados al confirmar: como mucho, los suyos
  ok('un_solo_cifrado', todos.size <= N(G));
  fin();
})().catch((e) => { console.log('BANDEJARELE ' + JSON.stringify({ prueba: 'bandejarele', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); save(); process.exit(1); });
