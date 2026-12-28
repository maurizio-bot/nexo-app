// F-228 (dueño 27-12): en un grupo, a quien invité y aún no acepta sale «Invitación enviada» con «Cancelar» (salía como si ya hubiera entrado, y
// solo se podía expulsar). Tres teléfonos; A crea, C acepta, B es el invitado. Se mira la pantalla «Información» del grupo, no lo de dentro.
//  crear      recién creado, con B sin contestar: «Invitación enviada», sin «Expulsar» y sin contarlo; al aceptar, uno más
//  cancela    A cancela: la solicitud de B desaparece, A y C se quedan sin B y C lee «Invitación cancelada», no «Expulsado»
//  acepta     otra vez invitado y acepta: ya es uno más, con «Expulsar»
//  otro       invita C, que no puede expulsar: también cancela la suya; A ve que está invitado
//  solo_admins  en un grupo donde solo escriben los administradores, que B acepte también se nota
//  reabre     tras reiniciar NEXO sigue saliendo «Invitación enviada»
//  callado    acepta con una versión que no lo dice (solo escriben los administradores): deja de salir como invitado
//  de_antes   en un grupo creado antes de esta versión nadie sale como invitado
// Imprime GRUPOENVIADA {json} y escribe last_logs_grupoenviada.txt. Uso: node grupoenviada.js <dir_build>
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
async function reabre(p) { const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]); try { p.win.bleInterface.net._closeAll(); } catch (e) {} p.win.close(); await boot(p, ls); await leeAjustes(p); }
const leeAjustes = (p) => p.win.NEXO_openGroupSettings('grninguno1');
function vuelve(p) { p.noNet = false; p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); }
const online = (p) => p.win.bleInterface.net.online();
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_grupoenviada.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

