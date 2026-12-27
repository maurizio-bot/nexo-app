// F-218 (dueño 27-12: «Si un contacto sale de un grupo y vuelve a ser invitado el proceso es igual que la primera vez»). Tres teléfonos: A agrega a
// B otra vez, C es «el resto». En cada vuelta B tiene que ver lo mismo que la primera: el aviso, la fila con Aceptar y Rechazar en la lista de chats
// y el grupo fuera de la lista hasta aceptar; al aceptar recibe y escribe; al rechazar, A y C lo ven y B queda fuera.
//  viejo_sale / firmado_sale        B se sale por su cuenta: vuelta 1 acepta, vuelta 2 rechaza, vuelta 3 acepta;
//  viejo_expulsado / firmado_expulsado  A lo expulsa: vuelta 1 acepta, vuelta 2 rechaza;
//  cambios      mientras B está fuera el grupo cambia más veces de las que viajan juntas; pendiente: lo expulsan sin haber contestado y lo invitan otra vez;
//  cruce        un cambio firmado antes de su salida, que llega después, no lo mete en el grupo ni le pide nada, y lo dice en el registro.
// Imprime GRUPOVUELVE {json} y escribe last_logs_grupovuelve.txt. Uso: node grupovuelve.js <dir_build> [cruces|cerrada]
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_grupovuelve.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

