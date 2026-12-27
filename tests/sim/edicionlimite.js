// SEG-R edición: el límite de 24 h para editar se cumple también en el teléfono que RECIBE, 1 a 1 y en grupo, por el camino real (B manda, A recibe):
//  tarde    mensaje que A tiene hace 3 días, editado hoy → no cambia (tampoco sin hora);
//  viejo    mensaje de hace 40 días con una edición que dice ser de entonces → no cambia;
//  otra     el mismo mensaje de hace 3 días vuelve a llegar con otro texto → no cambia;
//  aTiempo  mensaje de hace 23 h, editado ahora → cambia;
//  sinRed   mensaje de hace 3 días, editado a las 2 h por alguien que se quedó sin conexión → cambia;
//  recien   mensaje escrito hace 3 días que A recibió hace 1 h, editado ahora → cambia.
// Imprime EDICIONLIMITE {json} y escribe last_logs_edicionlimite.txt. Uso: node edicionlimite.js <dir_build>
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
      const pl = p.native.plugin(), nm = pl.notifyMessage; p.avisos = []; pl.notifyMessage = function (a) { p.avisos.push(a); return nm.apply(pl, arguments); };
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_edicionlimite.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

(async () => {
  const r = { prueba: 'edicionlimite', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b');
  for (const p of [A, B]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const fin = (code) => { save(); console.log('EDICIONLIMITE ' + JSON.stringify(r)); process.exit(code); };
  B.win.bleInterface.togglePanel(); const ok0 = await addFound(B, 'A'); B.win.bleInterface.togglePanel();
  if (!ok0) { Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }); fin(1); }
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000);
  await closeChat(A); await closeChat(B);
  // un grupo en común
  await closeChat(A); A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Los dos'; gnm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_s = await waitFor(() => !!B.win.bleInterface.groups.get(gid), 60000);
  try { B.win.bleInterface.groups.acceptInvite(gid); } catch (e) {}
  await closeChat(A); await closeChat(B);
  const G = B.win.bleInterface.groups, bi = A.win.bleInterface;
  const H = 3600000, D = 24 * H, mio = idA.substring(2), now = Date.now();
  const manda = (t, id) => B.win.bleInterface.sendChatMessage(idA, t, id || 'msg' + Date.now() + 'x' + Math.random().toString(36).slice(2, 8), 0).catch(() => {});
  // caso → edad del mensaje, cuándo lo recibió A, hora que lleva la edición (null: sin hora) y si debe valer
  const CASOS = {
    tarde: { w: now - 3 * D, ed: now, vale: false }, sinHora: { w: now - 3 * D - 1, ed: null, vale: false }, viejo: { w: now - 40 * D, ed: now - 40 * D + 2 * H, vale: false },
    otra: { w: now - 3 * D - 2, otra: true, vale: false },
    aTiempo: { w: now - 23 * H, ed: now, vale: true }, sinRed: { w: now - 3 * D - 3, ed: now - 3 * D + 2 * H, vale: true }, recien: { w: now - 3 * D - 4, rx: now - H, ed: now, vale: true },
  };
  const chats = { uno: idB, grupo: gid }, todos = [];
  for (const [ch, chat] of Object.entries(chats)) for (const [k, c] of Object.entries(CASOS)) {
    const id = (ch === 'grupo' ? 'gm' : 'msg') + c.w + 'lim' + k.toLowerCase(), aqui = ch === 'grupo' ? id + '_' + mio : id;
    await A.win.vaultAppendMessage(chat, { msgId: aqui, content: 'original ' + k, senderNexoId: idB, senderName: 'B', _own: false, status: 'delivered', timestamp: c.rx || c.w, directo: 1 });
    todos.push({ ch, chat, k, c, id, aqui });
  }
  const texto = async (x) => { const m = (await A.win.vaultLoadMessages(x.chat)).find((y) => y.msgId === x.aqui); return m ? vis(m.content) : null; };
  r.puestos = (await Promise.all(todos.map(texto))).every((t, i) => t === 'original ' + todos[i].k);
  // lo que no debe valer sale ANTES: cuando lo bueno ya se ve, lo otro ya pasó
  for (const x of todos.slice().sort((a, b) => a.c.vale - b.c.vale)) {
    if (x.c.otra) { if (x.ch === 'uno') manda('cambiado otra', x.id); else continue; } else {
      const act = { type: 'nexo_act', act: 'edit', id: x.id, t: 'cambiado ' + x.k }; if (x.c.ed) act.ts = x.c.ed; if (x.ch === 'grupo') act.g = gid;
      manda(JSON.stringify(act));
    }
    await sleep(300);
  }
  manda('marca del final');
  r.final_s = await waitFor(() => has(A, idB, 'marca del final'), 45000);
  await waitFor(async () => (await Promise.all(todos.filter((x) => x.c.vale).map(texto))).every((t) => /^cambiado/.test(t || '')), 30000);
  await sleep(4000);
  r.mal = [];
  for (const x of todos) { const t = await texto(x), q = (x.c.vale ? 'cambiado ' : 'original ') + x.k; if (t !== q) r.mal.push(x.ch + ' ' + x.k + ': ' + t); }
  // las descartadas se atendieron de verdad (no es que no llegaran)
  r.dichas = logs.filter((l) => /\[A\] log: \[CHAT\] Edición de .* fuera de plazo/.test(l)).length;
  const ok = r.puestos && r.final_s !== null && !r.mal.length && r.dichas === 6;
  r.resultado = ok ? 'OK' : 'FALLO'; fin(ok ? 0 : 1);
})().catch((e) => { console.log('EDICIONLIMITE ' + JSON.stringify({ prueba: 'edicionlimite', resultado: 'FALLO', error: String(e && e.message) })); console.error(e && e.stack); save(); process.exit(1); });
