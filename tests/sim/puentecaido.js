// F-195: el puente que me llevaba al otro se queda sin internet, y yo tengo internet: lo mío no espera a que ese puente vuelva.
// A y C no se conocen; B conoce a los dos y crea un grupo con ellos. B se queda sin internet y A y C aceptan y se escriben en el acto,
// cuando su única ruta conocida pasa aún por B. Todo SOLO por internet.
// Uso: node puentecaido.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onInviteLink', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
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
  const r = { prueba: 'puentecaido', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c');
  const all = [A, B, C];
  all.forEach((p) => { radio.add(p.native); p.native.load(); });
  radio.block(A.native, C.native); // A y C no se ven nunca de cerca
  await Promise.all(all.map((p) => boot(p)));
  const [idA, idB, idC] = all.map((p) => p.win.bleInterface.localNexoId.toLowerCase());
  const fin = async (ok) => {
    r.resultado = ok ? 'OK' : 'FALLO';
    console.log('PUENTECAIDO ' + JSON.stringify(r)); logs.push('RESULTADO ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_puentecaido.txt'), logs.join('\n'));
    process.exit(ok ? 0 : 1);
  };
  let paired = true;
  for (const q of [A, C]) { B.win.bleInterface.togglePanel(); paired = (await addFound(B, q.name)) && paired; B.win.bleInterface.togglePanel(); await sleep(500); }
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  for (const q of [A, C]) { await openChatWith(B, q.name); sendText(B, 'hola ' + q.name); await sleep(1500); await openChatWith(q, 'B'); sendText(q, 'hola B'); await sleep(1500); await closeChat(q); }
  await closeChat(B);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) radio.block(all[i].native, all[j].native);
  all.forEach((p) => p.win.bleInterface.net.tick());
  r.por_internet_s = await waitFor(() => [idA, idC].every((x) => B.win.bleInterface.linkOf(x) === 'internet'), 90000);
  setInterval(() => all.forEach((p) => { const b = p.win.document && p.win.document.querySelector('#nexo-copia-kwpend .copia-kw-luego'); if (b) click(p.win, b); }), 100);

  const gA = A.win.bleInterface.groups, gB = B.win.bleInterface.groups, gC = C.win.bleInterface.groups;
  // Crear un grupo con la hoja de siempre, eligiendo por nombre
  const crea = async (nombre, quienes) => {
    const antes = Object.keys(gB.list);
    B.win.NEXO_newGroupWith(); await sleep(400);
    const h = B.win.document.getElementById('nexo-group-sheet');
    h.querySelectorAll('.nexo-pick-row').forEach((f) => { const cb = f.querySelector('input'); cb.checked = quienes.some((q) => f.textContent.trim() === q || f.textContent.trim().endsWith(q)); cb.dispatchEvent(new B.win.Event('change')); });
    const nm = h.querySelector('#nexo-group-name'); nm.value = nombre; nm.dispatchEvent(new B.win.Event('input'));
    click(B.win, h.querySelector('#nexo-group-create')); await sleep(600);
    return Object.keys(gB.list).find((k) => !antes.includes(k)) || '';
  };

  // el hecho que se prueba: los dos tienen a B de puente hacia el otro, y ningún enlace propio (sin eso la prueba no diría nada)
  const ruta = (p, id) => { const h = p.win.bleInterface.relay.relayHop(id); return !!h && String(h.via).toLowerCase() === idB; };
  const directo = (p, id) => p.win.bleInterface.net.canReach(id);
  r.rutas_s = await waitFor(() => ruta(A, idC) && ruta(C, idA), 60000);
  // en cuanto a cada uno le llega la invitación, B pierde internet y ese mismo instante acepta y escribe
  const pon = (p, g, id, txt) => new Promise((ok) => { const t = setInterval(() => {
    if (!g.get(gid0())) return;
    clearInterval(t); const k = gid0(), antes = ruta(p, id) && !directo(p, id);
    g.acceptInvite(k); g.sendText(k, JSON.stringify({ type: 'nexo_txt', t: txt })); ok(antes);
  }, 5); });
  const gid0 = () => Object.keys(gB.list)[0] || '';
  const listos = Promise.all([pon(A, gA, idC, 'uno de A'), pon(C, gC, idA, 'uno de C')]).then((v) => { corta(B); return v; });
  const gid = await crea('Uno', ['A', 'C']); r.tres = !!gid && gB.get(gid).members.length === 3;
  const v = await Promise.race([listos, sleep(60000)]); if (!v) return fin(false);
  r.por_el_puente = v.join(); r.sin_puente_s = await waitFor(() => !online(B), 10000);
  r.a_C_s = await waitFor(() => has(C, gid, 'uno de A'), 45000);
  r.a_A_s = await waitFor(() => has(A, gid, 'uno de C'), 20000);

  await sleep(1500);
  const veces = async (p, txt) => (await p.win.vaultLoadMessages(gid)).filter((m) => !m._own && vis(m.content).trim() === txt).length;
  r.una_vez = (await veces(C, 'uno de A')) === 1 && (await veces(A, 'uno de C')) === 1;
  r.una_copia = ['A', 'C'].every((n) => { const ids = logs.filter((l) => l.includes('[' + n + ']') && l.includes('sale también directo')).map((l) => (/\] (\S+) espera/.exec(l) || [])[1]); return ids.length > 0 && new Set(ids).size === ids.length; });
  const mal = Object.keys(r).filter((k) => r[k] === null || r[k] === undefined || r[k] === false);
  if (mal.length) r.mal = mal;
  await fin(!mal.length);
})().catch((e) => { console.log('PUENTECAIDO ' + JSON.stringify({ prueba: 'puentecaido', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_puentecaido.txt'), logs.join('\n')); process.exit(1); });
