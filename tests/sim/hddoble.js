// 30-11 (diag. S23 → S24 29-11 noche: un vídeo de TikTok salió DOS veces; dueño: la 1.ª burbuja se ve mal y la 2.ª bien): el HD de un
// vídeo que llega como MENSAJE (así lo entrega el buzón de archivos, `_blobComplete` → `_handlePayload`) creaba una burbuja nueva; solo
// el flujo de archivo (`nexo:ble:fileComplete`) miraba `hdFor`. Aquí: B recibe la previa de un vídeo de A y luego su HD como mensaje:
//  V1  queda UN solo mensaje (y una sola burbuja), el de la previa, ahora con el contenido del HD y marcado HD;
//  V2  un HD sin su previa guardada se guarda como vídeo normal (una burbuja), no se pierde.
// Contraprueba (build anterior): dos mensajes.
// Uso: node hddoble.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  native.btCalls = native.btCalls || [];
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin();
      // espía: toda llamada Bluetooth hacia un dispositivo (escritura de texto, trozo binario o conexión)
      ['sendMessage', 'sendBinary', 'connectToDevice'].forEach((k) => {
        const o = pl[k]; if (typeof o !== 'function') return;
        pl[k] = (a) => { try { native.btCalls.push({ t: Date.now(), k, id: String((a && (a.deviceId || a.address)) || ''), off: !!native.btOff }); } catch (e) {} return o(a); };
      });
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
function pickFile(p, name, b) {
  p.win.document.querySelector('.attach-menu-item[data-type="file"]').dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const has = (p, from, pred) => p.win.vaultLoadMessages(from).then((l) => l.some(pred));

(async () => {
  const r = { prueba: 'hddoble', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('HDDOBLE ' + JSON.stringify({ prueba: 'hddoble', resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A');
  const previa = Buffer.alloc(3000, 7).toString('base64'), hd = Buffer.alloc(60000, 9).toString('base64');
  const llega = (id, payload, meta) => B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:messageReceived', { detail: {
    messageId: id, msgId: id, content: '', attachmentType: 'video', attachmentPayload: payload, attachmentMeta: Object.assign({ type: 'video', mime: 'video/mp4' }, meta),
    senderNexoId: idA, senderName: 'A', e2e: true, timestamp: Date.now() } }));
  const videos = async () => ((await B.win.vaultLoadMessages(idA)) || []).filter((m) => m.attachmentType === 'video' && !m.deleted);
  const cuerpo = async (m) => (typeof m.attachmentPayload === 'string' && m.attachmentPayload.length > 16) ? m.attachmentPayload : (m.attachmentRef && B.win.vaultLoadFile ? await B.win.vaultLoadFile(m.attachmentRef) : '');
  // V1: previa y luego su HD como mensaje
  llega('msgvid1', previa, { preview: true });
  r.V1_previa_guardada = await waitFor(async () => (await videos()).length === 1, 8000) !== null;
  llega('msgvid1_hd', hd, { hdFor: 'msgvid1', size: hd.length });
  await sleep(2500);
  const v1 = await videos();
  r.V1_mensajes = v1.length;
  r.V1_es_el_de_la_previa = v1.length === 1 && (v1[0].messageId || v1[0].msgId) === 'msgvid1';
  r.V1_contenido_hd = v1.length === 1 && (await cuerpo(v1[0])) === hd;
  r.V1_marcado_hd = v1.length === 1 && !!(v1[0].attachmentMeta && v1[0].attachmentMeta.hd);
  r.V1_burbujas = B.win.document.querySelectorAll('.message .video-attachment').length;
  // V2: un HD sin su previa
  llega('msgvid2_hd', hd, { hdFor: 'msgvid2', size: hd.length });
  await sleep(2500);
  const v2 = (await videos()).filter((m) => /msgvid2/.test(m.messageId || m.msgId || ''));
  r.V2_mensajes = v2.length;
  r.V2_guardado_como_video = v2.length === 1 && (v2[0].messageId || v2[0].msgId) === 'msgvid2' && (await cuerpo(v2[0])) === hd;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|Assembly timeout|net::ERR|fetch|WebSocket/.test(l)).slice(0, 5);
  const ok = r.V1_previa_guardada && r.V1_mensajes === 1 && r.V1_es_el_de_la_previa && r.V1_contenido_hd && r.V1_marcado_hd && r.V1_burbujas === 1 &&
    r.V2_mensajes === 1 && r.V2_guardado_como_video && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('HDDOBLE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_hddoble.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})();
