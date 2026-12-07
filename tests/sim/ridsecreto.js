// SEGURIDAD 07-12 (hueco 1, rastreo pasivo por el aire): el código rotativo «R…» v1 sale de la CLAVE PÚBLICA, que circula sin ser contacto
// (kx al escanear, tarjetas, presencia): cualquiera que la tenga calcula mis códigos y me sigue. La v2 sale de un secreto que solo tienen
// mis contactos aceptados (ble_rid.js «RID v2»), y al borrar un contacto la llave cambia.
// Cuatro teléfonos: A con contactos B y D; C es un extraño que tiene la clave pública de A. Épocas de 20 s.
//  S1  ninguno de los códigos que A anuncia sale de su clave pública (C no puede seguirlo)              (roja en la base)
//  S2  B sigue reconociendo a A (su libreta traduce el código de A a su NEXO ID) y un mensaje de A a B tras alejarse
//      varias épocas llega igual de rápido (segundos_hasta_llegar; rid.js da la referencia)
//  S3  A borra a D: el código nuevo de A ya NO lo reconoce D, y B sí (le llegó la llave nueva por su enlace)  (roja en la base)
//  S4  (hueco 2, guarda) con contactos y «Agregar» cerrado, ni NEXO ID ni nombre del teléfono en el aire
// --viejo: B simula una build anterior (NEXO_RID_V1_ONLY): A sigue con la v1 para no perder a B (B lo reconoce y el mensaje llega);
//          S1/S3 no aplican (es la transición, documentada).
// Uso: node ridsecreto.js <build> [--viejo]
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const VIEJO = process.argv.includes('--viejo');
const EPOCH_S = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
function ridToken(keyHex, epoch) {
  const h = nodeCrypto.createHmac('sha256', Buffer.from(keyHex, 'hex')).update('nexo-rid|' + epoch).digest();
  const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
  let out = 'R', acc = 0, bits = 0, i = 0;
  while (out.length < 10) { acc = (acc << 8) | h[i++]; bits += 8; while (bits >= 5 && out.length < 10) { bits -= 5; out += B32[(acc >> bits) & 31]; } acc &= (1 << bits) - 1; }
  return out;
}
const v1Key = (pk) => nodeCrypto.createHash('sha256').update('nexo-rid-key|' + pk).digest('hex');
const epochAt = (t) => Math.floor(t / 1000 / EPOCH_S);

