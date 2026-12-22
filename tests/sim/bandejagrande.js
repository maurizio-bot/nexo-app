// F-36 (bloque «TRES ESTADOS»): archivos de MÁS de 1 MB (hasta los 5 MB del buzón por relés) con la app dormida o cerrada. Antes se quedaban ⏳
// hasta abrir NEXO («Es grande: saldrá cuando abras»). Ahora la app deja al teléfono, por tandas y ya al empezar el envío, los trozos cifrados y
// firmados; el nativo sigue donde iba la app y la app sigue donde iba el nativo, siempre con los MISMOS trozos (ni claves ni nonces nuevos).
//  1) App DORMIDA sin internet: a medias, B no ve nada; NEXO se CIERRA a la mitad; el nativo termina → B lo tiene IDÉNTICO sin abrir A; al abrir, ✓✓ y nada repetido.
//  2) La app lo estaba subiendo y se oculta a la mitad: el nativo sube SOLO lo que falta.
//  3) El nativo a medias y NEXO reabierta tras morir: la app sube SOLO lo que falta, leyendo los trozos del teléfono.
// Contraprueba: --sin-grandes (el nativo de antes): con A dormida no llega.
// Uso: node bandejagrande.js <dir_build> [--sin-grandes]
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
let RELAYS = [];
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
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bandejagrande.txt'), logs.join('\n'));

