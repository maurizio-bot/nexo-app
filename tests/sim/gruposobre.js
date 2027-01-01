// 06-12 (docs/PRESENCIA_RELES.md condición 7; diag. S24 3229: relés «too many gift wraps»): UN SOBRE POR MENSAJE DE GRUPO por internet
// en vez de uno por miembro, a los miembros que pueden leerlo (build nueva, ya tienen la llave de remitente de quien escribe y su app está
// a la vista); a las builds viejas, el sobre por miembro de siempre, solo a ellas (condición 9). Cuatro teléfonos SOLO por internet (dos
// relés): A crea un grupo con B, C y D; D simula una build vieja (sin sobres de grupo). Tras un primer mensaje (lleva la llave), A escribe 4:
//  G1  los 4 llegan a B, C y D, al chat del grupo;
//  G2  la burbuja de A pasa a ✓✓ en los 4 (las ✓✓ de grupo, como siempre: una por miembro);
//  G3  sobres de A para esos 4: 4 de grupo (uno por mensaje para B y C) + 4 para D (por miembro) = 8; ninguno por miembro a B ni a C
//      (base: 12, uno por miembro y mensaje; se cuentan los sobres de mensaje —chat, reenvío, reintento—, no los de Jump que A pasa entre ellos);
//  G4  D (build vieja) recibe por su sobre de siempre: ninguno de grupo le hace falta.
//  G7  de un sobre de grupo solo vale el mensaje del grupo: lo demás que ponga su autor no se usa; G8 y el autor es quien lo firmó; G9 nombre, orden y hora con otro tipo no entran.
//  G10 al miembro con internet prestado, su copia por miembro (el sobre del grupo va a dos relés y él oye uno).
// Uso: node gruposobre.js [dir_build]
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
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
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

