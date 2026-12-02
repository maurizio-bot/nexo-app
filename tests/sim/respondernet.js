// 02-12 (dueño, chat con Patricio: contacto agregado y hablado SOLO por internet): deslizar sale «Respondiendo a…», pero el
// texto llega como mensaje normal (sin la cita). Causa: lo que entiende la app del otro (fx: respuestas, reacciones, editar, eliminar
// para todos) solo se aprendía en el kx por Bluetooth; sin él, fx = 0 y la respuesta salía como texto suelto. Ahora va también
// en el saludo de internet (y su build, que en el diagnóstico salía «?»).
//  R1  A y B se conocen, se corta el Bluetooth y se BORRA el fx de cada uno en el otro (= agregados solo por internet):
//      al saludarse por internet, cada uno vuelve a saber el fx del otro;
//  R2  A responde (deslizando) a un mensaje de B por internet: B ve la cita;
// Contraprueba (sin el arreglo): R1 y R2 fallan. (La build por el saludo va con el mismo cambio: diagNotePeerBuild.) Uso: node respondernet.js <dir_build>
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
  const r = { prueba: 'respondernet', build: path.basename(buildDir) };
  const r1 = new NostrRelay(); RELAYS = [await r1.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const idA = id(A), idB = id(B);
  A.win.bleInterface.togglePanel(); const ok = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!ok) { console.log('RESPONDERNET ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await openChatWith(A, 'B'); await sendText(A, 'hola B'); await sleep(2500); await closeChat(A);
  const net = (p) => p.win.bleInterface.net;
  r.en_linea_s = await waitFor(() => net(A) && net(A).canReach(idB) && net(B) && net(B).canReach(idA), 25000);
  radio.block(nA, nB);
  const fxOf = (p, nx) => { const c = p.win.vaultLoadContacts().find((x) => String(x.nexoId || '').toLowerCase() === nx); return c ? (c.fx || 0) : null; };
  const wipe = (p, nx) => { const bi = p.win.bleInterface; const cs = p.win.vaultLoadContacts(); const c = cs.find((x) => String(x.nexoId || '').toLowerCase() === nx); if (c) { delete c.fx; p.win.vaultSaveContacts(cs); } if (bi._fxKnown) bi._fxKnown.delete(nx); };
  wipe(A, idB); wipe(B, idA); await sleep(300);
  r.fx_borrado = fxOf(A, idB) === 0 && fxOf(B, idA) === 0;
  net(A)._hello(idB); net(B)._hello(idA);
  r.R1_fx_aprendido_s = await waitFor(() => fxOf(A, idB) > 0 && fxOf(B, idA) > 0, 20000);
  await openChatWith(B, 'A'); await sendText(B, 'pregunta de B'); await sleep(3000);
  await openChatWith(A, 'B'); await sleep(800);
  const bubbles = (p) => Array.from(p.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const bubbleWith = (p, t) => bubbles(p).find((m) => m.textContent.indexOf(t) >= 0);
  const s0 = bubbleWith(A, 'pregunta de B');
  if (s0) { const pe = (type, x) => s0.dispatchEvent(new A.win.MouseEvent(type, { bubbles: true, clientX: x, clientY: 300 })); pe('pointerdown', 100); pe('pointermove', 150); pe('pointermove', 190); pe('pointerup', 190); await sleep(400); }
  r.barra = !!A.win.document.getElementById('reply-bar');
  await sendText(A, 'esta es mi respuesta');
  r.R2_B_ve_cita_s = await waitFor(() => { const q = bubbleWith(B, 'esta es mi respuesta'); return !!(q && q.querySelector('.msg-quote') && q.querySelector('.msg-quote').textContent.indexOf('pregunta de B') >= 0); }, 20000);
  const okAll = r.fx_borrado && r.R1_fx_aprendido_s !== null && r.barra && r.R2_B_ve_cita_s !== null;
  r.resultado = okAll ? 'OK' : 'FALLO';
  console.log('RESPONDERNET ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_respondernet.txt'), logs.join('\n'));
  try { await r1.stop(); } catch (e) {}
  process.exit(okAll ? 0 : 1);
})().catch((e) => { console.log('RESPONDERNET ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_respondernet.txt'), logs.join('\n')); process.exit(1); });
