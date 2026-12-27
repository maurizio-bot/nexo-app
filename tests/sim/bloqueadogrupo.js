// F-104: a quien bloqueé sin tenerlo de contacto no lo mete en mi libreta un grupo en común, y el grupo sigue igual entre los dos.
// A y C no se conocen; B conoce a los dos. C le manda a A una solicitud por internet y A pulsa «Bloquear». Todo SOLO por internet:
//  G1  B crea un grupo con los dos y se queda sin internet: A entra y C no aparece en su libreta ni en Solicitudes;
//  G2  aun sin B, lo que A escribe en el grupo le llega a C y al revés (la clave venía con la invitación);
//      al volver B, los dos quedan con ✓✓;
//  G3  lo que C le escribe a A en el chat 1 a 1 no entra;
//  G4  lo mismo cuando B lo suma después a un grupo que ya estaba.
//  G5  si A le pide agregarse (por su ID, por su ficha en el grupo, por una tarjeta o por su enlace), no sale nada y se ofrece «Desbloquear»;
//      «Cancelar» lo deja bloqueado, «Desbloquear» lo desbloquea, y entonces sí se le puede pedir.
// Uso: node bloqueadogrupo.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onInviteLink', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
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

(async () => {
  const r = { prueba: 'bloqueadogrupo', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b'), C = mk('C', 'CC:CC:CC:CC:CC:03', 'c');
  const all = [A, B, C];
  all.forEach((p) => { radio.add(p.native); p.native.load(); });
  radio.block(A.native, C.native); // A y C no se ven nunca de cerca
  await Promise.all(all.map((p) => boot(p)));
  const [idA, idB, idC] = all.map((p) => p.win.bleInterface.localNexoId.toLowerCase());
  const fin = async (ok) => {
    r.resultado = ok ? 'OK' : 'FALLO';
    console.log('BLOQUEADOGRUPO ' + JSON.stringify(r)); logs.push('RESULTADO ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_bloqueadogrupo.txt'), logs.join('\n'));
    process.exit(ok ? 0 : 1);
  };
  let paired = true;
  for (const q of [A, C]) { B.win.bleInterface.togglePanel(); paired = (await addFound(B, q.name)) && paired; B.win.bleInterface.togglePanel(); await sleep(500); }
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  for (const q of [A, C]) { await openChatWith(B, q.name); sendText(B, 'hola ' + q.name); await sleep(1500); await openChatWith(q, 'B'); sendText(q, 'hola B'); await sleep(1500); await closeChat(q); }
  await closeChat(B);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) radio.block(all[i].native, all[j].native);
  all.forEach((p) => p.win.bleInterface.net.tick());
  r.por_internet_s = await waitFor(() => [idA, idC].every((x) => B.win.bleInterface.linkOf(x) === 'internet'), 90000);
  setInterval(() => all.forEach((p) => { const b = p.win.document && p.win.document.querySelector('#nexo-copia-kwpend .copia-kw-luego'); if (b) click(p.win, b); }), 100);

  // C le pide a A; A lo bloquea en la propia solicitud
  const sol = (p) => p.win.bleInterface.pendingRequests().map((x) => String(x.id).toLowerCase());
  await C.win.bleInterface.addByNexoId(idA);
  r.solicitud_s = await waitFor(() => sol(A).includes(idC), 30000);
  const boton = () => A.win.document.querySelector('#ble-requests-list .ble-req-block'); // la del panel «Agregar»: su hoja va por encima del panel
  A.win.bleInterface.togglePanel(); await sleep(300);
  A.win.bleInterface.renderRequests(); r.boton_s = await waitFor(() => !!boton(), 5000);
  click(A.win, boton()); await waitFor(() => A.win.document.querySelector('#nexo-block-menu .chat-block'), 3000);
  click(A.win, A.win.document.querySelector('#nexo-block-menu .chat-block'));
  const bloq = () => !!JSON.parse(A.win.localStorage.getItem('nexo_blocked') || '{}')[idC];
  r.bloqueado_s = await waitFor(() => bloq() && !sol(A).includes(idC), 5000);
  A.win.bleInterface.togglePanel(); await sleep(300);

  const gA = A.win.bleInterface.groups, gB = B.win.bleInterface.groups, gC = C.win.bleInterface.groups;
  const visto = async (p, gid, txt) => /delivered|read/.test(String(await stOf(p, gid, txt)));
  const limpia = () => !libreta(A).includes(idC) && !listaDe(A).includes('C') && !sol(A).includes(idC);

  // Crear un grupo con la hoja de siempre, eligiendo por nombre
  const crea = async (nombre, quienes) => {
    const antes = Object.keys(gB.list);
    B.win.NEXO_newGroupWith(); await sleep(400);
    const h = B.win.document.getElementById('nexo-group-sheet');
    h.querySelectorAll('.nexo-pick-row').forEach((f) => { const cb = f.querySelector('input'); cb.checked = quienes.some((q) => f.textContent.trim() === q || f.textContent.trim().endsWith(q)); cb.dispatchEvent(new B.win.Event('change')); });
    const nm = h.querySelector('#nexo-group-name'); nm.value = nombre; nm.dispatchEvent(new B.win.Event('input'));
    click(B.win, h.querySelector('#nexo-group-create')); await sleep(600);
    return Object.keys(gB.list).find((k) => !antes.includes(k)) || '';
  };

  // G1, G2: la clave de C viene en la invitación y B ya no está para volver a darla
  const gid = await crea('Uno', ['A', 'C']); r.G1_tres = !!gid && gB.get(gid).members.length === 3;
  r.G1_invita_s = await waitFor(() => !!gA.get(gid) && !!gC.get(gid), 60000);
  if (r.G1_invita_s === null) return fin(false);
  // otra tarjeta de C, con una clave que no es la suya, llega con la invitación aún sin contestar: la buena no se pierde
  gB.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'antes de entrar' }), null, null, [idA], [{ nexoId: idC.toUpperCase(), name: 'C', publicKey: B.win.bleInterface._contactKey(idA) }]);
  r.G1_otra_tarjeta_s = await waitFor(() => has(A, gid, 'antes de entrar'), 20000);
  await sleep(1000); corta(B); await waitFor(() => !online(B), 10000);
  gA.acceptInvite(gid); gC.acceptInvite(gid);
  // Cada uno escribe cuando ya alcanza al otro por internet: antes, lo que sale por B caído espera a B (F-195: también sin bloqueo).
  // C no ve a A hasta que A le escribe (A no lo tiene de contacto): primero A, y con eso C.
  const alcanza = (p, id) => p.win.bleInterface.net.canReach(id);
  r.G1_A_alcanza_s = await waitFor(() => alcanza(A, idC), 60000);
  r.G1_no_entra = limpia();
  await abre(A, gid); sendText(A, 'uno de A');
  r.G2_a_C_s = await waitFor(() => has(C, gid, 'uno de A'), 60000);
  r.G2_C_alcanza_s = await waitFor(() => alcanza(C, idA), 30000);
  await abre(C, gid); sendText(C, 'uno de C');
  r.G2_a_A_s = await waitFor(() => has(A, gid, 'uno de C'), 60000);
  r.G2_no_entra = limpia() && bloq();

  // G3: el chat 1 a 1 de C (a él A sí le entró por el grupo) sigue sin entrar; control: lo del grupo escrito después sí
  r.G3_C_lo_tiene = libreta(C).includes(idA);
  await abre(C, idA); sendText(C, 'privado de C'); await sleep(1000);
  await abre(C, gid); sendText(C, 'dos de C');
  r.G3_control_s = await waitFor(() => has(A, gid, 'dos de C'), 30000);
  r.G3_privado_no = !(await has(A, idC, 'privado de C')) && !(await visto(C, idA, 'privado de C')) && limpia();

  // G4: C fuera del primero (A deja de tener su clave) y sumado después a otro que ya estaba
  vuelve(B); r.G4_vuelve_s = await waitFor(() => online(B), 30000);
  r.G2_vistos_s = await waitFor(async () => (await visto(A, gid, 'uno de A')) && (await visto(C, gid, 'dos de C')), 30000); // (con B de vuelta: el ✓✓ de un grupo es de todos)
  const gid2 = await crea('Dos', ['A']); r.G4_dos = !!gid2 && gB.get(gid2).members.length === 2;
  await waitFor(() => !!gA.get(gid2), 30000); gA.acceptInvite(gid2);
  gB.kick(gid, idC);
  r.G4_sin_clave_s = await waitFor(() => { const g = gA.get(gid); return g && g.s && g.s.m.indexOf(idC) < 0 && !(gA.mk && gA.mk[idC]); }, 60000);
  await gB.addMembers(gid2, [idC], B.win.NEXO_groupCards({ members: [idA, idB, idC] }));
  r.G4_sumado_s = await waitFor(() => { const g = gA.get(gid2); return g && g.members.indexOf(idC) >= 0 && !!gC.get(gid2); }, 60000);
  await sleep(1000); corta(B); await waitFor(() => !online(B), 10000);
  gC.acceptInvite(gid2);
  r.G4_A_alcanza_s = await waitFor(() => alcanza(A, idC), 60000);
  await abre(A, gid2); sendText(A, 'tres de A');
  r.G4_a_C_s = await waitFor(() => has(C, gid2, 'tres de A'), 30000);
  r.G4_C_alcanza_s = await waitFor(() => alcanza(C, idA), 30000);
  await abre(C, gid2); sendText(C, 'tres de C');
  r.G4_a_A_s = await waitFor(() => has(A, gid2, 'tres de C'), 30000);
  r.G4_no_entra = limpia();

  // G5
  vuelve(B); await waitFor(() => online(B), 30000);
  const dA = A.win.document, hoja = () => dA.getElementById('nexo-unblock-menu'), pedida = () => JSON.parse(A.win.localStorage.getItem('nexo_req_out') || '[]').some((x) => String(x.id).toLowerCase() === idC);
  const ofrece = async (k) => { const s0 = await waitFor(() => !!hoja(), 4000); r['G5_' + k] = s0 !== null && bloq() && !pedida() && limpia(); return r['G5_' + k]; };
  const cancela = async () => { click(A.win, hoja() && hoja().querySelector('.mm-cancel')); await sleep(200); return !hoja() && bloq(); };
  const porId = () => { dA.getElementById('ble-addid-input').value = idC.toUpperCase(); click(A.win, dA.getElementById('ble-addid-btn')); };
  A.win.bleInterface.togglePanel(); await sleep(300); porId();
  await ofrece('por_id'); r.G5_texto = hoja() ? hoja().textContent : ''; r.G5_cancelar = await cancela();
  A.win.bleInterface.togglePanel(); await sleep(300);
  await abre(A, gid2); await waitFor(() => dA.querySelector('.msg-group-from[data-nx="' + idC + '"]'), 5000);
  click(A.win, dA.querySelector('.msg-group-from[data-nx="' + idC + '"]')); await sleep(300);
  click(A.win, dA.querySelector('#nexo-member-card .mcard-add')); await ofrece('por_ficha'); await cancela(); await closeChat(A);
  // B le comparte a C en su chat
  await abre(B, idA); click(B.win, B.win.document.querySelector('.attach-menu-item[data-type="contact"]')); await sleep(400);
  const hs = B.win.document.getElementById('nexo-share-sheet'), fila = hs && Array.from(hs.querySelectorAll('.nexo-pick-row')).find((x) => x.textContent.indexOf('C') === 0);
  if (fila) { const cb = fila.querySelector('input'); cb.checked = true; cb.dispatchEvent(new B.win.Event('change')); }
  click(B.win, hs && hs.querySelector('#nexo-share-send'));
  await abre(A, idB); const tarj = () => dA.querySelector('#messages-container .contact-card .contact-card-add');
  await waitFor(() => !!tarj(), 15000); const antesT = tarj() ? tarj().textContent : ''; click(A.win, tarj());
  await ofrece('por_tarjeta'); r.G5_tarjeta_igual = !!antesT && !!tarj() && tarj().textContent === antesT; await cancela(); await closeChat(A);
  // su enlace: la pantalla «te está esperando»
  A.native.emit('onInviteLink', { id: idC, code: 'ABCD2345', name: 'C', x: '', play: true }); await waitFor(() => dA.getElementById('nx-espera-ok'), 8000);
  click(A.win, dA.getElementById('nx-espera-ok')); await sleep(800);
  r.G5_por_enlace = !!dA.getElementById('nx-espera-ok') && dA.getElementById('nx-espera-ok').textContent === 'Desbloquear' && bloq() && !pedida();
  click(A.win, dA.getElementById('nx-espera-no')); await sleep(200);
  // desbloquear y pedirlo otra vez
  A.win.bleInterface.togglePanel(); await sleep(300); porId(); await waitFor(() => !!hoja(), 4000);
  click(A.win, hoja() && hoja().querySelector('.chat-unblock')); await sleep(800);
  r.G5_desbloquea = !hoja() && !bloq() && !pedida();
  // C conserva a A de contacto y contesta «sí» en el acto: la solicitud pasa de enviada a «aceptó tu solicitud» y A la confirma (SEC-2)
  const acepto = () => JSON.parse(A.win.localStorage.getItem('nexo_req_in') || '[]').find((x) => String(x.id).toLowerCase() === idC);
  porId(); await waitFor(() => dA.querySelector('#nx-id-sale .nx-bg-manda'), 12000); click(A.win, dA.querySelector('#nx-id-sale .nx-bg-manda')); r.G5_ahora_si_s = await waitFor(() => { const x = acepto(); return !!x && x.acc === true; }, 30000); r.G5_nota = 'nota: ' + dA.getElementById('ble-addid-note').textContent;
  A.win.bleInterface.renderRequests(); await waitFor(() => !!dA.querySelector('#ble-requests-list .ble-req-accept'), 5000);
  click(A.win, dA.querySelector('#ble-requests-list .ble-req-accept'));
  r.G5_agregado_s = await waitFor(() => libreta(A).includes(idC) && !pedida() && !acepto(), 15000);

  const mal = Object.keys(r).filter((k) => r[k] === null || r[k] === undefined || r[k] === false);
  if (mal.length) r.mal = mal;
  await fin(!mal.length);
})().catch((e) => { console.log('BLOQUEADOGRUPO ' + JSON.stringify({ prueba: 'bloqueadogrupo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_bloqueadogrupo.txt'), logs.join('\n')); process.exit(1); });
