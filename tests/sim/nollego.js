// (b)7 de AREAS «Orden de trabajo» (09-12, diag. S24 c283 3251: nos.lol y nostr.mom no abrían desde el Wi-Fi del dueño y sí desde
// fuera): «A TU RELÉ X NO LLEGO». Con el reparto (SEG-3) lo de A a B va solo al par de relés de la etiqueta; si ese par no abre desde la
// red de A (y B sí lo lee), el texto quedaba pendiente sin ✓ para siempre aunque B leyera otros relés que a A sí le abren.
// Dos teléfonos solo por internet, 4 relés de prueba, B lee los 4; a A no le abren los dos del par de la etiqueta de hoy:
//  R1  A le dice a B cuáles no le abren (nl) y B pasa a escuchar lo de A en todos sus relés (también su parte nativa: rf = 0) y se lo
//      confirma (te): 3 textos de A llegan a B (roja antes: ninguno en 90 s);
//  R2  los de B a A siguen llegando;
//  R3  vuelven a abrir para A: se lo dice y B vuelve a escuchar lo de A solo en su par (el reparto no se pierde para siempre).
// --pierde (F-121, 23-12): lo primero que B le contesta a A («lo tuyo lo escucho en todos», te) se pierde (el relé dice que sí y no lo
//      entrega). Se decía UNA vez: A se quedaba publicando en el par que no le abre hasta que otra cosa hiciera saludar a B (124 s).
// --cuelga (F-285, dueño 31-12: tres sacudidas «cargando» 40 s con los dos en línea): los dos del par ni abren ni fallan (se quedan abriendo) y A escribe a
//      los 2 s: el texto llega en ≤ 8 s por otro relé que B lee, no a los 40-120 s.
// Uso: node nollego.js <dir_build> [--pierde | --cuelga]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const pierde = process.argv.includes('--pierde'), cuelga = process.argv.includes('--cuelga'); let MUDO = '';
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => 'visible' });
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      const Real = win.WebSocket;
      const tagged = (u) => { try { const x = new URL(String(u)); if (x.hostname === '127.0.0.1') { x.searchParams.set('p', p.name + '_'); return x.toString(); } } catch (e) {} return u; };
      const WS = function (u, pr) { if (p.bloq && p.bloq.has(String(u))) u = cuelga ? MUDO : 'ws://127.0.0.1:9/'; return pr ? new Real(tagged(u), pr) : new Real(tagged(u)); }; // nollego: relé que desde la red de este teléfono no abre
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
const recibidos = async (p, chat, pref) => (await p.win.vaultLoadMessages(chat)).filter((m) => !m._own && vis(m.content).indexOf(pref) === 0).length;


