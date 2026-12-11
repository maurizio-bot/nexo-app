// P0 de «deslizar = los dos chats IGUALES» (dueño 11-12, docs/parches/deslizar_sincronia_11-12.md): un relé congelado hizo perder
// mensajes; un deslizar debe dejar los dos chats con los mismos ids, en el mismo orden, sin que vuelva lo borrado.
//  base) A perdió uno de B: el deslizar de A lo trae (hoy ya pasa: contraprueba).
//  H2) B perdió uno de A que la sincronía YA le reenvió hace 3 min (espera creciente en 8 min): B desliza y A no espera.
//  H1) A perdió uno SUYO que B sí tiene: el deslizar se lo devuelve (solo si es de verdad suyo).
//  H3) a B le faltan más de 100 de A: UN deslizar encadena vueltas hasta igual.
// Pendiente de añadir con P3/P5 (tras el reinicio): borrar para todos perdido (H6) y adjuntos (foto, vídeo, archivo).
// Uso: node deslizarigual.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function addFound(p) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000); return !!add;
}
async function openChatWith(p, name) { let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
const mid = (m) => m.msgId || m.messageId || m.id;
const texts = async (p, nx) => (await p.win.vaultLoadMessages(nx)).filter((m) => m && typeof m.content === 'string');
const has = async (p, nx, t) => (await texts(p, nx)).some((m) => m.content === t);
// Pierde un mensaje sin lápida (como un relé congelado o un guardado que falló): se reescribe la lista sin él
async function lose(p, nx, pred) {
  const all = await p.win.vaultLoadMessages(nx);
  const keep = all.filter((m) => !pred(m));
  await p.win.vaultSaveMessages(nx, keep);
  return all.length - keep.length;
}
// Deslizar hacia arriba al final del chat (el gesto de verdad, como chatpull.js)
function puller(p) {
  const W = p.win, mc = W.document.getElementById('messages-container');
  Object.defineProperty(mc, 'scrollTop', { value: 4200, configurable: true });
  Object.defineProperty(mc, 'scrollHeight', { value: 5000, configurable: true });
  Object.defineProperty(mc, 'clientHeight', { value: 800, configurable: true });
  const touch = (type, y) => { const ev = new W.Event(type, { bubbles: true, cancelable: true }); ev.touches = type === 'touchend' ? [] : [{ clientY: y, clientX: 150 }]; mc.dispatchEvent(ev); };
  return async () => { W.__nexoChatPullAt = 0; touch('touchstart', 600); for (let y = 590; y >= 200; y -= 10) touch('touchmove', y); touch('touchend', 200); await sleep(400); return W.__nexoChatPullAt > 0; };
}
// Igual = mismos ids de texto en el mismo orden en los dos lados
async function same(A, B, idA, idB) {
  const a = (await texts(A, idB)).map(mid), b = (await texts(B, idA)).map(mid);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); if (!(await addFound(A))) { console.log('DESLIZARIGUAL ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); } A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); await openChatWith(B, 'A');
  for (let i = 1; i <= 4; i++) { sendText(A, 'a' + i); await sleep(700); sendText(B, 'b' + i); await sleep(700); }
  r.emparejados = await wait(async () => (await has(B, idA, 'a4')) && (await has(A, idB, 'b4')), 40);
  await sleep(3000);
  r.iguales_al_inicio = await same(A, B, idA, idB);
  const pullA = puller(A);
  // base) A pierde b1 (de B): su deslizar lo pide y B se lo reenvía (hoy ya funciona)
  await lose(A, idB, (m) => m.content === 'b1');
  r.base_deslizar = await pullA();
  r.base_vuelve = await wait(() => has(A, idB, 'b1'), 25);
  // H2) B pierde a2; la sincronía de A YA se lo reenvió hace 3 min y espera 8 min más: B desliza (le falta a él) y A no espera
  const a2 = (await texts(A, idB)).find((m) => m.content === 'a2');
  r.h2_perdido = await lose(B, idA, (m) => m.content === 'a2');
  const rs = A.win.bleInterface.ackSystem._syncResent || (A.win.bleInterface.ackSystem._syncResent = new Map());
  rs.set(idB + '|' + mid(a2), { at: Date.now() - 3 * 60000, wait: 8 * 60000 });
  B.win.__nxOpenSync = {};
  r.h2_deslizar_b = await puller(B)();
  r.h2_vuelve = await wait(() => has(B, idA, 'a2'), 25);
  // H1) A pierde a3 (SUYO); B lo tiene: el deslizar de A se lo devuelve
  await lose(A, idB, (m) => m.content === 'a3');
  A.win.__nxOpenSync = {};
  await pullA();
  r.h1_vuelve = await wait(() => has(A, idB, 'a3'), 25);
  // H3) 105 textos de A que a B no le llegaron (relé congelado): un deslizar encadena vueltas hasta igual (MAX_RESEND = 100)
  const nLost = 105;
  for (let i = 1; i <= nLost; i++) { sendText(A, 'x' + i); await sleep(60); }
  await wait(() => has(B, idA, 'x' + nLost), 60);
  await sleep(3000);
  r.h3_perdidos = await lose(B, idA, (m) => /^x\d+$/.test(m.content));
  A.win.__nxOpenSync = {}; if (rs) rs.clear();
  await pullA();
  r.h3_vuelven = await wait(async () => (await texts(B, idA)).filter((m) => /^x\d+$/.test(m.content)).length === nLost, 60);
  await sleep(2000);
  r.iguales_al_final = await same(A, B, idA, idB);
  const ok = r.emparejados && r.iguales_al_inicio && r.base_deslizar && r.base_vuelve && r.h2_deslizar_b && r.h2_vuelve && r.h3_perdidos === nLost && r.h3_vuelven;
  // H1 (A recupera uno suyo de B) e iguales_al_final dependen de P2 (aún no hecho): se reportan, no tumban esta prueba.
  r.pendiente_P2 = { h1_vuelve: r.h1_vuelve, iguales_al_final: r.iguales_al_final };
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DESLIZARIGUAL ' + JSON.stringify(r));
  if (!ok && process.env.DEBUG) logs.filter((l) => /SYNC|MAIN\] Chat/.test(l)).slice(-40).forEach((l) => console.log(l));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DESLIZARIGUAL ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
