// F-173 (S23, 3838, 25-12: «repetidos descartados 51 (BT 49)» con 10 mensajes de verdad en 31 min): B en segundo plano y con la app
// congelada. El que contesta es su nativo, y lo hacía a los 4 s: A, que repite un texto al cabo de 1 s sin ✓✓, mandaba 4 copias de cada
// uno por Bluetooth. Las copias que llegaban con el aviso ya dado no recibían respuesta (si la ✓✓ se perdía, A repetía hasta que B volviera).
//  R1 cada texto llega a B una vez, y como mucho el primero dos (al primero aún no se sabe si la app corre);
//  R2 A ve ✓✓ en menos de 4 s con B aún congelada;
//  R3 la 1.ª ✓✓ de un texto se pierde por el aire: la copia siguiente se confirma, sin esperar a que B vuelva;
//  R4 B vuelve: los textos están una vez cada uno;
//  R6 el buzón de B guarda cada texto una vez, aunque cada reenvío lleve otra hora y otro número;
//  R7 (F-273) B parada pero que contesta «corro» (así estaban el S23 y el S24): una copia de cada texto y ✓✓ en menos de 1,5 s;
//  R5 B en segundo plano SIN congelar: lo confirma la app y su buzón queda vacío.
// Uso: node repetidosbt.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, wifi: null };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [], T0 = Date.now();
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(((Date.now() - T0) / 1000).toFixed(1) + ' [' + name + '] ' + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function espera(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(50); } return null; }
async function openChatWith(p, name) {
  let row; await espera(() => (row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name)), 20000);
  click(p.win, row); await sleep(500);
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}

const res = [];
const check = (id, ok, msg) => { res.push(!!ok); console.log((ok ? 'OK  ' : 'FAIL') + ' ' + id + ' ' + msg); };
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const par = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!par) throw new Error('no empareja');
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A');
  const deB = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && m.content === t).length;
  const mio = async (t) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === t);
  const visto = (t) => async () => /delivered|read/.test(String(((await mio(t)) || {}).status));
  if (await espera(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 20000) === null) throw new Error('no hablan');
  await sleep(3000);
  // Lo que llega a la radio de B, por id de mensaje (los de un chat, no los ocultos)
  const copias = new Map(), oN = nB._bgNotify.bind(nB);
  nB._bgNotify = (j, ...r) => { try { const o = JSON.parse(j); if (o.type === 'chat' && o.msgId && !o.q) copias.set(o.msgId, (copias.get(o.msgId) || 0) + 1); } catch (e) {} return oN(j, ...r); };
  const cuantas = async (t) => { const m = await mio(t); return copias.get(m && (m.msgId || m.messageId || m.id)) || 0; };

  // R5: en segundo plano y viva
  nB.setAppActive(false);
  sendText(A, 'viva'); await espera(visto('viva'), 15000); await sleep(5000);
  check('R5', (await cuantas('viva')) === 1 && !(nB.bgInbox || []).length, 'segundo plano sin congelar: copias ' + (await cuantas('viva')) + ', en el buzón ' + (nB.bgInbox || []).length);

  // R1, R2: congelada
  nB.setFrozen(true); { const bi = B.win.bleInterface; B.win.clearInterval(bi._supervisorTimer); bi._supervisorTimer = null; }
  const T = ['uno', 'dos', 'tres', 'cuatro'], tarda = [], n = [];
  for (const t of T) { sendText(A, t); tarda.push(await espera(visto(t), 20000)); await sleep(300); }
  await sleep(1500);
  for (const t of T) n.push(await cuantas(t));
  check('R1', n[0] >= 1 && n[0] <= 2 && n.slice(1).every((x) => x === 1), 'copias que llegaron de cada texto: ' + n.join(', '));
  check('R2', tarda.every((x) => x !== null && x < 4000), 'ms hasta ✓✓: ' + tarda.join(', '));

  // R3: la 1.ª ✓✓ se pierde
  let perdidas = 0; const oA = nB._sendDeliveredAck.bind(nB);
  nB._sendDeliveredAck = (d, i) => { if (!perdidas++) return undefined; return oA(d, i); };
  sendText(A, 'cinco'); const t5 = await espera(visto('cinco'), 25000);
  check('R3', perdidas >= 2 && t5 !== null, 'con la 1.ª ✓✓ perdida: ' + (t5 === null ? 'sin ✓✓ en 25 s' : '✓✓ a los ' + t5 + ' ms') + ', copias ' + (await cuantas('cinco')));

  // R6: cada reenvío lleva hora y número nuevos y es la misma copia: en el buzón, una vez cada texto
  const caja = new Map(); (nB.bgInbox || []).forEach((x) => { try { const o = JSON.parse(x.c); if (o.type === 'chat' && !o.q) caja.set(o.msgId, (caja.get(o.msgId) || 0) + 1); } catch (e) {} });
  check('R6', caja.size === 5 && [...caja.values()].every((x) => x === 1), 'en el buzón, veces cada uno: ' + [...caja.values()].join(', '));

  // R4: vuelve
  nB.setFrozen(false); nB.setAppActive(true); await sleep(6000);
  const veces = []; for (const t of T.concat('viva', 'cinco')) veces.push(await deB(t));
  check('R4', veces.every((x) => x === 1), 'en el chat de B, veces cada uno: ' + veces.join(', '));
  // R7 (F-273, 29-12: cada texto salía 4 veces y su ✓✓ a los 3,8 s): B detrás y PARADA, pero a «¿corres?» contesta que sí
  nB.setAppActive(false); nB.jsContesta = true; nB.setFrozen(true); const P = ['seis', 'siete', 'ocho'], t7 = [], n7 = [];
  for (const t of P) { sendText(A, t); t7.push(await espera(visto(t), 20000)); await sleep(300); } await sleep(1500); for (const t of P) n7.push(await cuantas(t));
  check('R7', n7.every((x) => x === 1) && t7.every((x) => x !== null && x < 1500), 'parada que contesta: copias ' + n7.join(', ') + '; ms hasta ✓✓ ' + t7.join(', '));
  const ok = res.length === 7 && res.every(Boolean);
  if (!ok || process.env.VER) console.log(logs.slice(-40).join('\n'));
  console.log('REPETIDOSBT ' + JSON.stringify({ prueba: 'repetidosbt', build: path.basename(buildDir), resultado: ok ? 'OK' : 'FALLO' }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FAIL ' + (e && e.stack)); process.exit(1); });
