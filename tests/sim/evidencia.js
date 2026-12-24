// F-91 (dueño 23-12): al bloquear, «Guardar como evidencia». A bloquea a B desde la hoja de la app. Lo que B mande se guarda aparte, sin
// avisar, sin salir en el chat y sin que B note nada:
//  E0  apagada por defecto: no se guarda nada;            E1  encendida, de cerca: corto y largo, con su hora, sin ✓✓ ni respuesta;
//  E2  de cerca con la app detrás y cerrada: al abrir está, sin aviso;   E3  por internet, y con la app cerrada;
//  E4  verlo pide huella o PIN: si falla o no hay, no se ve nada;   E5  exportar: un HTML que se comprueba solo y nota cualquier cambio;
//  E6  nada en claro en localStorage ni en el registro;   E7  borrar lo quita del disco; desbloquear apaga y no borra.
// Imprime EVIDENCIA {json} y escribe last_logs_evidencia.txt. Uso: node evidencia.js <dir_build>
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_evidencia.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

// lo que A le contesta a B de un mensaje suyo (acuse, trozos recibidos o pedidos), visto desde el teléfono de B
function escucha(p) {
  const a = p.win.bleInterface.ackSystem, l = p.resp = [];
  ['_handleBlockAck', '_handleNack', 'processIncomingAck'].forEach((k) => { const o = a[k]; a[k] = function (m) { try { const x = typeof m === 'string' ? JSON.parse(m) : m; l.push([k, String(x.m || x.msgId || '')]); } catch (e) {} return o.apply(this, arguments); }; });
}
const idOf = async (p, chat, t) => { const m = await own(p, chat, t); return m && (m.msgId || m.messageId); };
async function llama(p, otro) {
  const c = p.win.bleInterface.calls, o = { suena: false, rang_s: null, fin: '' };
  p.win.NEXO_CALL_RING_MS = 14000; p.win.NEXO_CALL_NOREACH_MS = 8000; otro.native.callNotif = null;
  const h = (e) => { const d = e && e.detail; if (d && d.state === 'ended' && !o.fin) o.fin = d.reason; }; ['nexo:call', 'nexo:call:state', 'nexo:call2'].forEach((n) => p.win.addEventListener(n, h));
  const t0 = Date.now();
  c.start(p.idOtro, false).catch(() => {}); // no se espera: termina cuando el otro confirma la señal
  while (Date.now() - t0 < 20000 && c.call) { if (c.call.rang && o.rang_s === null) o.rang_s = (Date.now() - t0) / 1000; if (c.call.noReach) o.noReach = true; if (otro.win.bleInterface.calls.call || otro.native.callNotif) o.suena = true; await sleep(100); }
  o.ms = Date.now() - t0;
  if (c.call) { o.sigue = true; c.hangup(); }
  o.ok = !o.suena && o.rang_s !== null && !o.noReach && !o.sigue && o.ms > 12000;
  await sleep(1500);
  return o;
}

const txt = (e) => String((e && e.textContent) || '');
const ESC = /escribe-(\w+)/;
// la hoja de bloquear de la app; conEvid: marca la casilla
async function bloquea(p, nx, conEvid) {
  await abre(p, nx); click(p.win, p.win.document.querySelector('#chat-contact-name')); await sleep(400);
  click(p.win, p.win.document.querySelector('.nx-panel .nx-info-opt.chat-block')); await sleep(400);
  const h = p.win.document.getElementById('nexo-block-menu'), cb = h && h.querySelector('#nx-evid-on');
  const o = { hoja: !!h, casilla: !!cb, defecto: cb ? cb.checked : null };
  if (cb && conEvid) { click(p.win, cb); await sleep(100); o.aviso = txt(h.querySelector('#nx-evid-note')).length > 40; o.marcada = cb.checked; }
  click(p.win, h && h.querySelector('.chat-block')); await sleep(600);
  o.bloqueado = p.win.__nexoBlock.isBlocked(nx); await closeChat(p);
  return o;
}
const guardado = async (p, nx) => { const e = p.win.__nexoEvid; return e ? (await e.list(nx)) : []; };
const tiene = async (p, nx, t) => (await guardado(p, nx)).some((x) => String(x.text || '').indexOf(t) >= 0);

