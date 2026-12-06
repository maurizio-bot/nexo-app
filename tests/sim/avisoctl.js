// AVISO DE GRUPO SIN MENSAJE (diag. del dueño 05-12 19:05): las builds ≤ 3224 mandan el pedido oculto del grupo «mándame el estado»
// (gs:1 sin texto, q:1) CON la marca de mensaje nuevo; con la app del otro cerrada o dormida, su parte nativa avisa «Mensaje nuevo» en
// el grupo, y al despertar la app lo descarta como control: el aviso se quedaba (y contaba como no leído). El emisor ya va oculto
// (c81ae7f); esto es el lado del RECEPTOR: al ver que el sobre era de control, la app le dice al nativo que quite el aviso de ese msgId.
// A y B por Bluetooth, grupo aceptado. A se comporta como una build ≤ 3224 (sin la marca de callado):
//  C1  B en segundo plano con el JS DORMIDO: A le pide el estado → el nativo avisa «Mensaje nuevo» en el grupo; B despierta (sigue en
//      segundo plano), descarta el sobre como control → el aviso se quita y no cuenta como no leído.
//  C2  B en segundo plano con el JS despierto: el pedido no deja aviso (tampoco el de respaldo de los 4 s).
//  C3  contraprueba: un mensaje de verdad del grupo con B dormido SÍ deja su aviso tras despertar.
// Contraprueba: la build de antes deja el aviso de C1. Uso: node avisoctl.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const vis = {};
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => (vis[name] || 'visible') === 'hidden' });
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const has = async (p, cid, txt) => (await msgsOf(p, cid)).some((m) => !m.hidden && String(m.content).indexOf(txt) >= 0);
const statusOf = async (p, cid, txt) => { const m = (await msgsOf(p, cid)).find((x) => String(x.content).indexOf(txt) >= 0); return m ? m.status : null; };
const delivered = (st) => st === 'delivered' || st === 'read';
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);
const out = (r, code) => { console.log('AVISOCTL ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_avisoctl.txt'), logs.join('\n')); process.exit(code); };


async function newGroup(A, name) {
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = name; gnm.dispatchEvent(new A.win.Event('input'));
  const before = Object.keys(A.win.bleInterface.groups.list);
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  return Object.keys(A.win.bleInterface.groups.list).find((k) => before.indexOf(k) < 0);
}
const inList = (p, gid) => p.win.bleInterface.groups.all().some((g) => g.id === gid);
const rowsInv = (p) => { p.win.bleInterface.renderRequests(); return Array.from(p.win.document.querySelectorAll('#ble-requests-list .ble-group-invite')); };
async function sendGroup(A, gid, txt) { if (A.win.NEXO_openGroupChat) A.win.NEXO_openGroupChat(gid); await sleep(600); typeSend(A, txt); await sleep(300); await closeChat(A); }
const grpHas = async (p, gid, re) => (await msgsOf(p, gid)).some((m) => re.test(String(m.content)));

(async () => {
  const r = { prueba: 'avisoctl', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) out(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }), 1);
  await openChat(A, idB); typeSend(A, 'hola B'); await sleep(1500);
  r.emparejados_s = await waitFor(() => has(B, idA, 'hola B'), 30000);
  await closeChat(A);
  const gid = await newGroup(A, 'Familia');
  r.invitado_s = await waitFor(() => !!B.win.bleInterface.groups.get(gid), 60000);
  const acc = rowsInv(B).find((x) => /Familia/.test(x.textContent));
  click(B.win, acc && acc.querySelector('.grp-inv-accept')); await sleep(500);
  r.aceptado_s = await waitFor(() => grpHas(A, gid, /Se unió al grupo/), 40000);
  await sleep(3000);
  // A como una build ≤ 3224: lo interno del grupo sin la marca de callado (q:1 del sobre de fuera)
  const viejo = { add() {}, has() { return false; }, delete() {}, size: 0, values() { return [][Symbol.iterator](); } };
  A.win.bleInterface._quietOut = viejo;
  const G = A.win.bleInterface.groups;
  const pide = () => { G._syncAt = new Map(); G._askState(gid, idB); };
  const toBg = () => { vis.B = 'hidden'; nB.setAppActive(false); B.win.document.dispatchEvent(new B.win.Event('visibilitychange')); };
  const toFg = () => { vis.B = 'visible'; nB.setAppActive(true); B.win.document.dispatchEvent(new B.win.Event('visibilitychange')); };
  const cuenta = () => { const n = nB.notifications.get(gid); return n ? n.base + n.ids.size : 0; };
  const bUnread = () => { const g = B.win.bleInterface.groups.get(gid); return g ? (g.unreadCount || 0) : -1; };

  // ---------- C1: JS dormido → el nativo avisa; al despertar, la app lo quita ----------
  toBg(); await sleep(400); nB.setFrozen(true);
  const n1 = nB.notifLog.length;
  pide();
  r.C1_nativo_avisa_s = await waitFor(() => msgNotifs(nB, gid, n1).length > 0, 20000);
  r.C1_cuenta_antes = cuenta();
  nB.setFrozen(false);
  r.C1_quitado_s = await waitFor(() => !nB.notifications.has(gid), 15000);
  await sleep(1500);
  r.C1_cuenta_despues = cuenta();
  r.C1_no_leidos_app = bUnread();
  r.C1_ok = r.C1_nativo_avisa_s !== null && r.C1_cuenta_antes === 1 && r.C1_quitado_s !== null && r.C1_cuenta_despues === 0 && r.C1_no_leidos_app === 0;

  // ---------- C2: JS despierto en segundo plano → ni aviso ni el de respaldo ----------
  const n2 = nB.notifLog.length;
  await sleep(1200); pide();
  await sleep(7000);
  r.C2_avisos = msgNotifs(nB, gid, n2).length;
  r.C2_ok = r.C2_avisos === 0 && cuenta() === 0;

  // ---------- C3 (contraprueba): un mensaje de verdad con B dormido sí queda avisado ----------
  nB.setFrozen(true);
  const n3 = nB.notifLog.length;
  await sendGroup(A, gid, '[C3] de verdad');
  r.C3_nativo_avisa_s = await waitFor(() => msgNotifs(nB, gid, n3).length > 0, 30000);
  nB.setFrozen(false);
  r.C3_guardado_s = await waitFor(() => grpHas(B, gid, /\[C3\]/), 20000);
  await sleep(2000);
  r.C3_cuenta = cuenta();
  r.C3_ok = r.C3_nativo_avisa_s !== null && r.C3_guardado_s !== null && r.C3_cuenta === 1;
  toFg(); await sleep(500);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  const ok = r.C1_ok && r.C2_ok && r.C3_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  out(r, ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); out({ prueba: 'avisoctl', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") }, 1); });
