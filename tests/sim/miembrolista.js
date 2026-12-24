// F-84 con F-23b (23-12): un miembro del grupo que NO es mi contacto me escribe por Bluetooth (de salto por el contacto común) mientras mi lista de
// grupos aún no se ha podido leer (almacén del teléfono sin responder al arrancar): todavía no se sabe si es un miembro ni cuál es su clave.
//  B  buenos: su texto corto, el largo y la edición quedan en disco y, tras cerrar la app otra vez y con él ya lejos, entran en el grupo;
//  F  falsos: lo mismo de alguien que dice ser él con OTRA clave: no entra en el grupo ni lleva ✓✓, tampoco tras el reinicio.
// Uso: node miembrolista.js [dir_build]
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
async function waitForVal(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return v; } catch (e) {} await sleep(100); } return null; }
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
const ajeno0 = 'nx9zz8yy7x';
const online = (p) => p.win.bleInterface.net.online();

(async () => {
  const r = { prueba: 'miembrolista', build: path.basename(buildDir) };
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
  if (!paired) { console.log('MIEMBROLISTA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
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
  A.win.bleInterface.removeContact(idC); C.win.bleInterface.removeContact(idA);
  await sleep(1500);
  r.borrados = !libreta(A).includes(idC) && !libreta(C).includes(idA);
  const cerca = (si) => [[A, B], [B, C]].forEach(([x, y]) => (si ? radio.unblock(x.native, y.native) : radio.block(x.native, y.native)));
  const falsa = A.win.bleInterface.getBLEContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === idB).publicKey;
  const idDe = async (p, t) => (await own(p, gid, t) || {}).msgId, enG = async (t) => (await A.win.vaultLoadMessages(gid)).some((m) => !m._own && String(vis(m.content)).trim() === t);
  const espera9 = () => Array.from(A.native.files.keys()).filter((k) => /^nexo_grpw_/.test(k)).length;
  const menuEdita = async (p, mid, t) => {
    const el = p.win.document.querySelector('.message[data-msg-id="' + mid + '"]'); if (!el) return false;
    (el.querySelector('.msg-content') || el).dispatchEvent(new p.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await sleep(500);
    const it = p.win.document.querySelector('#nexo-msg-menu .mm-edit'); if (!it) return false;
    click(p.win, it); await sleep(400); sendText(p, t); await sleep(400); return true;
  };
  const otroArranque = async () => { const lee = A.native.failLoads; A.win.bleInterface.net._closeAll(); const ls = Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]); A.win.close(); A.native.destroyActivity(); await sleep(1500); A.native.load(); A.native.failLoads = lee; await boot(A, ls); };
  const tanda9 = async (n, edita) => { // A sin poder leer su lista; C al lado le escribe; A se cierra con C ya lejos y la lee
    A.native.failLoads = /^nexo_groups/; corta(A); await otroArranque();
    const n0 = espera9(), o = {}, corto = n + ' corto', largo9 = (n + ' largo ' + 'palabra '.repeat(700)).trim();
    cerca(true);
    o.salto_s = await waitFor(() => String(C.win.bleInterface.relay.describe()).toLowerCase().includes(idA) && String(A.win.bleInterface.relay.describe()).toLowerCase().includes(idC), 60000);
    // Se espera A ESE mensaje por su id, no a que haya N en la lista: un reenvío de antes también se guarda en ella y, contando, el largo se daba por llegado a
    // los 0,3 s y la app se cerraba con sus trozos en camino (rev/a9780c9, 24-12)
    const cola9 = () => A.win.bleInterface.groups._later, esperan = () => cola9().length;
    const llega = async (txt, antes) => { const mid = txt ? await waitForVal(() => idDe(C, txt), 5000) : ''; return waitFor(() => (mid ? cola9().some((x) => String(x.key).includes(mid)) : esperan() > antes), 40000); };
    o.llegan = [];
    if (edita) { const n1 = esperan(); o.edita = await menuEdita(C, edita, n + ' editado'); o.llegan.push(await llega('', n1)); }
    sendText(C, corto); o.llegan.push(await llega(corto));
    await sleep(5200); sendText(C, largo9); o.llegan.push(await llega(largo9)); await sleep(1500);
    o.esperan = esperan(); o.disco = espera9() - n0; o.sin_lista = A.win.bleInterface.groups.loaded !== true;
    o.vistos = [await stOf(C, gid, corto), await stOf(C, gid, largo9)].map((x) => /delivered|read/.test(String(x)));
    cerca(false); A.native.failLoads = null; await otroArranque();
    await waitFor(() => A.win.bleInterface.groups.loaded === true, 30000);
    const todo = async () => [await enG(corto), await enG(largo9)].concat(edita ? [await enG(n + ' editado')] : []);
    await waitFor(async () => (await todo()).every(Boolean), 20000);
    o.entran = await todo(); return o;
  };
  corta(C); await abre(C, gid); sendText(C, 'nueve original'); // (C sin internet: solo cuenta lo que llega de cerca)
  await sleep(800); vuelve(C); await waitFor(() => has(A, gid, 'nueve original'), 40000); corta(C); corta(B); // desde aquí, solo Bluetooth
  r.buenos = await tanda9('nueve', await idDe(C, 'nueve original'));
  r.buenos_ok = r.buenos.sin_lista && r.buenos.llegan.every((x) => x !== null) && r.buenos.entran.length === 3 && r.buenos.entran.every(Boolean);
  { const g9 = A.win.bleInterface.groups; g9.mk[idC].publicKey = falsa; g9._save(); await sleep(500); } // para A, la clave de C es otra: quien escribe es un impostor
  r.falsos = await tanda9('falso');
  r.falsos_ok = r.falsos.sin_lista && r.falsos.llegan.every((x) => x !== null) && !r.falsos.entran.some(Boolean) && !r.falsos.vistos.some(Boolean) && !libreta(A).includes(idC);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.grupo && r.tarjetas && r.borrados && r.buenos_ok && r.falsos_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('MIEMBROLISTA ' + JSON.stringify(r));
  logs.push('RESULTADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_miembrolista.txt'), logs.join('\n'));
  all.forEach((p) => { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} });
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('MIEMBROLISTA ' + JSON.stringify({ prueba: 'miembrolista', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_miembrolista.txt'), logs.join('\n')); process.exit(1); });
