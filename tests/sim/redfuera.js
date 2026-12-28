// F-248 (S24, 28-12): al quitar Wi-Fi y datos la app se quedaba sin camino con su contacto al lado. El enlace Bluetooth se había caído con
// la app detrás mientras había Wi-Fi. Dos teléfonos con internet; el enlace se corta con A detrás y vuelven a estar cerca.
//  I1 A vuelve a la vista sin red: el texto y el del grupo llegan por Bluetooth.
//  I2 escribe sin red y se va de la app (detrás, su página congelada): llegan.
//  I3 escribe sin red y la app se cierra: llega.
//  V1 el Wi-Fi vuelve SIN salida y va y viene: lo escrito mientras tanto llega y el enlace Bluetooth no se corta.
//  V2 vuelve de verdad: la app vuelve a tener internet, lo escrito llega. En todo: una sola copia.
// Uso: node tests/sim/zona.js redfuera.js · con VIEJO=1 delante, solo mide I1 con el código viejo (según quién llame, de 2 a 28 s; con el bueno, ~2 s)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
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
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; native.salidaDe(win);
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const norm = (a) => String(a || '').replace(/[^0-9a-f]/gi, '').toLowerCase();

(async () => {
  const r = { prueba: 'redfuera' }, r1 = new NostrRelay();
  RELAYS = [await r1.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const bi = A.win.bleInterface, idA = bi.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  bi.togglePanel(); if (!await addFound(A, 'B')) throw new Error('no empareja'); bi.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  const uno = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && !m.hidden && m.content === t).length;
  await waitFor(async () => (await uno('hola B')) === 1, 20000);
  bi.net.tick(); B.win.bleInterface.net.tick();
  const gid = bi.groups.create('Familia', [idB]).id;
  const grupo = (t) => bi.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t }));
  const enG = async (t) => (await B.win.vaultLoadMessages(gid)).filter((m) => !m._own && String(m.content || m.text).indexOf(t) >= 0).length;
  const enlace = () => nA.clients.has(norm(nB.address)) || nA.serverConnected.has(norm(nB.initAddress));
  const red = (hay) => { nA.sinSalida(!hay); nA.setNetwork(hay ? 'wifi' : 'none', 'casa'); };
  const enlinea = () => waitFor(() => bi.net.online(), 60000);
  const todos = [];
  const escribe = (k) => { sendText(A, 'texto ' + k); grupo('grupo ' + k); todos.push(k); };
  const llega = async (k, ms) => { const l = await Promise.all([waitFor(async () => (await uno('texto ' + k)) > 0, ms), waitFor(async () => (await enG('grupo ' + k)) > 0, ms)]); return l; };
  // Con internet y A detrás, el Bluetooth se cae y nadie lo necesita
  // (mientras no se ven, Android le cambia al otro la dirección, como en un teléfono: la de antes no contesta)
  let vez = 0;
  const cae = async () => { A.setActive(false); nA.setFrozen(true); radio.block(nA, nB); await waitFor(() => !enlace(), 60000); await sleep(500);
    vez++; nB.address = 'BB:BB:BB:BB:4' + vez + ':12'; nB.initAddress = 'BB:BB:BB:BB:4' + vez + ':92'; radio.unblock(nA, nB); };
  const vuelve = async () => { nA.setFrozen(false); A.setActive(true); await sleep(300); };
  r.internet = await enlinea() !== null;
  await sleep(3000);

  // El otro también está quieto (su app detrás, congelada): lo recibe y confirma su nativo, así que se mira el ✓✓ de A.
  // VIEJO=1: B solo tiene en el aire un código que ya no reconoce nadie (lo que dejaba el anuncio sin quitar, AnuncioPuesto.kt)
  if (process.env.VIEJO) nB.advertised = () => 'Rzzzzzzzzz';
  const duermeB = (si) => { if (si) { B.setActive(false); nB.setFrozen(true); } else { nB.setFrozen(false); B.setActive(true); } };
  const visto = (t, ms) => waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m._own && m.content === t && /delivered|read/.test(m.status)), ms);
  await cae(); duermeB(true); await sleep(1500);
  red(false); await vuelve();
  escribe('I1'); r.I1_a_la_vista_s = [await visto('texto I1', process.env.VIEJO ? 45000 : 60000)];
  duermeB(false); r.I1_en_su_app_s = await llega('I1', 30000);
  if (process.env.VIEJO) { r.resultado = 'MEDIDA'; console.log('REDFUERA ' + JSON.stringify(r)); process.exit(1); }

  await vuelve(); red(true); await enlinea(); await cae(); red(false); await vuelve();
  escribe('I2'); await sleep(700); A.setActive(false); nA.setFrozen(true);
  r.I2_detras_s = await llega('I2', 90000);

  await vuelve(); await waitFor(enlace, 60000); await sleep(4000); // si se llamaron los dos a la vez, ya se quedaron con uno
  let caidas = 0; const n1 = logs.length, v = setInterval(() => { if (!enlace()) caidas++; }, 50);
  nA.setNetwork('wifi', 'casa'); escribe('V1a'); await sleep(2500); nA.setNetwork('none'); await sleep(1200); nA.setNetwork('wifi', 'casa'); escribe('V1b'); await sleep(2500); nA.setNetwork('none'); await sleep(800); escribe('V1c');
  r.V1_va_y_viene_s = [].concat(await llega('V1a', 30000), await llega('V1b', 30000), await llega('V1c', 30000));
  clearInterval(v); r.V1_enlace_caido = caidas; if (caidas) r.V1_por = logs.slice(n1).filter((l) => /desconectado|repetido|Peer ready|LINK|corta/i.test(l)).slice(0, 12).map((l) => l.slice(0, 190));
  red(true); r.V2_internet_s = await enlinea(); escribe('V2'); r.V2_s = await llega('V2', 30000);

  await cae(); red(false); await vuelve();
  escribe('I3'); await sleep(700); A.setActive(false); await sleep(1500); A.win.close(); nA.destroyActivity();
  r.I3_cerrada_s = await llega('I3', 90000);

  await sleep(4000);
  r.copias = []; for (const k of todos) r.copias.push(await uno('texto ' + k), await enG('grupo ' + k));
  const s = [].concat(r.I1_a_la_vista_s, r.I1_en_su_app_s, r.I2_detras_s, r.V1_va_y_viene_s, r.V2_s, r.I3_cerrada_s);
  r.resultado = r.internet && s.every((x) => x !== null) && !r.V1_enlace_caido && r.V2_internet_s !== null && r.copias.every((n) => n === 1) ? 'OK' : 'FALLO';
  console.log('REDFUERA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_redfuera.txt'), logs.join('\n')); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_redfuera.txt'), logs.join('\n')); process.exit(1); });
