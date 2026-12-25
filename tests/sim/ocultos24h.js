// F-22 (auditoría 22-12): «eliminar para todos», editar y reaccionar viajan como mensajes OCULTOS (sin burbuja). Desde F-11c lo pendiente
// de más de 3 días deja de reenviarse solo y queda con la ✕ «No entregado» en su burbuja; un oculto no tiene burbuja: dejaba de salir SIN
// aviso (quien borró creía que se borró y el otro lo conservaba). Una acción oculta pendiente NO caduca a las 24 h, sino a los 3 días: antes, sale sola al volver el camino.
// Camino real (el de noentregado.js): A y B se conocen en persona, se corta el Bluetooth y hablan por internet (relés Nostr locales).
// B recibe M1, M2 y M3. A se queda SIN RED y, con su reloj 60 h atrás solo al hacerlo (como si llevaran 60 h en cola), elimina M1 para
// todos, edita M2, reacciona a M3 y escribe VIEJO (mensaje normal, 73 h); luego escribe NUEVO (ahora). A cierra y reabre la app sin red y vuelve la red.
//  O1  B acaba con M1 eliminado;   O2  B acaba con M2 editado;   O3  B acaba con la reacción de A en M3   (sin que A toque nada)
//  C1  NUEVO llega solo;   C2  VIEJO (mensaje normal de > 3 días) sigue SIN salir solo (F-11c no cambia)
// Uso: node ocultos24h.js <dir_build>
'use strict';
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
const TAG = 'OCULTOS24H';
const LOGF = path.join(__dirname, 'last_logs_ocultos24h.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
const HORAS60 = 60 * 3600 * 1000, HORAS73 = 73 * 3600 * 1000; // lo oculto también tiene 3 días (dueño 25-12): a las 60 h sale; a los 4 días no (ocultosespera.js P7)
// // F-80b: el plazo de un texto es de 3 días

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
  const r = { prueba: 'ocultos24h', build: path.basename(buildDir) };
  const fin = async (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(LOGF, logs.join('\n')); try { await r1.stop(); await r2.stop(); } catch (e) {} process.exit(ok ? 0 : 1); };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  await sleep(500);
  const M1 = 'M1 secreto que se borra', M2 = 'M2 con herror', M2E = 'M2 corregido', M3 = 'M3 para reaccionar', VIEJO = 'VIEJO normal de hace 73 horas', NUEVO = 'NUEVO de ahora';
  const vB = () => B.win.vaultLoadMessages(idA), vA = () => A.win.vaultLoadMessages(idB);
  const enB = async (t) => (await vB()).find((m) => !m._own && m.content === t) || null;
  const idDe = (m) => m && (m.msgId || m.messageId);
  for (const t of [M1, M2, M3]) { sendText(A, t); await waitFor(async () => !!(await enB(t)), 30000); }
  const b1 = await enB(M1), b2 = await enB(M2), b3 = await enB(M3);
  r.B_recibe_M1_M2_M3 = !!(b1 && b2 && b3);
  if (!r.B_recibe_M1_M2_M3) { r.error = 'B no recibe los mensajes de partida'; return fin(false); }
  const id1 = idDe(b1), id2 = idDe(b2), id3 = idDe(b3);
  // A sin red; con su reloj 73 h atrás hace las tres acciones y escribe VIEJO
  offline(A); await sleep(3000);
  const bubble = (id) => A.win.document.querySelector('#messages-container .message[data-msg-id="' + id + '"]');
  const menu = async (id, sel) => {
    const el = bubble(id); if (!el) return null;
    (el.querySelector('.msg-content') || el).dispatchEvent(new A.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    let it = null; await waitFor(() => !!(it = A.win.document.querySelector('#nexo-msg-menu ' + sel)), 3000); return it;
  };
  const ocultas = async () => (await vA()).filter((m) => m._own && m.hidden === true && /"type":"nexo_act"/.test(String(m.content)));
  const hay = async (act, id) => (await ocultas()).some((m) => m.content.indexOf('"act":"' + act + '"') >= 0 && m.content.indexOf('"id":"' + id + '"') >= 0);
  const realNow = A.win.Date.now;
  let atras = HORAS60; A.win.Date.now = function () { return realNow.call(A.win.Date) - atras; };
  try {
    click(A.win, await menu(id1, '.mm-del-all'));
    r.A_guarda_borrado_s = await waitFor(() => hay('del', id1), 8000);
    click(A.win, await menu(id2, '.mm-edit')); await sleep(300);
    sendText(A, M2E);
    r.A_guarda_edicion_s = await waitFor(() => hay('edit', id2), 8000);
    click(A.win, await menu(id3, '.mm-react'));
    r.A_guarda_reaccion_s = await waitFor(() => hay('react', id3), 8000);
    atras = HORAS73; sendText(A, VIEJO);
    await waitFor(async () => (await vA()).some((m) => m._own && m.content === VIEJO), 8000);
  } finally { A.win.Date.now = realNow; }
  r.A_acciones_guardadas = r.A_guarda_borrado_s !== null && r.A_guarda_edicion_s !== null && r.A_guarda_reaccion_s !== null;
  // las tres llevan en su id una hora de hace más de 24 h (lo que mira el tope de F-11c)
  r.A_acciones_de_hace_25h = (await ocultas()).filter((m) => { const x = /^msg_?(\d{13})/.exec(String(idDe(m))); return x && Date.now() - Number(x[1]) > 24 * 3600 * 1000; }).length;
  if (!r.A_acciones_guardadas || r.A_acciones_de_hace_25h < 3) { r.error = 'A no llegó a guardar las tres acciones ocultas'; return fin(false); }
  await sleep(500);
  sendText(A, NUEVO);
  await waitFor(async () => (await vA()).some((m) => m._own && m.content === NUEVO), 8000);
  await sleep(1500);
  // Como en la vida real (73 h sin red): nada sigue en vuelo; la app de A se cerró y se vuelve a abrir, aún sin red
  A.win.close(); A.native.destroyActivity(); await sleep(1500); A.native.load();
  await boot(A); await openChatWith(A, ['B', 'A']); await sleep(1500);
  const estadoB = async () => {
    const v = await vB(), m1 = v.find((m) => idDe(m) === id1), m2 = v.find((m) => idDe(m) === id2), m3 = v.find((m) => idDe(m) === id3);
    return { borrado: !!(m1 && m1.deleted === true && m1.content !== M1) && !v.some((m) => m.content === M1), editado: !!(m2 && m2.content === M2E && m2.edited), reaccion: !!(m3 && m3.reactions && m3.reactions[idA]) };
  };
  r.B_antes = await estadoB();
  online(A);
  r.C1_nuevo_llega_s = await waitFor(async () => !!(await enB(NUEVO)), 90000);
  r.C1_nuevo_llega = r.C1_nuevo_llega_s !== null;
  // HECHOS: B acaba con las tres acciones aplicadas, sin que A haga nada (el reenvío va por orden de escritura: van antes que NUEVO)
  r.acciones_llegan_s = await waitFor(async () => { const e = await estadoB(); return e.borrado && e.editado && e.reaccion; }, 45000);
  await sleep(3000);
  const e = await estadoB();
  r.B_despues = e;
  r.O1_borrado_llega = e.borrado; r.O2_edicion_llega = e.editado; r.O3_reaccion_llega = e.reaccion;
  r.C2_viejo_normal_no_sale_solo = r.C1_nuevo_llega && !(await enB(VIEJO));
  r.sin_acciones_antes_de_volver = !r.B_antes.borrado && !r.B_antes.editado && !r.B_antes.reaccion;
  const conds = ['O1_borrado_llega', 'O2_edicion_llega', 'O3_reaccion_llega', 'C1_nuevo_llega', 'C2_viejo_normal_no_sale_solo', 'sin_acciones_antes_de_volver'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  return fin(r.en_linea_por_internet_s !== null && conds.every((k) => r[k] === true));
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
