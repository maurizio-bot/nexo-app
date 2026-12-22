// F-20 (22-12): con internet PRESTADO por el puente de B, el aviso de presencia de A (kind 30078) no sube: el puente solo deja subir
// mensajes cifrados (1059) y trozos de archivo (protección del dueño del puente, gwAllowUp) y lo descartaba SIN contestar. A esperaba
// 12 s un OK que no llega, daba la sesión del puente por muerta («no contesta: sin respuesta a un envío») y la reabría; cada reintento
// del aviso (15→30→60 s), otra vez.
// Escenario: A sin red toma el puente de B; C es contacto de A y está solo por internet (lejos). Ventana de VENTANA_S de reloj desde
// que A tiene el puente; a media ventana un texto A→C y otro C→A. Se mide por hechos:
//   P2: nº de veces que A da por muerta la sesión del puente por un envío sin respuesta, y nº de reaperturas de la sesión → 0.
//   P3: los dos textos cruzan el puente y quedan ✓✓ dentro de la ventana.
//   P1 (PENDIENTE DE DECISIÓN DEL DUEÑO, NO cuenta para `resultado`): ¿C oye algún aviso de presencia de A y lo sigue viendo «en línea»
//       (net.peers.get(A).up, lo que pinta la UI) al final de la ventana? Medido 22-12: C NO oye ningún aviso de A (0: no cruzan el
//       puente), pero en este escenario lo sigue viendo en línea (93 % de la ventana, también al final) por otra señal que sí cruza
//       (sobres 1059; p1_c_oyo_a_hace_s dice hace cuánto). Que el aviso cruce exige ENSANCHAR lo que un prestado puede subir por el
//       internet del dueño del puente (admitir el kind 30078 con tope): es decisión del dueño. Se informa en p1_*; no se da por verde.
// Uso: node puentepresencia.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
// Sin antena: ningún relé contesta (como un teléfono sin datos ni Wi-Fi con salida)
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({}); }, 30); } send() { throw new Error('sin red'); } close() {} }
async function boot(name, native, noNet) {
  native.listeners = new Map();
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      if (noNet) win.WebSocket = NoNetWS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2500);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }

(async () => {
  const r = { prueba: 'puentepresencia', build: path.basename(buildDir) };
  const VENTANA_S = Number(process.env.PUENTEPRES_VENTANA_S) || 230;
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', base);
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA, true), B = await boot('B', nB), C = await boot('C', nC);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const idA = id(A), idB = id(B), idC = id(C);
  A.win.bleInterface.togglePanel();
  const paired = (await addFound(A, 'B')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  if (!paired) { console.log('PUENTEPRESENCIA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  for (const n of ['B', 'C']) { await openChatWith(A, n); sendText(A, 'hola ' + n); await sleep(1500); }
  radio.block(nA, nC); radio.block(nB, nC); // C queda lejos: solo internet
  [B, C].forEach((p) => p.win.bleInterface.net.tick());
  r.b_c_en_linea_s = await waitFor(() => C.win.bleInterface.net.online() && B.win.bleInterface.net.online(), 30000);
  const netA = A.win.bleInterface.net, netC = C.win.bleInterface.net;
  // el puente de B se lee FRESCO cada vez (por su nx): al reabrir, el objeto y su sesión cambian
  const brB = () => (netA.gw && netA.gw.bridges.get(idB)) || null;
  const abierto = () => { const b = brB(); return !!(b && b.sock && b.sock._opened && !b.sock._closed); };
  nA.emit('onNetChange', { type: 'none', prev: 'wifi' });
  r.puente_listo_s = await waitFor(abierto, 90000);
  if (r.puente_listo_s === null) { console.log('PUENTEPRESENCIA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'A no toma el puente' }))); fs.writeFileSync(path.join(__dirname, 'last_logs_puentepresencia.txt'), logs.join('\n')); process.exit(1); }
  // ── Ventana ──
  const t0 = Date.now(), mark = logs.length, fin = t0 + VENTANA_S * 1000;
  const status = async (P, other, t) => { const m = (await P.win.vaultLoadMessages(other)).find((x) => x._own && String(x.content).trim() === t); return m ? m.status : null; };
  const vv = async (P, other, t) => { const s = await status(P, other, t); return s === 'delivered' || s === 'read'; };
  const upA = () => { const p = netC.peers.get(idA); return !!(p && p.up); };
  let sinPuenteMs = 0, cVeA = 0, muestras = 0, ultimoVisto = null; const presT = new Set();
  const samp = setInterval(() => {
    muestras++; if (!abierto()) sinPuenteMs += 500;
    if (upA()) { cVeA++; ultimoVisto = Math.round((Date.now() - t0) / 1000); }
    const p = netC.peers.get(idA); if (p && p.presT >= t0) presT.add(p.presT);
  }, 500);
  await sleep(30000);
  // P3: a media ventana, un texto en cada sentido
  await openChatWith(A, 'C'); sendText(A, 'ida por el puente');
  r.p3_ida_llega_s = await waitFor(async () => (await C.win.vaultLoadMessages(idA)).some((m) => !m._own && String(m.content).trim() === 'ida por el puente'), 45000);
  r.p3_ida_vv_s = await waitFor(() => vv(A, idC, 'ida por el puente'), 20000);
  await openChatWith(C, 'A'); sendText(C, 'vuelta por el puente');
  r.p3_vuelta_llega_s = await waitFor(async () => (await A.win.vaultLoadMessages(idC)).some((m) => !m._own && String(m.content).trim() === 'vuelta por el puente'), 45000);
  r.p3_vuelta_vv_s = await waitFor(() => vv(C, idA, 'vuelta por el puente'), 20000);
  r.textos_fin_s = Math.round((Date.now() - t0) / 1000);
  while (Date.now() < fin) await sleep(1000);
  clearInterval(samp);
  const w = logs.slice(mark).filter((l) => /\[A\] /.test(l));
  // P2
  r.p2_puente_dado_por_muerto = w.filter((l) => /\[NET\] Relé .* no contesta \(sin respuesta a un envío/.test(l)).length;
  r.p2_reaperturas = w.filter((l) => /\[GW\] Conectado a internet por el puente/.test(l)).length;
  r.p2_cambia_de_rele = w.filter((l) => /\[GW\] El relé .* se cae enseguida/.test(l)).length;
  r.p2_s_sin_puente = Math.round(sinPuenteMs / 1000);
  r.avisos_intentados = w.filter((l) => /\[NET\] Aviso de presencia \(/.test(l)).length;
  r.avisos_no_salieron = w.filter((l) => /\[NET\] Aviso de presencia no salió/.test(l)).length;
  r.puente_rechazados = B.win.bleInterface.net.gw.stats.rejected;
  // P1 (pendiente de decisión del dueño: se informa, NO cuenta para ok)
  r.p1_c_ve_a_al_final = upA();
  r.p1_c_vio_a_hasta_s = ultimoVisto;
  r.p1_pct_ventana_en_linea = muestras ? Math.round(100 * cVeA / muestras) : 0;
  r.p1_avisos_de_a_oidos_por_c = presT.size;
  try { const pc = netC.peers.get(idA); r.p1_c_oyo_a_hace_s = pc && pc.lastRx ? Math.round((Date.now() - pc.lastRx) / 1000) : null; r.p1_a_trata_a_c_con_presencia = !!netA._isPv(idC); } catch (e) {}
  r.p1_estado = r.p1_c_ve_a_al_final && r.p1_avisos_de_a_oidos_por_c > 0 ? 'OK' : 'PENDIENTE_DECISION_DUENO';
  r.ventana_s = VENTANA_S;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const p2 = r.p2_puente_dado_por_muerto === 0 && r.p2_reaperturas === 0;
  const p3 = r.p3_ida_llega_s !== null && r.p3_ida_vv_s !== null && r.p3_vuelta_llega_s !== null && r.p3_vuelta_vv_s !== null;
  r.p2 = p2 ? 'OK' : 'FALLO'; r.p3 = p3 ? 'OK' : 'FALLO';
  const ok = p2 && p3 && !r.errores.length; // P1 no cuenta (ver cabecera)
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PUENTEPRESENCIA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_puentepresencia.txt'), logs.join('\n'));
  [A, B, C].forEach(shutdown); await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PUENTEPRESENCIA ' + JSON.stringify({ prueba: 'puentepresencia', resultado: 'FALLO', error: String(e && e.message) })); fs.writeFileSync(path.join(__dirname, 'last_logs_puentepresencia.txt'), logs.join('\n')); process.exit(1); });
