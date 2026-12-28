// F-253 (S24 y Vivo, 28-12 02:46-02:50, prueba real del dueño): con internet propio, lo que iba a un contacto fuera de línea se le daba a un vecino
// por INTERNET que decía llegar a él: icono de puente, «2 saltos», y no lo entregó. Mi buzón está en los mismos relés: ese vecino no aporta nada.
// A, B y C son contactos, solo por internet. C se apaga y B sigue diciendo que llega a él por internet.
//  K1 A conoce esa ruta (sin eso no se prueba nada);  K2 el texto de A va al buzón de C, no a B;  K3 el icono no es el de puente;
//  K4 B se va y C se enciende: le llega una vez, y A tiene su ✓✓;
//  K5 si B llega a C de cerca (Bluetooth o Wi-Fi), sigue siendo su puente;  K6 si además lo ofrece otro que llega de cerca, por ese;
//  K7 para archivos la ruta sigue;  K8 sin buzón (A sin internet propio), también.
// Uso: node vecinonet.js [dir_build]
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
  const r = { prueba: 'vecinonet' }, ok = {};
  const fin = (error) => {
    const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error');
    fs.writeFileSync(path.join(__dirname, 'last_logs_vecinonet.txt'), logs.join('\n'));
    console.log('VECINONET ' + JSON.stringify(Object.assign(r, { ok, mal, error, resultado: mal.length ? 'FALLO' : 'OK' }))); process.exit(mal.length ? 1 : 0);
  };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2]; RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c'), all = [A, B, C];
  all.forEach((p) => { radio.add(p.native); p.native.load(); });
  await Promise.all(all.map((p) => boot(p)));
  const [idA, idB, idC] = all.map((p) => p.win.bleInterface.localNexoId.toLowerCase());
  for (const [p, q] of [[B, A], [B, C], [A, C]]) {
    p.win.bleInterface.togglePanel(); const si = await addFound(p, q.name); p.win.bleInterface.togglePanel(); if (!si) return fin('no empareja');
    await openChatWith(p, q.name); sendText(p, 'hola ' + q.name); await sleep(1200); await openChatWith(q, p.name); sendText(q, 'hola ' + p.name); await sleep(1200); await closeChat(q); await closeChat(p);
  }
  [[A, B], [A, C], [B, C]].forEach(([x, y]) => radio.block(x.native, y.native));
  all.forEach((p) => p.win.bleInterface.net.tick());
  const a = A.win.bleInterface, rel = a.relay;
  if (await waitFor(() => a.linkOf(idB) === 'internet' && a.linkOf(idC) === 'internet', 90000) === null) return fin('sin internet entre ellos');
  // B sigue anunciando a C (en la calle, su lista tarda minutos en ponerse al día). Sale por su enlace de internet de verdad y A lo lee como siempre
  const rb = B.win.bleInterface.relay; let porNet = true; rb._advertise = () => {};
  const anuncia = () => { const dev = rb.neighbors.get(idA); if (dev && B.win.bleInterface) rb.ble._sendMessageNative(dev, JSON.stringify({ v: 1, type: 'rt', from: idB, r: { [idC]: 1 }, d: [], i: porNet ? [idC] : [], ts: Date.now() }), null).catch(() => {}); };
  const reloj = setInterval(anuncia, 1500);
  corta(C); await sleep(1500); { const p = a.net.peers.get(idC); p.lastRx = Date.now() - 200000; a.net.tick(); } // 150 s sin oírlo (net_link_shared UP_MS), sin esperarlos aquí
  if (await waitFor(() => !a.net.canReach(idC) && !rel.neighbors.has(idC), 20000) === null) return fin('A no ve a C fuera');
  const ruta = () => rel.routes.get(idC);
  ok.K1_conoce_la_ruta = (await waitFor(() => ruta() && ruta().via === idB && ruta().net === true, 20000)) !== null && a.net.online() && a.net.mailboxOk(idC);
  const desde = logs.length;
  r.enlace = a.linkOf(idC); ok.K3_icono = r.enlace !== 'jump';
  await openChatWith(A, 'C'); sendText(A, 'para cuando vuelvas');
  await waitFor(() => logs.slice(desde).some((l) => /\[A\].*(al buzón de internet de|\[JUMP\] Enviando)/.test(l)), 20000); await sleep(1500);
  const nuevos = logs.slice(desde).filter((l) => l.includes('[A]'));
  ok.K2_al_buzon = nuevos.some((l) => /al buzón de internet de/.test(l)) && !nuevos.some((l) => /\[JUMP\] Enviando/.test(l));
  ok.K7_archivos = !!rel.nextHop(idC); // el camino sigue ahí para quien lo necesite
  const on = a.net.mailboxOk; a.net.mailboxOk = () => false; ok.K8_sin_buzon = !!rel.relayHop(idC); a.net.mailboxOk = on;
  rel._rtOffer(idC, idB, 2, Date.now(), undefined, true);
  porNet = false; anuncia(); ok.K5_de_cerca_si = (await waitFor(() => ruta() && ruta().net === false && !!rel.relayHop(idC), 10000)) !== null;
  porNet = true; anuncia(); await waitFor(() => ruta() && ruta().net === true, 10000);
  const D1 = '11:22:33:44:55:66', gs = a._getDeviceState; a._getDeviceState = function (d) { return d === D1 ? { state: 'ready_to_chat' } : gs.apply(a, arguments); }; // su enlace es Bluetooth
  rel.neighbors.set('nxcercano1', D1); rel._rtOffer(idC, 'nxcercano1', 3, Date.now(), undefined, false);
  const h6 = rel.relayHop(idC); r.K6 = h6 && h6.via; ok.K6_el_que_llega_de_cerca = r.K6 === 'nxcercano1'; a._getDeviceState = gs; rel.neighbors.delete('nxcercano1'); rel._rtAlts.get(idC).delete('nxcercano1');
  clearInterval(reloj); corta(B); await sleep(500); vuelve(C);
  r.llega_s = await waitFor(() => has(C, idA, 'para cuando vuelvas'), 60000);
  r.ok_s = await waitFor(async () => /delivered|read/.test(String(await stOf(A, idC, 'para cuando vuelvas'))), 30000); await sleep(1000);
  r.veces = (await C.win.vaultLoadMessages(idA)).filter((m) => !m._own && vis(m.content).trim() === 'para cuando vuelvas').length;
  ok.K4_llega_una_vez = r.llega_s !== null && r.ok_s !== null && r.veces === 1;
  fin();
})().catch((e) => { console.log('VECINONET ' + JSON.stringify({ prueba: 'vecinonet', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_vecinonet.txt'), logs.join('\n')); process.exit(1); });
