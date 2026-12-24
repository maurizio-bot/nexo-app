// SEG-R 10: con la app CERRADA, alguien bloqueado no se salta el bloqueo por escribir un grupo por fuera. Dos teléfonos por Bluetooth, un grupo en
// común; A bloquea a B y cierra la app. B usa una app modificada: escribe el sobre como quiere y lo sella él mismo (los sellos valen).
//  K0  lo 1 a 1 de siempre: ni aviso, ni buzón, ni ✓✓;
//  K1  1 a 1 con un grupo que no es de A; K2 con uno de A en el que B no está; K3 largo, por trozos; K4 con «nexo_gcall» en el sobre; K5 llamada
//      con un grupo ajeno: igual que K0;
//  K6  lo de verdad del grupo en común avisa, se guarda y se confirma, corto y largo; y al abrir la app no hay nada de K0 a K5.
//  K7  B eliminado (sin bloquear): el teléfono sabe que solo comparte ese grupo (qué deja pasar entonces: BlockedContactsTest.kt).
// Imprime CERRADAGRUPO {json} y escribe last_logs_cerradagrupo.txt. Uso: node cerradagrupo.js <dir_build>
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_cerradagrupo.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

(async () => {
  const r = { prueba: 'cerradagrupo' }, ok = {};
  const fin = (error) => {
    const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error');
    save(); console.log('CERRADAGRUPO ' + JSON.stringify(Object.assign(r, { ok, mal, error, resultado: mal.length ? 'FALLO' : 'OK' }))); process.exit(mal.length ? 1 : 0);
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
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Los dos'; gnm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0], GA = A.win.bleInterface.groups;
  if (await waitFor(() => !!B.win.bleInterface.groups.get(gid), 60000) === null) return fin('sin grupo');
  try { B.win.bleInterface.groups.acceptInvite(gid); } catch (e) {}
  await closeChat(A);
  const G = B.win.bleInterface.groups, bi = B.win.bleInterface, nA = A.native;
  G.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'grupo listo' })); if (await waitFor(() => has(A, gid, 'grupo listo'), 40000) === null) return fin('el grupo no anda');
  // un grupo de A en el que B no está
  const otro = 'grotro0001', sinB = (l) => l.filter((m) => String((m && (m.nx || m.id)) || m).toLowerCase() !== idB), g0 = GA.list[gid];
  GA.list[otro] = Object.assign({}, g0, { id: otro, name: 'Sin B', members: sinB(g0.members || []) }, g0.s ? { s: Object.assign({}, g0.s, { m: sinB(g0.s.m) }) } : {});
  if (!GA.vaA(gid, idB) || GA.vaA(otro, idB)) return fin('el segundo grupo no quedó sin B');

  // la app modificada de B: el campo de más entra antes de sellar
  const pon = bi._ponSellos, extra = new Map(); bi._ponSellos = function (o, id) { if (extra.has(id)) Object.assign(o, extra.get(id)); return pon.apply(this, arguments); };
  let recibe = null; const vistos = new Set();
  const oye = () => { recibe = nA._closedReceive; nA._closedReceive = function (de, json) { try { const o = JSON.parse(json); vistos.add(o.msgId || o.m); } catch (e) {} return recibe.call(this, de, json); }; };
  const entregados = new Set(); let n = 0;
  const manda = (txt, x) => { const id = 'msg' + Date.now() + 'kk' + (n++); if (x && x.g) { (bi._groupOut = bi._groupOut || new B.win.Map()).set(id, x.g); x = Object.assign({}, x); delete x.g; } if (x) extra.set(id, x); bi.sendChatMessage(idA, txt, id).then(() => entregados.add(id), () => {}); return id; };
  const cuenta = (id) => ({ aviso: nA.notifLog.filter((z) => (z.msgId === id || z.offer === id)).length, buzon: (nA.bgInbox || []).filter((z) => String(z.c).indexOf(id) >= 0).length, entregado: entregados.has(id) });
  const nada = async (txt, x) => { const id = manda(txt, x), llego = await waitFor(() => vistos.has(id), 30000); await sleep(2500); const c = cuenta(id); return Object.assign(c, { llego: llego !== null, bien: llego !== null && !c.aviso && !c.buzon && !c.entregado }); };
  let ls = [];
  const cierra = async () => { ls = Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]); A.win.close(); nA.destroyActivity(); await sleep(1500); };
  const LARGO = 'uno a uno largo '.repeat(70);
  const delGrupo = async (t) => { const a = nA.notifLog.length, mid = G.sendText(gid, JSON.stringify({ type: 'nexo_txt', t })); const s = await waitFor(() => nA.notifLog.length > a && /delivered|read/.test(String(((G.st[mid] || {}).m || {})[idA])), 45000); return s !== null; };

  A.win.__nexoBlock.set(idB, true); await sleep(1500); oye(); await cierra();
  r.K0 = await nada('uno a uno'); ok.K0 = r.K0.bien;
  r.K1 = await nada('grupo inventado', { g: 'grzzzzzzzz' }); ok.K1_grupo_inventado = r.K1.bien;
  r.K2 = await nada('grupo sin mí', { g: otro }); ok.K2_grupo_sin_el = r.K2.bien;
  r.K3 = await nada(LARGO, { g: 'grzzzzzzzz' }); ok.K3_largo = r.K3.bien;
  r.K4 = await nada('palabra', { nexo_gcall: 1 }); ok.K4_palabra = r.K4.bien;
  r.K5 = await nada('llamada', { g: 'grzzzzzzzz', cl: 1 }); ok.K5_llamada = r.K5.bien;
  ok.K6_corto = await delGrupo('del grupo'); ok.K6_largo = await delGrupo('del grupo largo ' + 'x'.repeat(1500));

  // al abrir la app: del bloqueado, nada 1 a 1; lo del grupo, sí
  nA._closedReceive = recibe; nA.load(); await boot(A, ls);
  ok.K6_al_abrir = (await waitFor(() => has(A, gid, 'del grupo'), 30000)) !== null;
  r.uno = (await A.win.vaultLoadMessages(idB)).filter((m) => !m._own && /uno a uno|inventado|sin mí|palabra|llamada/.test(String(m.content))).length; ok.K6_nada_uno_a_uno = r.uno === 0;

  // K7: eliminado, sin bloquear
  A.win.__nexoBlock.set(idB, false); await sleep(500); A.win.bleInterface.removeContact(idB);
  ok.K7_eliminado = (await waitFor(() => nA.removed && nA.removed.has(idB) && nA.removedGrp.has(idB), 15000)) !== null;
  ok.K7_en_comun = !!(nA.comun && nA.comun.get(idB)) && Array.from(nA.comun.get(idB)).join() === gid;
  fin();
})().catch((e) => { console.log('CERRADAGRUPO ' + JSON.stringify({ prueba: 'cerradagrupo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); save(); process.exit(1); });
