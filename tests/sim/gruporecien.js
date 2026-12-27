// F-220: B acaba de entrar a un grupo y escribe; a C (contacto de B) y a D (no lo es) les llega su texto ANTES que el cambio firmado que lo mete:
//  antes del cambio no se ve en ningún sitio (ni en el grupo ni como solicitud), aunque se reinicie la app; al llegar, entra todo una sola vez;
//  si B dice conocer un cambio que no existe (ya lo sacaron), nunca se ve; lo que no llega a entrar caduca y hay un tope por persona.
// Grupo firmado y viejo; texto corto y largo. Imprime GRUPORECIEN {json}; last_logs_gruporecien.txt. Uso: node gruporecien.js <dir_build>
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
// Lo que manda A (ya descifrado) se aparta en este teléfono hasta soltarlo: el cambio que mete a B llega después que lo que B escribe
function reten(p, win) {
  const bi = win.bleInterface, ack = bi.ackSystem, hp = bi._handlePayload, dc = ack._dispatchChunkedMessageComplete, es = (de, t) => p.reten && String(de || '').toLowerCase() === p.reten && String(t || '').indexOf('nexo_grp') >= 0;
  p.apartado = p.apartado || []; p.hp = hp; p.dc = dc; // tras reiniciar, los de la app nueva
  bi._handlePayload = function (d) { const c = String((d && (d.content || d.data)) || ''); let de = ''; try { de = JSON.parse(c).from || ''; } catch (e) {} if (es(de || (d && d.senderNexoId), c)) { p.apartado.push(() => p.hp.call(p.win.bleInterface, d)); return undefined; } return hp.apply(this, arguments); };
  ack._dispatchChunkedMessageComplete = function (s, t, m, d, id, done, e2e) { if (e2e && es((m && m.fr) || s, t)) { p.apartado.push(() => p.dc.call(p.win.bleInterface.ackSystem, s, t, m, d, id, null, true)); return undefined; } return dc.apply(this, arguments); };
}
const suelta = (p) => { p.reten = ''; const l = p.apartado || []; p.apartado = []; l.forEach((f) => f()); return l.length; };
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
  if (p.reten) { const t0 = setInterval(() => { try { if (win.bleInterface && win.bleInterface._handlePayload && win.bleInterface.ackSystem) { clearInterval(t0); reten(p, win); } } catch (e) {} }, 1); }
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_gruporecien.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

