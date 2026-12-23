// Las tarjetas de miembros que viajan con un mensaje de grupo, SOLO por internet, con cuatro teléfonos: D crea el grupo con A, B y E.
// A no tiene a D en su libreta (lo borró) y E tiene un NEXO ID de los de antes (al azar: no sale de su clave).
//  T1  lo que A ya sabe de un miembro no cambia por una tarjeta que llega después, y nadie vuelve por ella a la libreta;
//  T2  el grupo de A sigue como lo dejó D;
//  T3  lo que escribe y lo que cambia D le sigue llegando a A;
//  T4  a un contacto sin clave le llega una tarjeta: el grupo no cambia por ella, y con la de otro miembro queda la que da su NEXO ID;
//  T6  la clave que A ya aceptó de D no la cambia una tarjeta; T7 las de E se siguen repartiendo;
//  T5  E (ID de antes): sus mensajes y sus cambios de grupo le llegan a A, sea contacto de A o no.
// Uso: node tarjetasgrupo.js [dir_build]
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
      win.NEXO_NET_RELAYS = RELAYS.slice(); if (p.old) win.NEXO_NO_GRPSOBRE = true; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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
const ajeno0 = 'nx9zz8yy7x';
const online = (p) => p.win.bleInterface.net.online();

const enc = new TextEncoder();
const firmado = (s) => { const a = ['nexo-gs-1', s.g, s.v, s.p || '', s.cr || null, s.ad, s.md, s.ow ? 1 : 0, s.oa ? 1 : 0, s.m, s.bl, s.n, s.ph || '', s.by, s.t || 0]; if (s.hx) a.push({ hx: 1 }); return enc.encode(JSON.stringify(a)); };
const { webcrypto, createHash } = require('crypto');
const huella = (s) => createHash('sha256').update(firmado(s)).digest('hex').substring(0, 32);
async function otraClave() {
  const k = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { k, pub: Buffer.from(await webcrypto.subtle.exportKey('raw', k.publicKey)).toString('base64') };
}
// El estado que sigue al de `g`, con otro nombre, a nombre de `by` y firmado con `kp`
async function sigue(g, by, nombre, kp) {
  const s = Object.assign(JSON.parse(JSON.stringify(g.s)), { v: g.s.v + 1, p: huella(g.s), n: nombre, by, t: Date.now() });
  s.sg = Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.k.privateKey, firmado(s))).toString('base64');
  return s;
}

