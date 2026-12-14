// S4 (seguridad 3341), condición 1 de la revisora: el remapeo solo con prueba de pareja NO cierra el camino Bluetooth. Dos contactos A y B
// sin internet; el enlace cae y A olvida por dónde estaba B (como si B cambiara de dirección). Al volver a verse: B dice quién es (kx) →
// el nativo lo PRUEBA (lp firmado) → A lo apunta, y lo que A tenía pendiente para B sale por Bluetooth.
//  E1  del primer «dice ser» (kx de B) a la dirección probada: < 5 s
//  E2  sin internet, el mensaje pendiente llega a B por Bluetooth (< 30 s desde que vuelven a verse)
//  E3  primer contacto (la clave llega en ESTE kx): la dirección queda apuntada y el primer texto llega por Bluetooth en < 5 s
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
  const spy = []; { const bi = P.A.win.bleInterface; ['_remapDevice', '_linkProof', '_linkClaim'].forEach((f) => { const o = bi[f]; if (o) bi[f] = function (d, nx, why) { spy.push(f + ':' + why + ':' + String(nx).slice(-3) + ':' + (bi._macToNexoId.get('bbbbbbbbbb02') ? 'ya' : 'no')); return o.apply(this, arguments); }; }); }
  // (el anuncio de un NEXO que no es contacto puede no traer su NEXO ID —código rotativo—: el primer kx es lo que lo nombra; se
  // borra lo que el anuncio apuntó para medir SOLO el camino del kx)
  { const bi = P.A.win.bleInterface, o = bi._kxKeyStep; let once = false; bi._kxKeyStep = function (p) { if (!once && p && /^nx/i.test(p.from || '') && !bi._contactKey(p.from)) { once = true; bi._macToNexoId.delete('bbbbbbbbbb02'); bi._nexoIdToMac.delete(String(p.from).toLowerCase()); } return o.apply(this, arguments); }; }
  P.A.win.bleInterface.togglePanel(); const ok = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel();
  await sleep(800);
  // E3 (CAMBIOS 4 de la revisora, primer contacto): el kx de B trae su clave por primera vez (_kxKeyStep la anota antes que _linkClaim):
  // la dirección tiene que quedar apuntada (TOFU, o la prueba) y el primer texto salir por Bluetooth en < 5 s
  const A0 = P.A.win.bleInterface, tE3 = Date.now();
  await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B');
  let e3 = 0;
  for (let i = 0; i < 100 && !e3; i++) { await sleep(100); if ((await P.B.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'hola B')) e3 = Date.now(); }
  r.E3_primer_texto_s = e3 ? Math.round((e3 - tE3) / 100) / 10 : -1;
  r.E3_apuntada = String(A0._macToNexoId.get('bbbbbbbbbb02') || '').toLowerCase() === id('B');
  r.E3_pasos = spy.slice(0, 4); // (de dónde salió el apunte: _linkClaim/_remapDevice con su porqué y si ya estaba)
  r.E3 = r.E3_apuntada && e3 > 0 && r.E3_primer_texto_s < 5;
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
  r.resultado = r.E1 && r.E2 && r.E3 ? 'OK' : 'FALLO';
  console.log('ENLACEPRUEBA ' + JSON.stringify(r));
  if (r.resultado !== 'OK') fs.writeFileSync(path.join(__dirname, 'last_logs_enlaceprueba.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