(async () => {
  const r = { prueba: 'gruporecien', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c'), D = mk('D', 'DD:DD:DD:DD:DD:04', 'd');
  for (const p of [A, B, C, D]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B), boot(C), boot(D)]);
  const nid = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = nid(A), idB = nid(B), idC = nid(C), idD = nid(D);
  const fin = (code) => { save(); console.log('GRUPORECIEN ' + JSON.stringify(r)); process.exit(code); };
  A.win.bleInterface.togglePanel(); const ok0 = (await addFound(A, 'B')) && (await addFound(A, 'C')) && (await addFound(A, 'D')); A.win.bleInterface.togglePanel();
  B.win.bleInterface.togglePanel(); const ok1 = await addFound(B, 'C'); B.win.bleInterface.togglePanel();
  if (!ok0 || !ok1) { Object.assign(r, { resultado: 'FALLO', error: 'no emparejan' }); fin(1); }
  const di = (p, a, t) => p.win.bleInterface.sendChatMessage(a, t, 'msg' + Date.now() + 'hola' + Math.random().toString(36).slice(2, 6), 0).catch(() => {});
  di(A, idB, 'hola'); di(A, idC, 'hola'); di(A, idD, 'hola'); di(B, idC, 'hola'); di(C, idB, 'hola'); di(B, idA, 'hola'); di(C, idA, 'hola'); di(D, idA, 'hola');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola')) && (await has(C, idA, 'hola')) && (await has(D, idA, 'hola')) && (await has(C, idB, 'hola')) && (await has(B, idC, 'hola')) && (await has(A, idD, 'hola')), 40000);
  const gs = (p) => p.win.bleInterface.groups, mal = [], falla = (t) => mal.push(t), acepta = (p) => p.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => gs(p).acceptInvite(e.detail.id), 50));
  [B, C, D].forEach(acepta);
  const grupo = async (nombre, firmado) => {
    const g = gs(A).create(nombre, [idC, idD]);
    gs(A).sendText(g.id, JSON.stringify({ type: 'nexo_txt', t: 'creado' }), null, null, null, null, firmado ? { s: await gs(A).signGenesis(g.id, 'o', 0) } : undefined);
    if ((await waitFor(() => [C, D].every((p) => gs(p).all().some((x) => x.id === g.id)), 20000)) === null) falla(nombre + ': no se crea');
    return g.id;
  };
  const cuantos = async (p, chat, t) => (await p.win.vaultLoadMessages(chat)).filter((m) => !m._own && vis(m.content).trim() === t).length;
  const gids = { firmado: await grupo('firmado', true), viejo: await grupo('viejo', false) }, nombres = Object.keys(gids);
  const textos = (n) => ['corto ' + n, ('largo ' + n + ' ').repeat(400).trim()];
  await sleep(1500); [C, D].forEach((p) => { p.reten = idA; reten(p, p.win); });
  const manda = (n, t) => gs(B).sendText(gids[n], JSON.stringify({ type: 'nexo_txt', t }));
  for (const n of nombres) await gs(A).addMembers(gids[n], [idB]);
  if ((await waitFor(() => nombres.every((n) => gs(B).all().some((x) => x.id === gids[n])), 20000)) === null) falla('B no entra');
  if ((await waitFor(() => C.apartado.length >= 2 && D.apartado.length >= 2, 20000)) === null) falla('el cambio no llegó a apartarse');
  for (const n of nombres) for (const t of textos(n)) manda(n, t);
  if ((await waitFor(async () => (await Promise.all(nombres.flatMap((n) => textos(n).map((t) => has(A, gids[n], t))))).every(Boolean), 30000)) === null) falla('a A no le llega');
  await sleep(5000);
  const nada = async (cuando) => {
    for (const p of [C, D]) for (const n of nombres) for (const t of textos(n)) if ((await cuantos(p, gids[n], t)) || (await cuantos(p, idB, t))) falla(cuando + ': ' + p.name + ' ve «' + t.slice(0, 14) + '» sin el cambio');
    if ((D.win.bleInterface.pendingRequests() || []).some((x) => String(x.id).toLowerCase() === idB)) falla(cuando + ': a D le sale como solicitud');
  };
  await nada('antes');
  const esperan = (p) => JSON.parse(p.win.localStorage.getItem('nexo_groups_recien') || '[]');
  r.esperan = [C, D].map((p) => esperan(p).length);
  await Promise.all([reabre(C), reabre(D)]); [C, D].forEach(acepta); await sleep(1500); await nada('tras reiniciar');
  r.sueltos = [suelta(C), suelta(D)];
  const todo = async () => (await Promise.all([C, D].flatMap((p) => nombres.flatMap((n) => textos(n).map((t) => has(p, gids[n], t)))))).every(Boolean);
  r.entran_s = await waitFor(todo, 25000); await sleep(4000);
  for (const p of [C, D]) for (const n of nombres) for (const t of textos(n)) { const k = await cuantos(p, gids[n], t); if (k !== 1) falla(p.name + ' tiene ' + k + ' veces «' + t.slice(0, 14) + '»'); if (await cuantos(p, idB, t)) falla(p.name + ': en el chat 1 a 1'); }
  if (esperan(C).length || esperan(D).length) falla('siguen esperando después de entrar: ' + esperan(C).length + ' y ' + esperan(D).length);
  // B, ya fuera, con la app trucada: dice conocer un cambio que no existe
  const gf = gids.firmado; await gs(A).kick(gf, idB, false);
  if ((await waitFor(() => [B, C, D].every((p) => !gs(p)._isMember(gs(p).get(gf), idB)), 20000)) === null) falla('no lo sacan');
  { const g = gs(B).get(gf), s = g.s, gsB = gs(B); g.kicked = false; g.left = false; g.s = Object.assign({}, s, { v: s.v + 1, m: s.m.concat([idB]) }); g.members = g.s.m.slice(); gsB.canWrite = () => true;
    for (let i = 0; i < 25; i++) gsB.sendText(gf, JSON.stringify({ type: 'nexo_txt', t: 'falso ' + i }));
    await waitFor(() => esperan(C).length >= 20 && esperan(D).length >= 20, 20000); await sleep(1000); g.s = s; g.members = s.m.slice(); g.kicked = true; g.left = true; delete gsB.canWrite; }
  r.tope = esperan(C).filter((x) => x.f === idB).length; if (r.tope !== 20) falla('tope por persona: ' + r.tope);
  // el cambio siguiente llega y no lo mete: se tira
  await gs(A).renameSigned(gf, 'firmado 2');
  if ((await waitFor(() => gs(C).get(gf).name === 'firmado 2' && !esperan(C).some((x) => x.g === gf), 20000)) === null) falla('lo falso sigue esperando');
  for (const p of [C, D]) if ((await p.win.vaultLoadMessages(gf)).some((m) => /falso/.test(vis(m.content)))) falla(p.name + ' ve lo falso');
  // caduca a los 3 días
  { const env = { type: 'nexo_grp', g: gf, n: 'x', m: [idA, idB, idC, idD], c: JSON.stringify({ type: 'nexo_txt', t: 'viejo' }), sv: 99 }; gs(C).receive(env, idB, 'gmviejo1'); await sleep(500);
    const l = esperan(C); if (l.length !== 1) falla('no espera el que ha de caducar'); l.forEach((x) => { x.at -= 3 * 24 * 3600000 + 1000; }); C.win.localStorage.setItem('nexo_groups_recien', JSON.stringify(l)); await reabre(C); await sleep(1500);
    if (esperan(C).length || Array.from(C.native.files.keys()).some((f) => /grpw_r-/.test(f))) falla('no caduca'); }
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; fin(mal.length ? 1 : 0);
})().catch((e) => { console.log('GRUPORECIEN ' + JSON.stringify({ prueba: 'gruporecien', resultado: 'FALLO', error: String(e && e.message) })); console.error(e && e.stack); save(); process.exit(1); });