(async () => {
  const r = { prueba: 'grupovuelve', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c');
  for (const p of [A, B, C]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B), boot(C)]);
  const nid = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = nid(A), idB = nid(B), idC = nid(C);
  const fin = (code) => { save(); console.log('GRUPOVUELVE ' + JSON.stringify(r)); process.exit(code); };
  A.win.bleInterface.togglePanel(); const ok0 = (await addFound(A, 'B')) && (await addFound(A, 'C')); A.win.bleInterface.togglePanel();
  B.win.bleInterface.togglePanel(); const ok1 = await addFound(B, 'C'); B.win.bleInterface.togglePanel();
  if (!ok0 || !ok1) { Object.assign(r, { resultado: 'FALLO', error: 'no emparejan' }); fin(1); }
  const di = (p, a, t) => p.win.bleInterface.sendChatMessage(a, t, 'msg' + Date.now() + 'hola' + Math.random().toString(36).slice(2, 6), 0).catch(() => {});
  di(A, idB, 'hola'); di(A, idC, 'hola'); di(B, idC, 'hola'); di(C, idB, 'hola'); di(B, idA, 'hola'); di(C, idA, 'hola');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola')) && (await has(C, idA, 'hola')) && (await has(C, idB, 'hola')) && (await has(B, idC, 'hola')) && (await has(A, idB, 'hola')), 40000);
  const gs = (p) => p.win.bleInterface.groups, avisos = {}, mal = [];
  B.win.addEventListener('nexo:groups:invite', (e) => { avisos[e.detail.id] = (avisos[e.detail.id] || 0) + 1; });
  C.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => gs(C).acceptInvite(e.detail.id), 50));
  const fila = (nombre) => Array.from(B.win.document.querySelectorAll('.ble-group-invite')).find((x) => x.textContent.indexOf(nombre) >= 0 && x.querySelector('.grp-inv-accept') && x.querySelector('.grp-inv-reject'));
  const dentro = (p, gid, nx) => { const g = gs(p).get(gid); return !!g && (g.members || []).indexOf(nx) >= 0; };
  const enLista = (gid) => gs(B).all().some((g) => g.id === gid);
  const quieto = async (gid) => waitFor(() => { const h = (p) => { const g = gs(p).get(gid); return g && g.s ? g.s.v + g.s.sg : ''; }; return h(A) && h(A) === h(C); }, 20000);
  let n = 0;
  const texto = async (de, a, gid, falla) => { const t = 'texto ' + (++n) + ' de ' + de.name; gs(de).sendText(gid, JSON.stringify({ type: 'nexo_txt', t })); if ((await waitFor(() => has(a, gid, t), 20000)) === null) falla('no llega de ' + de.name + ' a ' + a.name); };
  // ve la solicitud como la primera vez y contesta con su botón
  const contesta = async (gid, nombre, antes, acepta, falla) => {
    if ((await waitFor(() => !!fila(nombre), 15000)) === null) return falla('B no ve la solicitud');
    if ((avisos[gid] || 0) !== antes + 1) falla('avisos de la solicitud: ' + ((avisos[gid] || 0) - antes));
    if (enLista(gid)) falla('en la lista sin aceptar');
    if (acepta) await waitFor(() => dentro(C, gid, idB), 20000); // un texto que llega a C antes que el cambio que mete a B es otro asunto
    const f = fila(nombre); click(B.win, f.querySelector(acepta ? '.grp-inv-accept' : '.grp-inv-reject'));
    if (acepta) {
      if ((await waitFor(() => enLista(gid), 10000)) === null) return falla('al aceptar no entra');
      await texto(A, B, gid, falla); await texto(B, C, gid, falla);
    } else {
      if ((await waitFor(() => !dentro(A, gid, idB) && !dentro(C, gid, idB), 20000)) === null) falla('rechaza y los demás no se enteran');
      const dicho = async (p) => (await p.win.vaultLoadMessages(gid)).some((m) => /No aceptó la invitación/.test(vis(m.content)));
      if ((await waitFor(async () => (await dicho(A)) && (await dicho(C)), 20000)) === null) falla('A y C no leen «No aceptó la invitación»');
      if (gs(B).isInvited(gid) || enLista(gid)) falla('sigue tras rechazar');
    }
    return true;
  };
  const crea = async (nombre, firmado, falla) => {
    const g = gs(A).create(nombre, [idB, idC]), gid = g.id, extra = firmado ? { s: await gs(A).signGenesis(gid, 'o', 0) } : undefined;
    gs(A).sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'creado' }), null, null, null, gs(A)._cards ? undefined : null, extra);
    await contesta(gid, nombre, 0, true, falla); return gid;
  };
  const sale = async (gid, falla) => { await gs(B).leave(gid); if ((await waitFor(() => !dentro(A, gid, idB) && !dentro(C, gid, idB) && !enLista(gid), 20000)) === null) falla('B sale y los demás no se enteran'); await sleep(1100); };
  const expulsa = async (gid, falla) => { await gs(A).kick(gid, idB, false); if ((await waitFor(() => gs(B).get(gid).kicked && !dentro(C, gid, idB), 20000)) === null) falla('B no queda expulsado'); };
  const vuelta = async (gid, nombre, acepta, falla) => { const a = avisos[gid] || 0; await gs(A).addMembers(gid, [idB]); const x = await contesta(gid, nombre, a, acepta, falla); await quieto(gid); return x; };
  const caso = (nombre, fn) => { const falla = (t) => { mal.push(nombre + ': ' + t); }; return fn(falla).catch((e) => falla('error ' + e.message)); };
  const serie = (nombre, firmado, fuera, plan) => caso(nombre, async (falla) => {
    const gid = await crea(nombre, firmado, falla); let i = 0;
    for (const acepta of plan) { i++; const f = (t) => falla('vuelta ' + i + ', ' + t); if (i === 1 || plan[i - 2]) await fuera(gid, f); if (!(await vuelta(gid, nombre, acepta, f))) return; }
  });
  const CRUCES = process.argv.slice(2).indexOf('cruces') >= 0; r.parte = CRUCES ? 'cruces' : 'vueltas';
  const CERRADA = process.argv.slice(2).indexOf('cerrada') >= 0; if (CERRADA) r.parte = 'cerrada';
  // con la app de B cerrada: el aviso del teléfono al volver a invitarlo es el mismo que la primera vez, aunque hubiera silenciado el grupo
  if (CERRADA) await caso('cerrada', async (falla) => {
    const nB = B.native, gids = {}; let ls = [], total = 0;
    const cierra = async () => { ls = Object.keys(B.win.localStorage).map((k) => [k, B.win.localStorage.getItem(k)]); B.win.close(); nB.destroyActivity(); await sleep(1500); };
    const abre2 = async () => { nB.load(); await boot(B, ls); B.win.addEventListener('nexo:groups:invite', (e) => { avisos[e.detail.id] = (avisos[e.detail.id] || 0) + 1; }); };
    // (sin contar a C, que en el grupo nuevo saluda al entrar)
    const avisoDe = async (f, que) => { const a = nB.notifLog.length; await f(); if ((await waitFor(() => nB.notifLog.length > a, 20000)) === null) { falla(que + ': sin aviso'); return ''; } await sleep(2500); total += nB.notifLog.length - a; return nB.notifLog.slice(a).filter((z) => z.chatId !== idC).map((z) => (z.chatId || z.chat || z.id || '') + '·' + (z.name || z.title || '') + '·' + (z.text || '')).join(' / '); };
    for (const k of ['sale', 'expulsado']) { gids[k] = await crea('cerrada_' + k, true, falla); B.win.__nexoMute.set(gids[k], 0); }
    await sleep(1000); await sale(gids.sale, falla); await expulsa(gids.expulsado, falla); await sleep(1500); await cierra();
    r.primera = await avisoDe(async () => { const g = gs(A).create('primera', [idB, idC]); gs(A).sendText(g.id, JSON.stringify({ type: 'nexo_txt', t: 'creado' }), null, null, null, null, { s: await gs(A).signGenesis(g.id, 'o', 0) }); }, 'la primera vez');
    for (const k of ['sale', 'expulsado']) { r[k] = await avisoDe(() => gs(A).addMembers(gids[k], [idB]), k); if (r[k] !== r.primera) falla(k + ': otro aviso que la primera vez'); }
    await abre2();
    for (const k of ['sale', 'expulsado']) { if ((await waitFor(() => !!fila('cerrada_' + k), 20000)) === null) { falla(k + ': al abrir no ve la solicitud'); continue; } click(B.win, fila('cerrada_' + k).querySelector('.grp-inv-accept')); if ((await waitFor(() => enLista(gids[k]), 10000)) === null) falla(k + ': al aceptar no entra'); if (B.win.__nexoMute.isMuted(gids[k])) falla(k + ': sigue silenciado'); }
  });
  if (!CRUCES && !CERRADA) await Promise.all([serie('viejo_sale', false, sale, [true, false, true]), serie('firmado_sale', true, sale, [true, false, true])]);
  if (!CRUCES && !CERRADA) await Promise.all([serie('viejo_expulsado', false, expulsa, [true, false, true]), serie('firmado_expulsado', true, expulsa, [true, false, true])]);
  if (CRUCES) await Promise.all([
    ...[true, false].map((sp) => caso(sp ? 'cambios_sale' : 'cambios_expulsado', async (falla) => {
      const nombre = sp ? 'cambios_sale' : 'cambios_expulsado', gid = await crea(nombre, true, falla); await (sp ? sale : expulsa)(gid, falla);
      for (let i = 0; i < 8; i++) { await gs(A).renameSigned(gid, nombre + (i < 7 ? i : '')); await sleep(400); }
      await vuelta(gid, nombre, true, falla);
    })),
    caso('pendiente', async (falla) => {
      const gid = await crea('pendiente', true, falla); await sale(gid, falla);
      await gs(A).addMembers(gid, [idB]); await waitFor(() => gs(B).isInvited(gid), 15000); await quieto(gid); await expulsa(gid, falla);
      if ((await waitFor(() => !fila('pendiente'), 3000)) === null) falla('la solicitud sigue tras expulsarlo');
      await vuelta(gid, 'pendiente', true, falla);
    }),
    caso('cruce', async (falla) => {
      // grupo viejo: el primer cambio de A (con B dentro) y la salida de B se cruzan
      const gid = await crea('cruce', false, falla), a = avisos[gid];
      const p1 = gs(A).renameSigned(gid, 'cruce!'), p2 = gs(B).leave(gid); await p1; await p2;
      if ((await waitFor(() => !dentro(A, gid, idB) && !dentro(C, gid, idB), 25000)) === null) falla('sale y sigue dentro para los demás');
      if (!logs.some((l) => l.indexOf('[B] ') > 0 && l.indexOf('[GROUP] Estado de ' + gid) > 0 && /anterior a mi salida/.test(l))) falla('no queda dicho en el registro');
      if (enLista(gid) || gs(B).isInvited(gid) || avisos[gid] !== a) falla('lo mete otra vez');
      // y si después lo agregan de verdad, la solicitud sale
      await vuelta(gid, 'cruce', true, falla);
    }),
  ]);
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; fin(mal.length ? 1 : 0);
})().catch((e) => { console.log('GRUPOVUELVE ' + JSON.stringify({ prueba: 'grupovuelve', resultado: 'FALLO', error: String(e && e.message) })); console.error(e && e.stack); save(); process.exit(1); });
