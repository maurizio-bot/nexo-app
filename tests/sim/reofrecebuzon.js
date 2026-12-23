// F-21, lectura en frío del 22-12 (dos huecos del reofrecimiento por ✓✓, mismo arnés que reofrece.js). Por HECHOS:
//  B1  el ✓✓ del nuevo le llega a A cuando B YA NO está (se quedó guardado en un relé): los viejos en ✓ salen al BUZÓN de internet, no a
//      la dirección Bluetooth guardada de B (que no contesta). Se comprueba con A apagado: B vuelve y los recibe de los relés;
//  B2  una sola vez cada uno, y antes que el nuevo por su hora;
//  B3  la tanda sale de uno en uno: si los relés empiezan a rechazar a A por límite, solo se ha soltado el primero; los demás conservan
//      su registro del calendario (la red de seguridad) y no gastan su espera;
//  B4  y con el ✓✓ siguiente, ya sin límite, llegan todos los demás, una sola vez.
// Contraprueba (sin el arreglo): B1, B2 y B3 fallan. Uso: node reofrecebuzon.js <dir_build>
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      // Cada conexión a un relé lleva la etiqueta del teléfono (el relé de prueba corta, calla o rechaza las de uno solo);
      // sin internet (p.noNet) ninguna conexión nueva abre
      const Real = win.WebSocket;
      const tagged = (u) => { try { const x = new URL(String(u)); if (x.hostname === '127.0.0.1') { x.searchParams.set('p', p.name + '_'); return x.toString(); } } catch (e) {} return u; };
      const WS = function (u, pr) { if (p.noNet) return new NoNetWS(u); return pr ? new Real(tagged(u), pr) : new Real(tagged(u)); };
      WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype;
      win.WebSocket = WS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  p.win = win;
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => [].concat(name).indexOf((r.querySelector('.ble-contact-name') || {}).textContent) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
const TAG = 'REOFRECEBUZON';
const LOGF = path.join(__dirname, 'last_logs_reofrecebuzon.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
// escribe con el reloj atrasado SOLO mientras se escribe y guarda (la hora del msgId): como uno escrito hace rato (llegatarde.js)
function sendViejo(p, t, haceMs) { const real = p.win.Date.now; p.win.Date.now = function () { return real.call(p.win.Date) - haceMs; }; try { sendText(p, t); } finally { p.win.Date.now = real; } }
function adelanta(p, ms) { if (!p.realNow) { const D = p.win.Date, f = D.now; p.realNow = () => f.call(D); } p.skew = (p.skew || 0) + ms; p.win.Date.now = () => p.realNow() + p.skew; }
const MIN = 60000;

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'reofrecebuzon', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(LOGF, logs.join('\n')); return Promise.all(relays.map((x) => x.stop().catch(() => {}))).then(() => process.exit(ok ? 0 : 1)); };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  const enLinea = () => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet';
  r.en_linea_por_internet_s = await waitFor(enLinea, 60000);
  await sleep(500);

  const mio = async (t) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === t) || null;
  const estado = async (t) => { const m = await mio(t); return m ? m.status : null; };
  const ok2 = (s) => s === 'delivered' || s === 'read';
  const enB = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && m.content === t);
  const bubbles = () => Array.from(B.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const idxB = (t) => bubbles().findIndex((m) => m.textContent.indexOf(t) >= 0);
  const nBurb = (t) => bubbles().filter((m) => m.textContent.indexOf(t) >= 0).length;
  const causas = () => { const s = A.win.bleInterface.net._calStats; return Object.assign({}, (s && s.causas) || {}); };
  // EVENT distintos que A publicó (por la etiqueta de su conexión) desde `t`
  const evDeA = (t) => { const ids = new Set(); relays.forEach((x) => (x.origen || new Map()).forEach((o, id) => { if (o.at >= t && o.tag.indexOf(PTAG(A)) >= 0) ids.add(id); })); return ids.size; };
  const todos = async (l, f) => { for (const t of l) if (!(await f(t))) return false; return true; };

  // CASO 1: el ✓✓ llega con B ya ausente
  const V = ['V1 lo escribi cuando no tenias conexion', 'V2 y este tambien'], N1 = 'N1 nuevo que si llego';
  const c1 = r.caso1 = {};
  offline(B); await sleep(3000);
  relays.forEach((x) => x.tragaTag(PTAG(A)));
  for (let i = 0; i < V.length; i++) { sendViejo(A, V[i], (30 - i) * MIN); await sleep(1200); }
  c1.viejos_una_palomita_s = await waitFor(() => todos(V, async (t) => (await estado(t)) === 'sent'), 30000);
  await sleep(2500);
  relays.forEach((x) => x.noTragaTag(PTAG(A)));
  sendText(A, N1);
  c1.nuevo_una_palomita_s = await waitFor(async () => (await estado(N1)) === 'sent', 30000);
  await sleep(1500);
  offline(A); await sleep(1000);
  online(B);
  c1.nuevo_llega_a_B_s = await waitFor(async () => (await enB(N1)).length >= 1, 60000);
  await sleep(4000); // su ✓✓ queda guardado en los relés
  c1.pre_B_no_tiene_los_viejos = await todos(V, async (t) => (await enB(t)).length === 0);
  offline(B); await sleep(1000);
  adelanta(A, 5 * MIN); adelanta(B, 5 * MIN); // para A, B lleva más de 150 s sin dar señal: ya no está en línea
  const acu1 = causas().ACUSE || 0;
  online(A);
  c1.nuevo_doble_palomita_s = await waitFor(async () => ok2(await estado(N1)), 60000);
  c1.pre_A_no_ve_a_B = !A.win.bleInterface.net.canReach(idB);
  c1.salen_por_acuse_s = await waitFor(() => (causas().ACUSE || 0) - acu1 >= V.length, 30000);
  await sleep(3000);
  offline(A); await sleep(1000); // A apagado: lo que B reciba ahora estaba en los relés
  online(B);
  c1.viejos_llegan_del_buzon_s = await waitFor(() => todos(V, async (t) => (await enB(t)).length >= 1), 45000);
  await sleep(2500);
  const l1 = (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own), h1 = V.concat([N1]).map((t) => { const m = l1.find((x) => x.content === t); return m ? Number(m.timestamp) : null; });
  c1.copias = V.map((t) => l1.filter((m) => m.content === t).length);
  c1.en_orden = h1.every((x, i) => x !== null && (i === 0 || h1[i - 1] < x));
  c1.pre = c1.viejos_una_palomita_s !== null && c1.nuevo_una_palomita_s !== null && c1.nuevo_llega_a_B_s !== null && c1.pre_B_no_tiene_los_viejos && c1.nuevo_doble_palomita_s !== null && c1.pre_A_no_ve_a_B;
  r.B1_ausente_sale_al_buzon = c1.pre && c1.viejos_llegan_del_buzon_s !== null;
  r.B2_una_vez_y_en_orden = c1.pre && c1.en_orden && c1.copias.every((n) => n === 1);

  // CASO 2: límite de los relés a mitad de la tanda
  const W = ['W1 primero', 'W2 segundo', 'W3 tercero'], N2 = 'N2 nuevo tras los tres', N3 = 'N3 otro nuevo';
  const c2 = r.caso2 = {};
  online(A);
  c2.en_linea_s = await waitFor(enLinea, 90000);
  offline(B); await sleep(3000);
  relays.forEach((x) => x.tragaTag(PTAG(A)));
  const app0 = causas().APP || 0;
  for (let i = 0; i < W.length; i++) { sendViejo(A, W[i], (20 - i) * MIN); await sleep(1200); }
  c2.viejos_una_palomita_s = await waitFor(() => todos(W, async (t) => (await estado(t)) === 'sent'), 30000);
  await sleep(9000);
  adelanta(A, 3 * MIN); adelanta(B, 3 * MIN); // A deja de ver a B en línea: al volver, su saludo gasta el envío «APP»
  c2.A_lo_ve_ausente_s = await waitFor(() => !enLinea(), 30000);
  online(B);
  // Que B vuelve lo tiene que ver A (es quien reenvía). Lo contrario no se puede pedir aquí: los relés se están tragando TODO lo de A, así que B no lo
  // oye hasta el noTragaTag de abajo (F-80b: ya no hay una comparación cada 15 s que lo mantuviera «en línea» por inercia)
  c2.B_vuelve_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet', 90000);
  c2.envio_APP_gastado_s = await waitFor(() => (causas().APP || 0) - app0 >= W.length, 90000);
  await sleep(2500);
  relays.forEach((x) => x.noTragaTag(PTAG(A)));
  c2.pre_B_no_los_tiene = await todos(W, async (t) => (await enB(t)).length === 0);
  const acu2 = causas().ACUSE || 0;
  sendText(A, N2);
  c2.nuevo_doble_palomita_s = await waitFor(async () => ok2(await estado(N2)), 30000);
  relays.forEach((x) => x.rejectTag(PTAG(A), 'rate-limited: slow down'));
  c2.primero_sale_s = await waitFor(() => (causas().ACUSE || 0) - acu2 >= 1, 15000);
  await sleep(2000);
  c2.soltados_con_limite = (causas().ACUSE || 0) - acu2;
  relays.forEach((x) => x.acceptTag(PTAG(A)));
  c2.pre = c2.en_linea_s !== null && c2.viejos_una_palomita_s !== null && c2.B_vuelve_s !== null && c2.envio_APP_gastado_s !== null && c2.pre_B_no_los_tiene && c2.nuevo_doble_palomita_s !== null && c2.primero_sale_s !== null;
  r.B3_de_uno_en_uno_con_limite = c2.pre && c2.soltados_con_limite === 1;
  // el límite pasó: con el ✓✓ de otro nuevo llegan los que quedaban
  adelanta(A, 2 * MIN); adelanta(B, 2 * MIN); // la espera propia del que sí se intentó (1 min)
  sendText(A, N3);
  c2.N3_doble_palomita_s = await waitFor(async () => ok2(await estado(N3)), 120000);
  c2.viejos_llegan_s = await waitFor(() => todos(W, async (t) => (await enB(t)).length >= 1), 90000);
  await sleep(2500);
  c2.copias = []; for (const t of W) c2.copias.push((await enB(t)).length);
  r.B4_luego_llegan_todos = c2.pre && c2.N3_doble_palomita_s !== null && c2.viejos_llegan_s !== null && c2.copias.every((n) => n === 1);

  const conds = ['B1_ausente_sale_al_buzon', 'B2_una_vez_y_en_orden', 'B3_de_uno_en_uno_con_limite', 'B4_luego_llegan_todos'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  return fin(r.en_linea_por_internet_s !== null && conds.every((k) => r[k] === true));
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