async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.NEXO_RID_EPOCH_S = EPOCH_S; if (VIEJO && name === 'B') win.NEXO_RID_V1_ONLY = true; win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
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
  const names = ['A', 'B', 'C', 'D'], nat = {}, P = {};
  names.forEach((n, i) => { const h = n.repeat(2); nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'] }); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const nx = (n) => P[n].win.bleInterface.localNexoId;
  const r = { build: path.basename(buildDir), modo: VIEJO ? 'B con build vieja (v1)' : 'todos con v2' };
  async function pair(x, y) {
    const others = names.filter((n) => n !== x && n !== y);
    others.forEach((o) => radio.block(nat[x], nat[o]));
    P[x].win.bleInterface.togglePanel(); const ok = await addFound(P[x], y); P[x].win.bleInterface.togglePanel();
    await sleep(800);
    await openChatWith(P[x], y); await sendText(P[x], 'hola ' + y); await sleep(2500);
    for (let i = 0; i < 40 && !(contactOf(P[x], y).publicKey && contactOf(P[y], x).publicKey); i++) await sleep(500);
    await closeChat(P[x]);
    others.forEach((o) => radio.unblock(nat[x], nat[o]));
    return ok;
  }
  if (!(await pair('A', 'B')) || !(await pair('A', 'D'))) { console.log('RIDSECRETO ' + JSON.stringify({ error: 'no empareja' })); process.exit(1); }
  const pkA = contactOf(P.B, 'A').publicKey;
  // «Agregar» cerrado en todos (el panel abierto deja el NEXO ID a la vista 5 min)
  for (const n of names) { const pn = P[n].win.document.getElementById('ble-panel'); r['panel_' + n] = !!(pn && pn.classList.contains('active')); if (r['panel_' + n]) P[n].win.bleInterface.togglePanel(); P[n].win.bleInterface.setVisible(false); }
  r.C_tiene_clave_publica_de_A = !!pkA;
  // hasta que A deje de ser visible y (v2) sus contactos le hayan dado su llave
  const listo = () => !nat.A.advertisedVisible() && (VIEJO || (contactOf(P.A, 'B').r2 === 1 && contactOf(P.A, 'D').r2 === 1));
  for (let i = 0; i < 60 && !listo(); i++) await sleep(1000);
  r.A_listo = listo();
  r.diag = { visible: nat.A.advertisedVisible(), r2B: contactOf(P.A, 'B').r2, r2D: contactOf(P.A, 'D').r2, rk2B: !!contactOf(P.B, 'A').rk2, rk2D: !!contactOf(P.D, 'A').rk2 };
  // S1: lo que A anuncia durante dos épocas y media
  const t0 = Date.now();
  for (let k = 0; k < 5; k++) { for (const n of ['C', 'B']) { try { P[n].win.bleInterface._autoScanForKnownContacts(); } catch (e) {} } await sleep(EPOCH_S * 500); }
  const adsA = (radio.airAds || []).filter((a) => a.by === 'A' && a.t >= t0 && /^R/.test(a.adv));
  const k1 = pkA ? v1Key(pkA) : null;
  const deC = (a) => !!k1 && [-1, 0, 1].some((d) => ridToken(k1, epochAt(a.t) + d) === a.adv);
  r.anuncios_A = adsA.length;
  r.codigos_A = new Set(adsA.map((a) => a.adv)).size;
  r.C_sigue_a_A = adsA.filter(deC).length;
  // S4 (hueco 2): con contactos y «Agregar» cerrado, ni el NEXO ID ni el nombre del teléfono van en el aire (todo lo de A en ese rato)
  r.A_con_nombre_o_id_en_el_aire = (radio.airAds || []).filter((a) => a.by === 'A' && a.t >= t0 && (a.visible || !/^R/.test(a.adv))).length;
  // S2: B lo reconoce (su libreta) y el mensaje tras alejarse llega
  const tokA = () => nat.A.advertised();
  await P.B.win.bleInterface._ridBook.refresh(P.B.win.bleInterface.getBLEContacts(), true);
  r.B_reconoce_a_A = String(P.B.win.bleInterface._ridBook.lookup(tokA()) || '').toLowerCase() === nx('A').toLowerCase();
  nat.B.setOffline(true);
  await sleep(1500);
  await openChatWith(P.A, 'B'); await sendText(P.A, 'mientras estabas lejos'); await closeChat(P.A);
  await sleep(EPOCH_S * 1000 * 2 + 3000);
  nat.B.setOffline(false);
  await openChatWith(P.B, 'A');
  const tb = Date.now(); let back = false;
  for (let i = 0; i < 90 && !back; i++) { if (i % 6 === 0) { try { P.A.win.bleInterface._autoScanForKnownContacts(); } catch (e) {} } await sleep(1000); back = has(P.B, 'mientras estabas lejos'); }
  r.llega_tras_cambiar_codigo = back;
  r.segundos_hasta_llegar = Math.round((Date.now() - tb) / 1000);
  await closeChat(P.B);
  // S3: A borra a D
  if (!VIEJO) {
    const dC = contactOf(P.A, 'D');
    P.A.win.bleInterface.removeContact(dC.deviceUUID || dC.nexoId, 'el usuario lo borró (prueba)');
    await sleep(6000);
    const t = tokA();
    await P.D.win.bleInterface._ridBook.refresh(P.D.win.bleInterface.getBLEContacts(), true);
    r.D_borrado_reconoce_a_A = !!P.D.win.bleInterface._ridBook.lookup(t);
    let bOk = false;
    for (let i = 0; i < 20 && !bOk; i++) { await P.B.win.bleInterface._ridBook.refresh(P.B.win.bleInterface.getBLEContacts(), true); bOk = String(P.B.win.bleInterface._ridBook.lookup(tokA()) || '').toLowerCase() === nx('A').toLowerCase(); if (!bOk) await sleep(1000); }
    r.B_reconoce_tras_borrar_D = bOk;
  }
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const okNombre = VIEJO || r.A_con_nombre_o_id_en_el_aire === 0;
  const ok = okNombre && (VIEJO
    ? r.A_listo && r.B_reconoce_a_A && r.llega_tras_cambiar_codigo
    : r.A_listo && r.anuncios_A > 0 && r.codigos_A >= 2 && r.C_sigue_a_A === 0 && r.B_reconoce_a_A && r.llega_tras_cambiar_codigo && !r.D_borrado_reconoce_a_A && r.B_reconoce_tras_borrar_D);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RIDSECRETO ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_ridsecreto.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_ridsecreto.txt'), logs.join('\n')); process.exit(1); });
