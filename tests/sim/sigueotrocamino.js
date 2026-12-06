// M1b del paquete multimedia (TABLERO privado §3b, 06-12): al pasar un archivo del Bluetooth al Wi-Fi a mitad, SIGUE desde donde iba.
// Antes (visto en etapasarchivo.js) el archivo EMPEZABA DE CERO por el Wi-Fi (`_restartStream`, rs:1): los 600 KB otra vez.
// A y B solo por Bluetooth (sin L2CAP). A manda 600 KB; al pasar del 50 % B deja de confirmar por Bluetooth; luego los dos entran al
// mismo Wi-Fi y el archivo pasa al Wi-Fi.
//  S1  A sigue desde lo que B ya confirmó (registro «sigue desde el X %», X ≥ 40) y B lo guarda («sigue por otro camino desde»);
//  S2  por el Wi-Fi solo sale lo que falta (caracteres de los trozos del Wi-Fi ≤ 65 % del archivo);
//  S3  el archivo llega a B ENTERO y BIEN (los mismos bytes).
// Con --viejo, B es una build que no lo entiende (NEXO_SIN_MD: no anuncia md bit 3): A empieza de cero por el Wi-Fi y llega igual
// (compatibilidad). Contraprueba: la build de antes → FALLO (S1, S2).
// Con --perdido, B pierde lo que tenía a medias antes del Wi-Fi: dice «empieza de cero» (z:1) y A lo manda entero por el Wi-Fi.
// Uso: node sigueotrocamino.js <dir_build> [--viejo | --perdido]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true }; // noL2: sin canal L2CAP (como la tablet del dueño): un archivo > 5 MB va por el flujo normal, no por big_file.js
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const VIEJO = process.argv.includes('--viejo');
const PERDIDO = process.argv.includes('--perdido'); // B perdió lo que tenía a medias (p. ej. se reinició): pide empezar de cero
// onReady(win): se llama en cuanto existe bleInterface (antes de que la app termine de arrancar) para enganchar espías
async function boot(name, native, onReady) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { if (VIEJO && name === 'B') win.NEXO_SIN_MD = true; win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); const pl = native.plugin(); const oS = pl.sendMessage; pl.sendMessage = (a) => { if (native.callar) { native.callados = (native.callados || 0) + 1; return Promise.resolve({ success: true }); } return oS(a); }; win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  let hooked = false;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) {
    if (!hooked && onReady && win.bleInterface) { hooked = true; onReady(win); }
    await sleep(10);
  }
  if (!hooked && onReady && win.bleInterface) onReady(win);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const vaultMsgs = (p, from) => p.win.vaultLoadMessages(from);
// el mensaje del vault cuyo adjunto es exactamente este archivo (el historial puede guardarlo aparte: attachmentRef)
async function findMsg(p, from, b64, own) {
  const list = await vaultMsgs(p, from);
  return list.find((m) => !!m._own === !!own && m.attachmentType && !m.deleted && (m.attachmentPayload || p.native.files.get(m.attachmentRef)) === b64) || null;
}
const statusOf = (p, msgId) => { const s = p.win.document.querySelector('.msg-status[data-msg-id="' + msgId + '"]'); const m = s && (s.className || '').match(/status-([a-z]+)/); return m ? m[1] : null; };