(async () => {
  const r = { prueba: 'tarjetasgrupo', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const D = mk('D', 'DD:DD:DD:DD:DD:04', 'd'), A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), E = mk('E', 'EE:EE:EE:EE:EE:05', 'e');
  const all = [D, A, B, E], otros = [A, B, E];
  all.forEach((p) => { radio.add(p.native); p.native.load(); });
  await E.native.plugin().saveToFile({ filename: 'nexo_advertising_id.json', content: JSON.stringify({ nexoId: 'NXAB12CD34', createdAt: 1 }) });
  for (let i = 0; i < otros.length; i++) for (let j = i + 1; j < otros.length; j++) radio.block(otros[i].native, otros[j].native);
  for (const p of all) await boot(p);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const [idD, idA, idB, idE] = all.map(id);
  r.id_de_antes = idE === 'nxab12cd34';
  let paired = true;
  for (const q of otros) { D.win.bleInterface.togglePanel(); paired = (await addFound(D, q.name)) && paired; D.win.bleInterface.togglePanel(); await sleep(500); }
  if (!paired) throw new Error('no empareja');
  // (a un ID de antes, el alta de cerca de hoy no lo da por bueno: D lo tiene desde entonces)
  if (!libreta(D).includes(idE)) { const kE = D.win.bleInterface._kxPeers.get(idE); D.win.bleInterface.addSharedContacts([{ nexoId: idE.toUpperCase(), name: 'E', publicKey: kE.pk, nt: 1, ss: 1, b2: kE.b2 }], null); await sleep(1000); }
  r.agregados = [idA, idB, idE].every((x) => libreta(D).includes(x)) && otros.every((q) => libreta(q).includes(idD));
  if (!r.agregados) throw new Error('faltan contactos: ' + [libreta(D), ...otros.map(libreta)].join(' | '));
  for (const q of otros) { await openChatWith(D, q.name); sendText(D, 'hola ' + q.name); await sleep(1500); await openChatWith(q, 'D'); sendText(q, 'hola D'); await sleep(1500); await closeChat(q); }
  await closeChat(D);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) radio.block(all[i].native, all[j].native);
  all.forEach((p) => p.win.bleInterface.net.tick());
  r.por_internet_s = await waitFor(() => [idA, idB, idE].every((x) => D.win.bleInterface.linkOf(x) === 'internet'), 90000);

  D.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = D.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new D.win.Event('change')); });
  const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Cuatro'; nm.dispatchEvent(new D.win.Event('input'));
  click(D.win, sheet.querySelector('#nexo-group-create')); await sleep(600);
  const gid = Object.keys(D.win.bleInterface.groups.list)[0];
  const G = (p) => p.win.bleInterface.groups, g = (p) => G(p).get(gid);
  r.grupo_en_todos_s = await waitFor(() => otros.every((q) => !!g(q)), 90000);
  for (const q of otros) { try { G(q).acceptInvite(gid); } catch (e) {} }
  r.tarjetas_s = await waitFor(() => libreta(A).includes(idB) && libreta(A).includes(idE) && libreta(B).includes(idA), 30000);
  setInterval(() => all.forEach((p) => { const b = p.win.document && p.win.document.querySelector('#nexo-copia-kwpend .copia-kw-luego'); if (b) click(p.win, b); }), 100);
  const fila = (p, x) => p.win.bleInterface.getBLEContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === x);
  const tarjeta = (p, x) => p.win.NEXO_groupCards(g(p)).find((c) => c.nexoId.toLowerCase() === x);
  const buenaD = fila(A, idD).publicKey, buenaE = fila(D, idE).publicKey, K = await otraClave();
  const gs = JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 }), txt = (t) => JSON.stringify({ type: 'nexo_txt', t });
  // un mensaje normal de B al grupo con tarjetas, por su envío de siempre
  const deB = async (t, cards) => { G(B).sendText(gid, txt(t), null, null, [idA], cards); return waitFor(() => has(A, gid, t), 30000); };
  const cambia = async (p, nombre) => { await G(p).change(gid, { n: nombre }); };

  // T5 (E es contacto de A por la tarjeta del grupo): sus mensajes y, como administrador, sus cambios
  await D.win.bleInterface.groups.change(gid, { ad: g(D).s.ad.concat(idE) });
  r.T5_admin_s = await waitFor(() => G(E).isAdminOf(gid, idE) && G(A).isAdminOf(gid, idE), 30000);
  G(E).sendText(gid, txt('uno de E')); r.T5_mensaje_s = await waitFor(() => has(A, gid, 'uno de E'), 30000);
  await cambia(E, 'De E'); r.T5_cambio_s = await waitFor(() => g(A).name === 'De E' && g(B).name === 'De E' && g(D).name === 'De E', 30000);
  r.T5_oidas = !!fila(A, idE).pkHearsay && fila(A, idE).publicKey === buenaE;

  // T1 y T2: A borra a D (su clave queda con el grupo); llega un mensaje de B con otra tarjeta de D y, después, un estado
  A.win.bleInterface.removeContact(idD); await sleep(1500);
  r.T1_antes = (G(A).miembroDe(idD) || {}).publicKey === buenaD && !libreta(A).includes(idD);
  r.T1_llega_s = await deB('uno de B', [{ nexoId: idD.toUpperCase(), name: 'D', publicKey: K.pub, nt: 1 }]);
  await sleep(500);
  r.T1_clave_igual = (G(A).miembroDe(idD) || {}).publicKey === buenaD;
  r.T1_sin_libreta = !libreta(A).includes(idD);
  G(B).sendText(gid, gs, null, null, [idA], null, { s: [await sigue(g(B), idD, 'Otro', K)] });
  r.T2_marca_s = await deB('dos de B'); await sleep(1500);
  r.T2_nombre_igual = g(A).name === 'De E';

  // T3
  G(D).sendText(gid, txt('uno de D')); r.T3_mensaje_s = await waitFor(() => has(A, gid, 'uno de D'), 30000);
  await cambia(D, 'De D'); r.T3_cambio_s = await waitFor(() => g(A).name === 'De D', 30000);
  await waitFor(() => g(B).name === 'De D' && g(E).name === 'De D', 30000);

  // T4: D vuelve a la libreta de A con una tarjeta sin clave
  A.win.bleInterface.addSharedContacts([{ nexoId: idD.toUpperCase(), name: 'D' }], null); await sleep(300);
  r.T4_sin_clave = libreta(A).includes(idD) && !fila(A, idD).publicKey;
  r.T4_llega_s = await deB('tres de B', [{ nexoId: idD.toUpperCase(), name: 'D', publicKey: K.pub, nt: 1 }]);
  G(B).sendText(gid, gs, null, null, [idA], null, { s: [await sigue(g(B), idD, 'Otro más', K)] });
  await deB('cuatro de B'); await sleep(1500);
  r.T4_nombre_igual = g(A).name === 'De D';
  G(E).sendText(gid, txt('dos de E'), null, null, [idA], [tarjeta(E, idD)]);
  r.T4_queda_la_suya_s = await waitFor(() => fila(A, idD).publicKey === buenaD && !fila(A, idD).pkConflict, 30000);
  await cambia(D, 'De D otra vez'); r.T4_cambio_s = await waitFor(() => g(A).name === 'De D otra vez', 30000);
  await waitFor(() => g(E).name === 'De D otra vez', 30000);

  // T6: la clave que A ya aceptó de D no la cambia una tarjeta, aunque D firmara antes con otra (cuenta recuperada): queda anotado y nada más
  { const cs = A.win.vaultLoadContacts(), c = cs.find((x) => String(x.nexoId).toLowerCase() === idD); c.publicKey = K.pub; c.pkHearsay = 1; delete c.pendingKey; A.win.vaultSaveContacts(cs); }
  await sleep(300);
  G(E).sendText(gid, txt('dos y medio de E'), null, null, [idA], [tarjeta(E, idD)]);
  r.T6_llega_s = await waitFor(() => has(A, gid, 'dos y medio de E'), 30000); await sleep(300);
  r.T6_no_cambia = fila(A, idD).publicKey === K.pub && fila(A, idD).pkConflict === 1;

  // T7: un miembro reparte la clave de E (ID de antes) que conoce «de oídas», como siempre
  r.T7_reparte = !!fila(A, idE).pkHearsay && (tarjeta(A, idE) || {}).publicKey === buenaE;

  // T5 con E fuera de la libreta de A
  A.win.bleInterface.removeContact(idE); await sleep(1500);
  G(E).sendText(gid, txt('tres de E')); r.T5_no_contacto_s = await waitFor(() => has(A, gid, 'tres de E'), 30000);
  await deB('cinco de B', [tarjeta(B, idE)]); await sleep(500);
  r.T5_no_vuelve = !libreta(A).includes(idE) && (G(A).miembroDe(idE) || {}).publicKey === buenaE;
  await cambia(E, 'De E otra vez'); r.T5_no_contacto_cambio_s = await waitFor(() => g(A).name === 'De E otra vez', 30000);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const mal = Object.keys(r).filter((k) => /_s$/.test(k) ? r[k] === null : r[k] === false);
  if (r.errores.length) mal.push('errores');
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('TARJETASGRUPO ' + JSON.stringify(r));
  logs.push('RESULTADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_tarjetasgrupo.txt'), logs.join('\n'));
  all.forEach((p) => { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} });
  await r1.stop(); await r2.stop();
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.log('TARJETASGRUPO ' + JSON.stringify({ prueba: 'tarjetasgrupo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_tarjetasgrupo.txt'), logs.join('\n')); process.exit(1); });
