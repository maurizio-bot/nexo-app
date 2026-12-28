// F-84 (diagnóstico 3700, 23-12): en un grupo, lo que escribo no le llegaba a los miembros que NO son mis contactos: sin su fila en la libreta
// no se pedía su clave, no se le escuchaba por internet y lo suyo caía en Solicitudes: «Sin clave pública…» durante días.
// B conoce a A y a C (de cerca); A y C nunca se vieron. B crea el grupo con los dos; A y C se borran entre sí (o venían borrados de antes).
// Todo SOLO por internet (dos relés), con la barra de escribir y los botones de siempre:
//  M1  recién borrados: lo que A escribe en el grupo le llega a C y al revés, y la burbuja pasa a ✓✓;
//  M2  sin ninguna clave guardada (así venían de una versión anterior) y con B sin internet: el mensaje de A espera; al volver B, los dos
//      teléfonos le piden la clave que les falta, la comprueban contra el NEXO ID y lo pendiente sale solo, sin tocar nada;
//  M3  nadie vuelve a la libreta ni entra en Solicitudes, y un miembro que no es contacto no recibe saludo ni presencia;
//  M4  lo que A le había escrito a C en su chat 1 a 1 antes de borrarlo sigue sin salir (F-78);
//  M5  lo que va para C viaja cifrado: ningún evento de los relés lleva el texto;
//  M6  un ajeno no obtiene claves, y ni él ni un miembro cuelan una clave falsa ni la de alguien que no es del grupo;
//  M8  lo LARGO y los archivos del chat 1 a 1 de quien eliminé (F-90): llegan y se descartan, sin solicitud ni ✓✓: no vuelve solo a la libreta;
//  M9  (F-242, diagnósticos 3946 y 3968) dos miembros sin clave que valga: B da de uno una que no sale de su NEXO ID y del otro una sin paquete
//      del protocolo 2. A no toma ninguna, su diagnóstico dice cuántos y por qué (sin el NEXO ID), y cerrar y abrir la app tres veces no
//      vuelve a pedirle a B lo mismo; a quien entra al grupo entretanto sí se le pide enseguida;
//  M7  quien sale del grupo deja de tener su clave guardada.
// Uso: node grupomiembro.js [dir_build]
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
async function reabre(p) { const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]); try { p.win.bleInterface.net._closeAll(); } catch (e) {}
  // una página cerrada no hace nada en el teléfono; aquí lo que ya iba en camino abría un WebSocket sin documento y tumbaba la prueba (28-12, «_cookieJar» de null)
  p.win.WebSocket = function() { this.readyState = 3; this.send = this.close = () => {}; }; p.win.close(); await boot(p, ls); }
function vuelve(p) { p.noNet = false; p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); }
const ajeno0 = 'nx9zz8yy7x';
const online = (p) => p.win.bleInterface.net.online();