(async () => {
  const r = { prueba: 'nollego' + (pierde ? ' --pierde' : cuelga ? ' --cuelga' : ''), build: path.basename(buildDir) };
  const D = path.join(__dirname, '.deps/node_modules/@noble');
  const { sha256 } = await import(path.join(D, 'hashes/sha2.js'));
  const { bytesToHex } = await import(path.join(D, 'hashes/utils.js'));
  const enc = (s) => new TextEncoder().encode(s);
  const rep = (tag, u) => u.map((url) => ({ url, h: bytesToHex(sha256(enc('nexo-rep1|' + tag + '|' + url))) })).sort((a, b) => a.h < b.h ? 1 : a.h > b.h ? -1 : (a.url < b.url ? -1 : 1)).slice(0, 2).map((x) => x.url);
  const relays = [new NostrRelay(), new NostrRelay(), new NostrRelay(), new NostrRelay()];
  RELAYS = [];
  for (const x of relays) RELAYS.push(await x.start());
  if (cuelga) { const s = require('net').createServer((c) => c.on('error', () => {})); await new Promise((z) => s.listen(0, '127.0.0.1', z)); MUDO = 'ws://127.0.0.1:' + s.address().port + '/'; }
  const radio = new Radio();
  const A = { name: 'A', bloq: new Set(), native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('NOLLEGO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  radio.block(A.native, B.native);
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2500); await closeChat(A);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2500); await closeChat(B);
  const netA = A.win.bleInterface.net, netB = B.win.bleInterface.net;
  r.tk_s = await waitFor(() => !!(netB.state.peerTk && netB.state.peerTk[idA] && netA.state.peerTk && netA.state.peerTk[idB]), 30000);
  netA.tick(); netB.tick(); await sleep(2500);
  r.leeB = netB.myReads().length;
  const hoy = Array.from(netB.inTags.keys()).find((t) => netB.inTags.get(t) === idA);
  const par = hoy ? rep(hoy, RELAYS) : [];
  r.par = par.map((u) => RELAYS.indexOf(u));
  // A cambia a una red donde los dos del par no abren (B los sigue leyendo)
  if (pierde) relays.forEach((x) => x.tragaTag('p=B_'));
  par.forEach((u) => A.bloq.add(u));
  par.forEach((u) => relays[RELAYS.indexOf(u)].wss.clients.forEach((c) => { if ((c.tag || '').indexOf('p=A_') >= 0) c.terminate(); }));
  if (cuelga) { r.pre_abriendo = (await waitFor(() => par.every((u) => { const x = netA.relays.get(u); return x && !x.open && x.ws; }), 20000)) !== null; await sleep(2000); }
  else r.no_abren_s = await waitFor(() => par.every((u) => { const x = netA.relays.get(u); return x && !x.open && (x.fails || 0) >= 2; }), 40000);
  if (pierde) {
    r.B_lo_sabe_s = await waitFor(() => !netB._repFromV(idA), 60000); await sleep(3000); // B ya se lo dijo: se perdió
    r.tragados = relays.reduce((n, x) => n + (x.stats.tragados || 0), 0); r.A_no_lo_sabe = netA._repToV(idB);
    relays.forEach((x) => x.noTragaTag('p=B_'));
  }
  await openChatWith(A, ['B', 'A']); for (let i = 0; i < 3; i++) { sendText(A, 'NL-' + i); await sleep(200); } await closeChat(A);
  r.R1_llega_s = await waitFor(async () => (await recibidos(B, idA, 'NL-')) >= 3, 90000);
  r.R1_B_en_todos = typeof netB._repFromV === 'function' ? !netB._repFromV(idA) : false;
  r.R1_A_publica_en_todos = (await waitFor(() => !netA._repToV(idB), 30000)) !== null; // se espera el hecho
  r.R1 = r.R1_llega_s !== null && (!cuelga || (r.pre_abriendo && r.R1_llega_s <= 8)) && r.R1_B_en_todos && r.R1_A_publica_en_todos && (!pierde || (r.B_lo_sabe_s !== null && r.tragados > 0 && r.A_no_lo_sabe));
  await openChatWith(B, ['A', 'B']); for (let i = 0; i < 3; i++) { sendText(B, 'BN-' + i); await sleep(200); } await closeChat(B);
  r.R2_llega_s = await waitFor(async () => (await recibidos(A, idB, 'BN-')) >= 3, 60000);
  r.R2 = r.R2_llega_s !== null;
  // R3: A vuelve a una red donde abren
  A.bloq.clear();
  par.forEach((u) => { const x = netA.relays.get(u); if (x) { x.retryAt = 0; x.backoff = 2000; } });
  r.R3_vuelve_s = await waitFor(() => { netA.tick(); return typeof netB._repFromV === 'function' && netB._repFromV(idA) && netA._repToV(idB); }, 150000);
  r.R3 = r.R3_vuelve_s !== null;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  r.rutas = logs.filter((l) => /no abren desde mi red|no llega a|escucha lo mío en todos|ya llego a sus relés|ya llega a mis relés/.test(l)).map((l) => l.slice(0, 160)).slice(0, 8);
  const ok = r.R1 && r.R2 && r.R3 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('NOLLEGO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_nollego' + (pierde ? '_pierde' : cuelga ? '_cuelga' : '') + '.txt'), logs.join('\n'));
  await Promise.all(relays.map((x) => x.stop()));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('NOLLEGO ' + JSON.stringify({ prueba: 'nollego', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_nollego' + (pierde ? '_pierde' : cuelga ? '_cuelga' : '') + '.txt'), logs.join('\n')); process.exit(1); });