(async () => {
  const r = { prueba: 'evidencia', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b');
  for (const p of [A, B]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.idOtro = idB; B.idOtro = idA;
  const fin = (code) => { save(); console.log('EVIDENCIA ' + JSON.stringify(r)); process.exit(code); };
  B.win.bleInterface.togglePanel(); const ok0 = await addFound(B, 'A'); B.win.bleInterface.togglePanel();
  if (!ok0) { Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }); fin(1); }
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000);
  r.internet_s = await waitFor(() => online(A) && online(B) && !!(B.win.bleInterface.net.state.peerPres || {})[idA], 60000);
  if (r.hablan_s === null || r.internet_s === null) { r.resultado = 'FALLO'; fin(1); }
  await closeChat(A); await abre(B, idA);
  [A, B].forEach(corta); await waitFor(() => !online(A) && !online(B), 10000);
  escucha(B);
  const avisos0 = A.native.notifLog.length;

  // ---------- E0 ----------
  r.E0 = await bloquea(A, idB, false);
  sendText(B, 'escribe-nada'); await sleep(6000);
  r.E0.guardo = (await guardado(A, idB)).length; r.E0_ok = r.E0.hoja && r.E0.casilla && r.E0.defecto === false && r.E0.bloqueado && r.E0.guardo === 0;
  A.win.__nexoBlock.set(idB, false); await sleep(500);

  // ---------- E1 ----------
  r.E1 = await bloquea(A, idB, true);
  const largo = 'escribe-largo ' + 'amenaza número siete '.repeat(20) + 'fin-largo', t1 = Date.now();
  sendText(B, 'escribe-corto'); await sleep(500); sendText(B, largo);
  r.E1.corto_s = await waitFor(() => tiene(A, idB, 'escribe-corto'), 20000);
  r.E1.largo_s = await waitFor(() => tiene(A, idB, 'fin-largo'), 40000);
  const e1 = (await guardado(A, idB)).find((x) => /escribe-corto/.test(x.text)) || {};
  r.E1.hora = Math.abs((e1.ts || 0) - t1) < 25000 && Math.abs((e1.sent || 0) - t1) < 5000; r.E1.de = e1.from === idB && !!e1.name;
  const callado = async (...ts) => { for (const t of ts) { if ((await has(A, idB, t)) || entregado(await stOf(B, idA, t))) return false; const id = await idOf(B, idA, t); if (!id || B.resp.some((x) => x[1] === id)) return false; } return true; };
  await sleep(6000); r.E1.callado = await callado('escribe-corto', largo);
  r.E1.una_vez = (await guardado(A, idB)).filter((x) => /escribe-corto/.test(x.text)).length === 1;
  r.E1_ok = r.E1.marcada && r.E1.aviso && r.E1.corto_s !== null && r.E1.largo_s !== null && r.E1.hora && r.E1.de && r.E1.callado && r.E1.una_vez;

  // ---------- E2 ----------
  A.native.appActive = false; sendText(B, 'escribe-detras'); await sleep(7000); A.native.appActive = true;
  A.win.document.dispatchEvent(new A.win.Event('visibilitychange'));
  r.E2_detras_s = await waitFor(() => tiene(A, idB, 'escribe-detras'), 15000);
  const lsA = () => Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]); let ls = lsA();
  try { A.win.bleInterface.net._closeAll(); } catch (e) {} A.win.close(); A.native.destroyActivity(); await sleep(1500);
  const largo2 = largo.replace('escribe-largo', 'escribe-cerrada2').replace('fin-largo', 'fin-cerrada2');
  sendText(B, 'escribe-cerrada'); await sleep(1000); sendText(B, largo2); await sleep(12000);
  A.noNet = true; A.native.load(); await boot(A, ls); 
  r.E2_cerrada_s = await waitFor(() => tiene(A, idB, 'escribe-cerrada'), 20000);
  r.E2_largo_s = await waitFor(() => tiene(A, idB, 'fin-cerrada2'), 20000);
  r.E2_callado = await callado('escribe-detras', 'escribe-cerrada', largo2);
  r.E2_avisos = A.native.notifLog.length - avisos0;
  r.E2_ok = r.E2_detras_s !== null && r.E2_cerrada_s !== null && r.E2_largo_s !== null && r.E2_callado && r.E2_avisos === 0;

  // ---------- E3 ----------
  radio.block(A.native, B.native); [A, B].forEach(vuelve); await waitFor(() => online(A) && online(B), 20000); await sleep(3000);
  sendText(B, 'escribe-red'); r.E3_red_s = await waitFor(() => tiene(A, idB, 'escribe-red'), 40000);
  // lo que B puede escribir a mano: un tamaño y una hora imposibles no estropean lo guardado
  B.win.bleInterface.sendChatMessage(idA, '{"type":"attachment","attachmentType":"file","payload":"big","meta":{"name":"raro.bin","size":1e999}}', 'x1raro').catch(() => {});
  await A.win.__nexoEvid.prueba(idB, 'x2raro', 'escribe-hora rara', Date.now(), 1e20);
  r.E3_raro_s = await waitFor(async () => (await guardado(A, idB)).some((x) => x.att && x.att.name === 'raro.bin'), 20000);
  // otro que dice ser B, con otra clave: no se guarda
  await A.win.__nexoEvid.prueba(idB, 'x3falso', 'escribe-falso', Date.now(), Date.now(), 'otraclave'); r.E3_falso = await tiene(A, idB, 'escribe-falso');
  // un archivo que B deja en los relés: A lo baja sin contestar
  const arch = Buffer.from('archivo de prueba '.repeat(200)), b64 = arch.toString('base64');
  click(B.win, B.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(200);
  const inp = Array.from(B.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(inp, 'files', { configurable: true, value: [new B.win.File([arch], 'nota.txt', { type: 'text/plain' })] }); inp.dispatchEvent(new B.win.Event('change'));
  r.E3_archivo_s = await waitFor(async () => (await guardado(A, idB)).some((x) => x.kind === 'file' && x.att && A.native.files.get(x.att.f) === b64), 60000);
  r.E3_archivo_st = ((await B.win.vaultLoadMessages(idA)).filter((m) => m._own && m.attachmentType).pop() || {}).status;
  ls = lsA(); try { A.win.bleInterface.net._closeAll(); } catch (e) {} A.win.close(); A.native.destroyActivity(); await sleep(1500);
  sendText(B, 'escribe-red-cerrada'); await sleep(8000);
  A.native.load(); await boot(A, ls); r.E3_cerrada_s = await waitFor(() => tiene(A, idB, 'escribe-red-cerrada'), 60000);
  r.E3_callado = await callado('escribe-red', 'escribe-red-cerrada'); r.E3_avisos = A.native.notifLog.length - avisos0;
  r.E3_ok = r.E3_raro_s !== null && !r.E3_falso && r.E3_archivo_s !== null && !!r.E3_archivo_st && !entregado(r.E3_archivo_st) && r.E3_red_s !== null && r.E3_cerrada_s !== null && r.E3_callado && r.E3_avisos === 0;

  // ---------- E4 ----------
  const doc = A.win.document, hoja = () => doc.getElementById('nexo-evid');
  const ver = async () => { const b = hoja(); if (b) b.remove(); if (A.win.__nexoEvid) A.win.__nexoEvid.open(idB, 'B').catch(() => {}); await sleep(1200); return !!hoja() && /escribe-corto/.test(txt(hoja())); };
  A.native.opts.noBiometric = true; r.E4_sin_bloqueo = await ver(); A.native.opts.noBiometric = false;
  A.native.bioAnswer = false; r.E4_falla = await ver(); A.native.bioAnswer = true; r.E4_bien = await ver();
  r.E4_ok = !r.E4_sin_bloqueo && !r.E4_falla && r.E4_bien;

  // ---------- E5 ----------
  A.native.gallery = A.native.gallery || []; const g0 = A.native.gallery.length; A.win.confirm = () => true;
  click(A.win, hoja() && hoja().querySelector('#nx-evid-export')); await sleep(1500);
  const f = A.native.gallery[g0] || {}, html = f.base64 ? Buffer.from(f.base64, 'base64').toString('utf8') : '';
  r.E5_archivo = [f.name, f.mime, html.length];
  const comprueba = async (h) => { if (!h) return ''; const d = new JSDOM(h, { runScripts: 'dangerously', url: 'https://x.test/', beforeParse: (w) => installWebCrypto(w) }); await sleep(1500); const e = d.window.document.getElementById('res'); const s = e && e.getAttribute('data-r'); d.window.close(); return s; };
  r.E5_bien = await comprueba(html); r.E5_datos = /escribe-corto/.test(html) && html.indexOf(b64) > 0 && html.toLowerCase().indexOf(idB) >= 0;
  r.E5_tocado = await comprueba(html.replace(/escribe-corto/g, 'escribe-cortO')); r.E5_sin_red = !/https?:\/\/|src=/.test(html.replace(/http:\/\/www\.w3\.org[^"']*/g, ''));
  const edita = (h, fn) => h.replace(/(id="datos">)([\s\S]*?)(<\/script>)/, (m, a, d, c) => { const o = JSON.parse(d); fn(o); return a + JSON.stringify(o).replace(/</g, '\\u003c') + c; });
  r.E5_igual = await comprueba(edita(html, () => {})); // editarlo sin cambiar nada sigue bien
  r.E5_foto_cambiada = await comprueba(edita(html, (o) => { const i = o.list.findIndex((x) => x.att && x.att.f); delete o.list[i].att.f; o.att[i] = 'QUFBQQ=='; }));
  r.E5_cortado = await comprueba(edita(html, (o) => { o.list.pop(); o.fin.n--; o.fin.u = o.list[o.list.length - 1].h; }));
  r.E5_raros = html.indexOf('raro.bin') > 0;
  r.E5_adjunto_tocado = await comprueba(html.replace(b64, b64.slice(0, 40) + 'AAAA' + b64.slice(44)));
  r.E5_ok = r.E5_igual === 'ok' && r.E5_foto_cambiada === 'mal' && r.E5_cortado === 'mal' && r.E5_raros && r.E5_adjunto_tocado === 'mal' && r.E5_bien === 'ok' && r.E5_tocado === 'mal' && r.E5_datos && r.E5_sin_red;

  // ---------- E6 ----------
  r.E6_ls = Object.keys(A.win.localStorage).filter((k) => /escribe-/.test(A.win.localStorage.getItem(k)) || /evid/i.test(k));
  r.E6_log = logs.filter((l) => /\[A\]/.test(l) && ESC.test(l)).length;
  r.E6_ok = !r.E6_ls.length && !r.E6_log;

  // ---------- E7 ----------
  A.win.__nexoBlock.set(idB, false); await sleep(500);
  r.E7_sigue = (await guardado(A, idB)).length > 0; r.E7_apagada = !!A.win.__nexoEvid && !A.win.__nexoEvid.on(idB);
  await ver(); A.win.confirm = () => true; click(A.win, hoja() && hoja().querySelector('#nx-evid-del')); await sleep(1500);
  r.E7_archivos = Array.from(A.native.files.entries()).filter(([k, v]) => /^nexo_evida?_/.test(k)).map(([k]) => k);
  r.E7_ok = r.E7_sigue && r.E7_apagada && (await guardado(A, idB)).length === 0 && !r.E7_archivos.length;

  const ok = ['E0', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'].every((k) => r[k + '_ok']);
  r.resultado = ok ? 'OK' : 'FALLO';
  fin(ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); save(); console.log('EVIDENCIA ' + JSON.stringify({ prueba: 'evidencia', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); process.exit(1); });
