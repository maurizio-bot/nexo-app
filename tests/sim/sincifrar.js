// Prueba destructiva 3247, zona 4 (cripto). PRUEBA «ROJA ANTES».
//  C1 (decisión C del dueño) sin WebCrypto un texto salía EN CLARO por el enlace (fail-open). Ahora no sale: queda ⏳ (pendiente) y
//     nada con su texto pasa por la radio; al volver el cifrado, la cola lo manda (cifrado) y llega.
//  C2 los ids de mensaje salen de crypto.getRandomValues (rndId), no de Math.random (ningún generador de ids de mensaje lo usa).
//  C3 (3248, F4-5) rndId sin sesgo de módulo: descarta los bytes 252–255 (con «% 36» daban 0–3 de más).
// Uso: node sincifrar.js <dir_build>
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
  const r = { prueba: 'sincifrar', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const ok = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!ok) { console.log('SINCIFRAR ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await openChatWith(A, 'B'); await sendText(A, 'hola B'); await sleep(2500);
  // por la radio: todo lo que A escribe
  const wire = []; const o1 = nA._sendChunkedOrSingle.bind(nA), o2 = nA._sendSingleChunk.bind(nA);
  nA._sendChunkedOrSingle = function (mac, m, u) { wire.push(String(m)); return o1(mac, m, u); };
  nA._sendSingleChunk = function (mac, c, t) { wire.push(String(c)); return o2(mac, c, t); };
  // A se queda SIN WebCrypto (getRandomValues sí: es otra cosa)
  const wc = A.win.crypto;
  Object.defineProperty(A.win, 'crypto', { configurable: true, value: { getRandomValues: wc.getRandomValues.bind(wc) } });
  const SECRETO = 'secreto3247 nadie debe leerlo';
  await sendText(A, SECRETO); await sleep(3000);
  const doc = A.win.document;
  const own = Array.from(doc.querySelectorAll('#messages-container .message.own')).find((e) => (e.textContent || '').indexOf('secreto3247') >= 0);
  const mid = own && own.dataset.msgId;
  const st = () => { const el = mid && doc.querySelector('.msg-status[data-msg-id="' + mid + '"]'); return el ? (el.className.match(/status-(\w+)/) || [])[1] : null; };
  r.c1 = { estado_sin_cifrado: st(), en_claro_por_la_radio: wire.some((w) => w.indexOf('secreto3247') >= 0) };
  const enB = async () => { try { const l = await B.win.vaultLoadMessages(idA.toUpperCase()); return l.some((m) => String(m.content || m.text || '').indexOf('secreto3247') >= 0); } catch (e) { return false; } };
  r.c1.llego_a_B_sin_cifrado = await enB();
  // vuelve el cifrado: la cola lo manda y llega (cifrado)
  Object.defineProperty(A.win, 'crypto', { configurable: true, value: wc });
  try { A.win.dispatchEvent(new A.win.Event('online')); } catch (e) {}
  r.c1.llega_al_volver = await waitFor(enB, 90000);
  r.c1.en_claro_al_final = wire.some((w) => w.indexOf('secreto3247') >= 0);
  // C2: ids de mensaje con crypto.getRandomValues
  const fs2 = require('fs');
  const gens = ['ui/app_setup.js', 'ui/send.js', 'ui/ble_ack.js', 'ui/ble_ack_shared.js', 'ui/ble_send.js', 'ui/groups_ui.js', 'ui/render.js', 'app/nexo_app.js', 'vault/vault_messages.js'];
  r.c2 = { con_math_random: gens.filter((f) => /Math\.random\(\)\.toString\(36\)/.test(fs2.readFileSync(path.join(buildDir, 'src', f), 'utf8'))) };
  // C3 (prueba destructiva 3248, F4-5): sin sesgo: con bytes 252–255 (los que «% 36» volvía 0–3 de más) no sale ningún carácter de ellos
  {
    const { rndId } = await import(require('url').pathToFileURL(path.join(buildDir, 'src', 'core', 'rnd_id.js')).href);
    const gc = globalThis.crypto;
    let vuelta = 0;
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { getRandomValues: (u) => { for (let i = 0; i < u.length; i++) u[i] = vuelta === 0 ? 252 + (i % 4) : 40 + i; vuelta++; return u; } } });
    let id3 = ''; try { id3 = rndId(6); } finally { Object.defineProperty(globalThis, 'crypto', { configurable: true, value: gc }); }
    r.c3 = { id: id3, sin_sesgo: id3.length === 6 && vuelta === 2 };
  }
  const pasa = r.c3.sin_sesgo && mid && r.c1.estado_sin_cifrado === 'pending' && !r.c1.en_claro_por_la_radio && !r.c1.llego_a_B_sin_cifrado && r.c1.llega_al_volver !== null && !r.c1.en_claro_al_final && r.c2.con_math_random.length === 0;
  r.resultado = pasa ? 'OK' : 'FALLO';
  console.log('SINCIFRAR ' + JSON.stringify(r));
  if (!pasa) fs.writeFileSync(path.join(__dirname, 'last_logs_sincifrar.txt'), logs.join('\n'));
  process.exit(pasa ? 0 : 1);
})().catch((e) => { console.log('SINCIFRAR ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
