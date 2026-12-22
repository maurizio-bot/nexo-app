// F-21 (dueño 22-12, PRIORIDAD): «cuando un mensaje nuevo llega (✓✓), los anteriores que no llegaron se mandan solos y entran en su
// posición correcta por hora, no al final». HECHO (prueba real): A mandó un texto a las 22:30 con B sin ninguna conexión (quedó con una
// ✓); más de una hora después B volvió por internet, A mandó tres nuevos (✓✓) y el viejo siguió en ✓ sin llegar nunca.
// Dato del diagnóstico de A (22-12): el viejo salió «sin camino» (sin enlace vivo con B: va al buzón de internet, ble_send.js) y con
// el OK de un relé quedó en ✓ ('sent'): ya no es «pendiente», la vuelta de pendientes no lo recoge y el calendario no lo vuelve a subir.
// Camino real: A y B se conocen en persona, se corta el Bluetooth y hablan SOLO por internet (relés Nostr locales). B se queda sin
// ninguna conexión; A escribe V1 (su hora de escritura, la del msgId, es de hace 30 min) y un relé le contesta OK (✓) pero NO lo guarda
// (nostr_relay.tragaTag: el «✓ que miente» de un relé que acepta y tira). B vuelve con la app abierta; el único envío automático que
// existía (calendario, causa APP: una vez por mensaje al ver su saludo) también se pierde igual. El relé vuelve a portarse bien; A
// escribe N1 y queda ✓✓. A partir de ese ✓✓, por HECHOS:
//  R1  en ≤ 10 s el viejo llega a B;
//  R2  y queda ✓✓ en A;
//  R3  en B va ANTES que N1 (almacén por hora y burbujas del chat abierto);
//  R4  una sola vez en B (almacén y burbujas);
//  R5  sin ráfaga: los EVENT que A publica en esos 10 s están acotados, y con otro ✓✓ nuevo (N2) lo ya reofrecido NO sale otra vez;
//  R6  tres viejos W1–W3: llegan los tres, en el orden en que se escribieron y antes que el nuevo;
//  R7  «acuse perdido»: B SÍ recibió D1 pero su acuse se perdió (A lo tiene en ✓): al ✓✓ de uno nuevo, D1 queda ✓✓ y B no lo duplica.
// Contraprueba (sin el arreglo): R1, R2, R3 y R6 fallan (el viejo se queda en ✓ para siempre). Uso: node reofrece.js <dir_build>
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
const TAG = 'REOFRECE';
const LOGF = path.join(__dirname, 'last_logs_reofrece.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
// escribe con el reloj atrasado SOLO mientras se escribe y guarda (la hora del msgId): como uno escrito hace rato (llegatarde.js)
function sendViejo(p, t, haceMs) { const real = p.win.Date.now; p.win.Date.now = function () { return real.call(p.win.Date) - haceMs; }; try { sendText(p, t); } finally { p.win.Date.now = real; } }
function adelanta(p, ms) { if (!p.realNow) { const D = p.win.Date, f = D.now; p.realNow = () => f.call(D); } p.skew = (p.skew || 0) + ms; p.win.Date.now = () => p.realNow() + p.skew; }
const MIN = 60000, PLAZO_MS = 10000;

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
  const r = { prueba: 'reofrece', build: path.basename(buildDir) };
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

  // Un caso: B sin conexión, A escribe los viejos (✓ de un relé que no los guarda), B vuelve, se gasta el envío «APP», A escribe el nuevo
  async function caso(nom, viejos, nuevo, hace0) {
    const c = {};
    offline(B); await sleep(3000);
    // A ya no tiene enlace vivo con B (como en el diagnóstico real: «sin camino»): lo que escriba va al buzón de internet (se comprueba)
    const buz0 = logs.filter((l) => l.indexOf('[A]') >= 0 && l.indexOf('al buzón de internet') >= 0).length;
    relays.forEach((x) => x.tragaTag(PTAG(A)));
    const app0 = causas().APP || 0, acu0 = causas().ACUSE || 0;
    for (let i = 0; i < viejos.length; i++) { sendViejo(A, viejos[i], (hace0 - i) * MIN); await sleep(1200); }
    c.viejos_con_una_palomita_s = await waitFor(() => todos(viejos, async (t) => (await estado(t)) === 'sent'), 30000);
    c.salieron_al_buzon = logs.filter((l) => l.indexOf('[A]') >= 0 && l.indexOf('al buzón de internet') >= 0).length - buz0;
    await sleep(9000); // más que los 8 s del envío «APP» del calendario
    // A deja de ver a B en línea (> 150 s): si no, su vuelta no siempre trae saludo y el envío «APP» no llega a gastarse (inestable 22-12)
    adelanta(A, 3 * MIN); adelanta(B, 3 * MIN);
    await waitFor(() => !enLinea(), 30000);
    online(B);
    c.B_vuelve_s = await waitFor(enLinea, 60000);
    // el único reenvío automático de hoy (una vez por mensaje, al ver a B con la app abierta) sale… y el relé también se lo traga
    c.envio_APP_gastado_s = await waitFor(() => (causas().APP || 0) - app0 >= viejos.length, 90000);
    await sleep(2500);
    relays.forEach((x) => x.noTragaTag(PTAG(A)));
    c.pre_sigue_en_una_palomita = await todos(viejos, async (t) => (await estado(t)) === 'sent');
    c.pre_B_no_los_tiene = await todos(viejos, async (t) => (await enB(t)).length === 0);
    sendText(A, nuevo);
    c.nuevo_doble_palomita_s = await waitFor(async () => ok2(await estado(nuevo)), 30000);
    const t0 = Date.now();
    c.viejos_llegan_s = await waitFor(() => todos(viejos, async (t) => (await enB(t)).length >= 1), PLAZO_MS);
    c.viejos_doble_palomita_s = await waitFor(() => todos(viejos, async (t) => ok2(await estado(t))), Math.max(500, PLAZO_MS - (Date.now() - t0)));
    await sleep(Math.max(0, PLAZO_MS - (Date.now() - t0)));
    c.eventos_de_A_en_10s = evDeA(t0);
    const lB = await B.win.vaultLoadMessages(idA);
    const tsB = (t) => { const m = lB.find((x) => !x._own && x.content === t); return m ? Number(m.timestamp) : null; };
    const serie = viejos.concat([nuevo]);
    c.horas_en_B_en_orden = serie.every((t) => tsB(t) !== null) && serie.every((t, i) => i === 0 || tsB(serie[i - 1]) < tsB(t));
    c.posicion_burbujas = serie.map(idxB);
    c.burbujas_en_orden = c.posicion_burbujas.every((x, i, a) => x >= 0 && (i === 0 || a[i - 1] < x));
    c.copias_en_B = viejos.map((t) => lB.filter((x) => !x._own && x.content === t).length);
    c.copias_burbuja = viejos.map(nBurb);
    c.causas = causas();
    c.reofrecidos_por_acuse = (c.causas.ACUSE || 0) - acu0; // sobres que la compuerta dejó salir por el ✓✓ del nuevo: uno por viejo
    c.pre = c.salieron_al_buzon === viejos.length && c.viejos_con_una_palomita_s !== null && c.B_vuelve_s !== null && c.envio_APP_gastado_s !== null && c.pre_sigue_en_una_palomita && c.pre_B_no_los_tiene && c.nuevo_doble_palomita_s !== null;
    r[nom] = c;
    return c;
  }

  // CASO 1: un viejo
  const V1 = 'V1 lo escribi cuando no tenias conexion', N1 = 'N1 nuevo ya con internet', N2 = 'N2 otro nuevo';
  const c1 = await caso('caso1', [V1], N1, 30);
  r.R1_viejo_llega_en_10s = c1.pre && c1.viejos_llegan_s !== null;
  r.R2_viejo_doble_palomita_en_A = c1.pre && c1.viejos_doble_palomita_s !== null;
  r.R3_viejo_antes_que_el_nuevo = c1.pre && c1.horas_en_B_en_orden && c1.burbujas_en_orden;
  r.R4_una_sola_vez = c1.pre && c1.copias_en_B[0] === 1 && c1.copias_burbuja[0] === 1;
  // otro ✓✓ nuevo: lo ya reofrecido no sale otra vez
  const tN2 = Date.now(), acuN2 = causas().ACUSE || 0;
  sendText(A, N2);
  r.N2_doble_palomita_s = await waitFor(async () => ok2(await estado(N2)), 30000);
  await sleep(6000);
  r.eventos_de_A_tras_N2 = evDeA(tN2);
  r.copias_V1_tras_N2 = (await enB(V1)).length;
  r.reofrecidos_tras_N2 = (causas().ACUSE || 0) - acuN2;
  // HECHOS: un sobre por viejo (ni más ni menos) y ninguno más con el ✓✓ siguiente; los EVENT de A (con saludos, acuses y sincronía) acotados
  r.R5_sin_rafaga = c1.pre && r.N2_doble_palomita_s !== null && c1.reofrecidos_por_acuse === 1 && r.reofrecidos_tras_N2 === 0 && c1.eventos_de_A_en_10s <= 1 + 10 && r.eventos_de_A_tras_N2 <= 1 + 10 && r.copias_V1_tras_N2 === 1;

  // CASO 2: tres viejos, en orden de escritura
  const W = ['W1 primero de tres', 'W2 segundo de tres', 'W3 tercero de tres'], N3 = 'N3 nuevo tras los tres';
  const c2 = await caso('caso2', W, N3, 20);
  r.R6_tres_viejos_en_orden = c2.pre && c2.viejos_llegan_s !== null && c2.viejos_doble_palomita_s !== null && c2.horas_en_B_en_orden && c2.burbujas_en_orden &&
    c2.copias_en_B.every((n) => n === 1) && c2.copias_burbuja.every((n) => n === 1) && c2.reofrecidos_por_acuse === 3 && c2.eventos_de_A_en_10s <= 3 + 10;

  // CASO 3: «acuse perdido». B recibe D1 pero su acuse no llega a A (el relé se traga lo que publica B); luego uno nuevo con ✓✓
  const D1 = 'D1 este si te llego pero tu acuse no', N4 = 'N4 nuevo tras el acuse perdido';
  const c3 = {};
  relays.forEach((x) => x.tragaTag(PTAG(B)));
  sendViejo(A, D1, 10 * MIN);
  c3.D1_llega_a_B_s = await waitFor(async () => (await enB(D1)).length >= 1, 30000);
  await sleep(3000);
  c3.estado_D1_en_A_sin_acuse = await estado(D1);
  relays.forEach((x) => x.noTragaTag(PTAG(B)));
  sendText(A, N4);
  c3.N4_doble_palomita_s = await waitFor(async () => ok2(await estado(N4)), 30000);
  c3.D1_doble_palomita_s = await waitFor(async () => ok2(await estado(D1)), PLAZO_MS);
  await sleep(3000);
  c3.copias_D1_en_B = (await enB(D1)).length; c3.copias_D1_burbuja = nBurb(D1);
  r.caso3 = c3;
  r.R7_acuse_perdido_sin_duplicado = c3.D1_llega_a_B_s !== null && c3.N4_doble_palomita_s !== null && c3.D1_doble_palomita_s !== null && c3.copias_D1_en_B === 1 && c3.copias_D1_burbuja === 1;

  const conds = ['R1_viejo_llega_en_10s', 'R2_viejo_doble_palomita_en_A', 'R3_viejo_antes_que_el_nuevo', 'R4_una_sola_vez', 'R5_sin_rafaga', 'R6_tres_viejos_en_orden', 'R7_acuse_perdido_sin_duplicado'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  return fin(r.en_linea_por_internet_s !== null && conds.every((k) => r[k] === true));
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
