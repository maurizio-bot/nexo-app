// S2 de la cola de seguridad 3341 (E-3, privado seguridad/COLA_3341.md): REFLEXIÓN del protocolo 1. La llave de pareja del 1 es la MISMA en
// los dos sentidos y la clave del emisor va en claro en parts[1], sin datos atados: un paquete que A cifró para B, devuelto a A con parts[1]
// cambiado por la pública de B, se abre en A como si lo hubiera escrito B (la huella anti-repetición no lo ve: la cadena cambió).
//  R1 mensaje: A (forzado al 1) manda «eco-propio» a B; B ya anunció el protocolo 2 (hace 1 h); su paquete vuelve a A como de B
//     → A sigue con UNA sola copia (la suya, enviada).                                             (rojo antes: 2, la 2.ª como de B)
//  R2 llave rid v2 del kx (ble_privacy._ridNoteKx): la k2 que A cifró para B vuelve a A con parts[1] = B → A NO toma su propia llave
//     como la de B.                                                                                 (rojo antes: la toma)
//  R2c contraprueba: la k2 que arma la app (_ridKxFields) para el otro sí se toma.
//  R3 (condición 4 del coordinador, APROBACIONES 13-12 14:45): una k2 VIEJA legítima de B (generación 0) repetida después de que B rotó
//     (generación 1, ya tomada) → A sigue con la nueva.                                             (rojo antes: vuelve a la vieja)
// Uso: node e1reflejo.js <dir_build>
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
  const r = { prueba: 'e1reflejo', build: path.basename(buildDir) };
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
  const biA = A.win.bleInterface, biB = B.win.bleInterface;
  r.B_conoce_A_s = await waitFor(() => (B.win.vaultLoadContacts().find((c) => String(c.nexoId).toLowerCase() === idA) || {}).proto === 2, 15000);
  // Lo que llega a A (sobre con el enlace de B visto desde A) y a B (el paquete de A, lo que capturaría quien escucha)
  const capsA = [], capsB = [];
  const preA = biA._prePayload.bind(biA), preB = biB._prePayload.bind(biB);
  biA._prePayload = function (d) { try { if (String((d && (d.content || d.data)) || '').indexOf('"type":"chat"') >= 0) capsA.push(Object.assign({}, d)); } catch (e) {} return preA(d); };
  biB._prePayload = function (d) { try { if (String((d && (d.content || d.data)) || '').indexOf('"type":"chat"') >= 0) capsB.push(Object.assign({}, d)); } catch (e) {} return preB(d); };
  biA._setupNativePayloadListener(); biB._setupNativePayloadListener();
  click(B.win, B.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(600);
  sendText(B, 'hola-b');
  r.A_recibe_de_B_s = await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola-b'), 20000);
  const sobreA = capsA[capsA.length - 1];
  // A es una app vieja que aún cifra con el 1 (antes de los cortes): se fuerza en A
  [A, B].forEach((p) => { p.win.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000; });
  A.win.NEXO_E1_SEND_CUTOFF = Date.now() + 30 * 86400000;
  const ctoB = () => { const cs = A.win.vaultLoadContacts(); return { cs, c: cs.find((x) => String(x.nexoId).toLowerCase() === idB) }; };
  { const { cs, c } = ctoB(); delete c.proto; delete c.proto2At; A.win.vaultSaveContacts(cs); }
  // (y B la ve como lo que es: una app que nunca anunció el 2; con el 2 marcado, B ya no le acepta el 1: S2, e2eAllowsE1)
  { const cs = B.win.vaultLoadContacts(); const c = cs.find((x) => String(x.nexoId).toLowerCase() === idA); if (c) { delete c.proto; delete c.proto2At; B.win.vaultSaveContacts(cs); } }
  biA._notePeerBundle = function () { return Promise.resolve(false); };
  r.A_cifra_con_1 = !!(biA.ackSystem._target(null, idB) && biA.ackSystem._target(null, idB).proto !== 2);
  await openChat(A); sendText(A, 'eco-propio'); await sleep(500); await closeChat(A);
  r.B_lo_recibe_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'eco-propio'), 20000);
  const capE1 = capsB.slice().reverse().find((d) => { try { const t = JSON.parse(d.content || d.data).payload.text; return /^E1:/.test(t); } catch (e) { return false; } });
  r.capturado_E1 = !!capE1;
  // Ahora A ya es la app de hoy (no cifra con el 1) y B ya anunció el protocolo 2 hace 1 h (dentro de la gracia de 26 h)
  delete A.win.NEXO_E1_SEND_CUTOFF;
  { const { cs, c } = ctoB(); c.proto = 2; c.proto2At = Date.now() - 3600000; A.win.vaultSaveContacts(cs); }
  const pubB = ctoB().c.publicKey;
  const mias = async () => (await A.win.vaultLoadMessages(idB)).filter((m) => m.content === 'eco-propio');
  r.copias_antes = (await mias()).length;
  if (capE1 && sobreA) {
    const pj = JSON.parse(capE1.content || capE1.data);
    const parts = pj.payload.text.split(':'); parts[1] = pubB; pj.payload.text = parts.join(':');
    pj.from = idB; pj.to = idA; if (pj.dn) pj.dn = idA; if (pj.payload.dn) pj.payload.dn = idA; pj.msgId = 'ref' + Date.now().toString(36);
    pj.payload.id = pj.msgId; pj.payload.msgId = pj.msgId; pj.payload.senderNexoId = idB;
    const s = JSON.stringify(pj);
    await preA(Object.assign({}, sobreA, { content: s, data: s })).then((d) => { if (d) biA._handlePayload(d); });
  }
  await sleep(3000);
  r.copias = (await mias()).length;
  r.R1_reflejo_no_entra = r.copias_antes === 1 && r.copias === 1;

  // R2: la llave rid v2 del kx, con dos lados de la app en este proceso (la misma identidad: lo legítimo va de mí a mí)
  global.window = global.window || {};
  const mem = new Map();
  global.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  Object.assign(global.window, { crypto: globalThis.crypto, addEventListener() {}, dispatchEvent() { return true; }, NEXO_E1_CUTOFF: Date.now() + 30 * 86400000 });
  global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };
  const { importSrc } = require('./srcmod');
  const E2E = await importSrc('vault/e2e_crypto.js'); await E2E.initE2E();
  const { BLE_PRIVACY_METHODS } = await importSrc('ui/ble_privacy.js');
  const yo = E2E.e2eMyPublicKey();
  const otra = await globalThis.crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pubX = Buffer.from(new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', otra.publicKey))).toString('base64');
  const NA = 'nxaaaaaaa1', NB = 'nxbbbbbbb1', KA = 'a1'.repeat(32), KB = 'b2'.repeat(32);
  let contactos = [];
  window.vaultLoadContacts = () => JSON.parse(JSON.stringify(contactos));
  window.vaultSaveContacts = (cs) => { contactos = JSON.parse(JSON.stringify(cs)); };
  const lado = (me, k) => Object.assign(Object.create(BLE_PRIVACY_METHODS), { localNexoId: me, _ridMyKey2: () => Promise.resolve(k), _advertise() {}, _ridBook: null, lan: null });
  const sA = lado(NA, KA), sB = lado(NB, KB);
  // R2c: B arma su kx para A; A lo toma (los dos con la misma identidad: la clave guardada de cada uno es «yo»)
  contactos = [{ nexoId: NA, publicKey: yo }, { nexoId: NB, publicKey: yo }];
  const fB = await sB._ridKxFields(NA);
  await sA._ridNoteKx(Object.assign({ from: NB, pk: yo, r2: 1 }, fB));
  const cB = contactos.find((c) => c.nexoId === NB) || {};
  r.R2c_llave_legitima_se_toma = !!fB.k2 && cB.rk2 === KB;
  // R2: la k2 que A cifró para X (contacto con otra clave) vuelve a A con parts[1] = X
  contactos = [{ nexoId: NB, publicKey: pubX }];
  const fA = await sA._ridKxFields(NB);
  const pr = String(fA.k2 || '').split(':'); if (pr.length === 4) pr[1] = pubX;
  await sA._ridNoteKx({ from: NB, pk: pubX, r2: 1, k2: pr.join(':') });
  const cX = contactos.find((c) => c.nexoId === NB) || {};
  r.R2_k2_propia_salia = !!fA.k2;
  r.R2_reflejo_no_se_toma = cX.rk2 !== KA && cX.r2 !== 1;
  // R3: k2 vieja repetida tras la rotación de B
  const KB2 = 'b3'.repeat(32);
  contactos = [{ nexoId: NA, publicKey: yo }, { nexoId: NB, publicKey: yo }];
  localStorage.setItem('nexo_rid2', JSON.stringify({ s: '6e65786f72696432', g: 0, t0: Date.now() }));
  const fViejo = await sB._ridKxFields(NA);
  await sleep(20);
  localStorage.setItem('nexo_rid2', JSON.stringify({ s: '6e65786f72696432', g: 1, t0: Date.now() }));
  const sB2 = lado(NB, KB2);
  const fNuevo = await sB2._ridKxFields(NA);
  await sA._ridNoteKx(Object.assign({ from: NB, pk: yo, r2: 1 }, fNuevo));
  r.R3_nueva_tomada = (contactos.find((c) => c.nexoId === NB) || {}).rk2 === KB2;
  await sA._ridNoteKx(Object.assign({ from: NB, pk: yo, r2: 1 }, fViejo));
  r.R3_vieja_repetida_no_vuelve = (contactos.find((c) => c.nexoId === NB) || {}).rk2 === KB2;

  r.errores = logs.filter((l) => /TypeError|undefined is not/.test(l)).slice(0, 4);
  const ok = r.A_recibe_de_B_s !== null && r.A_cifra_con_1 && r.B_lo_recibe_s !== null && r.capturado_E1 && r.R1_reflejo_no_entra && r.R2c_llave_legitima_se_toma && r.R2_k2_propia_salia && r.R2_reflejo_no_se_toma && r.R3_nueva_tomada && r.R3_vieja_repetida_no_vuelve && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('E1REFLEJO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_e1reflejo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('E1REFLEJO ' + JSON.stringify({ prueba: 'e1reflejo', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_e1reflejo.txt'), logs.join('\n')); process.exit(1); });
