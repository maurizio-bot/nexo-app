// F-90 (dueño 23-12): BLOQUEAR es silencioso y completo. A bloquea a B; los dos comparten un grupo. Con Bluetooth y con internet:
//  S1  lo que A tenía pendiente para B no sale mientras lo tiene bloqueado, y abrir su chat no manda nada;
//  S2  lo que B escribe (corto y largo) no entra y B no recibe ninguna respuesta de A;
//  S3  B llama: en A no suena; en B, «Sonando…» y después «No contesta»;
//  S4  en el grupo todo sigue igual en los dos sentidos;   S5  por internet, igual que S2 y S3;
//  S6  al desbloquear: lo de mientras no entra ni se confirma; lo pendiente de A sale; lo nuevo va y viene con ✓✓;
//  S7  con la app de A cerrada después de desbloquear: lo de mientras ni avisa ni se confirma.
// Imprime BLOQUEOMUDO {json} y escribe last_logs_bloqueomudo.txt. Uso: node bloqueomudo.js <dir_build>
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bloqueomudo.txt'), logs.join('\n'));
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

(async () => {
  const r = { prueba: 'bloqueomudo', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b');
  for (const p of [A, B]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.idOtro = idB; B.idOtro = idA;
  const fin = (code) => { save(); console.log('BLOQUEOMUDO ' + JSON.stringify(r)); process.exit(code); };
  B.win.bleInterface.togglePanel(); const ok0 = await addFound(B, 'A'); B.win.bleInterface.togglePanel();
  if (!ok0) { Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }); fin(1); }
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000);
  r.internet_s = await waitFor(() => online(A) && online(B) && !!(B.win.bleInterface.net.state.peerPres || {})[idA], 60000);
  // un grupo en común
  await closeChat(A); A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Los dos'; gnm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_s = await waitFor(() => !!B.win.bleInterface.groups.get(gid), 60000);
  await closeChat(A);
  sendText(B, 'sin leer'); r.sin_leer_s = await waitFor(async () => entregado(await stOf(B, idA, 'sin leer')), 20000);
  // A escribe sin ningún camino: queda pendiente; entonces bloquea a B
  const lejos = () => { radio.block(A.native, B.native); [A, B].forEach((p) => p.win.bleInterface.net.tick()); };
  lejos(); [A, B].forEach(corta); await waitFor(() => !online(A) && !online(B), 10000);
  const mA = 'msg' + Date.now() + 'pend';
  await A.win.vaultAppendMessage(idB, { msgId: mA, messageId: mA, contactNexoId: idB, content: 'pendiente de A', _own: true, status: 'pending', timestamp: Date.now() });
  r.base_ok = r.hablan_s !== null && r.internet_s !== null && r.grupo_s !== null && r.sin_leer_s !== null;
  if (!r.base_ok) { r.resultado = 'FALLO'; fin(1); }
  const pk0 = A.win.bleInterface.net.state.presK;
  A.win.__nexoBlock.set(idB, true); await sleep(1000);
  escucha(B);

  // ---------- S1 ----------
  radio.unblock(A.native, B.native); await abre(A, idB); await sleep(15000);
  r.S1_cerca = B.win.bleInterface.linkOf(idA);
  r.S1_salio = await has(B, idA, 'pendiente de A'); r.S1_estado = await stOf(B, idA, 'sin leer');
  r.S1_ok = !!r.S1_cerca && !r.S1_salio && r.S1_estado === 'delivered';
  await closeChat(A);

  // ---------- S2 ----------
  const largo = 'largo ' + 'texto de B '.repeat(300) + 'fin';
  const mudo = async (corto, lg) => {
    sendText(B, corto); await sleep(500); sendText(B, lg); await sleep(12000);
    const i1 = await idOf(B, idA, corto), i2 = await idOf(B, idA, lg);
    return { entro: (await has(A, idB, corto)) || (await has(A, idB, lg)), st: [await stOf(B, idA, corto), await stOf(B, idA, lg)], ids: !!i1 && !!i2, resp: B.resp.filter((x) => x[1] === i1 || x[1] === i2).map((x) => x[0]) };
  };
  const mudoOk = (x) => x.ids && !x.entro && !x.st.some(entregado) && !x.resp.length;
  r.S2 = await mudo('corto de B', largo);
  // lo que B manda a otra persona a través de A no cambia: A lo recoge para reenviarlo
  const idP = 'msg' + Date.now() + 'puente'; A.win.bleInterface.ackSystem.processIncomingFragment({ deviceId: 'BB:BB:BB:BB:BB:02', content: JSON.stringify({ v: 1, t: 'c', m: idP, i: 0, n: 3, d: 'E2:x', fr: idB, dt: 'nxcccccccc', hp: 1 }) });
  r.S2_puente = A.win.bleInterface.ackSystem.incomingBuffers.has(idP); A.win.bleInterface.ackSystem.dropAssembly(idP);
  r.S2_ok = mudoOk(r.S2) && r.S2_puente;

  // ---------- S3 ----------
  r.S3 = await llama(B, A); r.S3_ok = r.S3.ok;

  if (process.env.BM_CERCA === '1') { r.resultado = r.S1_ok && r.S2_ok && r.S3_ok ? 'OK' : 'FALLO'; fin(r.resultado === 'OK' ? 0 : 1); } // solo S1 a S3 (al depurar)

  // ---------- S4 ----------
  const enGrupo = async (p, q, t) => { p.win.NEXO_openGroupChat(gid); await sleep(600); sendText(p, t); const s = await waitFor(() => has(q, gid, t), 40000); const d = await waitFor(async () => entregado(await stOf(p, gid, t)), 20000); await closeChat(p); return s !== null && d !== null; };
  r.S4_a_b = await enGrupo(A, B, 'grupo de A'); r.S4_b_a = await enGrupo(B, A, 'grupo de B'); r.S4_ok = r.S4_a_b && r.S4_b_a;

  // ---------- S5 ----------
  [A, B].forEach(vuelve); lejos(); await waitFor(() => online(A) && online(B), 20000); await sleep(8000);
  r.S5_grupo = (await enGrupo(A, B, 'grupo por red de A')) && (await enGrupo(B, A, 'grupo por red de B'));
  await abre(B, idA);
  r.S5 = await mudo('corto por red', 'red ' + largo);
  r.S5_llamada = await llama(B, A);
  const pk1 = A.win.bleInterface.net.state.presK;
  r.S5_llave = pk1 !== pk0; r.S5_llave_en_B = (B.win.bleInterface.net.state.peerPres || {})[idA] === pk1;
  r.S5_ok = r.S5_grupo && mudoOk(r.S5) && r.S5_llamada.ok && r.S5_llave && !r.S5_llave_en_B;

  // ---------- S6 ----------
  await sleep(11000); // el margen de reloj de bloqueo.js
  radio.unblock(A.native, B.native); [A, B].forEach(corta); await waitFor(() => A.win.bleInterface.linkOf(idB) === 'bluetooth', 40000); await sleep(3000);
  A.win.__nexoBlock.set(idB, false); // con el enlace ya listo y sin tocar nada más
  r.S6_pendiente_s = await waitFor(() => has(B, idA, 'pendiente de A'), 20000);
  const viejos = ['corto de B', largo, 'corto por red', 'red ' + largo];
  const callados = async () => { for (const t of viejos) if ((await has(A, idB, t)) || entregado(await stOf(B, idA, t))) return false; return true; };
  try { B.win.bleInterface._resendPendingMessages(idA); B.win.bleInterface.ackSystem.sendSessionSync(B.win.bleInterface._resolveDeviceIdForNexoId(idA), idA); } catch (e) {}
  await sleep(12000);
  r.S6_callados = await callados();
  sendText(B, 'nuevo de B'); await abre(A, idB); sendText(A, 'nuevo de A');
  r.S6_nuevo_s = await waitFor(async () => entregado(await stOf(B, idA, 'nuevo de B')) && entregado(await stOf(A, idB, 'nuevo de A')), 40000);
  await sleep(6000); r.S6_callados_despues = await callados();
  r.S6_ok = r.S6_callados && r.S6_nuevo_s !== null && r.S6_pendiente_s !== null && r.S6_callados_despues;

  // ---------- S7 ----------
  await closeChat(A); [A, B].forEach(corta); await sleep(1000);
  try { A.win.bleInterface.net._closeAll(); } catch (e) {} A.win.close(); A.native.destroyActivity(); await sleep(1500);
  const n7 = A.native.notifLog.length, m7 = await own(B, idA, 'corto de B'), i7 = m7.msgId || m7.messageId;
  try { await Promise.race([B.win.bleInterface.ackSystem.sendWithRetry(B.win.bleInterface._resolveDeviceIdForNexoId(idA), 'corto de B', i7, m7.seq, { to: idA }).catch(() => {}), sleep(8000)]); } catch (e) {}
  await sleep(4000);
  sendText(B, 'con A cerrada');
  r.S7_vivo_s = await waitFor(async () => entregado(await stOf(B, idA, 'con A cerrada')), 20000); // el nativo de A sí confirma lo nuevo
  r.S7_estado = await stOf(B, idA, 'corto de B');
  r.S7_avisos = A.native.notifLog.slice(n7).filter((x) => x.msgId === i7).length;
  r.S7_ok = r.S7_vivo_s !== null && !entregado(r.S7_estado) && r.S7_avisos === 0;

  const ok = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'].every((k) => r[k + '_ok']);
  r.resultado = ok ? 'OK' : 'FALLO';
  fin(ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); save(); console.log('BLOQUEOMUDO ' + JSON.stringify({ prueba: 'bloqueomudo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); process.exit(1); });
