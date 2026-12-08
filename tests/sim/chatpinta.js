// 02-12 (dueño, capturas 16:27: la lista de chats dice «Nada mas me levantas falsos» hace 3 min, pero al abrir el chat NO está):
// con el chat ABIERTO, _renderMessage marcaba el id como «ya dibujado» y solo lo GUARDABA al final, tras pintar la burbuja; un error
// al pintar (atrapado y callado) dejaba el mensaje sin guardar, con su vista previa en la lista, y cualquier reenvío del mismo id se
// descartaba por «ya dibujado». Ahora se guarda ANTES de pintar.
//  C1  B tiene abierto el chat con A; llega un mensaje y el pintado falla: queda GUARDADO y se ve al reabrir el chat.
// Contraprueba (sin el arreglo): FALLO (guardado=false). Uso: node chatpinta.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
let RELAYS = [];
const { NostrRelay } = require('./nostr_relay');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k)); if (!a) return d; const v = a.split('=')[1]; return v === undefined ? true : Number(v); };
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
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
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; if (!win.URL.createObjectURL) { win.URL.createObjectURL = () => 'blob:nexo-test'; win.URL.revokeObjectURL = () => {}; } Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: async (t) => { win.__copied = t; } } }); 
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  // El simulador solo informa de lo visto al empezar a escanear (Android sigue informando): reiniciar
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}

async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
(async () => {
  const r = { prueba: 'chatpinta', build: path.basename(buildDir) };
  const r1 = new NostrRelay(); RELAYS = [await r1.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const ok = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!ok) { console.log('CHATPINTA ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await openChatWith(A, 'B'); await sendText(A, 'hola B'); await sleep(2500); await closeChat(A);
  // B abre el chat con A; llega un mensaje y el pintado de su burbuja FALLA (cualquier error al dibujar)
  await sleep(1500); r.b_abre = await openChatWith(B, 'A'); await sleep(800);
  const doc = B.win.document, orig = doc.createElement.bind(doc); let armed = true;
  doc.createElement = function (tag) { if (armed && String(tag).toLowerCase() === 'div') { armed = false; throw new Error('fallo de pintado simulado'); } return orig.apply(doc, arguments); };
  const mid = 'msg' + Date.now() + 'pintafalla';
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:messageReceived', { detail: { msgId: mid, messageId: mid, content: 'Nada mas me levantas falsos', senderNexoId: idA.toUpperCase(), deviceUUID: idA.toUpperCase(), timestamp: Date.now(), _own: false } }));
  doc.createElement = orig; r.fallo_armado_usado = !armed;
  await sleep(800);
  const contacts = B.win.vaultLoadContacts(); const cA = contacts.find((c) => String(c.nexoId || '').toLowerCase() === idA);
  r.vista_previa = cA ? cA.lastMessage : null;
  const saved = await B.win.vaultLoadMessages(idA.toUpperCase()).catch(() => B.win.vaultLoadMessages(idA));
  r.guardado = !!(saved || []).find((m) => (m.msgId || m.messageId) === mid);
  // reabrir el chat: debe verse
  await closeChat(B); await sleep(500); await openChatWith(B, 'A'); await sleep(1200);
  r.se_ve_al_reabrir = !!doc.querySelector('[data-msg-id="' + mid + '"]');
  // 3247 (zona 2): C2 un AUDIO y un VÍDEO-archivo con base64 roto (atob lanzaba DENTRO del pintado, el id ya marcado como dibujado):
  // la burbuja se ve al momento con el aviso; C3 tras un fallo de pintado, el MISMO id que vuelve a llegar (reenvío) se pinta sin
  // reabrir el chat (antes: «ya dibujado» y descartado hasta reabrir).
  const rx = (mid, extra) => B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:messageReceived', { detail: Object.assign({ msgId: mid, messageId: mid, senderNexoId: idA.toUpperCase(), deviceUUID: idA.toUpperCase(), timestamp: Date.now(), _own: false }, extra) }));
  const midAu = 'msg' + Date.now() + 'audioroto', midVi = 'msg' + Date.now() + 'videoroto';
  rx(midAu, { content: JSON.stringify({ type: 'attachment', attachmentType: 'audio', payload: '%%%no-es-base64%%%', meta: { duration: 3, format: 'webm' } }) });
  rx(midVi, { content: JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: '%%%no-es-base64%%%', meta: { name: 'v.mp4', type: 'video/mp4', size: 10 } }) });
  await sleep(800);
  r.c2 = { audio: !!doc.querySelector('[data-msg-id="' + midAu + '"]'), video: !!doc.querySelector('[data-msg-id="' + midVi + '"]') };
  const midRe = 'msg' + Date.now() + 'reenvio';
  armed = true;
  doc.createElement = function (tag) { if (armed && String(tag).toLowerCase() === 'div') { armed = false; throw new Error('fallo de pintado simulado'); } return orig.apply(doc, arguments); };
  rx(midRe, { content: 'otra vez' });
  doc.createElement = orig;
  await sleep(500);
  rx(midRe, { content: 'otra vez' });
  await sleep(800);
  r.c3 = { se_ve_al_reenviar: !!doc.querySelector('[data-msg-id="' + midRe + '"]') };
  const pasa = r.fallo_armado_usado && r.guardado && r.se_ve_al_reabrir && r.c2.audio && r.c2.video && r.c3.se_ve_al_reenviar;
  r.resultado = pasa ? 'OK' : 'FALLO';
  console.log('CHATPINTA ' + JSON.stringify(r));
  if (!pasa) fs.writeFileSync(path.join(__dirname, 'last_logs_chatpinta.txt'), logs.join('\n'));
  await r1.stop?.(); process.exit(pasa ? 0 : 1);
})().catch((e) => { console.log('CHATPINTA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
