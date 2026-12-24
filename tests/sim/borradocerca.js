// F-78 (diag. automáticos 3693/3695 del dueño): A borra a B, que sigue cerca, lo tiene de contacto y cambia de dirección.
//  Q1 lo que A tenía pendiente para B NO sale mientras está borrado (ni con enlace ni por un puente) y se borra con su conversación (F-90)
//  P1 con «Agregar» abierto, B sin decir quién es (mudo) y con dirección nueva cada 6 s: como mucho una conexión de paso y espera
//     creciente (antes: una por cada dirección nueva, sin fin)
//  P2 al tocar «+» en su fila se le pregunta al momento, sin esperar; ya contesta y queda agregado
//  Q2 al volver a agregarlo, lo de antes no sale (se eliminó) y lo nuevo llega UNA vez
// Uso: node borradocerca.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const found = (p) => Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).map((d) => d.textContent.replace('+', '').trim());
const contacts = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).map((e) => e.textContent);
async function scanFor(p, s) { for (let i = 0; i < s * 10; i++) { await sleep(100); if (found(p).length) return true; if (!p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); } return false; }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); await scanFor(A, 40); click(A.win, A.win.document.querySelector('#ble-new-device > div button')); await sleep(2000);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  // B también agrega a A (como en los teléfonos del dueño: los demás siguen teniendo a la tablet)
  B.win.bleInterface.togglePanel(); await scanFor(B, 40); click(B.win, B.win.document.querySelector('#ble-new-device > div button')); await sleep(2000);
  if (B.win.document.getElementById('ble-panel').classList.contains('active')) B.win.bleInterface.togglePanel();
  r.contactos_A_antes = contacts(A);
  r.B_tiene_a_A = await wait(() => B.win.bleInterface.getContacts().some((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === idA), 30);
  const has = (p, nx) => p.win.bleInterface.getContacts().some((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
  const close = (p) => { if (p.win.document.getElementById('ble-panel').classList.contains('active')) p.win.bleInterface.togglePanel(); };
  const enB = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => m.content === 'pendiente-f78').length;
  await sleep(3000);
  // Q1: lejos, A le escribe (queda pendiente); lo borra; B vuelve a estar cerca
  radio.block(nA, nB); await sleep(1500);
  click(A.win, Array.from(A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row'))[0]); await sleep(600);
  const i = A.win.document.getElementById('message-input'); i.value = 'pendiente-f78'; i.dispatchEvent(new A.win.Event('input', { bubbles: true })); click(A.win, A.win.document.getElementById('send-btn'));
  await sleep(1500);
  try { A.win.document.getElementById('chat-back-btn') && click(A.win, A.win.document.getElementById('chat-back-btn')); } catch (e) {}
  const enA = async () => (await A.win.vaultLoadMessages(idB)).find((m) => m.content === 'pendiente-f78') || null;
  r.pendiente = ((await enA()) || {}).status;
  A.win.bleInterface.removeContact(idB.toUpperCase()); await sleep(500);
  const nQ = logs.length;
  radio.unblock(nA, nB);
  await wait(async () => (await enB()) > 0, 12);
  r.Q1_no_sale = (await enB()) === 0; r.Q1_borrado = !(await enA());
  r.Q1_ej = logs.slice(nQ).filter((l) => /\[A\]/.test(l) && /Reenviando|salen por|se reenv/.test(l)).slice(0, 3);
  // P1: B mudo (su app no contesta quién es) y con dirección nueva cada 6 s
  A.win.NEXO_PASO_BASE_MS = 12000; // espera de base (en el teléfono, 30 s)
  const bb = B.win.bleInterface, kx0 = bb._sendKx; bb._sendKx = () => Promise.resolve();
  const card0 = nB.kxCard; let mudo = true;
  const giro = async () => { nB.dropAll && nB.dropAll(); radio.block(nA, nB); await sleep(300); const n = (giro.n = (giro.n || 0) + 1); const h = (0x20 + n).toString(16).toUpperCase(); nB.address = 'BB:BB:BB:BB:' + h + ':02'; nB.initAddress = 'BB:BB:BB:BB:' + h + ':82'; radio.unblock(nA, nB); };
  await giro();
  const nP = logs.length, t0 = Date.now(); r.P1_pasos_s = [];
  A.win.bleInterface.togglePanel();
  let vistos = nP;
  while (Date.now() - t0 < 60000) {
    for (let k = 0; k < 30; k++) { await sleep(200); if (!A.win.bleInterface.isScanning && k % 10 === 0) click(A.win, A.win.document.getElementById('ble-scan-btn')); for (; vistos < logs.length; vistos++) if (/\[A\]/.test(logs[vistos]) && /conectando para saber quién es/.test(logs[vistos])) r.P1_pasos_s.push(Math.round((Date.now() - t0) / 1000)); }
    await giro();
  }
  r.P1_direcciones = giro.n - 1; r.P1_pasos = r.P1_pasos_s.length;
  r.P1_ve_fila = found(A);
  // creciente: en la segunda mitad (≥ 30 s), como mucho dos. Y lo pendiente del borrado sigue sin intentarse (ni «Reenviando»)
  r.P1_ok = r.P1_pasos >= 1 && r.P1_pasos <= 5 && r.P1_pasos_s.filter((s) => s >= 30).length <= 2;
  r.Q1_sin_intentos = logs.slice(nQ).filter((l) => /\[A\]/.test(l) && /Reenviando \d+ pending/.test(l)).length;
  // P2: vuelve a contestar; se toca «+» en su fila «identificando…»: al momento
  bb._sendKx = kx0;
  await wait(() => !A.win.bleInterface.isScanning, 40); // que la búsqueda de antes acabe: a veces acababa justo aquí y nadie volvía a buscar
  await wait(() => found(A).length > 0, 30); await sleep(4000);
  r.P2_filas = found(A);
  const t2 = Date.now(); click(A.win, A.win.document.querySelector('#ble-new-device > div button'));
  r.P2_agregado = await wait(() => has(A, idB), 20); r.P2_ms = Date.now() - t2;
  close(A);
  click(A.win, Array.from(A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row'))[0]); await sleep(600);
  i.value = 'nuevo-f90'; i.dispatchEvent(new A.win.Event('input', { bubbles: true })); click(A.win, A.win.document.getElementById('send-btn'));
  const nuevo = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => m.content === 'nuevo-f90').length;
  r.Q2_llega = await wait(async () => (await nuevo()) > 0, 60); await sleep(3000); r.Q2_veces = await nuevo(); r.Q2_viejo = await enB();
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.B_tiene_a_A && !!r.pendiente && r.Q1_no_sale && r.Q1_sin_intentos === 0 && r.Q1_borrado && r.P1_ok && r.P2_agregado && r.P2_ms <= 10000 && r.Q2_llega && r.Q2_veces === 1 && r.Q2_viejo === 0 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BORRADOCERCA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_borradocerca.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_borradocerca.txt'), logs.join('\n')); process.exit(1); });
