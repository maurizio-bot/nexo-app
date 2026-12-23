// F-90 (dueño 23-12), reglas 4, 6 y 7: escribirse 1 a 1 pide que los dos se tengan. A y B se tienen; A elimina a B.
//  G1  por internet (sin verse de cerca): en el chat con A, B deja de tener la caja de escribir y se le ofrece «Agregar»; el texto no
//      dice que lo eliminaron; llamar tampoco llama;
//  G2  B toca «Agregar»: a A le llega su solicitud (B no vuelve a la libreta solo); A acepta → B recupera la caja y se escriben con ✓✓;
//  G3  A sin internet elimina a B; al volver la red, B se entera;  G4  es A quien vuelve a agregar a B (que lo conserva): sin que B
//      haga nada, la caja vuelve y se escriben;
//  G5  de cerca, sin internet: A elimina a B y B se entera por Bluetooth;
//  G6  un BLOQUEADO nunca se entera: A bloquea a B y luego lo elimina: el chat de B no cambia, por internet ni de cerca.
// Imprime AGREGARSE {json} y escribe last_logs_agregarse.txt. Uso: node agregarse.js <dir_build>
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
const TAG = (p) => 'p=' + p.name + '_';
async function boot(p, ls) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      (ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); // la vista web conserva su localStorage al reiniciar
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.NEXO_REQ_FLOOD = { min: 500 }; /* aquí se agregan y eliminan varias veces en segundos */ if (p.old) win.NEXO_NO_GRPSOBRE = true; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_agregarse.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';
const barra = (p) => { const b = p.win.document.getElementById('nx-sinmi-bar'); return b ? b.textContent : ''; };
const sinCaja = (p) => p.win.document.getElementById('input-area').classList.contains('nx-blocked');
async function elimina(p, cid) { // el camino de la persona: menú del contacto en la lista
  p.win.confirm = () => true;
  p.win.bleInterface.renderContactsList(); await sleep(200);
  const c = p.win.bleInterface.getContacts().find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === cid);
  const fila = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === c.name);
  click(p.win, fila.querySelector('.ble-contact-avatar')); await sleep(300);
  click(p.win, p.win.document.querySelector('.ble-contact-menu [data-action="delete"]'));
}