(async () => {
  const r = { prueba: 'grupomiembro', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c');
  const all = [A, B, C];
  all.forEach((p) => { radio.add(p.native); p.native.load(); });
  radio.block(A.native, C.native); // A y C no se ven nunca de cerca
  for (const p of all) await boot(p);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const [idA, idB, idC] = all.map(id);
  let paired = true;
  for (const q of [A, C]) { B.win.bleInterface.togglePanel(); paired = (await addFound(B, q.name)) && paired; B.win.bleInterface.togglePanel(); await sleep(500); }
  if (!paired) { console.log('GRUPOMIEMBRO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  for (const q of [A, C]) { await openChatWith(B, q.name); sendText(B, 'hola ' + q.name); await sleep(1500); await openChatWith(q, 'B'); sendText(q, 'hola B'); await sleep(1500); await closeChat(q); }
  await closeChat(B);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) radio.block(all[i].native, all[j].native);
  all.forEach((p) => p.win.bleInterface.net.tick());
  r.por_internet_s = await waitFor(() => [idA, idC].every((x) => B.win.bleInterface.linkOf(x) === 'internet'), 90000);

  B.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = B.win.document.getElementById('nexo-group-sheet');
  let gid = null;
  if (sheet) {
    sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new B.win.Event('change')); });
    const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Tres'; nm.dispatchEvent(new B.win.Event('input'));
    click(B.win, sheet.querySelector('#nexo-group-create')); await sleep(600);
    gid = Object.keys(B.win.bleInterface.groups.list)[0] || null;
  }
  r.grupo = !!gid;
  r.grupo_en_todos_s = await waitFor(() => [A, C].every((q) => !!q.win.bleInterface.groups.get(gid)), 90000);
  for (const q of [A, C]) { try { q.win.bleInterface.groups.acceptInvite(gid); } catch (e) {} }
  await sleep(3000);
  r.tarjetas = libreta(A).includes(idC) && libreta(C).includes(idA);

  // el aviso «Crea tu PIN de Fénix» puede salir en cualquier momento (también al borrar un guardián): se contesta «Ahora no», como la persona
  const luego = () => all.forEach((p) => { const b = p.win.document && p.win.document.querySelector('#nexo-copia-kwpend .copia-kw-luego'); if (b) { logs.push(ts() + ' [' + p.name + '] AVISO kwpend: Ahora no'); click(p.win, b); } });
  setInterval(luego, 100);
  // lo 1 a 1 que quedó pendiente antes de borrarlo (A sin internet)
  corta(A); await waitFor(() => !online(A), 10000);
  await abre(A, idC); sendText(A, 'privado para C'); await sleep(1500); await closeChat(A);
  await abre(A, gid); sendText(A, 'cero de A'); await sleep(1500); await closeChat(A); // y uno al grupo, en cola al borrarlo
  r.privado_pendiente = !/sent|delivered|read/.test(String(await stOf(A, idC, 'privado para C')));
  A.win.bleInterface.removeContact(idC); C.win.bleInterface.removeContact(idA);
  await waitFor(() => [A, C].every((p) => p.win.document.getElementById('nexo-copia-kwpend')), 3000);
  luego();
  vuelve(A); r.A_vuelve_s = await waitFor(() => online(A), 30000);
  r.borrados = !libreta(A).includes(idC) && !libreta(C).includes(idA);

  r.M1_cola_a_C_s = await waitFor(() => has(C, gid, 'cero de A'), 30000);

  // M1
  await abre(A, gid); sendText(A, 'uno de A');
  r.M1_a_C_s = await waitFor(() => has(C, gid, 'uno de A'), 30000);
  await abre(C, gid); sendText(C, 'uno de C');
  r.M1_a_A_s = await waitFor(() => has(A, gid, 'uno de C'), 30000);
  r.M1_vistos_s = await waitFor(async () => /delivered|read/.test(String(await stOf(A, gid, 'uno de A'))) && /delivered|read/.test(String(await stOf(C, gid, 'uno de C'))), 30000);

  // M2: como venían de antes: borrados y sin nada guardado; B sin internet
  corta(B); await waitFor(() => !online(B), 10000);
  const olvida = (p) => { const g = p.win.bleInterface.groups; g.mk = {}; if (g._kpAt) g._kpAt.clear(); g._save(); };
  olvida(A); olvida(C);
  [A, C].forEach((p) => p.win.bleInterface.net.tick());
  await sleep(1500);
  sendText(A, 'dos de A'); await sleep(9000);
  r.M2_espera = !(await has(C, gid, 'dos de A'));
  await reabre(A); await waitFor(() => online(A), 30000); await sleep(3000);
  vuelve(B); await waitFor(() => online(B), 30000);
  r.M2_a_C_s = await waitFor(() => has(C, gid, 'dos de A'), 60000);
  sendText(C, 'dos de C');
  r.M2_a_A_s = await waitFor(() => has(A, gid, 'dos de C'), 30000);
  r.M2_vistos_s = await waitFor(async () => /delivered|read/.test(String(await stOf(A, gid, 'dos de A'))), 30000);

  const disco = async (p) => { try { const o = JSON.parse((await p.win.Capacitor.Plugins.NexoBLE.loadFromFile({ filename: 'nexo_groups.json' })).content); return Object.keys(o.mk || {}).join(); } catch (e) { return String(e && e.message); } };
  r.M2_en_disco = (await disco(A)) === idC && (await disco(C)) === idA; // sobrevive a cerrar la app

  // M3
  const sol = (p) => p.win.bleInterface.pendingRequests().map((x) => String(x.id).toLowerCase());
  r.M3_libreta = !libreta(A).includes(idC) && !libreta(C).includes(idA) && !sol(A).includes(idC) && !sol(C).includes(idA);
  r.M3_lista = [listaDe(A), listaDe(C)];
  const net = (p) => p.win.bleInterface.net, hola = (p, x) => (net(p).peers.get(x) || {}).helloAt || 0;
  const h0 = [hola(A, idC), hola(C, idA)], b0 = [hola(A, idB), hola(C, idB)];
  [A, C].forEach((p) => net(p)._helloAll(true)); await sleep(1500);
  const oye = (p, x) => Array.from(net(p).presAuth ? net(p).presAuth.values() : []).some((v) => String(v && v.nx || v).toLowerCase() === x);
  r.M3_sin_saludo = hola(A, idC) === h0[0] && hola(C, idA) === h0[1];
  r.M3_sin_presencia = !oye(A, idC) && !oye(C, idA);
  r.M3_a_B = [hola(A, idB) - b0[0], hola(C, idB) - b0[1], oye(A, idB)];
  // M4
  r.M4_privado_no_sale = !(await C.win.vaultLoadMessages(idA)).some((m) => vis(m.content).trim() === 'privado para C') && !logs.some((l) => /^.*\[C\].*privado para C/.test(l));
  // M5
  const enRele = [].concat(...relays.map((x) => Array.from((x.events && x.events.values ? x.events.values() : x.events) || [])));
  r.M5_eventos = enRele.length;
  r.M5_cifrado = enRele.length > 0 && !enRele.some((ev) => /uno de A|dos de A|uno de C|dos de C/.test(JSON.stringify(ev)));

  // M6
  const acto = (x) => JSON.stringify(Object.assign({ type: 'nexo_act', g: gid }, x)), g1 = A.win.bleInterface.groups, clave = (g1.mk[idC] || {}).publicKey;
  const cuela = [g1.admite(idC, acto({ act: 'sc', t: 'x' }), clave), g1.admite(ajeno0, acto({ act: 'react', id: 'gm1', e: 'x' }), clave), g1.admite(idC, acto({ act: 'react', id: 'gm1', e: 'x' }), '')];
  g1.loaded = false; const sinLista = [g1.admite(ajeno0, acto({ act: 'sc', t: 'x' }), clave), g1.admite(ajeno0, acto({ act: 'react', id: 'gm1', e: 'x' }), ''), g1.admite(ajeno0, acto({ act: 'react', id: 'gm1', e: 'x' }), clave)]; g1.loaded = true;
  g1._later.splice(0).forEach((x) => x.fn()); // (se leyó)
  r.M6_acciones = cuela.every((v) => v === false) && sinLista[0] === false && sinLista[1] === false && (await sinLista[2]) === false && g1.admite(idC, acto({ act: 'react', id: 'gm1', e: 'x' }), clave) === true;
  const gA = A.win.bleInterface.groups, gB = B.win.bleInterface.groups, ajeno = ajeno0;
  const wire = JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 });
  const env = (x) => Object.assign({ type: 'nexo_grp', g: gid, n: 'Tres', m: [], i: 'gm' + Date.now().toString(36) + 'zz', c: wire }, x);
  let mandados = []; if (gB._syncAt) gB._syncAt.clear(); // (B acaba de contestar a los dos: el freno de 5 s no es lo que se mira aquí)
 const st0 = gB.sendText.bind(gB);
  gB.sendText = function (g, w, i, s, to, k) { mandados.push({ to, k: k || [] }); return st0.apply(null, arguments); };
  gB.receive(env({ q: 1, kp: [idC] }), ajeno, 'gmajeno1_x'); await sleep(500);
  r.M6_ajeno_no_obtiene = mandados.length === 0;
  mandados = [];
  gB.receive(env({ q: 1, kp: [idC, ajeno] }), idA, 'gmajeno2_x'); await sleep(500);
  r.M6_miembro_solo_miembros = mandados.length === 1 && String(mandados[0].to) === idA && mandados[0].k.length === 1 && String(mandados[0].k[0].nexoId).toLowerCase() === idC;
  const carta = B.win.NEXO_groupCards(gB.get(gid)).find((c) => c.nexoId.toLowerCase() === idC), b2 = carta && carta.b2;
  const buena = gA.mk && gA.mk[idC] && gA.mk[idC].publicKey;
  const falsa = B.win.bleInterface.ackSystem && A.win.bleInterface.getBLEContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === idB).publicKey;
  gA.mk = {}; if (gA._kpAt) gA._kpAt.clear();
  gA.receive(env({ k: [{ nexoId: idC.toUpperCase(), name: 'x', publicKey: falsa, b2: { ik: falsa } }] }), idB, 'gmajeno3_x'); await sleep(500);
  r.M6_clave_falsa_no_entra = !!falsa && !(gA.mk && gA.mk[idC]);
  gA.receive(env({ k: [{ nexoId: idC.toUpperCase(), name: 'x', publicKey: buena, b2 }] }), ajeno, 'gmajeno4_x');
  gA.receive(env({ k: [{ nexoId: ajeno.toUpperCase(), name: 'x', publicKey: falsa, b2: { ik: falsa } }] }), idB, 'gmajeno5_x'); await sleep(500);
  r.M6_ajeno_no_cuela = !(gA.mk && (gA.mk[idC] || gA.mk[ajeno])) && !libreta(A).includes(ajeno) && !libreta(A).includes(idC);
  gA.receive(env({ k: [{ nexoId: idC.toUpperCase(), name: 'x', publicKey: buena, b2 }] }), idB, 'gmajeno6_x');
  r.M6_la_buena_entra_s = await waitFor(() => !!buena && gA.mk && gA.mk[idC] && gA.mk[idC].publicKey === buena, 5000);

  // M8: C vuelve a agregar a A (A a él no) y le escribe un texto LARGO y un archivo en el chat 1 a 1: viajan por trozos y no pasaban por la puerta
  const tarjA = B.win.NEXO_groupCards(gB.get(gid)).find((c) => c.nexoId.toLowerCase() === idA), chatsA = async () => (await A.win.vaultLoadMessages(idC)).filter((m) => !m._own).length;
  C.win.bleInterface.addSharedContacts([Object.assign({}, tarjA, { name: 'A' })], null);
  gA.mk[idC].nt = 1; A.win.bleInterface.net.tick(); // (la tarjeta de M6 iba sin la marca de internet; la de verdad la lleva)
  A.win.bleInterface._reqSave('nexo_req_in', []); A.win.bleInterface._held = []; // (la bandeja vacía: solo cuenta lo de ahora)
  const antes8 = await chatsA(), largo = ('largo de C ' + 'palabra '.repeat(4000)).trim();
  await waitFor(() => libreta(C).includes(idA), 5000); C.win.bleInterface.net.tick(); await sleep(3000);
  const n8 = logs.length;
  await abre(C, idA); sendText(C, largo);
  r.M8_largo_descartado_s = await waitFor(() => logs.slice(n8).some((l) => l.indexOf('[A]') >= 0 && l.indexOf('Llega algo de ' + idC + ', eliminado') >= 0), 45000);
  const pasa8 = []; const h8 = (e) => pasa8.push(e.detail.fileId); A.win.addEventListener('nexo:ble:fileComplete', h8);
  const b64 = Buffer.from('archivo de C '.repeat(2500)).toString('base64');
  C.win.bleInterface.sendFile(idA, 'msg' + Date.now() + 'arch8', b64, { type: 'file', name: 'x.txt', mime: 'text/plain', size: 32500 }).catch(() => {});
  await sleep(8000); A.win.removeEventListener('nexo:ble:fileComplete', h8);
  r.M8_sin_solicitud = !sol(A).includes(idC);
  r.M8_no_entra = !libreta(A).includes(idC) && (await chatsA()) === antes8 && !pasa8.length;
  r.M8_clave_sigue = !!(gA.mk && gA.mk[idC]);
  r.M8_sin_vistos = !/delivered|read/.test(String(await stOf(C, idA, largo)));
  C.win.bleInterface.removeContact(idA); await closeChat(C);

  // M9
  const [v1, v2, v3] = ['nx9aa1bb2c', 'nx8dd3ee4f', 'nx7gg5hh6j'], cartas0 = B.win.NEXO_groupCards;
  const malas = [{ nexoId: v1.toUpperCase(), name: '', publicKey: falsa, nt: 1, b2: { ik: falsa } }, { nexoId: v2.toUpperCase(), name: '', publicKey: falsa, nt: 1 }];
  B.win.NEXO_groupCards = (g) => cartas0(g).concat(malas.filter((c) => g.members.indexOf(c.nexoId.toLowerCase()) >= 0));
  const pide = (desde) => logs.slice(desde).filter((l) => l.indexOf('[A]') >= 0 && /sin la clave de/.test(l) && l.indexOf('se la pido a ' + idB) >= 0).length;
  if (gA._kpAt) gA._kpAt.clear(); if (gB._syncAt) gB._syncAt.clear();
  let n9 = logs.length;
  await gB.addMembers(gid, [v1, v2], []);
  r.M9_pide_s = await waitFor(() => pide(n9) === 1, 60000);
  r.M9_descarta_s = await waitFor(() => logs.slice(n9).some((l) => l.indexOf('[A]') >= 0 && l.indexOf('Clave de ' + v1 + ' que no da su NEXO ID') >= 0), 30000); await sleep(500);
  const fila = async () => (String(await A.win.NEXO_diagText()).split('\n').find((l) => /^\s*Grupo .*sin clave/.test(l)) || '');
  r.M9_diag = await fila(); const bien = (l) => /2 miembro\(s\) sin clave/.test(l) && /1 no da su NEXO ID/.test(l) && /1 sin protocolo 2/.test(l) && !/nx[0-9a-z]{8}/.test(l);
  r.M9_ninguna_entra = !gA.mk[v1] && !gA.mk[v2];
  n9 = logs.length; r.M9_pedidos_al_reabrir = [];
  for (let i = 0; i < 3; i++) {
    if (i === 2) { corta(A); await gB.addMembers(gid, [v3], []); r.M9_antes_de_v3 = pide(n9); }
    if (i === 2) vuelve(A);
    await reabre(A); await waitFor(() => online(A), 30000); await sleep(4000); r.M9_pedidos_al_reabrir.push(pide(n9));
  }
  r.M9_diag_reabierta = await fila();
  r.M9_nuevo_s = await waitFor(() => pide(n9) >= 1, 60000); r.M9_total = pide(n9);
  // y con la espera en un día por muchos pedidos, reabrir la app 3 h después del último sí vuelve a pedir (antes, siempre que se abría)
  const lejos = () => { const g = A.win.bleInterface.groups; g._kpAt.clear(); [idB, idC].forEach((x) => g._kpAt.set(gid + '|' + x, { at: Date.now() - 3 * 3600000, n: 12, f: g._faltan(g.get(gid)) })); g._save(); return g; };
  n9 = logs.length; lejos().pideClaves(); r.M9_calla = pide(n9) === 0;
  await reabre(A); await waitFor(() => online(A), 30000); r.M9_a_las_3h_s = await waitFor(() => pide(n9) === 1, 15000);
  const gA9 = A.win.bleInterface.groups;

  // M7
  gB.kick(gid, idC);
  r.M7_fuera_s = await waitFor(() => { const g = gA9.get(gid); return g && g.s && g.s.m.indexOf(idC) < 0 && !(gA9.mk && gA9.mk[idC]); }, 60000);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const s = (k) => r[k] !== null && r[k] !== undefined;
  const ok = r.grupo && r.tarjetas && r.privado_pendiente && r.borrados && s('M1_cola_a_C_s') && r.M6_acciones && s('M1_a_C_s') && s('M1_a_A_s') && s('M1_vistos_s') && r.M2_espera && s('M2_a_C_s') && s('M2_a_A_s') && s('M2_vistos_s') && r.M2_en_disco
    && r.M3_libreta && r.M3_sin_saludo && r.M3_sin_presencia && r.M4_privado_no_sale && r.M5_cifrado && r.M6_ajeno_no_obtiene && r.M6_miembro_solo_miembros && r.M6_clave_falsa_no_entra && r.M6_ajeno_no_cuela && s('M6_la_buena_entra_s') && s('M8_largo_descartado_s') && r.M8_sin_solicitud && r.M8_no_entra && r.M8_clave_sigue && r.M8_sin_vistos && s('M7_fuera_s') && s('M9_pide_s') && s('M9_descarta_s') && bien(r.M9_diag) && r.M9_ninguna_entra && r.M9_antes_de_v3 === 0 && s('M9_nuevo_s') && r.M9_total === 1 && r.M9_calla && s('M9_a_las_3h_s') && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GRUPOMIEMBRO ' + JSON.stringify(r));
  logs.push('RESULTADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_grupomiembro.txt'), logs.join('\n'));
  all.forEach((p) => { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} });
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GRUPOMIEMBRO ' + JSON.stringify({ prueba: 'grupomiembro', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_grupomiembro.txt'), logs.join('\n')); process.exit(1); });
