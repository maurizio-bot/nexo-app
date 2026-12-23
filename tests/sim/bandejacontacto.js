// F-118 (lectura en frío de F-84b, 23-12): un CONTACTO con clave pero sin su paquete del protocolo 2 dejaba la bandeja de salida a medias: con la app
// cerrada no salía lo de NADIE mientras tuviera algo pendiente. A tiene de contactos a B y a C; el paquete de C no ha llegado. Solo internet.
//  C1  A escribe a C y a B sin red y la app se oculta: lo de B queda en el teléfono; lo de C espera, sin cifrar a medias;
//  C2  lo que ya estaba en el teléfono para C no se pierde porque a C le falte ahora su paquete;
//  C3  con A cerrada vuelve la red: a B le llega;  C4  llega el paquete de C: lo suyo entra también, con la app oculta.
// Uso: node bandejacontacto.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { pumpOutbox } = require('./netbg_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: process.env.NEXO_LENTO ? [Number(process.env.NEXO_LENTO), Number(process.env.NEXO_LENTO)] : [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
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
  const r = { prueba: 'bandejacontacto', build: path.basename(buildDir) };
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
  if (!paired) { console.log('BANDEJACONTACTO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  for (const q of [A, C]) { await openChatWith(B, q.name); sendText(B, 'hola ' + q.name); await sleep(1500); await openChatWith(q, 'B'); sendText(q, 'hola B'); await sleep(1500); await closeChat(q); }
  await closeChat(B);
  // F-118 (roja con carga, 23-12): se separaban a tiempo fijo y, con la máquina lenta, antes de darse las claves. Se espera el hecho
  const listo = (p, x) => { const c = p.win.vaultLoadContacts().find((y) => String(y.nexoId || y.deviceUUID).toLowerCase() === x); return !!(c && c.publicKey && c.proto); };
  const llego = async (p, x, t) => ['delivered', 'read'].includes(await stOf(p, x, t));
  r.claves_B_s = await waitFor(async () => listo(B, idA) && listo(B, idC) && listo(A, idB) && listo(C, idB) && await llego(B, idA, 'hola A') && await llego(B, idC, 'hola C') && await llego(A, idB, 'hola B') && await llego(C, idB, 'hola B'), 90000);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) radio.block(all[i].native, all[j].native);
  all.forEach((p) => p.win.bleInterface.net.tick());
  r.por_internet_s = await waitFor(() => [idA, idC].every((x) => B.win.bleInterface.linkOf(x) === 'internet'), 90000);

  // A y C también son contactos (en este mundo B los agregó a los dos; aquí se agregan entre ellos de cerca)
  radio.unblock(A.native, C.native);
  C.win.bleInterface.togglePanel(); r.empareja_AC = (await addFound(C, 'A')) || (await addFound(C, 'A')); C.win.bleInterface.togglePanel(); // (con carga, la primera búsqueda se puede quedar corta)
  await openChatWith(C, 'A'); sendText(C, 'hola A'); await sleep(1500); await openChatWith(A, 'C'); sendText(A, 'hola C'); await sleep(2500); await closeChat(A); await closeChat(C);
  r.claves_AC_s = await waitFor(async () => listo(A, idC) && listo(C, idA) && await llego(C, idA, 'hola A') && await llego(A, idC, 'hola C'), 90000);
  radio.block(A.native, C.native);
  r.A_C_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idC) === 'internet' && A.win.bleInterface.linkOf(idB) === 'internet', 90000);
  const cola = () => ((A.native.outbox && A.native.outbox.items) || []), de = (x) => cola().filter((y) => y.nx === x);
  const quita = () => { const w = A.win, l = w.vaultLoadContacts(), c = l.find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === idC), pr = c.proto; delete c.proto; w.vaultSaveContacts(l); return pr; };
  const pone = (pr) => { const w = A.win, l = w.vaultLoadContacts(), c = l.find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === idC); c.proto = pr; w.vaultSaveContacts(l); w.bleInterface._kxGot(idC); };
  corta(A); await waitFor(() => !online(A), 10000);
  // C2: esto ya queda en el teléfono, con el paquete de C
  await abre(A, idC); sendText(A, 'antes para C'); await sleep(1500); await closeChat(A);
  A.activa(false); r.C2_antes_s = await waitFor(() => de(idC).length === 1, 15000); A.activa(true); await sleep(500);
  // C1
  const pr = quita(); r.sin_paquete = !!pr;
  await abre(A, idC); sendText(A, 'para C'); await sleep(1500); await closeChat(A);
  await abre(A, idB); sendText(A, 'para B'); await sleep(1500); await closeChat(A);
  A.activa(false);
  r.C1_lo_de_B_entra_s = await waitFor(() => de(idB).length === 1, 20000);
  r.C1_lo_de_C_espera = de(idC).length <= 1;
  r.C2_sigue = de(idC).length === 1;
  // C4
  pone(pr);
  r.C4_entra_s = await waitFor(() => de(idC).length === 2 && de(idB).length === 1, 20000);
  // C3
  try { A.win.bleInterface.net._closeAll(); } catch (e) {} A.win.close(); await sleep(1000);
  const p = await pumpOutbox(A.native); r.publicados = p.publicados.length;
  r.C3_a_B_s = await waitFor(() => has(B, idA, 'para B'), 20000);
  r.C3_a_C_s = await waitFor(async () => (await has(C, idA, 'para C')) && (await has(C, idA, 'antes para C')), 20000);
  r.fallan = ['empareja_AC', 'sin_paquete', 'C1_lo_de_C_espera', 'C2_sigue'].filter((k) => r[k] !== true)
    .concat(['claves_B_s', 'claves_AC_s', 'A_C_internet_s', 'C2_antes_s', 'C1_lo_de_B_entra_s', 'C4_entra_s', 'C3_a_B_s', 'C3_a_C_s'].filter((k) => r[k] == null));
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('BANDEJACONTACTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_bandejacontacto.txt'), logs.join('\n'));
  await r1.stop(); await r2.stop();
  process.exit(r.fallan.length ? 1 : 0);
})().catch((e) => { console.log('BANDEJACONTACTO ' + JSON.stringify({ prueba: 'bandejacontacto', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_bandejacontacto.txt'), logs.join('\n')); process.exit(1); });