function pickFile(p, name, b) {
  p.win.document.querySelector('.attach-menu-item[data-type="file"]').dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
(async () => {
  const r = { prueba: 'sigueotrocamino', build: path.basename(buildDir), viejo: VIEJO, perdido: PERDIDO };
  RELAYS = [];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: null, noTor: true }));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: null, noTor: true }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  // los caracteres de los trozos que A manda por el Wi-Fi (lo que de verdad viaja por el camino nuevo)
  let lanChars = 0;
  const A = await boot('A', nA, (win) => { const bi = win.bleInterface; const o = bi._sendMessageNative.bind(bi); bi._sendMessageNative = function (dev, payload, ...rest) { try { if (/^lan:/.test(String(dev))) { const j = JSON.parse(payload); if (j && j.t === 'f' && typeof j.d === 'string') lanChars += j.d.length; } } catch (e) {} return o(dev, payload, ...rest); }; });
  const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('SIGUEOTROCAMINO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  r.solo_bluetooth = !!A.win.bleInterface._bleReadyFor(idB) && !A.win.bleInterface.net.canReach(idB) && !(A.win.bleInterface.lan && A.win.bleInterface.lan.canReach(idB));
  await openChatWith(A, 'B');
  const mark = logs.length;
  let pctA = 0;
  A.win.addEventListener('nexo:ble:fileProgress', (e) => { const d = e.detail || {}; if (d.direction === 'out' && d.status === 'sending' && d.percent > pctA) pctA = d.percent; });
  const file = Buffer.alloc(600000); for (let i = 0; i < file.length; i++) file[i] = (i * 131 + (i >> 9)) & 255;
  pickFile(A, 'largo.bin', file);
  r.llega_a_50_s = await waitFor(() => pctA >= 50, 90000);
  nB.callar = true; r.callo_en_pct = pctA;
  const tCalla = Date.now();
  await sleep(22000);
  lanChars = 0;
  if (PERDIDO) B.win.bleInterface.ackSystem.incomingBuffers.clear();
  nA.setWifi('casa'); nB.setWifi('casa');
  await sleep(3000); nB.callar = false;
  let got = null;
  r.llega_s = await waitFor(async () => { got = (await B.win.vaultLoadMessages(idA)).find((m) => m.attachmentType && !m._own && (m.attachmentMeta || {}).name === 'largo.bin'); return !!got; }, 120000);
  if (r.llega_s !== null) r.llega_s = Math.round((Date.now() - tCalla) / 100) / 10;
  await sleep(1500);
  const L = logs.slice(mark);
  const sigue = L.find((l) => /\[A\] log: .*sigue desde el (\d+) %/.test(l));
  const sp = sigue && /sigue desde el (\d+) %/.exec(sigue);
  r.sigue_desde_pct = sp ? +sp[1] : null;
  r.B_guarda = L.some((l) => /\[B\] log: .*sigue por otro camino desde \d+ KB/.test(l));
  r.de_cero = L.some((l) => /\[A\] log: .*se vuelve a empezar con trozos a su medida/.test(l));
  r.chars_wifi = lanChars; r.chars_archivo = Math.ceil(file.length / 3) * 4;
  r.parte_wifi = Math.round(lanChars * 100 / r.chars_archivo);
  let bytesOk = false;
  if (got) {
    const pay = got.attachmentPayload || nB.files.get(got.attachmentRef) || '';
    const b64 = String(pay).replace(/^data:[^,]*,/, '');
    try { bytesOk = Buffer.from(b64, 'base64').equals(file); } catch (e) {}
    r.pago = String(pay).slice(0, 40);
  }
  r.S3_entero = bytesOk;
  r.pide_cero = L.some((l) => /\[A\] log: .*el otro no tiene lo de antes: empieza de cero/.test(l));
  if (PERDIDO) {
    r.S1_sigue = r.sigue_desde_pct !== null && r.pide_cero && !r.B_guarda;
    r.S2_solo_falta = true;
  } else if (VIEJO) {
    r.S1_sigue = r.de_cero && !r.B_guarda; // con una build que no lo entiende: de cero, como antes
    r.S2_solo_falta = true;
  } else {
    r.S1_sigue = r.sigue_desde_pct !== null && r.sigue_desde_pct >= 40 && r.B_guarda;
    r.S2_solo_falta = lanChars > 0 && r.parte_wifi <= 65;
  }
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.solo_bluetooth && r.S1_sigue && r.S2_solo_falta && r.S3_entero && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SIGUEOTROCAMINO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_sigueotrocamino.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SIGUEOTROCAMINO ' + JSON.stringify({ prueba: 'sigueotrocamino', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_sigueotrocamino.txt'), logs.join('\n')); process.exit(1); });
