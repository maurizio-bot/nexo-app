// SEGURIDAD 07-12 (hueco 3): la marca con la que NEXO se anuncia en el Wi-Fi local (lan.js / LanBeacon.kt) era SHA-256 de la clave PÚBLICA y
// la fecha: duraba un día y la reconocía cualquiera con la clave pública. Ahora sale de la llave v2 (solo los contactos) y cambia cada época.
// A y B son contactos en la misma red Wi-Fi; C (extraño en la misma red) tiene la clave pública de A. Épocas de 20 s.
//  L1  la marca que A anuncia en la red no es la del día de su clave pública (C no la reconoce)                      (roja en la base)
//  L2  la marca cambia de una época a otra (roja en la base: dura el día)
//  L3  B sigue encontrando a A por Wi-Fi: tras salir de la red y volver (otra época), el Wi-Fi vuelve a ser camino (segundos)
// --viejo: B con build anterior: A sigue con la marca del día y B lo encuentra (transición).
// Uso: node lanmarca.js <build> [--viejo]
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
  const names = ['A', 'B', 'C'], nat = {}, P = {};
  names.forEach((n, i) => { const h = n.repeat(2); nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], wifi: 'casa' }); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const nx = (n) => P[n].win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir), modo: VIEJO ? 'B con build vieja (v1)' : 'todos con v2' };
  const others = ['C'];
  others.forEach((o) => radio.block(nat.A, nat[o]));
  P.A.win.bleInterface.togglePanel(); const ok = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel();
  await sleep(800); await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B'); await sleep(2500);
  for (let i = 0; i < 40 && !(contactOf(P.A, 'B').publicKey && contactOf(P.B, 'A').publicKey); i++) await sleep(500);
  await closeChat(P.A);
  others.forEach((o) => radio.unblock(nat.A, nat[o]));
  if (!ok) { console.log('LANMARCA ' + JSON.stringify({ error: 'no empareja' })); process.exit(1); }
  for (const n of names) P[n].win.bleInterface.setVisible(false);
  const pkA = contactOf(P.B, 'A').publicKey;
  const listo = () => VIEJO || (contactOf(P.A, 'B').r2 === 1 && contactOf(P.B, 'A').rk2);
  for (let i = 0; i < 60 && !listo(); i++) await sleep(1000);
  r.listo = !!listo();
  const lanUp = () => !!(P.B.win.bleInterface.lan && P.B.win.bleInterface.lan.canReach(nx('A')));
  const tA = () => { const l = nat.A.lan; if (!l) return null; return l.key ? nodeCrypto.createHmac('sha256', Buffer.from(l.key, 'hex')).update('nexo-lan3|' + Math.floor(Date.now() / 1000 / l.epochS)).digest('hex').substring(0, 16) : l.token; };
  const dayTok = (d) => nodeCrypto.createHash('sha256').update('nexo-lan2|' + pkA + '|' + d).digest().subarray(0, 8).toString('hex');
  const today = () => new Date().toISOString().substring(0, 10);
  // espera a una marca de A ya con la llave (la app la pone en su siguiente vuelta: hasta 1 min)
  for (let i = 0; i < 70 && !VIEJO && !(nat.A.lan && nat.A.lan.key); i++) await sleep(1000);
  const m1 = tA();
  r.L1_C_reconoce_la_marca_de_A = m1 === dayTok(today());
  await sleep(EPOCH_S * 1000 + 1500);
  const m2 = tA();
  r.L2_marca_cambia = !!(m1 && m2 && m1 !== m2);
  r.wifi_con_A_antes = lanUp() || !!(await (async () => { for (let i = 0; i < 30 && !lanUp(); i++) await sleep(1000); return lanUp(); })());
  // L3: B sale de la red, pasa más de una época, vuelve
  nat.B.setWifi(null); await sleep(EPOCH_S * 1000 + 3000);
  r.wifi_con_A_fuera = lanUp();
  const tb = Date.now(); nat.B.setWifi('casa');
  let back = false; for (let i = 0; i < 120 && !back; i++) { await sleep(500); back = lanUp(); }
  r.L3_wifi_vuelve = back; r.L3_segundos = Math.round((Date.now() - tb) / 100) / 10;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const okV = VIEJO ? (r.L1_C_reconoce_la_marca_de_A && r.wifi_con_A_antes && r.L3_wifi_vuelve) : (r.listo && !r.L1_C_reconoce_la_marca_de_A && r.L2_marca_cambia && r.wifi_con_A_antes && r.L3_wifi_vuelve);
  r.resultado = okV ? 'OK' : 'FALLO';
  console.log('LANMARCA ' + JSON.stringify(r));
  if (!okV) fs.writeFileSync(path.join(__dirname, 'last_logs_lanmarca.txt'), logs.join('\n'));
  process.exit(okV ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_lanmarca.txt'), logs.join('\n')); process.exit(1); });
