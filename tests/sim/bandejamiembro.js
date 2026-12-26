// F-84b (23-12): con la app CERRADA, lo que escribí en un grupo para un miembro que NO es mi contacto no salía hasta volver a abrirla: la
// bandeja nativa solo miraba la libreta. B crea un grupo con A y C; A y C se borran entre sí. Solo internet (dos relés).
//  T1  A escribe sin red en el grupo y la app se oculta: la copia para C queda en el teléfono, cifrada, junto a la de B;
//  T2  lo 1 a 1 que A le tenía pendiente a C antes de borrarlo NO entra (F-90: se borró con su conversación), ni se le busca de cerca, ni lleva mi boleto del toque;
//  T3  A se cierra y vuelve la red: el teléfono lo sube y C lo tiene sin que A abra; al abrir A, ✓✓ y una sola copia;
//  T4  quien sale del grupo no recibe lo que quedó pendiente, aunque la app esté oculta al saberse;
//  T5  un miembro sin su paquete de claves no frena la bandeja de los demás.
// (que el teléfono deje de insistir con el ✓✓ de un miembro: tests/kotlin NetBgMiembroTest)
// Uso: node bandejamiembro.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { pumpOutbox } = require('./netbg_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const TAG = (p) => 'p=' + p.name + '_';
async function boot(p, ls) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  let vista = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vista });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vista === 'hidden' });
      (ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); // la vista web conserva su localStorage al reiniciar
      win.NEXO_NET_RELAYS = RELAYS.slice(); if (p.old) win.NEXO_NO_GRPSOBRE = true; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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
  p.activa = (a) => { vista = a ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); p.native.setAppActive(a); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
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
const vis = (c) => { const s = String(c == null ? '' : c); if (s.charAt(0) === '{') { try { const o = JSON.parse(s); if (o && typeof o.t === 'string') return o.t; } catch (e) {} } return s; };
const own = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).find((m) => m._own && vis(m.content).trim() === text);
const has = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).some((m) => !m._own && vis(m.content).trim() === text);
const stOf = async (p, chat, text) => { const m = await own(p, chat, text); return m ? m.status : null; };
let relays = [];

const listaDe = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).map((e) => e.textContent);
const libreta = (p) => p.win.bleInterface.getBLEContacts().map((c) => String(c.nexoId || c.deviceUUID).toLowerCase());
async function abre(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
function corta(p) { p.noNet = true; p.win.bleInterface.net.relays.forEach((rl) => { try { if (rl.ws) rl.ws.close(); } catch (e) {} }); }
// cerrar la app y abrirla: lo que solo vivía en memoria se pierde
async function reabre(p) { const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]); try { p.win.bleInterface.net._closeAll(); } catch (e) {} p.win.close(); await boot(p, ls); }
function vuelve(p) { p.noNet = false; p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); }
const online = (p) => p.win.bleInterface.net.online();

