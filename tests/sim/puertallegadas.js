// PUERTA DE LLEGADAS (dueño 09-12, diag. nx126df3f4: «la prioridad son los mensajes de llegada; la sincronía arranca DESPUÉS de que hayan
// llegado»). Al abrir la app (en frío o al volver), la sincronía (sendSessionSync / respuesta a un «ss») comparaba el chat ANTES de que
// entrara lo que la parte nativa recibió con la app cerrada (netBgDrain, que en el teléfono tarda) → «PÉRDIDA» falsa y reenvíos.
// A y B solo por internet; B en segundo plano (su app no escucha); A manda 3 textos que guarda la parte nativa de B; su lectura tarda 1,5 s
// (4 s en frío).
//   P1 VUELTA: B vuelve y pide la sincronía al momento (como al abrir el chat desde el aviso): su resumen ya cuenta los 3 textos.
//   P2 FRÍO: B se reinicia con 2 textos más guardados por la parte nativa y pide la sincronía nada más arrancar: igual.
//   P3 TOPE: si la lectura nativa no contesta nunca, la sincronía sale igual en ≤ 8 s (no se queda esperando).
//   P4 sin nada pendiente (ya todo dentro), la sincronía no espera de más (< 1,5 s).
// Contraprueba con la build anterior: P1 y P2 fallan (el resumen sale sin los textos).
// Uso: node puertallegadas.js <dir_build>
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
function instrument(native, pl, who) {
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  if (who !== 'A') return;
  const oS = pl.saveToFile;
  pl.saveToFile = (a) => { const len = String((a && a.content) || '').length; return oS(a); };
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); instrument(native, pl, name);
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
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
function pickFile(p, name, b) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]'));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function setVisible(p, vis) {
  const d = p.win.document; p._vis = vis ? 'visible' : 'hidden';
  if (!p._visDef) { Object.defineProperty(d, 'visibilityState', { configurable: true, get: () => p._vis }); Object.defineProperty(d, 'hidden', { configurable: true, get: () => p._vis === 'hidden' }); p._visDef = true; }
  d.dispatchEvent(new p.win.Event('visibilitychange'));
}
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }
async function freshB(B) { const net = B.win.bleInterface.net; net._closeAll(); await sleep(300); net.relays.forEach((rl) => { rl.retryAt = 0; }); await net.tick(); return waitFor(() => net._openCount() === RELAYS.length, 20000); }

