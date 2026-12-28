// F-251 (S24 3981, 28-12: 99 «ACK timeout» y 74 «Contacto no disponible» en un día): lo que va POR UN PUENTE a un teléfono con la app cerrada o
// congelada nunca se confirmaba: su nativo no lo guardaba ni lo decía, y el puente lo repetía 24 h y lo tiraba. A y B son contactos y no se
// alcanzan; C, en medio, es contacto de los dos. A tiene la app cerrada (o congelada, con --congelada). Solo Bluetooth. B escribe un texto corto y uno largo:
//  P1  A los guarda sin abrir la app y C deja de tenerlos en su cola;  P2  C no apunta ni un «No se pudo reenviar»;  P3  A avisa, con el nombre de B;
//  P4  C y B se van: al abrir A la app, los dos textos están, una vez cada uno;  P5  al volver a verse, B tiene su ✓✓ en los dos;
//  P6  por C no pasa a la vista quién escribe.
// Uso: node porpuentecerrada.js <dir_build> [--congelada]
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
const entregado = (s) => s === 'delivered' || s === 'read';
const CONG = process.argv.includes('--congelada');

(async () => {
  const r = { prueba: 'porpuentecerrada', caso: CONG ? 'congelada' : 'cerrada' }, ok = {};
  const fin = (error) => {
    const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error');
    fs.writeFileSync(path.join(__dirname, 'last_logs_porpuentecerrada' + (CONG ? '_congelada' : '') + '.txt'), logs.join('\n'));
    console.log('PORPUENTECERRADA ' + JSON.stringify(Object.assign(r, { ok, mal, error, resultado: mal.length ? 'FALLO' : 'OK' }))); process.exit(mal.length ? 1 : 0);
  };
  const radio = new Radio();
  const mk = (n, x) => ({ name: n, noNet: true, native: new NativePhone(n, [x, x, x, x, x, '0' + (x.charCodeAt(0) - 64)].join(':'), Object.assign({}, base, { wifi: null, noL2: true })) });
  const A = mk('A', 'AA'), B = mk('B', 'BB'), C = mk('C', 'CC');
  for (const p of [A, B, C]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B), boot(C)]);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idB = id(B), idC = id(C);
  C.win.bleInterface.togglePanel(); const okC = (await addFound(C, 'A')) && (await addFound(C, 'B')); C.win.bleInterface.togglePanel(); if (!okC) return fin('C no empareja');
  B.win.bleInterface.togglePanel(); const okB = await addFound(B, 'A'); B.win.bleInterface.togglePanel(); if (!okB) return fin('no empareja');
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  if (await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000) === null) return fin('no hablan');
  await closeChat(A);
  if (await waitFor(() => { const c = B.win.bleInterface.getBLEContacts().find((z) => String(z.nexoId).toLowerCase() === idA); return !!(c && c.ss) && A.native.ackKeys && A.native.ackKeys.has(idB); }, 30000) === null) return fin('sin claves');
  radio.block(A.native, B.native);
  const listo = () => B.win.bleInterface._bleReadyFor(idC) && C.win.bleInterface._bleReadyFor(idA);
  if (await waitFor(listo, 60000) === null) return fin('sin camino por C');
  let ls = Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]);
  if (CONG) { A.native.setAppActive(false); A.native.setFrozen(true); const bi = A.win.bleInterface; A.win.clearInterval(bi._supervisorTimer); bi._supervisorTimer = null; }
  else { A.win.close(); A.native.destroyActivity(); }
  await sleep(1500);
  if (await waitFor(listo, 60000) === null) return fin('C no llega a A sin la app');
  const visto = [], antes = A.native.notifLog.length, pre = C.win.bleInterface._prePayload.bind(C.win.bleInterface); // lo que lee la app de C
  C.win.bleInterface._prePayload = (d) => { visto.push(String((d && (d.content || d.data)) || '')); return pre(d); };
  const desde = logs.length, CORTO = 'corto por el puente', LARGO = ('largo por el puente ' + 'x'.repeat(30) + ' ').repeat(40).trim();
  sendText(B, CORTO); await sleep(300); sendText(B, LARGO);
  const cola = () => C.win.bleInterface.relay.queue.filter((q) => q.dst === idA);
  let pasaron = 0; const mira = setInterval(() => { pasaron = Math.max(pasaron, cola().length); }, 20);
  const tiene = () => { const l = (A.native.bgInbox || []).map((x) => JSON.parse(x.c)); return l.some((o) => o.type === 'sx' && !o.q) && l.some((o) => o.t === 'c' && o.n === l.filter((z) => z.m === o.m).length); };
  r.P1_s = await waitFor(() => tiene() && pasaron > 0 && !cola().length, 45000); clearInterval(mira);
  ok.P1_guardado_y_C_lo_suelta = r.P1_s !== null; r.cola = cola().map((q) => q.kind + ':' + q.id); r.buzon = (A.native.bgInbox || []).length;
  if (r.P1_s === null) return fin();
  r.fallos = logs.slice(desde).filter((l) => /\[C\].*No se pudo reenviar/.test(l)).length; ok.P2_sin_fallos = r.fallos === 0;
  await sleep(4500); r.avisos = A.native.notifLog.slice(antes).filter((z) => !z.call && !z.missedCall && !z.update && z.chatId === idB).length; ok.P3_avisa_con_nombre = r.avisos === 2; r.P3 = A.native.notifLog.slice(antes).map((z) => [z.msgId, z.name, String(z.text || '').slice(0, 20)].join('|'));
  r.P6 = visto.filter((t) => t.toLowerCase().includes('"' + idB + '"') && /"(dt|to)":"/.test(t)).map((t) => t.replace(/[A-Za-z0-9+/=]{60,}/g, '…').split(idA).join('ID_A').split(idB).join('ID_B').split(idC).join('ID_C').slice(0, 260)); r.P6.forEach((t) => logs.push('P6 ' + t));
  // lo que va para A; lo que B le escribe a C («to»: C) sí dice de quién es
  ok.P6_C_no_ve_quien = visto.length > 0 && !visto.some((t) => t.toLowerCase().match(new RegExp('"(dt|to)":"' + idA + '"')) && t.toLowerCase().includes('"' + idB + '"') && /"type":"(sx|chat)"|"t":"c"/.test(t));
  // C y B se van; y si estaba congelada, Android mata el proceso
  radio.block(A.native, C.native); await sleep(500);
  if (CONG) { ls = Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]); A.win.close(); A.native.frozenQ = []; A.native.destroyActivity(); A.native.setFrozen(false); A.native.frozenQ = []; }
  A.native.setAppActive(true); A.native.load(); await boot(A, ls);
  const cuantos = async (t) => (await A.win.vaultLoadMessages(idB)).filter((m) => !m._own && vis(m.content).trim() === t).length;
  r.P4_s = await waitFor(async () => (await cuantos(CORTO)) > 0 && (await cuantos(LARGO)) > 0, 20000); await sleep(1000);
  r.P4 = [await cuantos(CORTO), await cuantos(LARGO)]; ok.P4_estan_una_vez = r.P4.join() === '1,1';
  radio.unblock(A.native, C.native); radio.unblock(A.native, B.native);
  r.P5_s = await waitFor(async () => entregado(await stOf(B, idA, CORTO)) && entregado(await stOf(B, idA, LARGO)), 60000); ok.P5_palomitas = r.P5_s !== null; r.P5 = (await B.win.vaultLoadMessages(idA)).filter((m) => m._own).map((m) => String(m.content).slice(0, 24) + '|' + m.status);
  fin();
})().catch((e) => { console.log('PORPUENTECERRADA ' + JSON.stringify({ prueba: 'porpuentecerrada', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_porpuentecerrada.txt'), logs.join('\n')); process.exit(1); });
