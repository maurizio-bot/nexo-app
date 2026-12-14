// S4 (seguridad 3341), condición 1 de la revisora: el remapeo solo con prueba de pareja NO cierra el camino Bluetooth. Dos contactos A y B
// sin internet; el enlace cae y A olvida por dónde estaba B (como si B cambiara de dirección). Al volver a verse: B dice quién es (kx) →
// el nativo lo PRUEBA (lp firmado) → A lo apunta, y lo que A tenía pendiente para B sale por Bluetooth.
//  E1  del primer «dice ser» (kx de B) a la dirección probada: < 5 s
//  E2  sin internet, el mensaje pendiente llega a B por Bluetooth (< 30 s desde que vuelven a verse)
// Uso: node enlaceprueba.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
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
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
const has = (p, t) => Array.from(p.win.document.querySelectorAll('#messages-container .message:not(.own)')).some((m) => m.textContent.indexOf(t) >= 0);
const contactOf = (p, name) => p.win.vaultLoadContacts().find((c) => c.name === name) || {};

(async () => {
  const radio = new Radio();
  const names = ['A', 'B'], nat = {}, P = {};
  const hx = { A: 'AA', B: 'BB' };
  names.forEach((n, i) => { const h = hx[n]; nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], ioDelay: 25 }); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'enlaceprueba', build: path.basename(buildDir) };
  P.A.win.bleInterface.togglePanel(); const ok = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel();
  await sleep(800);
  await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B'); await sleep(2500);
  for (let i = 0; i < 40 && !(contactOf(P.A, 'B').publicKey && contactOf(P.B, 'A').publicKey); i++) await sleep(500);
  await closeChat(P.A);
  if (!ok || !contactOf(P.A, 'B').publicKey) { console.log('ENLACEPRUEBA ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  const A = P.A.win.bleInterface, macB = 'bbbbbbbbbb02';
  // cae el enlace y A olvida por dónde estaba B
  radio.block(nat.A, nat.B);
  for (let i = 0; i < 60 && A._bleReadyFor && A._bleReadyFor(id('B')); i++) await sleep(500);
  await sleep(1500);
  A._macToNexoId.delete(macB); A._nexoIdToMac.delete(id('B'));
  const cs = P.A.win.vaultLoadContacts(); cs.forEach((c) => { if (c.name === 'B') c.deviceId = null; }); P.A.win.vaultSaveContacts(cs);
  await openChatWith(P.A, 'B'); await sendText(P.A, 'PENDIENTE-por-BT'); await sleep(800); await closeChat(P.A);
  // tiempos: primer «dice ser» (kx de B por su dirección) y dirección probada
  let tClaim = 0, tProof = 0;
  const kc = A._linkClaim, kp = A._linkProof;
  if (kc) A._linkClaim = function (d, nx, why) { if (!tClaim && String(nx).toLowerCase() === id('B')) tClaim = Date.now(); return kc.apply(this, arguments); };
  if (kp) A._linkProof = function (d, nx) { if (!tProof && String(nx).toLowerCase() === id('B')) tProof = Date.now(); return kp.apply(this, arguments); };
  const t0 = Date.now();
  radio.unblock(nat.A, nat.B);
  try { A._autoScanForKnownContacts(); } catch (e) {}
  let got = false;
  for (let i = 0; i < 120 && !got; i++) { await sleep(500); got = (await P.B.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'PENDIENTE-por-BT'); if (i % 10 === 9) { try { A._autoScanForKnownContacts(); } catch (e) {} } }
  r.E2_llega = got; r.E2_segundos = Math.round((Date.now() - t0) / 100) / 10;
  r.apuntada = String(A._macToNexoId.get(macB) || '').toLowerCase() === id('B');
  // (la prueba del nativo puede llegar ANTES que el kx: entonces la espera es 0)
  r.E1_dice_ser_a_probado_ms = tProof ? Math.max(0, tProof - (tClaim || tProof)) : -1;
  r.probado_tras_verse_s = tProof ? Math.round((tProof - t0) / 100) / 10 : -1;
  r.E1 = r.apuntada && r.E1_dice_ser_a_probado_ms >= 0 && r.E1_dice_ser_a_probado_ms < 5000;
  r.E2 = got && r.E2_segundos < 30;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  r.resultado = r.E1 && r.E2 ? 'OK' : 'FALLO';
  console.log('ENLACEPRUEBA ' + JSON.stringify(r));
  if (r.resultado !== 'OK') fs.writeFileSync(path.join(__dirname, 'last_logs_enlaceprueba.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
