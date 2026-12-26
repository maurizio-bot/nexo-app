// F-104: «Bloquear» en la solicitud de un desconocido, de cerca (solo Bluetooth, sin aceptación automática). Cada caso con su par de teléfonos:
//  C1  B tiene a A bloqueado y, además, le había pedido agregarse: A le pide a B → ni se agrega, ni se le contesta, ni sale en la bandeja;
//  C2  lo mismo con la aceptación de A a la solicitud de B que ya iba en camino;
//  C3  lo mismo cuando la aceptación llegó antes que la llave dicha de cerca (kx) y el bloqueo cae en medio;
//  C4  control: desbloqueado, la solicitud de A vuelve a entrar.
//  C5  B acepta la solicitud de A y lo bloquea en el mismo momento: la aceptación ya no sale (A no lo tiene).
//  C7  con A bloqueado, el «+» de B no manda la solicitud: ofrece «Desbloquear» y A sigue en la lista de cerca.
// Imprime SOLICITUDBLOQUEO {json} y escribe last_logs_solicitudbloqueo.txt. Uso: node solicitudbloqueo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, wifi: null, nearAutoAccept: false };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      // los avisos (toasts) que salen, para comprobarlos
      win.__toasts = [];
      const MO = win.MutationObserver;
      win.addEventListener('DOMContentLoaded', () => { try { new MO((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.textContent && n.textContent.length < 300) win.__toasts.push(n.textContent); }))).observe(win.document.body, { childList: true }); } catch (e) {} });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function tapPlus(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  const wasOpen = p.win.document.getElementById('ble-panel') && p.win.bleInterface._panelOpen;
  p.win.bleInterface.togglePanel();
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(300);
  void wasOpen;
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const nxOf = (p) => p.win.bleInterface.localNexoId.toLowerCase();
const has = (p, q) => (p.win.vaultLoadContacts ? (p.win.vaultLoadContacts() || []) : []).some((c) => String(c.nexoId || c.deviceUUID || '').toLowerCase() === nxOf(q));
const isContact = (p, q) => { try { return p.win.bleInterface._isKnownSender(nxOf(q)); } catch (e) { return has(p, q); } };
const inbox = (p) => { try { return p.win.bleInterface.pendingRequests() || []; } catch (e) { return []; } };
const outbox = (p) => { try { return JSON.parse(p.win.localStorage.getItem('nexo_req_out') || '[]'); } catch (e) { return []; } };
const toasted = (p, re) => (p.win.__toasts || []).some((x) => re.test(x));
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const plain = (c) => { try { const o = JSON.parse(c); if (o && o.type === 'nexo_txt') return o.t; } catch (e) {} return String(c || ''); };
const got = (p, from, t) => async () => (await msgsOf(p, nxOf(from))).some((m) => !m._own && plain(m.content) === t);
async function reqButton(p, fromName, which) {
  p.win.bleInterface.renderRequests();
  const rows = Array.from(p.win.document.querySelectorAll('#ble-requests-list > div'));
  const row = rows.find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === fromName);
  if (!row) return null;
  const bs = row.querySelectorAll('button');
  return which === 'ok' ? bs[0] : bs[1];
}

