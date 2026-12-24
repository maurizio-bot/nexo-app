// F-137 (dueño 23-12, captura): en la lista de chats, el último mensaje recibido era una tarjeta de contacto y se veía el código
// ({"type":"attachment","attachmentType":"contact",…). A comparte a C con B por el camino real:
//  V1 la fila de A en el teléfono de B dice «👤 Contacto», sin llaves, y así queda guardado;
//  V2 una fila que ya quedó guardada con el código (recortado, como en el teléfono del dueño) se ve bien al pintarla;
//  V3 igual en un grupo («Ana: {…»); V4 un texto normal que empieza con «{» se ve tal cual.
// Uso: node previatarjeta.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k)); if (!a) return d; const v = a.split('=')[1]; return v === undefined ? true : Number(v); };
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: arg('io-delay', 0), asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const rows = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).map((r) => ({ name: (r.querySelector('.ble-contact-name') || {}).textContent, blink: r.classList.contains('ble-contact-new'), msg: (r.querySelector('.ble-contact-msg') || {}).textContent }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
}

const fila = (p, n) => { const r = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent.indexOf(n) >= 0); return r ? r.textContent : null; };
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', opts);
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB), boot('C', nC)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); await addFound(A); await addFound(A); A.win.bleInterface.togglePanel(); await sleep(1500);
  await openChatWith(A, 'B'); await sendText(A, 'hola B');
  const deA = () => B.win.vaultLoadContacts().find((c) => (c.nexoId || '').toLowerCase() === idA) || {};
  for (let i = 0; i < 100 && deA().lastMessage !== 'hola B'; i++) await sleep(100);
  const r = { prueba: 'previatarjeta', texto_antes: deA().lastMessage };
  click(A.win, A.win.document.querySelector('.attach-menu-item[data-type="contact"]')); await sleep(400);
  const h = A.win.document.getElementById('nexo-share-sheet'), f = h && Array.from(h.querySelectorAll('.nexo-pick-row')).find((x) => x.textContent.indexOf('C') === 0);
  if (f) { const cb = f.querySelector('input'); cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); }
  click(A.win, h && h.querySelector('#nexo-share-send'));
  for (let i = 0; i < 100 && deA().lastMessage === 'hola B'; i++) await sleep(100);
  await sleep(500);
  r.guardado = deA().lastMessage; r.fila = fila(B, 'A');
  r.V1 = /Contacto/.test(r.guardado || '') && !/[{}]/.test(r.guardado) && /Contacto/.test(r.fila || '') && !/[{}]/.test(r.fila);
  const pinta = async (m) => { const l = B.win.vaultLoadContacts(), c = l.find((x) => (x.nexoId || '').toLowerCase() === idA); c.lastMessage = m; B.win.vaultSaveContacts(l); B.win.bleInterface.renderContactsList(); await sleep(400); return fila(B, 'A') || ''; };
  const roto = JSON.stringify({ type: 'attachment', attachmentType: 'contact', payload: '1', meta: { contacts: [] } }).substring(0, 50);
  r.fila_vieja = await pinta(roto); r.V2 = /Contacto/.test(r.fila_vieja) && !/[{}]/.test(r.fila_vieja);
  r.fila_grupo = await pinta('Ana: ' + roto); r.V3 = /Ana: 👤 Contacto/.test(r.fila_grupo) && !/[{}]/.test(r.fila_grupo);
  r.fila_texto = await pinta('{hola} ¿qué tal?'); r.V4 = /\{hola\} ¿qué tal\?/.test(r.fila_texto);
  r.resultado = r.V1 && r.V2 && r.V3 && r.V4 ? 'OK' : 'FALLO';
  console.log('PREVIATARJETA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
