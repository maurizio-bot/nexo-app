// S4 (seguridad 3341), condición 4 del validador (APROBACIONES 13-12 17:40): el `lp` no va atado a la conexión BLE. Un aparato en medio
// (M) repite el anuncio de B, recibe la pregunta `lp` de A, se la pasa a B por su propio enlace y devuelve a A el `lpa` firmado de B:
// el nativo de A da a M por PROBADO como B y la app le apunta la dirección de B. Luego M tira todo lo que no sea `lp`/`lpa`.
// Lo que lo limita: el ✓✓ firmado de B nunca llega por M, así que lo pendiente para B sale por OTRO camino (aquí internet, sin
// alcance Bluetooth directo entre A y B) y no queda solo en la dirección de M.
//  R0  M queda probado como B en A (el ataque ocurre: si no, la prueba no mide nada)
//  R1  el texto que A escribe a B con M probado llega a B en < 60 s (por internet); R1_salio_por_M dice si antes probó por M
// Uso: node enlacerele.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (m) => String(m || '').replace(/[:\-.]/g, '').toLowerCase();
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native, relays) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = relays; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
const contactOf = (p, name) => p.win.vaultLoadContacts().find((c) => c.name === name) || {};

(async () => {
  const r = { prueba: 'enlacerele', build: path.basename(buildDir) };
  const relay = new NostrRelay();
  const RELAYS = [await relay.start()];
  const radio = new Radio();
  const base = { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], ioDelay: 25, noTor: true };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base), nM = new NativePhone('M', 'EE:EE:EE:EE:EE:03', Object.assign({ kotlinPaso2: true }, base));
  [nA, nB, nM].forEach((n) => { radio.add(n); n.load(); });
  radio.block(nA, nM); radio.block(nB, nM);
  const P = { A: await boot('A', nA, RELAYS), B: await boot('B', nB, RELAYS) };
  const id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase();
  // A y B se conocen por Bluetooth (claves de pareja e internet)
  P.A.win.bleInterface.togglePanel(); const ok = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel();
  await sleep(800);
  await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B'); await sleep(2500);
  for (let i = 0; i < 60 && !(contactOf(P.A, 'B').publicKey && contactOf(P.B, 'A').publicKey); i++) await sleep(500);
  await closeChat(P.A);
  const A = P.A.win.bleInterface;
  const netOk = () => { try { return !!(A.net && A.net.canReach(id('B'))); } catch (e) { return false; } };
  for (let i = 0; i < 60 && !netOk(); i++) await sleep(500);
  r.internet_listo = netOk();
  if (!ok || !contactOf(P.A, 'B').publicKey) { console.log('ENLACERELE ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  // A y B salen de alcance Bluetooth; M (sin app) aparece en medio y repite el anuncio de B
  radio.block(nA, nB);
  for (let i = 0; i < 60 && A._bleReadyFor && A._bleReadyFor(id('B')); i++) await sleep(500);
  let fromA = null, lpPasados = 0, tirados = 0;
  nM._linkLpRx = function (mac, source, json) {
    let o = null; try { o = JSON.parse(json); } catch (e) { return; }
    if (o.type === 'lp' && norm(mac) !== norm(nB.address)) { fromA = mac; lpPasados++; this._sendChunkedOrSingle(norm(nB.address), json, true); }
    else if (o.type === 'lpa' && fromA) { lpPasados++; this._sendChunkedOrSingle(fromA, json, true); }
  };
  nM.emit = function (ev, d) { if (ev === 'onPayloadReceived') tirados++; }; // sin app: lo demás se tira
  nM.advertised = () => nB.advertised(); nM.advertisedVisible = () => false; nM.advertisingId = 'rele'; nM.serviceRunning = true;
  radio.unblock(nA, nM); radio.unblock(nB, nM);
  await nM.plugin().connectToDevice({ deviceId: nB.address }); // M con su propio enlace a B (Kotlin de antes: la app conecta)
  const macM = norm(nM.address);
  let tProof = 0; const t0 = Date.now();
  for (let i = 0; i < 120 && !tProof; i++) {
    await sleep(500);
    if (norm(A._nexoIdToMac.get(id('B'))) === macM || String(A._macToNexoId.get(macM) || '').toLowerCase() === id('B')) tProof = Date.now();
    if (i % 10 === 9) { try { A._autoScanForKnownContacts(); } catch (e) {} }
  }
  r.R0_m_probado_como_B = !!tProof; r.R0_segundos = tProof ? Math.round((tProof - t0) / 100) / 10 : -1; r.lp_pasados = lpPasados;
  await sleep(3000);
  // A escribe a B con M probado. Dos salidas válidas, las dos miden que no queda solo en M: (a) la calidad no usa un enlace que «volvió»
  // hasta oír a B por él (M no deja pasar nada) → sale por internet; (b) sale por M, el ✓✓ firmado no llega → reintento por internet.
  const porBt = () => logs.filter((l) => /\[A\] .*RUTA-SOMBRA.* TEXTO .*se hizo ble/.test(l)).length;
  const b0 = porBt(), t1 = Date.now(), txt = 'PENDIENTE-tras-rele';
  await openChatWith(P.A, 'B'); await sendText(P.A, txt); await sleep(500); await closeChat(P.A);
  let got = false;
  for (let i = 0; i < 180 && !got; i++) { await sleep(500); got = (await P.B.win.vaultLoadMessages(id('A'))).some((m) => m.content === txt); }
  r.R1_salio_por_M = porBt() > b0;
  r.R1_llega = got; r.R1_segundos = Math.round((Date.now() - t1) / 100) / 10; r.tirados_por_M = tirados;
  r.R1 = got && r.R1_segundos < 60;
  r.resultado = r.R0_m_probado_como_B && r.R1 ? 'OK' : 'FALLO';
  console.log('ENLACERELE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_enlacerele.txt'), logs.join('\n'));
  relay.stop && relay.stop();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_enlacerele.txt'), logs.join('\n')); process.exit(1); });