(async () => {
  const r = { prueba: 'solicitudbloqueo', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const bi = B.win.bleInterface, ai = A.win.bleInterface, a = nxOf(A), b = nxOf(B);
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('SOLICITUDBLOQUEO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_solicitudbloqueo.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  // lo que B le manda a A de cerca (solicitudes y respuestas) y lo que de A termina de mirar B
  const sale = []; const s0 = bi._sendNear; bi._sendNear = function (nx, k) { sale.push(k + ':' + nx); return s0.apply(this, arguments); };
  let vistos = 0; const n0 = bi._onNearReq; bi._onNearReq = function (d, p, late, proof) { const x = n0.apply(this, arguments); if (proof !== undefined && p && String(p.from).toLowerCase() === a) vistos++; return x; };
  const accs = () => sale.filter((x) => x === 'acc:' + a).length;
  const limpio = () => !isContact(B, A) && !inbox(B).some((x) => x.id === a);

  // ---- C1: B le pide a A; antes de que A conteste, B lo bloquea; A le pide a B ----
  r.C1_mas = await tapPlus(B, 'A');
  r.C1_pedida_s = await waitFor(() => inbox(A).some((x) => x.id === b), 15000);
  r.C1_kx_s = await waitFor(() => ((bi._kxPeers || new Map()).get(a) || {}).pk, 15000);
  r.C1_mi_solicitud = outbox(B).some((x) => x.id === a);
  const outB = B.win.localStorage.getItem('nexo_req_out'), inA = A.win.localStorage.getItem('nexo_req_in');
  B.win.__nexoBlock.set(a, true);
  B.win.localStorage.setItem('nexo_req_out', outB); // (la que hubiera quedado puesta, p. ej. de una versión anterior)
  let v0 = vistos; ai._sendNear(b, 'req', null);
  r.C1_llega_s = await waitFor(() => vistos > v0, 15000);
  await sleep(1500);
  r.C1_no_agrega = limpio(); r.C1_no_contesta = accs() === 0;

  // ---- C2: A acepta la que B le mandó ----
  if (isContact(B, A)) { bi.removeContact(a); await sleep(500); }
  B.win.localStorage.setItem('nexo_req_out', outB); A.win.localStorage.setItem('nexo_req_in', inA);
  v0 = vistos; ai._sendNear(b, 'acc', null);
  r.C2_llega_s = await waitFor(() => vistos > v0, 15000);
  await sleep(1500);
  r.C2_no_agrega = limpio();

  // ---- C3: la aceptación estaba guardada a la espera de su kx, y el kx llega ya bloqueado ----
  if (isContact(B, A)) { bi.removeContact(a); await sleep(500); }
  const pkA = ((bi._kxPeers || new Map()).get(a) || {}).pk;
  B.win.localStorage.setItem('nexo_req_out', JSON.stringify(JSON.parse(outB).map((x) => (x.id === a ? Object.assign({}, x, { near: 1, accPk: pkA, accOk: 1, accName: 'A' }) : x))));
  bi._nearKxArrived(a); await sleep(500);
  r.C3_no_agrega = limpio();

  // ---- C4: control ----
  if (isContact(B, A)) { bi.removeContact(a); await sleep(500); }
  B.win.localStorage.removeItem('nexo_req_out');
  B.win.__nexoBlock.set(a, false);
  ai._sendNear(b, 'req', null);
  r.C4_desbloqueado_entra_s = await waitFor(() => inbox(B).some((x) => x.id === a), 15000);

  // ---- C5 ----
  A.win.localStorage.setItem('nexo_req_out', JSON.stringify([{ id: b, at: Date.now(), name: 'B', near: 1, pk: ((ai._kxPeers || new Map()).get(b) || {}).pk || '' }]));
  const c5 = bi.acceptRequest(a); B.win.__nexoBlock.set(a, true); await Promise.resolve(c5).catch(() => {});
  await sleep(3000);
  r.C5_no_sale = !isContact(A, B);

  // ---- C7 (A sigue bloqueado de C5) ----
  if (isContact(B, A)) { bi.removeContact(a); await sleep(500); }
  B.win.localStorage.removeItem('nexo_req_out');
  r.C7_mas = await tapPlus(B, 'A'); await waitFor(() => B.win.document.getElementById('nexo-unblock-menu'), 4000);
  r.C7_ofrece = !!B.win.document.querySelector('#nexo-unblock-menu .chat-unblock') && !outbox(B).some((x) => x.id === a);
  r.C7_sigue_en_la_lista = Array.from(B.win.document.querySelectorAll('#ble-new-device > div')).some((d) => (d.querySelector('span') || {}).textContent === 'A');

  const ok = r.C7_mas && r.C7_ofrece && r.C7_sigue_en_la_lista && r.C5_no_sale && r.C1_mas && r.C1_pedida_s !== null && r.C1_kx_s !== null && r.C1_mi_solicitud && r.C1_llega_s !== null && r.C1_no_agrega && r.C1_no_contesta && r.C2_llega_s !== null && r.C2_no_agrega && r.C3_no_agrega && r.C4_desbloqueado_entra_s !== null;
  fin(ok);
})().catch((e) => { console.log('SOLICITUDBLOQUEO ' + JSON.stringify({ prueba: 'solicitudbloqueo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_solicitudbloqueo.txt'), logs.join('\n')); process.exit(1); });
