// F-39 (dueño 28-12): internet por SATÉLITE, donde la compañía lo dé: solo lo ligero. A y B sin Bluetooth ni Wi-Fi entre ellos, con relés de prueba.
//  S1  A pasa de datos a satélite: el texto llega en los dos sentidos      S2  un archivo de 97 KB NO sale (0 trozos) y la fila dice por qué
//  S3  uno chico (12 KB) sí sale      S4  A no baja uno grande que le mandan, sin gastar intentos      S5  sin videollamada, sin vista de enlaces ni
//      presta internet      S6  al volver los datos normales, el grande sale y el que esperaba se baja, solos, sin tocar nada
// Uso: node zona.js satelite.js
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const CELL_UP_BPS = 40 * 1024; // subida con datos móviles (supuesto: el S24 subió 97 KB × 3–4 copias en 14,3 s ≈ 28–37 KB/s)
const FILE_BYTES = 97 * 1024;
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
// F-DM: un relé caído PARA ESE TELÉFONO (native.wsDown): sus conexiones nuevas no abren (como uno caído de verdad)
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const relNorm = (u) => String(u || '').replace(/\/+$/, '');
const logs = [], logT = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
// La subida del teléfono: todo lo que manda a los relés pasa por aquí (se cuenta; con datos, a CELL_UP_BPS compartidos, en orden)
function shapeUplink(win, up) {
  const proto = win.WebSocket.prototype, oSend = proto.send;
  proto.send = function (d) {
    const s = String(d), len = Buffer.byteLength(s);
    up.bytes += len;
    if (s.startsWith('["EVENT",{') && s.indexOf('"kind":1064') > 0) { up.blobBytes += len; up.blobFrames++; } // trozos del buzón de archivos
    if (s.startsWith('["REQ"') && s.indexOf('"kinds":[1059]') > 0) { try { const m = JSON.parse(s); up.reqs.push({ url: this.url, since: m[2].since, t: Date.now() }); } catch (e) {} }
    if (!up.bps) return oSend.call(this, d);
    const now = Date.now(), at = Math.max(now, up.free) + len * 1000 / up.bps;
    up.free = at;
    const ws = this;
    setTimeout(() => { try { if (ws.readyState === 1) oSend.call(ws, d); } catch (e) {} }, at - now);
  };
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => { logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300)); logT.push(Date.now()); }));
  const up = { bytes: 0, bps: 0, free: 0, reqs: [], blobBytes: 0, blobFrames: 0 };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.NEXO_SPARE_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      shapeUplink(win, up);
      const Real = win.WebSocket;
      const WS = function (u, pr) { if (native.wsDown && native.wsDown.has(relNorm(u))) return new NoNetWS(u); return pr ? new Real(u, pr) : new Real(u); };
      WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype;
      win.WebSocket = WS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, up };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendFile(p, name, bytes, seed) {
  const b = Buffer.alloc(bytes); let x = seed; for (let i = 0; i < b.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x & 255; }
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b;
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms, every) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(every || 200); } return null; }
async function findFile(p, chat, b64) {
  const list = await p.win.vaultLoadMessages(chat);
  return list.find((m) => !m._own && m.attachmentType && !m.deleted && !m.hidden && (m.attachmentPayload || p.native.files.get(m.attachmentRef)) === b64) || null;
}
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); clearInterval(p.win.bleInterface.net._timer); } catch (e) {} }
const net = (p) => p.win.bleInterface.net;
const RN = (u) => 'r' + (RELAYS.indexOf(u) + 1);

const vuelca = setInterval(() => { try { fs.writeFileSync(path.join(__dirname, 'last_logs_satelite.txt'), logs.join('\n')); } catch (e) {} }, 3000); vuelca.unref();
(async () => {
  const r = { prueba: 'satelite' }, rel = [new NostrRelay(), new NostrRelay(), new NostrRelay()]; RELAYS = []; for (const x of rel) RELAYS.push(await x.start());
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  let previas = 0; nA.opts.linkPreview = () => { previas++; return { status: 'red' }; };
  [nA, nB].forEach((n) => { radio.add(n); n.load(); }); const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const par = await addFound(A, 'B'); A.win.bleInterface.togglePanel(); if (!par) throw new Error('no empareja');
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000); await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB); nA.setNetwork('cell'); nB.setNetwork('cell'); net(A).tick(); net(B).tick();
  const enLinea = () => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet';
  r.en_linea_s = await waitFor(enLinea, 60000);
  if (r.en_linea_s === null) throw new Error('no se ven por internet');
  const got = (p, de, t) => async () => (await p.win.vaultLoadMessages(de)).some((m) => !m._own && String(m.content).trim() === t);
  const videoAntes = A.win.bleInterface.calls.canVideo(idB);
  nA.setNetwork('sat'); await sleep(3000); r.vuelve_s = await waitFor(enLinea, 40000);
  sendText(A, 'desde el satélite'); r.ida_s = await waitFor(got(B, idA, 'desde el satélite'), 30000); sendText(B, 'te leo'); r.vuelta_s = await waitFor(got(A, idB, 'te leo'), 30000); r.S1 = r.ida_s !== null && r.vuelta_s !== null;
  if (!r.S1) throw new Error('los textos no van por satélite ' + JSON.stringify(r));
  const b0 = A.up.blobFrames, g1 = (await sendFile(A, 'grande.bin', 97 * 1024, 7)).toString('base64'); await sleep(9000);
  r.trozos = A.up.blobFrames - b0; const llego = !!(await findFile(B, idA, g1)); // la explicación sale sola
  r.dice = Array.from(A.win.document.querySelectorAll('.nx-env-info')).map((x) => x.textContent).join(' ').slice(0, 120); r.S2 = r.trozos === 0 && !llego && /satélite|satellite/i.test(r.dice);
  const c1 = (await sendFile(A, 'chico.bin', 12 * 1024, 9)).toString('base64'); r.chico_s = await waitFor(() => findFile(B, idA, c1), 40000); r.S3 = r.chico_s !== null;
  const g2 = (await sendFile(B, 'suyo.bin', 97 * 1024, 11)).toString('base64'); await waitFor(() => A.win.bleInterface._blobIn && A.win.bleInterface._blobIn.size > 0, 40000); await sleep(4000);
  const jobs = Array.from((A.win.bleInterface._blobIn || new Map()).values()); r.jobs = jobs.map((j) => j.tries); r.S4 = jobs.length === 1 && jobs[0].tries === 0 && !(await findFile(A, idB, g2));
  sendText(A, 'mira https://ejemplo.test/x'); await sleep(2500);
  r.v = [videoAntes, A.win.bleInterface.calls.canVideo(idB), A.win.bleInterface.calls.canCall(idB), previas, net(A).gw._canShare()]; r.S5 = r.v[0] === true && r.v[1] === false && r.v[2] === true && previas === 0 && r.v[4] !== 'ok';
  nA.setNetwork('cell'); r.sale_s = await waitFor(() => findFile(B, idA, g1), 90000); r.baja_s = await waitFor(() => findFile(A, idB, g2), 90000); r.S6 = r.sale_s !== null && r.baja_s !== null;
  r.resultado = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('SATELITE ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_satelite.txt'), logs.join('\n')); shutdown(A); shutdown(B); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('SATELITE ERROR ' + String(e && e.stack || e).slice(0, 600)); fs.writeFileSync(path.join(__dirname, 'last_logs_satelite.txt'), logs.join('\n')); process.exit(1); });
