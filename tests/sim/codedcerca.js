// F-17 S4 (diagnóstico real del dueño, build 3592): conexiones de LARGO ALCANCE (LE Coded) que fallan con status=147 hacia teléfonos
// sin identificar que estaban PEGADOS (rssi −41), y la fila se quedaba «identificando…» 67 s. Causa: la copia de largo alcance de un
// teléfono cuya dirección normal aún no se había visto solo esperaba 3 s (3012) — con CUALQUIER señal. Con señal fuerte el teléfono está
// al lado: su dirección normal va a llegar; conectarse por largo alcance falla tras segundos y ocupa la cola de conexiones de Android.
// A = contacto de todos (solo para que todos anuncien código rotativo); B = quien abre «Agregar»; C = pegado a B (−41), su dirección
// normal tarda 6 s en verse; D = lejos de verdad (−92), solo llega por largo alcance; E = señal fuerte (−45) pero su normal no llega nunca.
//  cerca    C: B NO llama a su copia de largo alcance y C sale con su nombre en cuanto se ve su dirección normal (≤ 10 s; antes ~16 s o más)
//  lejos    D (señal débil, solo largo alcance): B lo llama por largo alcance como siempre (~3 s): el camino sigue existiendo
//  sin1M    E (señal fuerte, la normal no aparece): B termina llamándolo por largo alcance (no se cierra el camino; solo espera más)
// Todo se mide por HECHOS (llamadas del nativo a cada dirección, fila con nombre), no por pausas fijas.
// Uso: node codedcerca.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto, codedAddr, norm } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const found = (p) => Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).map((d) => (d.querySelector('span') || d).textContent.replace('+', '').trim());
const panelOpen = (p) => p.win.document.getElementById('ble-panel').classList.contains('active');
const openPanel = (p) => { if (!panelOpen(p)) p.win.bleInterface.togglePanel(); };
const closePanel = (p) => { if (panelOpen(p)) p.win.bleInterface.togglePanel(); };
const wait = async (c, s) => { const t0 = Date.now(); while (Date.now() - t0 < s * 1000) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(100); } return null; };
const scanOn = (p) => { if (!p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); };
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }

