// I1 (plan de seguridad S1, cola 13-12): el protocolo 1 no detecta repeticiones ni ata el id del sobre: el MISMO paquete cifrado de un
// mensaje, reenviado con OTRO id, entraba como mensaje nuevo. B (app vieja, aún en el 1) manda «E1-uno»; A lo recibe; se reinyecta
// el mismo paquete con otro msgId → A debe seguir con UNA sola copia (src/vault/e2e_proto.js: huella de cada E1 abierto).
// Contraprueba (sin el arreglo): 2 copias.
// S2 de la cola de seguridad 3341 (P-17 y hallazgo (a), privado seguridad/COLA_3341.md): la huella era de la CADENA y se marcaba DESPUÉS de abrir:
//  ESPACIO  el mismo paquete con un espacio dentro del base64 (atob lo ignora) → otra huella → entraba otra vez. Debe ser DUP. (rojo antes: 2)
//  A LA VEZ dos copias de un paquete NUEVO (otro id cada una) que llegan juntas → las dos pasaban la huella antes de que la otra
//           la marcara. Debe entrar UNA.                                                           (rojo antes: 2)
// Uso: node e1repetido.js <dir_build>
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
  const r = { prueba: 'e1repetido', build: path.basename(buildDir) };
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
  // B es una app vieja que aún cifra con el 1 (antes del corte de recibir): se fuerza en B y A aún acepta el 1
  A.win.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000; B.win.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000; B.win.NEXO_E1_SEND_CUTOFF = Date.now() + 30 * 86400000;
  const forzar1 = (p, nx) => { const cs = p.win.vaultLoadContacts(); const c = cs.find((x) => String(x.nexoId).toLowerCase() === nx); delete c.proto; delete c.proto2At; p.win.vaultSaveContacts(cs); };
  forzar1(B, idA); forzar1(A, idB);
  biB._notePeerBundle = function () { return Promise.resolve(false); };
  biA._notePeerBundle = function () { return Promise.resolve(false); };
  r.B_cifra_con_1 = !!(biB.ackSystem._target(null, idA) && biB.ackSystem._target(null, idA).proto !== 2);
  // A guarda lo que le llega (lo que capturaría quien escucha por el aire)
  const caps = [], retenidos = [];
  let retener = false;
  const realPre = biA._prePayload.bind(biA);
  biA._prePayload = function (d) {
    try { const c = String((d && (d.content || d.data)) || ''); if (c.indexOf('"type":"chat"') >= 0) { caps.push(Object.assign({}, d)); if (retener) { retenidos.push(Object.assign({}, d)); return Promise.resolve(null); } } } catch (e) {}
    return realPre(d);
  };
  biA._setupNativePayloadListener();
  const B_chat = async () => { click(B.win, B.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(600); };
  await B_chat(); sendText(B, 'E1-uno'); await sleep(500);
  const mine = async () => (await A.win.vaultLoadMessages(idB)).filter((m) => m.content === 'E1-uno');
  r.llega_s = await waitFor(async () => (await mine()).length === 1, 20000);
  const first = (await mine())[0] || {};
  const cap = caps.find((d) => String(d.content || d.data).indexOf(first.id || first.msgId || '@@') >= 0) || caps[caps.length - 1];
  r.capturado = !!cap;
  let pj = null; try { pj = JSON.parse(cap.content || cap.data); } catch (e) {}
  r.era_e1 = !!(pj && pj.payload && typeof pj.payload.text === 'string' && !/^E2/.test(pj.payload.text));
  // I1: el MISMO paquete cifrado vuelve con otro id de mensaje → no debe aparecer otra vez
  if (pj) {
    pj.msgId = 'rep' + Date.now().toString(36); if (pj.payload) { pj.payload.id = pj.msgId; pj.payload.msgId = pj.msgId; }
    const s = JSON.stringify(pj);
    await realPre(Object.assign({}, cap, { content: s, data: s })).then((d) => { if (d) biA._handlePayload(d); });
  }
  await sleep(3000);
  r.copias = (await mine()).length;
  r.I1_no_se_repite = r.copias === 1;
  const entra = (d) => realPre(d).then((x) => { if (x) biA._handlePayload(x); });
  const conId = (o, id) => { const q = JSON.parse(JSON.stringify(o)); q.msgId = id; if (q.payload) { q.payload.id = id; q.payload.msgId = id; } const s = JSON.stringify(q); return s; };
  // ESPACIO: el mismo paquete, con un espacio dentro del base64 de los datos cifrados y otro id
  if (pj && pj.payload && typeof pj.payload.text === 'string') {
    const q = JSON.parse(JSON.stringify(pj)); const t = q.payload.text, k = t.lastIndexOf(':') + 5;
    q.payload.text = t.slice(0, k) + ' ' + t.slice(k);
    const s = conId(q, 'esp' + Date.now().toString(36));
    await entra(Object.assign({}, cap, { content: s, data: s }));
  }
  await sleep(3000);
  r.copias_espacio = (await mine()).length;
  r.ESPACIO_es_DUP = r.copias_espacio === 1;
  // A LA VEZ: un paquete nuevo de B se retiene antes de entrar y se mete dos veces juntas (cada una con su id)
  retener = true;
  await B_chat(); sendText(B, 'E1-dos'); await sleep(500);
  const ret = await waitFor(() => retenidos.some((d) => { try { return /^E1:/.test(JSON.parse(d.content || d.data).payload.text); } catch (e) { return false; } }), 20000);
  const dos = retenidos.find((d) => { try { return /^E1:/.test(JSON.parse(d.content || d.data).payload.text); } catch (e) { return false; } });
  r.retenido_s = ret;
  if (dos) {
    const pd = JSON.parse(dos.content || dos.data);
    const s1 = conId(pd, 'ala1' + Date.now().toString(36)), s2 = conId(pd, 'ala2' + Date.now().toString(36));
    await Promise.all([entra(Object.assign({}, dos, { content: s1, data: s1 })), entra(Object.assign({}, dos, { content: s2, data: s2 }))]);
  }
  await sleep(3000);
  r.copias_a_la_vez = (await A.win.vaultLoadMessages(idB)).filter((m) => m.content === 'E1-dos').length;
  r.A_LA_VEZ_una_sola = r.copias_a_la_vez === 1;
  r.errores = logs.filter((l) => /TypeError|undefined is not/.test(l)).slice(0, 4);
  const ok = r.B_cifra_con_1 && r.llega_s !== null && r.capturado && r.era_e1 && r.I1_no_se_repite && r.ESPACIO_es_DUP && r.retenido_s !== null && r.A_LA_VEZ_una_sola && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('E1REPETIDO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_e1repetido.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('E1REPETIDO ' + JSON.stringify({ prueba: 'e1repetido', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_e1repetido.txt'), logs.join('\n')); process.exit(1); });
