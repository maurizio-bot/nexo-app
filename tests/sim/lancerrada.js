// F-69 (22-12, dueño «como un WhatsApp»): A y B en la misma Wi-Fi, SIN Bluetooth ni internet, y la app de B cerrada. Antes el Wi-Fi local se paraba al
// cerrar la app: ni llegaba, ni avisaba, ni sonaba la llamada hasta abrirla. Con la app cerrada:
//  1. un texto y una foto por la conexión que ya había: B avisa, guarda y confirma (✓✓ en A);
//  2. la conexión se rehace (se fue el Wi-Fi un momento): la app de B no puede contestar la comprobación cifrada; la contesta su nativo con la firma
//     de la pareja y el siguiente texto también llega; alguien que dice ser B sin su clave no recibe nada;
//  3. una llamada suena;  4. al abrir la app está todo, una vez.
// Uso: node lancerrada.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RELAYS = [];
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const vis = {};
async function boot(name, native) {
  native.listeners = new Map();
  vis[name] = 'visible';
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.confirm = () => true;
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis[name] === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) { let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendPhoto(p, kb, seed) {
  const buf = Buffer.alloc(kb * 1024); for (let i = 0; i < buf.length; i++) buf[i] = (i * seed + 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(200);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { value: [new p.win.File([buf], 'foto' + seed + '.jpg', { type: 'image/jpeg' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return +((Date.now() - t0) / 1000).toFixed(1); } catch (e) {} await sleep(200); } return null; }

const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_lancerrada.txt'), logs.join('\n'));
(async () => {
  const radio = new Radio(), r = { prueba: 'lancerrada', build: path.basename(buildDir) }, BOOLS = [], NUMS = [];
  const ok = (k, v) => { r[k] = v; BOOLS.push(k); }, num = (k, v) => { r[k] = v; NUMS.push(k); };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, opts, { wifi: 'casa', noTor: true })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts, { wifi: 'casa', noTor: true }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const fin = () => {
    r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
    r.fallan = (r.fallan || []).concat(BOOLS.filter((k) => r[k] !== true), NUMS.filter((k) => r[k] === null || r[k] === undefined), r.errores.length ? ['errores'] : []);
    r.resultado = r.fallan.length ? 'FALLO' : 'OK'; console.log('LANCERRADA ' + JSON.stringify(r)); save(); process.exit(r.resultado === 'OK' ? 0 : 1);
  };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.fallan = ['no empareja']; return fin(); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 20000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 20000);
  num('wifi_s', await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi' && B.win.bleInterface.linkOf(idA) === 'wifi', 60000));
  radio.block(nA, nB);
  // 0) la app de B a la vista pero sin poder leer la comprobación (desfase de cifrado): su nativo contesta el reto, pero ella tiraría lo que llegue
  // por ahí: el Wi-Fi NO cuenta como camino
  const lanB = B.win.bleInterface.lan, om = lanB._onMessage;
  nA.setWifi(null); await sleep(9000); lanB._onMessage = function () { return Promise.resolve(); };
  nA.setWifi('casa'); ok('app_viva_sin_comprobar_no_es_camino', (await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi', 14000)) === null);
  lanB._onMessage = om;
  num('comprobada_s', await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi' && B.win.bleInterface.linkOf(idA) === 'wifi', 40000));
  await closeChat(B); setVisible(B, false); await sleep(500);
  B.win.close(); nB.destroyActivity(); await sleep(1500);

  const avisos = (t0) => nB.notifLog.filter((n) => n.t >= t0 && n.chatId === idA && n.closed);
  const estado = async (f) => ((await A.win.vaultLoadMessages(idB)).find(f) || {}).status || '';
  const visto = (f, ms) => waitFor(async () => /delivered|read/.test(await estado(f)), ms);
  // 1) por la conexión que ya había
  let t0 = Date.now(); sendText(A, 'cerrada-1');
  num('texto_avisa_s', await waitFor(() => avisos(t0).length >= 1, 15000));
  num('texto_confirmado_s', await visto((m) => m.content === 'cerrada-1', 15000));
  t0 = Date.now(); await sendPhoto(A, 30, 13);
  num('foto_avisa_s', await waitFor(() => avisos(t0).some((n) => /📷 Foto|📎 Archivo/.test(n.text)), 20000));
  num('foto_confirmada_s', await visto((m) => m._own && m.attachmentType, 20000));
  // 2) la conexión se rehace con la app de B cerrada
  // F-161: el teléfono de B demuestra quién es en el acto: no hace falta un toque por Google para comprobar el Wi-Fi (no hay mensaje detrás)
  const netA = A.win.bleInterface.net, wf = netA.wakeFor; let toquesWifi = 0; netA.wakeFor = function (nx, why) { if (!why) toquesWifi++; return wf.apply(this, arguments); };
  nA.setWifi(null); await sleep(9000); nA.setWifi('casa');
  num('rehecha_s', await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi', 30000));
  await sleep(4500); ok('sin_toque_de_mas', toquesWifi === 0); netA.wakeFor = wf;
  t0 = Date.now(); sendText(A, 'cerrada-2');
  num('texto2_avisa_s', await waitFor(() => avisos(t0).length >= 1, 15000));
  num('texto2_confirmado_s', await visto((m) => m.content === 'cerrada-2', 15000));
  // alguien que dice ser B y no tiene la clave de la pareja: la comprobación no pasa
  nA.setWifi(null); await sleep(9000);
  const claves = nB.ackKeys; nB.ackKeys = new Map([[idA, Buffer.alloc(32, 9)]]); const antes = (nB.bgInbox || []).length;
  nA.setWifi('casa'); const falso = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi', 14000);
  ok('impostor_no_pasa', falso === null && (nB.bgInbox || []).length === antes);
  nB.ackKeys = claves; nA.setWifi(null); await sleep(9000); nA.setWifi('casa');
  num('rehecha2_s', await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi', 30000));
  // 3) la llamada suena
  click(A.win, A.win.document.getElementById('nexo-call-btn'));
  num('llamada_suena_s', await waitFor(() => !!nB.callNotif, 15000));
  await sleep(1000);
  // 4) al abrir está todo, una vez
  nB.load(); B = await boot('B', nB);
  const tiene = async (f) => (await B.win.vaultLoadMessages(idA)).filter(f).length === 1;
  num('al_abrir_s', await waitFor(async () => (await tiene((m) => m.content === 'cerrada-1')) && (await tiene((m) => m.content === 'cerrada-2')) && (await tiene((m) => !m._own && m.attachmentType)), 30000));
  num('wifi_otra_vez_s', await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi' && B.win.bleInterface.linkOf(idA) === 'wifi', 60000));
  fin();
})().catch((e) => { console.log('LANCERRADA ' + JSON.stringify({ prueba: 'lancerrada', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); save(); process.exit(1); });