(async () => {
  const r = { prueba: 'bandejamiembro', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c');
  const all = [A, B, C];
  all.forEach((p) => { radio.add(p.native); p.native.load(); });
  radio.block(A.native, C.native); // A y C no se ven nunca de cerca
  for (const p of all) await boot(p);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const [idA, idB, idC] = all.map(id);
  let paired = true;
  for (const q of [A, C]) { B.win.bleInterface.togglePanel(); paired = (await addFound(B, q.name)) && paired; B.win.bleInterface.togglePanel(); await sleep(500); }
  if (!paired) { console.log('BANDEJAMIEMBRO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  for (const q of [A, C]) { await openChatWith(B, q.name); sendText(B, 'hola ' + q.name); await sleep(1500); await openChatWith(q, 'B'); sendText(q, 'hola B'); await sleep(1500); await closeChat(q); }
  await closeChat(B);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) radio.block(all[i].native, all[j].native);
  all.forEach((p) => p.win.bleInterface.net.tick());
  r.por_internet_s = await waitFor(() => [idA, idC].every((x) => B.win.bleInterface.linkOf(x) === 'internet'), 90000);

  B.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = B.win.document.getElementById('nexo-group-sheet');
  let gid = null;
  if (sheet) {
    sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new B.win.Event('change')); });
    const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Tres'; nm.dispatchEvent(new B.win.Event('input'));
    click(B.win, sheet.querySelector('#nexo-group-create')); await sleep(600);
    gid = Object.keys(B.win.bleInterface.groups.list)[0] || null;
  }
  r.grupo = !!gid;
  r.grupo_en_todos_s = await waitFor(() => [A, C].every((q) => !!q.win.bleInterface.groups.get(gid)), 90000);
  for (const q of [A, C]) { try { q.win.bleInterface.groups.acceptInvite(gid); } catch (e) {} }
  await sleep(3000);
  r.tarjetas = libreta(A).includes(idC) && libreta(C).includes(idA);

  // el aviso «Crea tu PIN de Fénix» puede salir en cualquier momento (también al borrar un guardián): se contesta «Ahora no», como la persona
  const luego = () => all.forEach((p) => { const b = p.win.document && p.win.document.querySelector('#nexo-copia-kwpend .copia-kw-luego'); if (b) { logs.push(ts() + ' [' + p.name + '] AVISO kwpend: Ahora no'); click(p.win, b); } });
  setInterval(luego, 100);
  // lo 1 a 1 que quedó pendiente antes de borrarlo (A sin internet)
  corta(A); await waitFor(() => !online(A), 10000);
  await abre(A, idC); sendText(A, 'privado para C'); await sleep(1500); await closeChat(A);
  await abre(A, gid); sendText(A, 'cero de A'); await sleep(1500); await closeChat(A); // y uno al grupo, en cola al borrarlo
  r.privado_pendiente = !/sent|delivered|read/.test(String(await stOf(A, idC, 'privado para C')));
  const privId = ((await own(A, idC, 'privado para C')) || {}).msgId;
  A.win.bleInterface.removeContact(idC); C.win.bleInterface.removeContact(idA);
  await waitFor(() => [A, C].every((p) => p.win.document.getElementById('nexo-copia-kwpend')), 3000);
  luego();
  vuelve(A); r.A_vuelve_s = await waitFor(() => online(A), 30000);
  r.borrados = !libreta(A).includes(idC) && !libreta(C).includes(idA);

  r.M1_cola_a_C_s = await waitFor(() => has(C, gid, 'cero de A'), 30000);
  // y con su ✓✓ de vuelta (si no, sigue pendiente y entra en la bandeja junto al de T1)
  const vistos = async (x) => (await A.win.vaultLoadMessages(x)).filter((m) => m._own && /^gm/.test(m.msgId || '')).every((m) => /delivered|read/.test(String(m.status)));
  // los dos: con el de B sin volver, «cero de A» para B entraba en la bandeja y T1 contaba dos suyos (rev/2e12214)
  r.M1_visto_s = await waitFor(async () => (await vistos(idC)) && (await vistos(idB)), 30000);

  // T0: a C se le mandó «cero de A» siendo contacto. Ya borrado, ese mismo mensaje no se queda con el sello de antes a medias: si seguía sin ✓✓ (en el
  // CI, según lo que tardara), no se podía armar y la bandeja entera esperaba por él
  { const bA = A.win.bleInterface, k = [...(bA._sealCache || new Map()).keys()].find((x) => x.includes(idC)), o = { type: 'chat', msgId: k && k.split('|')[0], payload: { text: 'x' } };
    r.T0_habia_sello = !!k; if (k) await bA._ponSellos(o, o.msgId, idC); r.T0_sin_sello_a_medias = !!k && !(o.sl && !o.s2); }

  // T1: sin red, escribe en el grupo y la app se oculta
  corta(A); await waitFor(() => !online(A), 10000);
  await abre(A, gid); sendText(A, 'cerrada de A'); await sleep(1500);
  const cola = () => ((A.native.outbox && A.native.outbox.items) || []), de = (x) => cola().filter((y) => y.nx === x);
  A.activa(false);
  r.T1_en_la_bandeja_s = await waitFor(() => de(idC).length === 1 && de(idB).length === 1, 15000);
  await sleep(1500);
  const it = de(idC)[0], env = it ? JSON.parse(it.p) : {};
  r.T1_es_la_copia = !!it && new RegExp('^gm[0-9a-z]+_' + idC.substring(2) + '$').test(it.id) && env.g === gid && it.p.indexOf('cerrada de A') < 0;
  // T2
  r.T2_privado_fuera = !!privId && !(await own(A, idC, 'privado para C')) && de(idC).every((x) => x.id !== privId) && de(idC).length <= 1;
  r.T2_sin_boleto = !!it && !it.mf && !it.wk;
  const near = (A.native.outbox || {}).near || [];
  r.T2_no_se_le_busca = near.includes(idB) && !near.includes(idC);
  // T3
  const ls = Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]);
  try { A.win.bleInterface.net._closeAll(); } catch (e) {} A.win.close(); await sleep(1500);
  r.T3_contraprueba = !(await has(C, gid, 'cerrada de A'));
  const p = await pumpOutbox(A.native);
  r.T3_publica = p.publicados.length === 2 && !p.sin_contacto.length;
  r.T3_a_C_s = await waitFor(() => has(C, gid, 'cerrada de A'), 20000);
  A.noNet = false; await boot(A, ls); await waitFor(() => online(A), 30000);
  r.T3_vistos_s = await waitFor(async () => /delivered|read/.test(String(await stOf(A, gid, 'cerrada de A'))), 60000);
  r.T3_bandeja_vacia_s = await waitFor(() => { A.win.bleInterface._outboxSoon('prueba'); return cola().length === 0; }, 30000);
  r.T3_una_copia = (await C.win.vaultLoadMessages(gid)).filter((m) => !m._own && vis(m.content).trim() === 'cerrada de A').length === 1;
  r.T3_sin_agregarlo = !libreta(A).includes(idC) && !libreta(C).includes(idA) && !(await C.win.vaultLoadMessages(idA)).some((m) => vis(m.content).trim() === 'privado para C');
  // T5: C sin su paquete de claves (llegó roto): la suya espera, pero no frena lo de los demás
  corta(A); await waitFor(() => !online(A), 10000);
  const fila = () => A.win.bleInterface.groups.mk[idC], pr = fila().proto; delete fila().proto;
  await abre(A, gid); sendText(A, 'sin paquete'); await sleep(7000);
  A.activa(false);
  r.T5_lo_de_B_entra_s = await waitFor(() => de(idB).length === 1, 15000);
  r.T5_la_de_C_espera = de(idC).length === 0;
  A.activa(true); fila().proto = pr; await sleep(500);
  // T4: B lo saca del grupo con la app de A oculta y lo de C esperando en el teléfono: al enterarse, sale de la bandeja sin abrir la app
  await abre(A, gid); sendText(A, 'tarde de A'); await sleep(1500);
  A.activa(false); r.T4_entra_s = await waitFor(() => de(idC).length >= 1, 15000);
  const bB = B.win.bleInterface, env0 = bB.sendChatMessage.bind(bB), paraA = [];
  bB.sendChatMessage = function (x, c, id) { if (String(x).toLowerCase() === idA) paraA.push([c, id]); return env0.apply(null, arguments); };
  bB.groups.kick(gid, idC); await waitFor(() => paraA.length > 0, 10000);
  paraA.forEach(([c, id]) => A.win.bleInterface.groups.receive(JSON.parse(c), idB, id));
  r.T4_expulsado = await waitFor(() => A.win.bleInterface.groups.get(gid).s.m.indexOf(idC) < 0, 10000) !== null;
  r.T4_sale_de_la_bandeja_s = await waitFor(() => de(idC).length === 0 && de(idB).length >= 1, 15000);

  r.fallan = ['T0_habia_sello', 'T0_sin_sello_a_medias', 'grupo', 'tarjetas', 'privado_pendiente', 'borrados', 'T1_es_la_copia', 'T2_privado_fuera', 'T2_sin_boleto', 'T2_no_se_le_busca', 'T3_contraprueba', 'T3_publica', 'T3_una_copia', 'T3_sin_agregarlo', 'T5_la_de_C_espera', 'T4_expulsado'].filter((k) => r[k] !== true)
    .concat(['M1_cola_a_C_s', 'M1_visto_s', 'T1_en_la_bandeja_s', 'T3_a_C_s', 'T3_vistos_s', 'T3_bandeja_vacia_s', 'T5_lo_de_B_entra_s', 'T4_entra_s', 'T4_sale_de_la_bandeja_s'].filter((k) => r[k] == null));
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('BANDEJAMIEMBRO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_bandejamiembro.txt'), logs.join('\n'));
  await r1.stop(); await r2.stop();
  process.exit(r.fallan.length ? 1 : 0);
})().catch((e) => { console.log('BANDEJAMIEMBRO ' + JSON.stringify({ prueba: 'bandejamiembro', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_bandejamiembro.txt'), logs.join('\n')); process.exit(1); });