(async () => {
  const r = { prueba: 'codedcerca', build: path.basename(buildDir) };
  const radio = new Radio();
  const names = ['A', 'B', 'C', 'D', 'E'];
  const hx = { A: 'AA', B: 'BB', C: 'CC', D: 'DD', E: 'EE' };
  const nat = {}; names.forEach((n, i) => { const h = hx[n]; nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), Object.assign({}, opts)); });
  const P = {};
  // Preparación (sin copias de largo alcance): A agrega a cada uno, de uno en uno → B…E tienen un contacto (anuncian código rotativo)
  // y no se conocen entre sí
  radio.add(nat.A); nat.A.load(); P.A = await boot('A', nat.A);
  for (const n of names.slice(1)) {
    radio.add(nat[n]); nat[n].load();
    names.slice(1).forEach((o) => { if (o !== n && radio.phones.indexOf(nat[o]) >= 0) radio.block(nat[n], nat[o]); });
    P[n] = await boot(n, nat[n]);
    openPanel(P.A);
    const s = await wait(() => { scanOn(P.A); return P.A.win.document.querySelectorAll('#ble-new-device > div button').length > 0; }, 40);
    if (s === null) throw new Error('A no ve a ' + n);
    click(P.A.win, P.A.win.document.querySelector('#ble-new-device > div button')); await sleep(1500); closePanel(P.A);
    const named = await wait(() => Array.from(P.A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).some((e) => e.textContent === n), 30);
    if (named === null) throw new Error('A no supo el nombre de ' + n);
    await openChatWith(P.A, n); sendText(P.A, 'hola ' + n); await sleep(1500); await closeChat(P.A);
    const ok = await wait(() => P[n].win.bleInterface.getContacts().length > 0, 30); if (ok === null) throw new Error(n + ' no tiene a A');
    radio.block(nat.A, nat[n]); // A ya hizo su papel: fuera del alcance de todos
  }
  r.rotativos = await wait(() => ['B', 'C', 'D', 'E'].every((n) => !nat[n].advertisedVisible()), 30) !== null;
  // Llamadas de B (lo que haría Android con connectGatt), por dirección
  const dials = []; const d0 = nat.B._dial.bind(nat.B);
  nat.B._dial = (mac, call, raw) => { dials.push({ mac: norm(mac), t: Date.now() }); return d0(mac, call, raw); };
  const aLargo = (n, desde) => dials.filter((d) => d.mac === norm(codedAddr(nat[n].address)) && d.t >= desde).length;
  const aNormal = (n, desde) => dials.filter((d) => d.mac === norm(nat[n].address) && d.t >= desde).length;
  nat.B.opts.codedFailMs = 10000; nat.B.opts.codedFailStatus = 147; // diagnóstico real: la conexión de largo alcance falla (147) tras segundos
  const fallos147 = []; { const em = nat.B.emit.bind(nat.B); nat.B.emit = (n, d) => { if (n === 'onDeviceDisconnected' && d && d.status === 147) fallos147.push(String(d.deviceId)); return em(n, d); }; }

  // ---- cerca: C pegado a B (−41); su copia de largo alcance se ve ya, su dirección normal 6 s después ----
  Object.assign(nat.C.opts, { codedCopy: true, codedLeadMs: 6000, rssi: -41 });
  openPanel(P.B); scanOn(P.B);
  let t = Date.now(); radio.unblock(nat.B, nat.C);
  r.cerca_C_sale_s = await wait(() => { scanOn(P.B); return found(P.B).some((n) => n === 'C'); }, 90);
  r.cerca_llamadas_largo = aLargo('C', t);
  r.cerca_llamadas_normal = aNormal('C', t);
  r.cerca_fallos_147 = fallos147.length;
  // (C se queda al alcance: cortar el aire con su enlace de paso aún abierto deja un enlace colgado ~12 s que retrasa la siguiente llamada)
  await wait(() => nat.B.clients.size === 0, 20);

  // ---- lejos: D con señal débil (−92) y solo por largo alcance: se le llama por ahí, como siempre ----
  await wait(() => Date.now() >= (nat.B._connBlockedUntil || 0), 30); // (que la cola de B no arrastre un fallo del caso anterior)
  Object.assign(nat.D.opts, { codedCopy: true, codedOnly: true, rssi: -92 });
  openPanel(P.B); scanOn(P.B);
  t = Date.now(); radio.unblock(nat.B, nat.D);
  r.lejos_D_llamada_largo_s = await wait(() => { scanOn(P.B); return aLargo('D', t) > 0; }, 30);
  radio.block(nat.B, nat.D);

  // ---- sin1M: E con señal fuerte (−45) cuya dirección normal no aparece nunca: al final se le llama por largo alcance ----
  await wait(() => Date.now() >= (nat.B._connBlockedUntil || 0), 30);
  Object.assign(nat.E.opts, { codedCopy: true, codedOnly: true, rssi: -45 });
  openPanel(P.B); scanOn(P.B);
  t = Date.now(); radio.unblock(nat.B, nat.E);
  r.sin1M_E_llamada_largo_s = await wait(() => { scanOn(P.B); return aLargo('E', t) > 0; }, 60);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const fallos = [];
  if (!r.rotativos) fallos.push('rotativos');
  if (r.cerca_llamadas_largo !== 0) fallos.push('cerca: B llamó ' + r.cerca_llamadas_largo + ' vez/veces a la copia de largo alcance de un teléfono pegado (−41)');
  if (r.cerca_fallos_147 !== 0) fallos.push('cerca: ' + r.cerca_fallos_147 + ' conexión(es) fallida(s) con 147');
  if (r.cerca_C_sale_s === null || r.cerca_C_sale_s > 10) fallos.push('cerca: C tardó ' + r.cerca_C_sale_s + ' s en salir con su nombre (tope 10 s; su dirección normal se ve a los 6 s)');
  if (r.lejos_D_llamada_largo_s === null || r.lejos_D_llamada_largo_s > 8) fallos.push('lejos: D (solo largo alcance, −92) sin llamada por largo alcance en 8 s (' + r.lejos_D_llamada_largo_s + ')');
  if (r.sin1M_E_llamada_largo_s === null) fallos.push('sin1M: E (señal fuerte, sin dirección normal) nunca se llamó por largo alcance: camino cerrado');
  if (r.errores.length) fallos.push('errores');
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('CODEDCERCA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_codedcerca.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('CODEDCERCA ' + JSON.stringify({ prueba: 'codedcerca', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_codedcerca.txt'), logs.join('\n')); process.exit(1); });