(async () => {
  const r = { prueba: 'gruposobre', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const mk = (n, mac, wifi, old) => ({ name: n, old, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'casa'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c'), D = mk('D', 'DD:DD:DD:DD:DD:04', 'd', true);
  const all = [A, B, C, D];
  all.forEach((p) => { radio.add(p.native); p.native.load(); });
  for (const p of all) await boot(p);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const [idB, idC, idD] = [B, C, D].map(id);
  let paired = true;
  for (const q of [B, C, D]) { A.win.bleInterface.togglePanel(); paired = (await addFound(A, q.name)) && paired; A.win.bleInterface.togglePanel(); await sleep(500); }
  if (!paired) { console.log('GRUPOSOBRE ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  for (const q of [B, C, D]) { await openChatWith(A, q.name); sendText(A, 'hola ' + q.name); await sleep(1500); await openChatWith(q, 'A'); sendText(q, 'hola A'); await sleep(1500); await closeChat(q); }
  await closeChat(A);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) radio.block(all[i].native, all[j].native);
  all.forEach((p) => p.win.bleInterface.net.tick());
  r.por_internet_s = await waitFor(() => [idB, idC, idD].every((x) => A.win.bleInterface.linkOf(x) === 'internet'), 90000);

  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  let gid = null;
  if (sheet) {
    sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
    const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Cuatro'; nm.dispatchEvent(new A.win.Event('input'));
    click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(600);
    gid = Object.keys(A.win.bleInterface.groups.list)[0] || null;
  }
  r.grupo = !!gid;
  if (gid) {
    r.grupo_en_todos_s = await waitFor(() => [B, C, D].every((q) => !!q.win.bleInterface.groups.get(gid)), 90000);
    // los miembros aceptan la invitación (escriben al grupo: así A también sabe de su build)
    for (const q of [B, C, D]) { try { q.win.bleInterface.groups.acceptInvite(gid); } catch (e) {} }
    await sleep(3000);
    sendText(A, 'w1');
    r.w1_llega_s = await waitFor(async () => (await has(B, gid, 'w1')) && (await has(C, gid, 'w1')) && (await has(D, gid, 'w1')), 60000);
    r.w1_entregado_s = await waitFor(async () => /delivered|read/.test(String(await stOf(A, gid, 'w1'))), 60000);
    r.visibles_s = await waitFor(() => [idB, idC].every((x) => A.win.bleInterface.net.peerVisible && A.win.bleInterface.net.peerVisible(x)), 120000);
    // cuenta de lo que sube A desde aquí
    const net = A.win.bleInterface.net, cls = (ev) => (net._evClase && net._evClase.get(ev)) || '';
    const cuenta = { grupo: 0 }; [idB, idC, idD].forEach((x) => { cuenta[x] = 0; });
    let midiendo = true;
    const po = net._publishOwn.bind(net);
    // 09-12 (zona de CI 3250, ~1 de cada 4 con carga): un «reintento ba» (acuse por tandas de un fragmento de Fénix que B le mandó a A) no es
    // una copia del mensaje de grupo: se cuentan los sobres de CHAT (y sus reintentos), no los acuses
    const clases = {};
    net._publishOwn = function (ev, only, nx) { if (midiendo && nx in cuenta && /^(chat|reenv|reintento chat)/.test(cls(ev))) { cuenta[nx]++; clases[cls(ev)] = (clases[cls(ev)] || 0) + 1; } return po(ev, only, nx); };
    const pe = net.publishEach.bind(net);
    // 06-12 (etiqueta SECRETA): las etiquetas con que A publica los sobres del grupo
    const etiquetas = [];
    net.publishEach = function (ev, t, o) { if (cls(ev) === 'grupo') { if (midiendo) cuenta.grupo++; (ev.tags || []).forEach((tg) => { if (tg[0] === 'p') etiquetas.push(tg[1]); }); } return pe(ev, t, o); };
    const llegan = [], entregados = [];
    for (let k = 1; k <= 4; k++) {
      const t = 'm' + k;
      sendText(A, t);
      llegan.push(await waitFor(async () => (await has(B, gid, t)) && (await has(C, gid, t)) && (await has(D, gid, t)), 60000));
    }
    for (let k = 1; k <= 4; k++) entregados.push(await waitFor(async () => /delivered|read/.test(String(await stOf(A, gid, 'm' + k))), 60000));
    await sleep(2000);
    midiendo = false;
    r.clases = clases; r.llegan_s = llegan; r.entregados_s = entregados; r.sobres_de_A = cuenta;
    r.G1_llegan = llegan.every((v) => v !== null);
    r.G2_entregados = entregados.every((v) => v !== null);
    r.G3_un_sobre_por_mensaje = cuenta.grupo === 4 && cuenta[idB] + cuenta[idC] === 0 && cuenta.grupo + cuenta[idB] + cuenta[idC] + cuenta[idD] <= 9;
    r.G4_vieja_por_miembro = cuenta[idD] >= 4;
    // G5 (06-12, seguridad): la etiqueta NO sale solo del id del grupo: quien lo conoce (sin la llave de remitente de A) no la calcula y no
    // puede vigilar el tráfico del grupo en los relés; B y C (miembros) sí la escuchan
    const dia = (o) => new Date(Date.now() + o * 86400000).toISOString().substring(0, 10);
    const conSoloId = [0, -1].map((o) => { try { return net._grpTag(gid, dia(o)); } catch (e) { return null; } }).filter(Boolean).map((t) => t.pub);
    const ajena = (() => { const b = new Uint8Array(32); A.win.crypto.getRandomValues(b); let x = ''; b.forEach((c) => { x += String.fromCharCode(c); }); return A.win.btoa(x); })();
    const conOtraLlave = (net._grpTag(gid, dia(0), ajena) || {}).pub;
    r.G5_etiquetas = etiquetas.length;
    r.G5_no_miembro_con_el_id_no_la_calcula = etiquetas.length > 0 && !etiquetas.some((t) => conSoloId.indexOf(t) >= 0 || t === conOtraLlave);
    r.G5_miembros_la_escuchan = etiquetas.length > 0 && [B, C].every((q) => etiquetas.every((t) => q.win.bleInterface.net.grpTags && q.win.bleInterface.net.grpTags.has(t)));
    // G6: D sale del grupo (A lo expulsa; quedan B y C, a los que cubre el sobre): la llave de A cambia y las etiquetas de lo siguiente no
    // las calcula D con nada de lo que tiene (ni el id, ni las llaves de A que guardaba)
    const antes = etiquetas.length;
    const kA = id(A).toLowerCase();
    A.win.bleInterface.groups.kick(gid, idD);
    r.G6_D_fuera_s = await waitFor(() => { const g = D.win.bleInterface.groups.get(gid); return !g || g.kicked || g.left || !(g.s && g.s.m || []).map((x) => x.toLowerCase()).includes(idD.toLowerCase()); }, 60000);
    const llavesDeC = () => { const g = D.win.bleInterface.groups.get(gid); return ((g && g.rk && g.rk[kA]) || []).slice(); };
    const kC = llavesDeC();
    for (let k = 1; k <= 4; k++) {
      const t = 'k' + k;
      sendText(A, t);
      await waitFor(async () => (await has(B, gid, t)) && (await has(C, gid, t)), 60000);
      await waitFor(async () => /delivered|read/.test(String(await stOf(A, gid, t))), 30000);
    }
    await sleep(1500);
    const nuevas = etiquetas.slice(antes), kC2 = kC.concat(llavesDeC());
    const deC = [];
    kC2.forEach((k) => [0, -1].forEach((o) => { const t = net._grpTag(gid, dia(o), k); if (t) deC.push(t.pub); }));
    conSoloId.forEach((t) => deC.push(t));
    const escuchaC = D.win.bleInterface.net.grpTags ? Array.from(D.win.bleInterface.net.grpTags.keys()) : [];
    r.G6_etiquetas_tras_salir = nuevas.length;
    r.G6_el_que_sale_no_la_calcula = nuevas.length > 0 && !nuevas.some((t) => deC.indexOf(t) >= 0 || escuchaC.indexOf(t) >= 0);
    // G7: lo que un miembro ponga en su sobre fuera del mensaje del grupo (un adjunto, otro id) no se usa: llega el texto, al grupo, con su id
    const armar = A.win.bleInterface._chatEnv, en = etiquetas.length, idA = id(A); let puestos = 0;
    A.win.bleInterface._chatEnv = function () { const e = armar.apply(this, arguments); if (/nexo_grp/.test(String(e.payload.text))) { e.payload.attachment = { type: 'attachment', attachmentType: 'image/png', payload: 'BwcHBwcHBwcHBwcH', meta: { name: 'fuera.png' } }; e.messageId = 'msg1700000000000fuera'; e.payload.senderName = { a: 1 }; e.seq = 'x'; e.ts = {}; if (/ocho/.test(e.payload.text)) e.payload.senderNexoId = idC; puestos++; } return e; };
    sendText(A, 'siete'); r.G7_llega_s = await waitFor(async () => (await has(B, gid, 'siete')) && (await has(C, gid, 'siete')), 20000); sendText(A, 'ocho'); r.G8_llega_s = await waitFor(async () => has(B, gid, 'ocho'), 20000); A.win.bleInterface._chatEnv = armar;
    const oB = (await B.win.vaultLoadMessages(gid)).find((m) => vis(m.content).trim() === 'ocho') || {}; r.G8_de = [oB.senderNexoId, idA, idC]; r.G8_autor_de_verdad = r.G8_llega_s !== null && String(oB.senderNexoId).toLowerCase() === idA;
    const deB = (await B.win.vaultLoadMessages(gid)).find((m) => vis(m.content).trim() === 'siete') || {}, uno = JSON.stringify(await B.win.vaultLoadMessages(idA)), grupo7 = JSON.stringify(await B.win.vaultLoadMessages(gid));
    r.G7_por_sobre = puestos > 0 && etiquetas.length > en; r.G7_solo_el_mensaje = r.G7_llega_s !== null && uno.indexOf('fuera.png') < 0 && grupo7.indexOf('fuera.png') < 0 && !/fuera$/.test(String(deB.messageId || deB.msgId)); r.G9_tipos = [typeof deB.senderName, typeof deB.seq, typeof deB.timestamp]; r.G9_ok = r.G9_tipos.join() === 'string,number,number';
    // G10 (F-290): C está con internet prestado: oye UN relé, que puede no ser el del sobre del grupo: no cuenta como cubierto y le va su copia, por todos
    const pc = net.peers.get(idC.toLowerCase()); Object.defineProperty(pc, 'gw', { get: () => true, set() {}, configurable: true });
    const antes10 = etiquetas.length; cuenta[idC] = 0; midiendo = true;
    sendText(A, 'diez'); r.G10_llega_s = await waitFor(async () => (await has(B, gid, 'diez')) && (await has(C, gid, 'diez')), 20000); await sleep(1500); midiendo = false;
    r.G10_prestado_con_su_copia = r.G10_llega_s !== null && etiquetas.length === antes10 && cuenta[idC] >= 1; delete pc.gw; pc.gw = false;
  }
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.grupo && r.G1_llegan && r.G2_entregados && r.G3_un_sobre_por_mensaje && r.G4_vieja_por_miembro && r.G5_no_miembro_con_el_id_no_la_calcula && r.G5_miembros_la_escuchan && r.G6_el_que_sale_no_la_calcula && r.G7_por_sobre && r.G7_solo_el_mensaje && r.G8_autor_de_verdad && r.G9_ok && r.G10_prestado_con_su_copia && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GRUPOSOBRE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_gruposobre.txt'), logs.join('\n'));
  all.forEach((p) => { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} });
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GRUPOSOBRE ' + JSON.stringify({ prueba: 'gruposobre', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_gruposobre.txt'), logs.join('\n')); process.exit(1); });