(async () => {
  const r = { prueba: 'grupoenviada', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c');
  for (const p of [A, B, C]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B), boot(C)]);
  const nid = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = nid(A), idB = nid(B), idC = nid(C);
  const fin = (code) => { save(); console.log('GRUPOENVIADA ' + JSON.stringify(r)); process.exit(code); };
  A.win.bleInterface.togglePanel(); const ok0 = (await addFound(A, 'B')) && (await addFound(A, 'C')); A.win.bleInterface.togglePanel();
  B.win.bleInterface.togglePanel(); const ok1 = await addFound(B, 'C'); B.win.bleInterface.togglePanel();
  if (!ok0 || !ok1) { Object.assign(r, { resultado: 'FALLO', error: 'no emparejan' }); fin(1); }
  const di = (p, a, t) => p.win.bleInterface.sendChatMessage(a, t, 'msg' + Date.now() + 'hola' + Math.random().toString(36).slice(2, 6), 0).catch(() => {});
  di(A, idB, 'hola'); di(A, idC, 'hola'); di(B, idC, 'hola'); di(C, idB, 'hola'); di(B, idA, 'hola'); di(C, idA, 'hola');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola')) && (await has(C, idA, 'hola')) && (await has(C, idB, 'hola')) && (await has(B, idC, 'hola')) && (await has(A, idB, 'hola')), 40000);
  const gs = (p) => p.win.bleInterface.groups, mal = [];
  C.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => gs(C).acceptInvite(e.detail.id), 50));
  const dentro = (p, gid, nx) => { const g = gs(p).get(gid); return !!g && (g.members || []).indexOf(nx) >= 0; };
  const enLista = (gid) => gs(B).all().some((g) => g.id === gid);
  const caso = async (nombre, fn) => { const falla = (t) => { mal.push(nombre + ': ' + t); }; try { await fn(falla); } catch (e) { falla('error ' + e.message); } };
  // F-237: los ajustes del grupo se leen la primera vez que se abren; de ahí en adelante salen en el acto
  for (const p of [A, B, C]) await leeAjustes(p);
  // la pantalla «Información» del grupo en p: qué dice de nx
  const ve = (p, gid, nx) => {
    const v = p.win.document.getElementById('nexo-gset'); if (v) v.remove();
    p.win.NEXO_openGroupSettings(gid); const h = p.win.document.getElementById('nexo-gset'), f = h.querySelector('[data-nx="' + nx + '"]');
    return { fila: !!f, enviada: !!f && /Invitación enviada/.test(f.textContent), cancelar: f && f.querySelector('.gset-inv-no'), expulsar: !!(f && f.querySelector('.gset-kick')), cuenta: parseInt((Array.from(h.querySelectorAll('.gset-sec')).find((e) => /^\d+ personas?/.test(e.textContent)) || {}).textContent, 10) };
  };
  const cancela = (p, gid) => { click(p.win, ve(p, gid, idB).cancelar); };
  const invitado = async (gid, falla) => { if ((await waitFor(() => gs(B).isInvited(gid) && !!B.win.document.querySelector('.ble-group-invite .grp-inv-accept'), 20000)) === null) falla('a B no le llega la solicitud'); };
  const acepta = async (gid) => { await waitFor(() => dentro(C, gid, idB), 20000); click(B.win, B.win.document.querySelector('.ble-group-invite .grp-inv-accept')); };
  const espera = async (p, gid, donde, falla, n) => { const x = ve(p, gid, idB); if (!x.fila || !x.enviada) falla(donde + ': no dice «Invitación enviada»'); if (x.expulsar) falla(donde + ': deja expulsarlo'); if (x.cuenta !== n) falla(donde + ': cuenta ' + x.cuenta); return x; };
  const entro = async (p, gid, donde, falla, n) => { if ((await waitFor(() => { const x = ve(p, gid, idB); return x.fila && !x.enviada && x.cuenta === n; }, 20000)) === null) falla(donde + ': aceptó y no sale como uno más'); };
  const fuera = async (gid, falla) => {
    if ((await waitFor(() => !dentro(A, gid, idB) && !dentro(C, gid, idB), 20000)) === null) falla('cancelada y sigue en el grupo');
    if ((await waitFor(() => !gs(B).isInvited(gid) && !B.win.document.querySelector('.ble-group-invite .grp-inv-accept'), 20000)) === null) falla('cancelada y B la sigue viendo');
    if ((await waitFor(() => !enLista(gid), 20000)) === null) falla('B tiene el grupo en la lista');
  };
  const lee = async (p, gid, re) => (await p.win.vaultLoadMessages(gid)).some((m) => re.test(vis(m.content)));
  const g0 = gs(A).create('Vecinos', [idB, idC]), gid = g0.id;
  gs(A).sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'creado' }), null, null, null, null, { s: await gs(A).signGenesis(gid, 'o', 0) });
  await caso('crear', async (falla) => {
    await invitado(gid, falla); await waitFor(() => !gs(C).isInvited(gid) && !ve(A, gid, idC).enviada, 20000);
    await espera(A, gid, 'A', falla, 2); if (ve(A, gid, idC).enviada) falla('C ya aceptó y sale como invitado');
    await acepta(gid); await entro(A, gid, 'A', falla, 3); if (!ve(A, gid, idB).expulsar) falla('ya dentro y no se puede expulsar');
    await gs(A).kick(gid, idB, false); await fuera(gid, falla); await sleep(1100);
  });
  await caso('cancela', async (falla) => {
    await gs(A).addMembers(gid, [idB]); await invitado(gid, falla); await waitFor(() => dentro(C, gid, idB), 20000);
    await espera(A, gid, 'A', falla, 2); if (ve(C, gid, idB).cancelar) falla('C, que ni invitó ni expulsa, puede cancelar');
    const ex = async () => (await C.win.vaultLoadMessages(gid)).filter((m) => /Expulsado/.test(vis(m.content))).length, e0 = await ex();
    if (!ve(A, gid, idB).cancelar) return falla('sin «Cancelar»');
    cancela(A, gid); await fuera(gid, falla);
    if ((await waitFor(() => lee(C, gid, /Invitación cancelada/), 15000)) === null) falla('C no lee «Invitación cancelada»');
    if ((await ex()) !== e0) falla('C lee «Expulsado»');
  });
  await caso('acepta', async (falla) => {
    await sleep(1100); await gs(A).addMembers(gid, [idB]); await invitado(gid, falla); await waitFor(() => dentro(C, gid, idB), 20000); await espera(A, gid, 'A', falla, 2); await espera(C, gid, 'C', falla, 2);
    await acepta(gid); await entro(A, gid, 'A', falla, 3); await entro(C, gid, 'C', falla, 3);
    await gs(A).kick(gid, idB, false); await fuera(gid, falla); await sleep(1100);
  });
  await caso('otro', async (falla) => {
    await gs(C).addMembers(gid, [idB]); await invitado(gid, falla); await waitFor(() => dentro(A, gid, idB), 20000);
    await espera(C, gid, 'C', falla, 2); await espera(A, gid, 'A', falla, 2);
    if (gs(C).can(gid, 'kick', idB)) falla('C puede expulsar: la prueba no prueba nada');
    if (!ve(C, gid, idB).cancelar) return falla('C invitó y no puede cancelar');
    cancela(C, gid); await fuera(gid, falla);
    if ((await waitFor(async () => (await A.win.vaultLoadMessages(gid)).filter((m) => /Invitación cancelada/.test(vis(m.content))).length >= 2, 15000)) === null) falla('A no lee «Invitación cancelada»');
    if (await lee(A, gid, /No aceptó/)) falla('A lee «No aceptó la invitación»');
  });
  await caso('solo_admins', async (falla) => {
    await sleep(1100); await gs(A).setSettings(gid, { ow: 1 }); await gs(A).addMembers(gid, [idB]); await invitado(gid, falla); await espera(A, gid, 'A', falla, 2);
    await acepta(gid); await entro(A, gid, 'A', falla, 3); await gs(A).kick(gid, idB, false); await fuera(gid, falla); await sleep(1100);
  });
  await caso('reabre', async (falla) => {
    await gs(A).addMembers(gid, [idB]); await invitado(gid, falla); await sleep(1500); await reabre(A); await sleep(1500);
    await espera(A, gid, 'A', falla, 2);
  });
  await caso('callado', async (falla) => {
    // Versión anterior donde solo escriben los administradores: al aceptar no manda nada. Se sabe por el repaso de los chats
    const no = gs(B).sendText; gs(B).sendText = () => null; await acepta(gid); await sleep(500); gs(B).sendText = no;
    await reabre(B); // al volver a abrir la app se comparan los chats
    if ((await waitFor(() => { const x = ve(A, gid, idB); return x.fila && !x.enviada; }, 45000)) === null) falla('aceptó sin decir nada y se queda en «Invitación enviada»');
  });
  await caso('de_antes', async (falla) => { // un grupo de una versión anterior no tiene apuntado a quién se invitó: nadie sale como invitado
    delete gs(A).get(gid).wi; if ([idB, idC].some((x) => dentro(A, gid, x) && ve(A, gid, x).enviada)) falla('sale como invitado');
  });
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; fin(mal.length ? 1 : 0);
})().catch((e) => { console.log('GRUPOENVIADA ' + JSON.stringify({ prueba: 'grupoenviada', resultado: 'FALLO', error: String(e && e.message) })); console.error(e && e.stack); save(); process.exit(1); });
