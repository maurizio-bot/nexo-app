// Archivos grandes por relés — G6 (CAMBIOS de la revisora 13-12 13:22, condición 3 de la nota 10:38): al salir por Tor directo después
// de cortarse el Wi-Fi local, el archivo SIGUE DESDE EL TROZO donde quedó (no se reenvía lo que el otro ya tiene).
//  G6  A y B en el mismo Wi-Fi (sin Bluetooth, Tor apagado): A manda un archivo GRANDE (16 MB, más que el umbral de los relés) → sale por
//      el Wi-Fi local. Al ~40 % se cortan los dos del Wi-Fi (cada uno a su casa) → no va a trozos por los relés (espera). Se enciende Tor →
//      Tor directo → sale por Tor y llega ÍNTEGRO; por Tor van ≲ 60 % + margen de los bytes (no el archivo entero otra vez).
// Uso: node grandesreles3.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, torLatency: 4, torBps: 5000000, lanBps: 1500000 };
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
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); const pl = native.plugin(); const tS = pl.torSend; pl.torSend = function (a) { if (a && a.nx && !a.ws) native.torPeerBytes = (native.torPeerBytes || 0) + String(a.content || '').length; return tS.apply(this, arguments); }; win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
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
function toastText(p) { const t = p.win.document.getElementById('perm-error-toast'); return t ? t.textContent : null; }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }


(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'casa' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'grandesreles3', build: path.basename(buildDir) }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info != null ? ' ' + String(info).slice(0, 200) : '')); };
  // cómo decidió cada intento (seguir o de cero), a la vista en el registro del CI
  const fin = () => { if (fallos.length) r.intentos = logs.filter((l) => /resume=|Desatasco|no caben por|para seguir donde iba|quiere seguir desde|sigue por otro camino|llega otro intento|sendFile FAIL|vuelve a empezar|conectado por Tor/.test(l)).map((l) => l.replace(/fileId=\S+|msg\d\w+/g, '').slice(0, 130)); r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; try { fs.writeFileSync(path.join(__dirname, 'last_logs_grandesreles3.txt'), logs.join('\n')); } catch (e) {} console.log('GRANDESRELES3 ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0); };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { fallos.push('no empareja'); fin(); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB); // sin Bluetooth: solo el Wi-Fi local (y luego internet)
  r.wifi_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'wifi' && B.win.bleInterface.linkOf(idA) === 'wifi', 60000);
  ok('G6_wifi_local_arriba', r.wifi_s !== null);
  const has = async (p, from, f) => (await p.win.vaultLoadMessages(from)).some(f);
  const llega = (name, buf) => has(B, idA, (m) => m.attachmentType && !m._own && (m.attachmentPayload || nB.files.get(m.attachmentRef)) === buf.toString('base64'));
  await openChatWith(A, 'B');
  const BYTES = 16 * 1048576, TOT = Math.ceil(BYTES / 3) * 4; // letras base64 (sin el sello)
  const lan0 = nA.stats.lanOutBytes || 0;
  const g = await sendFile(A, 'grande_16MB.bin', BYTES);
  r.a_40pct_s = await waitFor(() => ((nA.stats.lanOutBytes || 0) - lan0) >= 0.4 * TOT, 120000);
  ok('G6_sale_por_wifi_local', r.a_40pct_s !== null, 'lan=' + ((nA.stats.lanOutBytes || 0) - lan0));
  nA.setWifi('casaA'); nB.setWifi('casaB'); // cada uno a su casa: se corta el Wi-Fi local a mitad
  const lanCut = (nA.stats.lanOutBytes || 0) - lan0;
  r.lan_al_corte_pct = Math.round(lanCut / TOT * 100);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  await sleep(8000);
  r.llego_sin_tor = await llega('grande_16MB.bin', g);
  A.win.bleInterface.net.setTor(true); B.win.bleInterface.net.setTor(true);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.tor_directo_s = await waitFor(() => A.win.bleInterface.net.via(idB) === 'tor' && B.win.bleInterface.net.via(idA) === 'tor', 120000);
  ok('G6_tor_directo', r.tor_directo_s !== null);
  const tor0 = nA.torPeerBytes || 0;
  r.llega_s = await waitFor(() => llega('grande_16MB.bin', g), 240000);
  ok('G6_llega_integro', r.llega_s !== null);
  const torB = (nA.torPeerBytes || 0) - tor0;
  r.tor_pct = Math.round(torB / TOT * 100);
  // por Tor solo lo que faltaba (100 − lo del Wi-Fi). Por Tor cada letra del archivo cuesta ~1,4 (el sobre cifrado va otra vez en base64:
  // el envío ENTERO de cero midió 140 % antes del arreglo), con 15 % de margen por la ventana en vuelo al cortar. Roja medida: 140 %; verde: ~85 %.
  var TOR_X = 1.4;
  ok('G6_sigue_desde_el_trozo', torB > 0 && torB <= (1 - lanCut / TOT + 0.15) * TOR_X * TOT, 'tor=' + r.tor_pct + '% lan=' + r.lan_al_corte_pct + '%');
  ok('G6_no_es_el_archivo_entero', torB < 0.8 * TOR_X * TOT, 'tor=' + r.tor_pct + '%');
  fin();
})().catch((e) => { console.log('GRANDESRELES3 ' + JSON.stringify({ prueba: 'grandesreles3', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
