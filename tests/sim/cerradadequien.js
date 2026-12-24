// Avisos con la app CERRADA de lo que llega por otro teléfono. Dos teléfonos por Bluetooth; A cierra la app y B le manda por el camino dirigido:
//  L1  la llamada de un contacto suena, una vez, con su nombre;            L2  su texto largo avisa con su nombre;
//  L3  de un contacto bloqueado no suena ni avisa nada;                    L4  lo que no dice bien quién lo manda no suena ni avisa;
//  L5  un contacto con la versión anterior: su llamada sigue sonando; varias seguidas suenan una vez y el resto queda como aviso;
//  L6  con todos los contactos al día, lo que llega sin decir de quién es queda como aviso, sin sonar como llamada;
//  L7  por un teléfono de en medio (C), la llamada suena igual, con su nombre.
// Imprime CERRADADEQUIEN {json} y escribe last_logs_cerradadequien.txt. Uso: node cerradadequien.js <dir_build>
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_cerradadequien.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

(async () => {
  const r = { prueba: 'cerradadequien' }, ok = {};
  const fin = (error) => {
    const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error');
    save(); console.log('CERRADADEQUIEN ' + JSON.stringify(Object.assign(r, { ok, mal, error, resultado: mal.length ? 'FALLO' : 'OK' }))); process.exit(mal.length ? 1 : 0);
  };
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, noNet: true, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b');
  for (const p of [A, B]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  B.win.bleInterface.togglePanel(); const ok0 = await addFound(B, 'A'); B.win.bleInterface.togglePanel(); if (!ok0) return fin('no empareja');
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  if (await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000) === null) return fin('no hablan');
  await closeChat(B); await closeChat(A);
  const nA = A.native, bi = B.win.bleInterface, ack = bi.ackSystem;
  const enlace = () => bi._resolveDeviceIdForNexoId(idA);
  const LARGO = 'texto largo '.repeat(60);
  // B manda por el camino dirigido (con destino), con las piezas de la app; quien = lo que pone de remitente (sin ponerlo, lo de la app)
  const deVerdad = bi.sealedFrom; let n = 0, vistos = new Set(), recibe = null;
  const oye = () => { recibe = NativePhone.prototype._closedReceive; nA._closedReceive = function (de, json) { try { const o = JSON.parse(json); if (o.i === 0) vistos.add(o.m); } catch (e) {} return recibe.call(this, de, json); }; };
  const manda = async (llamada, x) => {
    x = x || {}; const id = llamada ? 'cs' + (Date.now().toString(16) + (n++).toString(16).padStart(2, '0')).slice(-12).padStart(12, '0') : 'msg' + Date.now() + 'dq' + (n++);
    if (llamada) (bi._callOut = bi._callOut || new B.win.Set()).add(id);
    bi.sealedFrom = 'quien' in x ? () => Promise.resolve(x.quien) : deVerdad;
    const sello = bi._selloOculto; if (x.anterior) bi._selloOculto = () => Promise.resolve('');
    ack.sendChunkedMessage(enlace(), LARGO, { dst: idA }, id).catch(() => {});
    const llego = await waitFor(() => vistos.has(id), 20000); await sleep(1500);
    bi.sealedFrom = deVerdad; bi._selloOculto = sello;
    const l = nA.notifLog.filter((z) => z.msgId === id || z.offer === id);
    return { llego: llego !== null, suena: l.filter((z) => z.call).length, avisos: l.filter((z) => !z.call && !z.missedCall).length, de: l.map((z) => z.chatId).join(), nombre: l.map((z) => z.name).join() };
  };
  const nada = (c) => c.llego && !c.suena && !c.avisos;
  let ls = [];
  const cierra = async () => { ls = Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]); A.win.close(); nA.destroyActivity(); await sleep(1000); oye(); };
  const abre2 = async () => { nA._closedReceive = NativePhone.prototype._closedReceive; nA.load(); await boot(A, ls); if (await waitFor(() => bi._bleReadyFor(idA), 40000) === null) throw new Error('no vuelve el enlace'); await sleep(1500); };
  const alDia = async (si) => { // lo que A sabe de la versión de B
    const w = A.win, c = w.bleInterface.getBLEContacts().find((z) => String(z.nexoId).toLowerCase() === idB); if (si) c.so = c.publicKey; else delete c.so;
    w.dispatchEvent(new w.CustomEvent('nexo:ble:contactsSaved', { detail: {} })); await sleep(300); };

  r.sabe = (await waitFor(() => { const c = A.win.bleInterface.getBLEContacts().find((z) => String(z.nexoId).toLowerCase() === idB); return !!(c && c.so && c.so === c.publicKey); }, 20000)) !== null; ok.L0_sabe_la_version = r.sabe && nA.sinSello === false;
  await alDia(true); await cierra();
  r.L1 = await manda(true); ok.L1_suena_con_nombre = r.L1.suena === 1 && r.L1.de === idB && r.L1.nombre === 'B';
  r.L2 = await manda(false); ok.L2_avisa_con_nombre = r.L2.avisos === 1 && !r.L2.suena && r.L2.de === idB;
  r.L4 = [await manda(true, { quien: 'nadie' }), await manda(false, { quien: 'nadie' }), await manda(true, { quien: 'nx12' })]; ok.L4_sin_quien = r.L4.every(nada);
  r.L6 = [await manda(true, { anterior: true }), await manda(true, { quien: 'sx:x', anterior: true })]; ok.L6_solo_aviso = r.L6.every((c) => c.llego && !c.suena && c.avisos === 1);

  await abre2(); A.win.__nexoBlock.set(idB, true); await sleep(1200); await cierra();
  r.L3 = [await manda(true), await manda(false)]; ok.L3_bloqueado = r.L3.every(nada);

  await abre2(); A.win.__nexoBlock.set(idB, false); await sleep(500); await alDia(false); await cierra();
  r.L5 = [await manda(true, { anterior: true }), await manda(true, { anterior: true }), await manda(true, { anterior: true })];
  ok.L5_version_anterior_suena = r.L5[0].suena === 1; ok.L5_seguidas_una_vez = r.L5.slice(1).every((c) => c.llego && !c.suena && c.avisos === 1);
  r.L5b = await manda(true); ok.L5_la_de_un_contacto_al_dia_suena = r.L5b.suena === 1 && r.L5b.de === idB;

  // C en medio: B y A dejan de verse
  await abre2(); await alDia(true);
  const C = mk('C', 'CC:CC:CC:CC:CC:03', 'c'); radio.add(C.native); C.native.load(); await boot(C);
  C.win.bleInterface.togglePanel(); const okC = (await addFound(C, 'A')) && (await addFound(C, 'B')); C.win.bleInterface.togglePanel(); if (!okC) return fin('C no empareja');
  const idC = C.win.bleInterface.localNexoId.toLowerCase();
  radio.block(A.native, B.native); await sleep(1500);
  if (await waitFor(() => bi._bleReadyFor(idC) && C.win.bleInterface._bleReadyFor(idA), 60000) === null) return fin('sin camino por C');
  await cierra(); if (await waitFor(() => C.win.bleInterface._bleReadyFor(idA), 60000) === null) return fin('C no llega a A cerrada');
  const enl = bi._resolveDeviceIdForNexoId(idC); bi._resolveDeviceIdForNexoId = () => enl;
  r.L7 = await manda(true); ok.L7_por_otro_telefono = r.L7.suena === 1 && r.L7.de === idB;
  fin();
})().catch((e) => { console.log('CERRADADEQUIEN ' + JSON.stringify({ prueba: 'cerradadequien', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); save(); process.exit(1); });
