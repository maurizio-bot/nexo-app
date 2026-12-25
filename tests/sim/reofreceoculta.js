// F-190 (diagnóstico del dueño 25-12: «acciones ocultas: llegó el 42 %», y «pendientes 1, 7 h» con contactos a los que sí les llegaban los
// textos). Una acción oculta 1 a 1 (reaccionar, eliminar para todos, editar) que un relé aceptó y no entregó queda en ✓. F-21 vuelve a mandar
// los TEXTOS en ese caso al llegar el ✓✓ de uno más nuevo, pero se saltaba las acciones: el otro seguía viendo lo borrado para siempre.
// Camino real, como reofrece.js: A y B por internet; B se queda sin conexión; A reacciona y elimina para todos con el menú; el relé dice OK y
// no lo guarda; B vuelve, el envío «APP» también se pierde; el relé se arregla y A escribe N1, que queda ✓✓. Desde ahí:
//  G1  la reacción y el borrado llegan a B;  G2  sus copias quedan ✓✓ en A;  G3  no salen otra vez con el ✓✓ de N2;
//  G4  B no enseña ninguna burbuja de más;  G5  en el resumen del día cuenta como llegado todo lo que llegó, también lo que se borra al llegar.
// Contraprueba (sin el arreglo): G1 y G2 fallan. Uso: node reofreceoculta.js <dir_build>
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
const TAG = 'REOFRECEOCULTA';
const LOGF = path.join(__dirname, 'last_logs_reofreceoculta.txt');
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
  const r = { prueba: 'reofreceoculta', build: path.basename(buildDir) };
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

  const deA = async (t) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === t) || null;
  const ok2 = (s) => s === 'delivered' || s === 'read';
  const llego = async (t) => { const m = await deA(t); return !!m && ok2(m.status); };
  const accion = async (act, id) => (await A.win.vaultLoadMessages(idB)).find((m) => m.hidden && m._own && String(m.content).indexOf('"act":"' + act + '"') >= 0 && String(m.content).indexOf(id) >= 0) || null;
  const enB = async (id) => (await B.win.vaultLoadMessages(idA)).find((m) => (m.msgId || m.messageId) === id) || null;
  const visiblesB = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m.hidden).length;
  const causas = () => { const s = A.win.bleInterface.net._calStats; return Object.assign({}, (s && s.causas) || {}); };
  const M1 = 'M1 este lo voy a eliminar', M2 = 'M2 a este le reacciono';
  for (const t of [M1, M2]) { sendText(A, t); if (await waitFor(() => llego(t), 30000) === null) { r.error = 'no llegó ' + t; return fin(false); } }
  const id1 = (await deA(M1)).msgId, id2 = (await deA(M2)).msgId;
  const visB0 = await visiblesB();
  offline(B); await sleep(3000);
  relays.forEach((x) => x.tragaTag(PTAG(A)));
  const app0 = causas().APP || 0;
  const menu = async (id, sel) => {
    const el = A.win.document.querySelector('#messages-container .message[data-msg-id="' + id + '"]'); if (!el) return null;
    (el.querySelector('.msg-content') || el).dispatchEvent(new A.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    let it = null; await waitFor(() => !!(it = A.win.document.querySelector('#nexo-msg-menu ' + sel)), 3000); return it;
  };
  click(A.win, await menu(id2, '.mm-react')); await waitFor(() => accion('react', id2), 8000);
  click(A.win, await menu(id1, '.mm-del-all')); await waitFor(() => accion('del', id1), 8000);
  r.con_una_palomita_s = await waitFor(async () => { const x = await accion('react', id2), y = await accion('del', id1); return !!x && !!y && x.status === 'sent' && y.status === 'sent'; }, 30000);
  const w1 = await accion('del', id1), w2 = await accion('react', id2);
  if (!w1 || !w2) { r.error = 'A no guardó las acciones'; return fin(false); }
  await sleep(9000); // más que los 8 s del envío «APP» del calendario
  adelanta(A, 3 * MIN); adelanta(B, 3 * MIN);
  await waitFor(() => !enLinea(), 30000);
  online(B);
  r.B_vuelve_s = await waitFor(enLinea, 60000);
  r.envio_APP_gastado_s = await waitFor(() => (causas().APP || 0) - app0 >= 2, 90000);
  await sleep(2500);
  relays.forEach((x) => x.noTragaTag(PTAG(A)));
  const aplicado = async () => { const x = await enB(id1), y = await enB(id2); return !!x && x.deleted === true && !!y && !!(y.reactions && y.reactions[idA]); };
  r.pre = r.con_una_palomita_s !== null && r.B_vuelve_s !== null && r.envio_APP_gastado_s !== null && !(await aplicado()) && !ok2((await accion('del', id1)).status) && !ok2((await accion('react', id2)).status);
  const N1 = 'N1 nuevo ya con internet', N2 = 'N2 otro nuevo';
  sendText(A, N1);
  r.N1_doble_palomita_s = await waitFor(() => llego(N1), 30000);
  r.llegan_s = await waitFor(aplicado, 20000);
  const cerradas = async () => { const x = await accion('del', id1), y = await accion('react', id2); return (!x || ok2(x.status)) && (!y || ok2(y.status)); };
  r.cerradas_s = await waitFor(cerradas, 10000);
  r.G1_llegan = r.pre && r.N1_doble_palomita_s !== null && r.llegan_s !== null;
  r.G2_con_doble_palomita = r.pre && r.cerradas_s !== null;
  const acu = causas().ACUSE || 0;
  sendText(A, N2);
  r.N2_doble_palomita_s = await waitFor(() => llego(N2), 30000);
  await sleep(6000);
  r.G3_no_se_repiten = r.G2_con_doble_palomita && r.N2_doble_palomita_s !== null && (causas().ACUSE || 0) === acu;
  r.G4_sin_burbujas_de_mas = (await visiblesB()) === visB0 + 2;
  // G5: mi marca de un juego va oculta a B y su copia se borra al llegar: su ✓✓ también cuenta en el resumen del día
  const cuenta = () => { const u = A.win.__nexoUsage, d = u.load()[u.key()] || {}; return [d.ho || 0, d.hd || 0, d.hq || 0]; };
  const c0 = cuenta();
  A.win.localStorage.setItem('nexo_tetris_scores_v1', JSON.stringify([{ id: 'x1', score: 1500, lines: 1, ts: Date.now() }]));
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:tetris:fin'));
  await waitFor(() => { const c = cuenta(); return c[0] >= c0[0] + 1 && c[0] - c[2] === c[1]; }, 15000);
  r.cuenta = [c0, cuenta()];
  r.G5_todo_lo_que_llego_cuenta = r.cuenta[1][0] >= c0[0] + 1 && r.cuenta[1][0] - r.cuenta[1][2] === r.cuenta[1][1];
  return fin(r.G5_todo_lo_que_llego_cuenta && r.G1_llegan && r.G2_con_doble_palomita && r.G3_no_se_repiten && r.G4_sin_burbujas_de_mas);
})().catch((e) => { console.log(TAG + ' error', e && e.stack || e); process.exit(1); });
