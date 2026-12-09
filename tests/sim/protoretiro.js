// SEG-4 (07-12, sesión de seguridad): RETIRO DEL PROTOCOLO 1 (src/vault/e2e_proto.js E1_CUTOFF_MS). El 1 no tiene anti-repetición, no ata
// los datos del sobre y sus ✓✓ van sin firma. Dos teléfonos por Bluetooth:
//  P1  antes del corte, un contacto que sigue en el 1 (se fuerza en A) tiene en su chat el aviso «actualiza Nexbeat»; al aparecer, A le
//      pide su paquete del 2 (kx con rq) y pasa al 2 solo; el aviso se va;
//  P2  pasada la fecha de corte (NEXO_E1_CUTOFF), con un contacto que sigue en el 1 y no da paquete (app vieja, simulada en A):
//      a) A no cifra con el 1 (sin destino): el texto queda ⏳ y B no lo recibe; b) un mensaje suyo con el 1 se descarta;
//      c) una ✓✓ sin firma suya no se aplica; d) el aviso dice que ya no se acepta;
//  P3  en cuanto da su paquete (actualizó), el texto ⏳ sale y llega: no se pierde nada.
//  P4  (3248, decisión A) antes del corte de recibir ya no se CIFRA con el 1 (corte de envío: 08-12-2026); lo suyo con el 1 aún se acepta.
// Contraprueba: la build anterior cifra con el 1 pasada la fecha (P2 en rojo).
// Uso: node protoretiro.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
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
async function openChat(p) { click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
const banner = (p) => ((p.win.document.querySelector('#e2e-banner .e2e-text') || {}).textContent || '');

(async () => {
  const r = { prueba: 'protoretiro', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(2500);
  A.win.bleInterface.togglePanel();
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  await openChat(A); sendText(A, 'hola'); await sleep(2500); await closeChat(A);
  const biA = A.win.bleInterface;
  const cOf = () => A.win.vaultLoadContacts().find((c) => String(c.nexoId).toLowerCase() === idB) || {};
  r.de_inicio_en_el_2 = await waitFor(() => cOf().proto === 2, 15000) !== null;
  const forzar1 = () => { const cs = A.win.vaultLoadContacts(); const c = cs.find((x) => String(x.nexoId).toLowerCase() === idB); delete c.proto; delete c.proto2At; A.win.vaultSaveContacts(cs); };
  const devB = () => biA._resolveDeviceIdForNexoId(idB) || (biA.getBLEContacts().find((c) => String(c.nexoId).toLowerCase() === idB) || {}).deviceId;
  // P1: en el 1 antes del corte → aviso y subida al 2 sola
  forzar1();
  await openChat(A);
  r.P1_aviso = /versi[oó]n vieja/.test(banner(A));
  if (biA._p2At) biA._p2At.clear();
  r.P1_pide = typeof biA._p2Upgrade === 'function' && biA._p2Upgrade(idB, devB()) === true;
  r.P1_sube_al_2_s = await waitFor(() => cOf().proto === 2, 15000);
  await closeChat(A); await openChat(A);
  r.P1_sin_aviso = !/versi[oó]n vieja/.test(banner(A));
  await closeChat(A);
  r.P1 = r.P1_aviso && r.P1_pide && r.P1_sube_al_2_s !== null && r.P1_sin_aviso;
  // P4 (prueba destructiva 3248, decisión A del dueño): antes del corte de RECIBIR (15-01) ya no se CIFRA con el 1 (corte de envío: ya);
  // lo que llega suyo con el 1 aún se acepta (lo que iba en camino)
  const realNote = biA._notePeerBundle;
  biA._notePeerBundle = function () { return Promise.resolve(false); };
  forzar1();
  A.win.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000;
  r.P4_no_cifra_con_1 = biA.ackSystem._target(null, idB) === null;
  r.P4_recibe_aun = biA._checkSender(idB, cOf().publicKey, 1) !== 'drop';
  r.P4 = r.P4_no_cifra_con_1 && r.P4_recibe_aun;
  // P2: pasada la fecha, contacto en el 1 sin paquete (app vieja: A no se queda con su paquete)
  A.win.NEXO_E1_CUTOFF = Date.now() - 1000;
  forzar1();
  r.P2a_sin_destino = biA.ackSystem._target(null, idB) === null;
  await openChat(A);
  r.P2d_aviso_corte = /ya no se acepta|no longer accepted/.test(banner(A));
  sendText(A, 'RETIRO-espera');
  await sleep(9000);
  r.P2a_no_llega = !(await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'RETIRO-espera');
  const st = ((await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === 'RETIRO-espera') || {}).status;
  r.P2a_estado = st || null;
  r.P2a = r.P2a_sin_destino && r.P2a_no_llega && st !== 'delivered' && st !== 'read';
  const key = cOf().publicKey;
  r.P2b_mensaje_1_descartado = biA._checkSender(idB, key, 1) === 'drop';
  let aplicada = false;
  const realApply = biA.ackSystem._applyAck.bind(biA.ackSystem);
  biA.ackSystem._applyAck = function (a, id) { if (id === 'retiro-ack-1') aplicada = true; return realApply(a, id); };
  biA.ackSystem.processIncomingAck(JSON.stringify({ type: 'ack', msgId: 'retiro-ack-1', from: idB }));
  await sleep(300);
  r.P2c_ack_sin_firma_ignorado = !aplicada;
  r.P2 = r.P2a && r.P2b_mensaje_1_descartado && r.P2c_ack_sin_firma_ignorado && r.P2d_aviso_corte;
  // P3: da su paquete (actualizó): lo ⏳ sale
  biA._notePeerBundle = realNote;
  if (biA._p2At) biA._p2At.clear();
  biA._p2Upgrade(idB, devB());
  r.P3_sube_al_2_s = await waitFor(() => cOf().proto === 2, 20000);
  try { biA._resendPendingMessages(idB); } catch (e) {}
  r.P3_llega_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'RETIRO-espera'), 60000);
  r.P3 = r.P3_sube_al_2_s !== null && r.P3_llega_s !== null;
  r.errores = logs.filter((l) => /TypeError|undefined is not|Error procesando/.test(l)).slice(0, 4);
  const ok = r.de_inicio_en_el_2 && r.P1 && r.P2 && r.P3 && r.P4 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PROTORETIRO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_protoretiro.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PROTORETIRO ' + JSON.stringify({ prueba: 'protoretiro', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_protoretiro.txt'), logs.join('\n')); process.exit(1); });