(async () => {
  const r = { prueba: 'puertallegadas', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  // la lectura de lo guardado por la parte nativa tarda (en el teléfono: archivo + descifrado); colgada = nunca contesta
  let drainMs = 1500, drainHang = false;
  const origPlugin = nB.plugin.bind(nB);
  nB.plugin = function () { const pl = origPlugin(); const d0 = pl.netBgDrain; pl.netBgDrain = (...a) => new Promise((res, rej) => { if (drainHang) return; setTimeout(() => d0(...a).then(res, rej), drainMs); }); return pl; };
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('PUERTALLEGADAS ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  await openChatWith(A, 'B');
  const have = async (p, t) => (await p.win.vaultLoadMessages(idA)).some((m) => !m._own && String(m.content).trim() === t);
  // espía: en cada resumen de sincronía de B con A, ¿qué textos estaban ya en el chat?
  const resumenes = [];
  const espia = (p) => { const ack = p.win.bleInterface.ackSystem, s0 = ack._syncSummary.bind(ack); ack._syncSummary = function (peer, ...a) { const at = Date.now(); const pr = (String(peer).toLowerCase() === idA) ? p.win.vaultLoadMessages(idA).then((ms) => resumenes.push({ at, txt: ms.filter((m) => !m._own).map((m) => String(m.content).trim()) })) : Promise.resolve(); return pr.then(() => s0(peer, ...a)); }; };
  const pideSync = (p) => { const bi = p.win.bleInterface; bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idA) || ('net:' + idA), idA); };
  // guarda en la parte nativa de B lo que A manda mientras B no escucha
  const capturar = async (textos) => {
    const k1 = r1.events.length, k2 = r2.events.length;
    for (const t of textos) { sendText(A, t); await sleep(1200); }
    await sleep(2500);
    const ids = new Set(), evs = [];
    r1.events.slice(k1).concat(r2.events.slice(k2)).forEach((e) => { if (e && !ids.has(e.id)) { ids.add(e.id); evs.push(JSON.stringify(e)); } });
    return evs;
  };
  // P1 VUELTA
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:closeChat', { detail: {} }));
  setVisible(B, false); shutdown(B);
  const netB = B.win.bleInterface.net, realConnect = netB._connect; netB._connect = function () {};
  await sleep(800);
  const t1 = ['vuelta uno', 'vuelta dos', 'vuelta tres'];
  nB.netBgInbox = await capturar(t1);
  r.P1_guardados = nB.netBgInbox.length;
  espia(B); resumenes.length = 0;
  netB._connect = realConnect; netB.relays.forEach((rl) => { rl.retryAt = 0; });
  const tv = Date.now();
  setVisible(B, true); pideSync(B);
  r.P1_resumen_s = await waitFor(() => resumenes.length > 0, 12000);
  const p1 = resumenes[0] || { txt: [] };
  r.P1_resumen_con_todo = t1.every((t) => p1.txt.indexOf(t) >= 0);
  r.P1_espero_ms = p1.at ? p1.at - tv : null;
  r.P1_llegan = await waitFor(async () => { for (const t of t1) if (!(await have(B, t))) return false; return true; }, 15000);
  // P4: ya todo dentro y los relés en marcha: otra sincronía no espera de más
  await sleep(7000); resumenes.length = 0; const t4 = Date.now(); pideSync(B);
  await waitFor(() => resumenes.length > 0, 8000);
  r.P4_sin_espera_ms = resumenes[0] ? resumenes[0].at - t4 : null;
  // P2 FRÍO: B se cierra; A manda 2 textos que guarda la parte nativa; B arranca de nuevo y pide la sincronía al momento
  setVisible(B, false); shutdown(B);
  B.win.bleInterface.net._connect = function () {};
  const t2 = ['frio uno', 'frio dos'];
  const ev2 = await capturar(t2);
  try { B.win.close(); } catch (e) {}
  // los relés tardan en volver tras arrancar el teléfono (aquí: caídos): solo está lo que guardó la parte nativa
  await r1.stop(); await r2.stop();
  await sleep(500);
  nB.netBgInbox = ev2; r.P2_guardados = ev2.length;
  drainMs = 4000; // en frío la lectura tarda más (arranque del teléfono)
  B = await boot('B', nB);
  espia(B); resumenes.length = 0;
  pideSync(B);
  r.P2_resumen_s = await waitFor(() => resumenes.length > 0, 12000);
  const p2 = resumenes[0] || { txt: [] };
  r.P2_resumen_con_todo = t2.every((t) => p2.txt.indexOf(t) >= 0);
  r.P2_llegan = await waitFor(async () => { for (const t of t2) if (!(await have(B, t))) return false; return true; }, 15000);
  // P3 TOPE: la lectura nativa no contesta nunca → la sincronía sale igual
  await sleep(1000);
  drainHang = true;
  setVisible(B, false); await sleep(500);
  nB.netBgInbox = [];
  resumenes.length = 0; const t3 = Date.now();
  setVisible(B, true); pideSync(B);
  await waitFor(() => resumenes.length > 0, 15000);
  r.P3_sale_ms = resumenes[0] ? resumenes[0].at - t3 : null;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.por_internet_s !== null && r.P1_guardados > 0 && r.P1_resumen_con_todo && r.P1_llegan !== null && r.P2_guardados > 0 && r.P2_resumen_con_todo && r.P2_llegan !== null &&
    r.P3_sale_ms !== null && r.P3_sale_ms <= 8000 && r.P4_sin_espera_ms !== null && r.P4_sin_espera_ms < 1500 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PUERTALLEGADAS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_puertallegadas.txt'), logs.join('\n'));
  shutdown(A); shutdown(B);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PUERTALLEGADAS ' + JSON.stringify({ prueba: 'puertallegadas', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_puertallegadas.txt'), logs.join('\n')); process.exit(1); });