(async () => {
  const r = { prueba: 'agregarse', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b');
  for (const p of [A, B]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  B.win.bleInterface.togglePanel(); const ok0 = await addFound(B, 'A'); B.win.bleInterface.togglePanel();
  const fin = (code) => { save(); console.log('AGREGARSE ' + JSON.stringify(r)); process.exit(code); };
  if (!ok0) { Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }); fin(1); }
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000);
  const lejos = () => { radio.block(A.native, B.native); [A, B].forEach((p) => p.win.bleInterface.net.tick()); };
  lejos();
  r.por_internet_s = await waitFor(() => B.win.bleInterface.linkOf(idA) === 'internet' && A.win.bleInterface.linkOf(idB) === 'internet', 60000);

  // ---------- G1 ----------
  await closeChat(A); await elimina(A, idB);
  r.G1_barra_s = await waitFor(() => !!barra(B) && sinCaja(B), 20000);
  r.G1_texto = barra(B);
  click(B.win, B.win.document.getElementById('nexo-call-btn')); await sleep(500);
  r.G1_sin_llamada = !(B.win.bleInterface.calls && B.win.bleInterface.calls.call);
  if (!r.G1_sin_llamada) B.win.bleInterface.calls.hangup();
  r.G1_ok = r.hablan_s !== null && r.por_internet_s !== null && r.G1_barra_s !== null && /Agregar/.test(r.G1_texto) && !/elimin|borr|quit|ya no|dej[óo]/i.test(r.G1_texto) && r.G1_sin_llamada;
  if (!r.G1_ok) { r.resultado = 'FALLO'; fin(1); } // lo demás parte de aquí

  // ---------- G2 ----------
  click(B.win, B.win.document.querySelector('#nx-sinmi-bar button'));
  r.G2_solicitud_s = await waitFor(() => (A.win.bleInterface.pendingRequests() || []).some((x) => x.id === idB && !x.msg), 20000);
  r.G2_no_vuelve_solo = !libreta(A).includes(idB); r.G2_texto = barra(B);
  try { await A.win.bleInterface.acceptRequest(idB); } catch (e) { r.G2_error = String(e.message); }
  r.G2_caja_s = await waitFor(() => !barra(B) && !sinCaja(B), 20000);
  await abre(A, idB); sendText(A, 'otra vez A'); sendText(B, 'otra vez B');
  r.G2_hablan_s = await waitFor(async () => entregado(await stOf(A, idB, 'otra vez A')) && entregado(await stOf(B, idA, 'otra vez B')), 40000);
  r.G2_ok = r.G2_solicitud_s !== null && r.G2_no_vuelve_solo && r.G2_caja_s !== null && r.G2_hablan_s !== null;

  // ---------- G3 ----------
  await closeChat(A); corta(A); await waitFor(() => !online(A), 10000);
  await elimina(A, idB); await sleep(3000);
  r.G3_aun_no = !barra(B); vuelve(A);
  r.G3_barra_s = await waitFor(() => !!barra(B), 60000);
  r.G3_ok = r.G3_aun_no && r.G3_barra_s !== null;

  // ---------- G4 ----------
  try { await A.win.bleInterface.addByNexoId(idB); } catch (e) { r.G4_error = String(e.message); }
  r.G4_caja_s = await waitFor(() => !barra(B) && !sinCaja(B), 30000);
  r.G4_a_tiene_s = await waitFor(() => { const q = (A.win.bleInterface.pendingRequests() || []).find((x) => x.id === idB); if (q && q.acc) A.win.bleInterface.acceptRequest(idB).catch(() => {}); return libreta(A).includes(idB); }, 30000);
  await abre(A, idB); sendText(A, 'cuarta A'); sendText(B, 'cuarta B');
  r.G4_hablan_s = await waitFor(async () => entregado(await stOf(A, idB, 'cuarta A')) && entregado(await stOf(B, idA, 'cuarta B')), 40000);
  r.G4_ok = r.G4_caja_s !== null && r.G4_a_tiene_s !== null && r.G4_hablan_s !== null;

  // ---------- G5 ----------
  radio.unblock(A.native, B.native); [A, B].forEach(corta);
  sendText(A, 'de cerca');
  r.G5_cerca_s = await waitFor(() => has(B, idA, 'de cerca'), 60000);
  await closeChat(A); await elimina(A, idB);
  r.G5_barra_s = await waitFor(() => !!barra(B), 30000);
  r.G5_ok = r.G5_cerca_s !== null && r.G5_barra_s !== null;

  // ---------- G6 ----------
  click(B.win, B.win.document.querySelector('#nx-sinmi-bar button'));
  r.G6_solicitud_s = await waitFor(() => libreta(A).includes(idB) || (A.win.bleInterface.pendingRequests() || []).some((x) => x.id === idB && !x.msg), 30000); // de cerca, el simulador acepta solo (_nearAuto)
  if (!libreta(A).includes(idB)) await A.win.bleInterface.acceptRequest(idB);
  r.G6_caja_s = await waitFor(() => !barra(B), 30000);
  A.win.__nexoBlock.set(idB, true); await elimina(A, idB); await sleep(1000);
  sendText(B, 'de cerca bloqueado'); await sleep(6000);
  lejos(); [A, B].forEach(vuelve); await sleep(12000);
  sendText(B, 'por internet bloqueado'); await sleep(6000);
  r.G6_barra = barra(B);
  r.G6_ok = r.G6_solicitud_s !== null && r.G6_caja_s !== null && !r.G6_barra && !sinCaja(B);

  const ok = r.G1_ok && r.G2_ok && r.G3_ok && r.G4_ok && r.G5_ok && r.G6_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  fin(ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); save(); console.log('AGREGARSE ' + JSON.stringify({ prueba: 'agregarse', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); process.exit(1); });