(async () => {
  const sin = process.argv.includes('--sin-grandes');
  const r = { prueba: 'bandejagrande', build: path.basename(buildDir), sin_grandes: sin };
  const { outboxFileFits } = await importSrc('ui/ble_outbox.js');
  const F = (size) => ({ _own: true, status: 'pending', attachmentType: 'video', attachmentRef: 'f1', attachmentMeta: { size } });
  r.entra_hasta_5MB = outboxFileFits(F(3000000)) === true && outboxFileFits(F(5 * 1024 * 1024)) === true && outboxFileFits(F(9000000)) === false;
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const NUMS = [], BOOLS = ['entra_hasta_5MB'];
  const ok = (k, v) => { r[k] = v; BOOLS.push(k); }, num = (k, v) => { r[k] = v; NUMS.push(k); };
  const fin = () => {
    r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar|Puntero rechazado|BLOB_HASH|BLOB_GCM/.test(l)).slice(0, 3);
    r.fallan = (r.fallan || []).concat(BOOLS.filter((k) => r[k] !== true), NUMS.filter((k) => r[k] === null || r[k] === undefined), r.errores.length ? ['errores'] : []);
    r.resultado = r.fallan.length ? 'FALLO' : 'OK'; console.log('BANDEJAGRANDE ' + JSON.stringify(r)); save(); process.exit(r.resultado === 'OK' ? 0 : 1);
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
  // trozos DISTINTOS vistos por los relés (aunque se borren al confirmar): si algo se cifra otra vez, salen ids de más
  const vistos = new Set(); let deApp = new Set(); [r1, r2].forEach((rl) => { rl.opts.refuse = (e) => { if (e && e.kind === 1064) { vistos.add(e.id); deApp.add(e.id); } return null; }; });
  const enBandeja = (id) => nA.outbox && nA.outbox.items.find((x) => x.id === id && x.chunks && x.chunks.length > 0);
  const N = (bytes) => Math.ceil((bytes + 16) / 40960);

  // ===== 1) dormida sin internet; NEXO se cierra a la mitad; el nativo termina =====
  await cutNet(A);
  const G1 = 2500000, f1 = await sendFile(A, 'grande_uno.bin', G1), id1 = await ownId('grande_uno.bin');
  A.setActive(false); holdNet(A);
  const b1 = await waitFor(() => !!enBandeja(id1), 30000);
  if (sin) {
    r.contraprueba_no_entra = b1 === null; BOOLS.push('contraprueba_no_entra');
    await pumpOutbox(nA); ok('contraprueba_no_llega', (await waitFor(async () => (await got(f1)) > 0, 10000)) === null);
    return fin();
  }
  num('d_bandeja_s', b1);
  if (b1 === null) return fin();
  ok('d_trozos_cuadran', enBandeja(id1).chunks.length === N(G1));
  ok('d_por_tandas', nA.stats.outboxPutMax > 0 && nA.stats.outboxPutMax < 700000);
  const m1 = await pumpOutbox(nA, { soloTrozos: 20 });
  ok('d_a_medias_sin_aviso', m1.trozos === 20 && m1.a_medias.includes(id1) && m1.publicados.length === 0 && (await got(f1)) === 0);
  cierra(A); nA.destroyActivity(); // NEXO se cierra a la mitad
  const f = await pumpOutbox(nA);
  ok('d_nativo_termina', f.trozos === N(G1) - 20 && f.publicados.includes(id1));
  num('d_llega_identico_s', await waitFor(async () => (await got(f1)) === 1, 90000));
  nA.load(); A = await boot('A', nA); A.setActive(true); A.win.bleInterface.net.tick();
  num('d_confirmado_s', await confirmado('grande_uno.bin'));
  num('d_nativo_suelta_s', await waitFor(() => !enBandeja(id1), 60000));
  ok('d_nada_repetido', vistos.size === N(G1) && (await got(f1)) === 1);

  // ===== 2) la app a medio subir se oculta: el nativo solo lo que falta =====
  await waitFor(() => A.win.bleInterface.net.online(), 30000);
  await openChatWith(A, 'B');
  vistos.clear();
  // la app sube 10 trozos y ahí se queda sin red (Android la congela)
  const net = A.win.bleInterface.net, pe = net.publishEach; let nApp = 0, cortado = false;
  net.publishEach = function (ev) { if (ev && ev.kind === 1064) { if (nApp >= 10) { cortado = true; return new Promise(() => {}); } nApp++; } return pe.apply(this, arguments); };
  const G2 = 1500000, f2 = await sendFile(A, 'grande_dos.bin', G2), id2 = await ownId('grande_dos.bin');
  num('r_app_a_medias_s', await waitFor(() => cortado, 60000));
  num('r_bandeja_s', await waitFor(() => { const x = enBandeja(id2); return !!x && x.chunks.filter((k) => k.ok).length === 10; }, 30000));
  A.setActive(false); cierra(A); nA.destroyActivity();
  const p2 = await pumpOutbox(nA);
  ok('r_nativo_solo_lo_que_falta', p2.trozos === N(G2) - 10 && p2.publicados.includes(id2));
  num('r_llega_s', await waitFor(async () => (await got(f2)) === 1, 90000));
  ok('r_mismos_trozos', vistos.size === N(G2));
  nA.load(); A = await boot('A', nA); A.setActive(true); A.win.bleInterface.net.tick();
  num('r_confirmado_s', await confirmado('grande_dos.bin'));

  // ===== 3) el nativo a medias y NEXO reabierta tras morir: la app solo lo que falta =====
  await waitFor(() => A.win.bleInterface.net.online(), 30000);
  await openChatWith(A, 'B'); await cutNet(A); vistos.clear();
  const G3 = 1300000, f3 = await sendFile(A, 'grande_tres.bin', G3), id3 = await ownId('grande_tres.bin');
  A.setActive(false); holdNet(A);
  num('v_bandeja_s', await waitFor(() => !!enBandeja(id3), 30000));
  const p3 = await pumpOutbox(nA, { soloTrozos: 12 });
  ok('v_a_medias', p3.trozos === 12 && (await got(f3)) === 0);
  cierra(A); nA.destroyActivity(); nA.load();
  deApp = new Set(); // desde aquí solo sube la app (empieza ya durante el arranque)
  A = await boot('A', nA); A.setActive(true); A.win.bleInterface.net.tick();
  num('v_llega_s', await waitFor(async () => (await got(f3)) === 1, 120000));
  num('v_confirmado_s', await confirmado('grande_tres.bin'));
  r.v_de_la_app = deApp.size; ok('v_app_solo_lo_que_falta', deApp.size === N(G3) - 12 && vistos.size === N(G3));
  num('v_nativo_suelta_s', await waitFor(() => !enBandeja(id3), 60000));
  ok('v_una_copia', (await got(f3)) === 1);
  fin();
})().catch((e) => { console.error('FALLO:', e.stack); save(); console.log('BANDEJAGRANDE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
