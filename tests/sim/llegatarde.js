// F-11 (dueño, 21-12): un mensaje que el emisor tuvo en cola días llega tarde y el receptor lo ponía AL FINAL del chat con la
// hora de llegada. Lo correcto: el receptor lo coloca por la hora en que se escribió (la del msgId «msg…<13 cifras ms>…»,
// autenticado con el AAD del cifrado E2E) y lo marca «llegó tarde» (guarda también la hora de llegada, rxTs).
// Camino real: A y B se conocen en persona, se corta el Bluetooth y hablan por internet (relés Nostr locales, como net.js).
// A manda «nuevo» con la hora normal; luego, con el reloj de A atrasado 3 días SOLO al escribir/guardar, manda «viejo»
// (su msgId lleva la hora de hace 3 días, como uno que estuvo en cola). B lo recibe AHORA.
//  L1  en el almacén de B, el viejo tiene timestamp ≈ hora del msgId (±60 s), no la de llegada;
//  L2  el viejo tiene late (1/truthy) y rxTs ≈ hora de llegada (±60 s);
//  L3  en el chat de B la burbuja del viejo va ANTES que la del nuevo (con el chat abierto y al reabrirlo);
//  L4  la burbuja del viejo lleva .msg-late;
//  L5  un mensaje normal (el nuevo) no lleva late ni .msg-late.
// Contraprueba (sin el arreglo): L1–L4 fallan. Uso: node llegatarde.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const TAG = 'LLEGATARDE';
const LOGF = path.join(__dirname, 'last_logs_llegatarde.txt');
const DIAS3 = 3 * 86400000;
const TOL = 60000;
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
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const idTs = (id) => { const m = /^msg_?(\d{13})/.exec(String(id || '')); return m ? Number(m[1]) : null; };

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  // Se conocen en persona (Bluetooth) y luego cada uno en su casa: solo internet
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  radio.block(nA, nB);
  const viaA = () => A.win.bleInterface.linkOf(idB), viaB = () => B.win.bleInterface.linkOf(idA);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => viaA() === 'internet' && viaB() === 'internet', 60000);
  await sleep(500);
  const find = async (p, from, text) => (await p.win.vaultLoadMessages(from)).find((m) => !m._own && m.content === text) || null;
  const bubbles = (p) => Array.from(p.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const idxOf = (p, t) => bubbles(p).findIndex((m) => m.textContent.indexOf(t) >= 0);
  const bubbleWith = (p, t) => bubbles(p).find((m) => m.textContent.indexOf(t) >= 0) || null;
  const NUEVO = 'NUEVO de hace poco', VIEJO = 'VIEJO escrito hace 3 dias';

  // 1) «nuevo», con la hora normal
  sendText(A, NUEVO);
  r.nuevo_llega_s = await waitFor(async () => !!(await find(B, idA, NUEVO)), 30000);
  await sleep(1500);

  // 2) «viejo»: el reloj de A va 3 días atrás SOLO mientras escribe y guarda el mensaje (el envío sale con la hora real)
  const realNow = A.win.Date.now;
  const tViejo = Date.now() - DIAS3;
  const desfase = tViejo - Date.now();
  A.win.Date.now = function () { return realNow.call(A.win.Date) + desfase; };
  try { sendText(A, VIEJO); } finally { A.win.Date.now = realNow; }
  let tLlegada = null;
  r.viejo_llega_s = await waitFor(async () => { if (await find(B, idA, VIEJO)) { tLlegada = Date.now(); return true; } return false; }, 60000);
  await sleep(1500);
  const ownViejo = (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === VIEJO);
  r.A_msgId_viejo_hace_3_dias = !!(ownViejo && idTs(ownViejo.msgId) !== null && Math.abs(idTs(ownViejo.msgId) - tViejo) <= TOL);

  const mViejo = await find(B, idA, VIEJO), mNuevo = await find(B, idA, NUEVO);
  r.B_msgId_viejo = mViejo ? String(mViejo.msgId || mViejo.messageId || '') : null;
  r.B_msgId_lleva_hora_de_hace_3_dias = !!(mViejo && idTs(r.B_msgId_viejo) !== null && Math.abs(idTs(r.B_msgId_viejo) - tViejo) <= TOL);
  r.viejo_en_B = mViejo ? { timestamp: mViejo.timestamp, rxTs: mViejo.rxTs, late: mViejo.late, tViejo, tLlegada } : null;
  // L1: hora de escritura (la del msgId), no la de llegada
  r.L1_timestamp_es_hora_de_escritura = !!(mViejo && typeof mViejo.timestamp === 'number' && Math.abs(mViejo.timestamp - tViejo) <= TOL);
  // L2: marca «llegó tarde» y la hora de llegada guardada aparte
  r.L2_late_y_rxTs_de_llegada = !!(mViejo && mViejo.late && typeof mViejo.rxTs === 'number' && tLlegada !== null && Math.abs(mViejo.rxTs - tLlegada) <= TOL);
  // L3: orden en el chat de B (abierto mientras llegó y al reabrirlo)
  const orden = () => { const iv = idxOf(B, VIEJO), iN = idxOf(B, NUEVO); return { viejo: iv, nuevo: iN, ok: iv >= 0 && iN >= 0 && iv < iN }; };
  r.orden_chat_abierto = orden();
  const lateVivo = !!(bubbleWith(B, VIEJO) && bubbleWith(B, VIEJO).querySelector('.msg-late'));
  await closeChat(B); await sleep(500);
  r.B_reabre_chat = await openChatWith(B, 'A'); await sleep(1500);
  r.orden_al_reabrir = orden();
  r.L3_viejo_antes_que_nuevo = r.orden_chat_abierto.ok && r.orden_al_reabrir.ok;
  // L4: marca visible «llegó tarde»
  r.L4_burbuja_viejo_msg_late = lateVivo && !!(bubbleWith(B, VIEJO) && bubbleWith(B, VIEJO).querySelector('.msg-late'));
  // L5: lo normal no se marca
  const bN = bubbleWith(B, NUEVO);
  r.L5_nuevo_sin_marca = !!(mNuevo && !mNuevo.late && bN && !bN.querySelector('.msg-late'));

  const conds = ['L1_timestamp_es_hora_de_escritura', 'L2_late_y_rxTs_de_llegada', 'L3_viejo_antes_que_nuevo', 'L4_burbuja_viejo_msg_late', 'L5_nuevo_sin_marca'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  const okAll = r.en_linea_por_internet_s !== null && r.nuevo_llega_s !== null && r.viejo_llega_s !== null && conds.every((k) => r[k] === true);
  r.resultado = okAll ? 'OK' : 'FALLO';
  console.log(TAG + ' ' + JSON.stringify(r));
  fs.writeFileSync(LOGF, logs.join('\n'));
  try { await r1.stop(); await r2.stop(); } catch (e) {}
  process.exit(okAll ? 0 : 1);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
