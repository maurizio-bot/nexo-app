// 30-11 (diag. S24 29-11 noche): al VOLVER a la app, todos los contactos pasaban a «fuera de internet» y 1 s después a «en línea»
// (parpadeo). Con la app oculta el JS no oye a nadie y, al volver, el primer repaso los da por caídos por un saludo viejo, antes de
// que contesten al saludo que se manda al volver. A y B solo por internet; A se oculta 3 min (su último «oí a B» queda viejo) y vuelve:
//  P1  B no pasa a «fuera de internet» al volver (ni un «ya no está en línea» en 10 s) y sigue en línea;
//      (S-22: tras rehacer los relés que se quedaron mudos, ≤ 15 s);
//  P2  si de verdad B se fue (sin internet), A lo nota igual (≤ 30 s tras el margen).
//  P3  (diag. automático 3226 05-12 16:33: 5 contactos «ya no está en línea» a la vez con la app DETRÁS y «en línea» 1 s después de
//      volver): con la app oculta la red SÍ lo da por caído si su saludo es viejo (así el envío busca Bluetooth u otro camino; el
//      diagnóstico no lo cuenta como cambio de camino: calidad.js Q14). Revierte el parche de 51ed1d8, que lo tapaba en la red.
// Contraprueba (build anterior): P1 falla.
// Uso: node volverlinea.js <dir_build>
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
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      let vis = 'visible'; p.setVis = (v) => { vis = v; try { win.document.dispatchEvent(new win.Event('visibilitychange')); } catch (e) {} };
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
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
  for (let i = 0; i < 300 && !(win.bleInterface && win.bleInterface.localNexoId); i++) await sleep(100); // 06-12: el NEXO ID llega aparte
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
const vis = (c) => { const s = String(c == null ? '' : c); if (s.charAt(0) === '{') { try { const o = JSON.parse(s); if (o && typeof o.t === 'string') return o.t; } catch (e) {} } return s; };
const own = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).find((m) => m._own && vis(m.content).trim() === text);
const has = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).some((m) => !m._own && vis(m.content).trim() === text);
const stOf = async (p, chat, text) => { const m = await own(p, chat, text); return m ? m.status : null; };
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((r) => r.muteTag(TAG(p))); }
function online(p) { p.noNet = false; relays.forEach((r) => r.wakeTag(TAG(p))); p.native.setNetwork('cell'); }

(async () => {
  const r = { prueba: 'volverlinea', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('VOLVERLINEA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await closeChat(A);
  radio.block(A.native, B.native);
  const netA = A.win.bleInterface.net;
  netA.tick(); B.win.bleInterface.net.tick();
  r.en_linea_antes = await waitFor(() => { const p = netA.peers.get(idB); return p && p.up; }, 60000) !== null;
  // A oculta 3 min: su JS no oye a nadie (el último «oí a B» queda más viejo que UP_MS)
  A.setVis('hidden'); await sleep(1500);
  // 06-12: lo viejo se fija ANTES DE CADA repaso: en jsdom el JS oculto sí oye, y con la máquina cargada el aviso de presencia o el
  // saludo de B caían entre el «viejo» y el repaso y lo refrescaban (P3 en rojo 4 de 10 con 5 a la vez). Así se mide lo que dice P3:
  // oculta y sin oír a B (si un aviso fresco llega de verdad con la app oculta, darlo en línea es lo correcto)
  const old = () => { const pB = netA.peers.get(idB); if (pB) { pB.lastRx = Date.now() - 180000; if (pB.presT) pB.presT = Date.now() - 400000; } };
  const k3 = logs.length;
  // y hasta 10 repasos: tick() toma la hora al empezar y espera al nativo; lo que B mande en ese rato (su presencia, su saludo de cada
  // minuto) cuenta como oído y con la máquina cargada caía justo ahí. Uno solo sin oírlo basta para medir P3
  for (let i = 0; i < 10 && (i < 3 || (netA.peers.get(idB) || {}).up); i++) { old(); await netA.tick(); await sleep(300); }
  r.P3_oculta_cae = !(netA.peers.get(idB) || {}).up;
  // S-22 (cobertura 3621, job 157052470465: P1_sigue_en_linea=false, falla también sola): A manda algo tras su «me voy» (la calidad del
  // camino) y B lo vuelve a ver en línea; al volver A, B no nota cambio y no le manda nada. Se fuerza siempre ese estado.
  const netB = B.win.bleInterface.net, idAenB = () => netB.peers.get(idA) || {};
  for (let i = 0; i < 40 && !idAenB().up; i++) { const pA = idAenB(); pA.lastRx = Date.now(); await netB.tick(); await sleep(250); }
  // y se deja pasar lo que B manda al verlo volver (su calidad del camino, a ~1 s): en 3621 llegó con A aún oculta y se gastó ahí
  for (let i = 0, rx = 0, callado = Date.now(); i < 80 && Date.now() - callado < 6000; i++) {
    idAenB().lastRx = Date.now(); const pB = netA.peers.get(idB) || {}; if (pB.lastRx > rx) { rx = pB.lastRx; callado = Date.now(); }
    old(); rx = Math.max(rx, pB.lastRx || 0); await netA.tick(); await sleep(250);
  }
  r.B_ve_a_A = !!idAenB().up; r.A_ve_a_B_antes = !!(netA.peers.get(idB) || {}).up;
  // Antes P1 dependía de que B mandara algo por casualidad en 10 s. Ahora, como en el teléfono: con A oculta su JS no oye (los relés se le
  // quedan mudos), B sigue dando su aviso de cada 100 s y A, al volver, comprueba los relés, los rehace y lo recoge
  relays.forEach((x) => x.sleepTag(TAG(A)));
  netB._presBusy = null; r.B_da_su_aviso = (await netB._presPublish(1, 'latido', true).catch(() => false)) !== false;
  netA._hiddenAt = Date.now() - 180000;
  old();
  relays.forEach((x) => x.wakeTag(TAG(A)));
  const k = logs.length;
  A.setVis('visible');
  r.P1_vuelve_s = await waitFor(() => (netA.peers.get(idB) || {}).up, 15000); // comprobar los relés (5 s) + rehacerlos
  await sleep(5000);
  r.P1_avisos_fuera = logs.slice(k).filter((l) => /\[A\].*ya no está en línea por internet/.test(l)).length;
  r.P1_sigue_en_linea = !!(netA.peers.get(idB) || {}).up;
  // P2: B se va de verdad (sin internet): A lo nota
  offline(B);
  const p2 = netA.peers.get(idB); if (p2) { p2.lastRx = Date.now() - 180000; if (p2.presT) p2.presT = Date.now() - 400000; } // 06-12: y su aviso de presencia
  r.P2_lo_nota_s = await waitFor(() => { netA.tick(); return !(netA.peers.get(idB) || {}).up; }, 40000);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.en_linea_antes && r.P3_oculta_cae && r.P1_avisos_fuera === 0 && r.P1_sigue_en_linea && r.P2_lo_nota_s !== null && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('VOLVERLINEA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_volverlinea.txt'), logs.join('\n'));
  await Promise.all(relays.map((x) => x.stop()));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('VOLVERLINEA ' + JSON.stringify({ prueba: 'volverlinea', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
