// F-84 (lectura en frío del 23-12): la puerta de lo que manda un miembro del grupo que NO es mi contacto.
//  P1  un sobre de grupo a medias (sin texto ni miembros), corto o largo: no abre un chat 1 a 1 ni vuelve a la libreta;
//  P2  un sobre de grupo bueno con un adjunto por fuera: tampoco;
//  P3  el HD de un miembro no sustituye el vídeo que mandó otro;
//  Con la lista de grupos sin leer (arranque):
//  P4  otro que usa el mismo id con otra clave no ocupa el sitio del mensaje bueno: el bueno entra tras reiniciar;
//  P5  un largo que dice ser de un CONTACTO con otra clave queda retenido, como siempre: no entra en el grupo;
//  P6  el largo que espera, si llega repetido, no recibe ✓✓ antes de comprobarse.
//  P7  alguien con otra clave dice ser él y, antes de leerse la lista, lo agrego de verdad: lo del otro queda retenido (corto y aviso 1 a 1).
// F-84c (lo menor de esa lectura):
//  P8  lo de P7, ya retenido, no se vuelve a atender en cada arranque: pasa a lo retenido y deja de esperar;
//  P9  si al arrancar el archivo de contactos sale dañado, lo que un contacto dejó en espera no se borra: entra al poder leerlos;
//  P10 otro ocupó antes el id del vídeo: el HD llega al vídeo de su autor, no al del otro ni se descarta.
//  P11 lo mismo, si ese id lo ocupó otro en otro grupo nuestro.
// Uso: node miembropuerta.js [dir_build]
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

(async () => {
  const r = { prueba: 'miembropuerta', build: path.basename(buildDir) };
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
  if (!paired) { console.log('MIEMBROPUERTA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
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
  A.win.bleInterface.removeContact(idC); C.win.bleInterface.removeContact(idA);
  await sleep(1500);
  r.borrados = !libreta(A).includes(idC) && !libreta(C).includes(idA);
  const cerca = (si) => [[A, B], [B, C]].forEach(([x, y]) => (si ? radio.unblock(x.native, y.native) : radio.block(x.native, y.native)));
  const falsa = A.win.bleInterface.getBLEContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === idB).publicKey;
  const idDe = async (p, t) => (await own(p, gid, t) || {}).msgId, enG = async (t) => (await A.win.vaultLoadMessages(gid)).some((m) => !m._own && String(vis(m.content)).trim() === t);
  const espera9 = () => Array.from(A.native.files.keys()).filter((k) => /^nexo_grpw_/.test(k)).length;
  const menuEdita = async (p, mid, t) => {
    const el = p.win.document.querySelector('.message[data-msg-id="' + mid + '"]'); if (!el) return false;
    (el.querySelector('.msg-content') || el).dispatchEvent(new p.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await sleep(500);
    const it = p.win.document.querySelector('#nexo-msg-menu .mm-edit'); if (!it) return false;
    click(p.win, it); await sleep(400); sendText(p, t); await sleep(400); return true;
  };
  const otroArranque = async () => { const lee = A.native.failLoads; A.win.bleInterface.net._closeAll(); const ls = Object.keys(A.win.localStorage).map((k) => [k, A.win.localStorage.getItem(k)]); A.win.close(); A.native.destroyActivity(); await sleep(1500); A.native.load(); A.native.failLoads = lee; await boot(A, ls); };
  const pkC = (C.win.NEXO_groupCards ? B.win.NEXO_groupCards(B.win.bleInterface.groups.get(gid)).find((c) => c.nexoId.toLowerCase() === idC) : {}).publicKey;
  const uno = async () => (await A.win.vaultLoadMessages(idC)).filter((m) => !m._own && !m.hidden).length, fuera = async () => !libreta(A).includes(idC) && (await uno()) === uno0;
  const uno0 = await uno(), suf = '_' + idA.substring(2), nid = (k) => 'gm' + Date.now() + k + suf;
  const sobre = (c, i, x) => JSON.stringify(Object.assign({ type: 'nexo_grp', g: gid, n: 'Tres', m: [idA, idB, idC], i, c }, x));
  // ya descifrado, como lo deja _prePayload
  const llega = (de, mid, texto, key, x) => A.win.bleInterface._handlePayload({ deviceId: 'net:' + de, source: 'net', timestamp: Date.now(), e2eOk: true, e2eSenderKey: key,
    content: JSON.stringify({ v: 1, type: 'chat', from: de, msgId: mid, payload: Object.assign({ senderNexoId: de, senderName: 'x', text: texto }, x) }) });
  const recibe = (t, mid) => waitFor(() => logs.some((l) => l.indexOf('[' + t + ']') >= 0 && l.indexOf(mid) >= 0) || (A.win.bleInterface._held || []).some((h) => h.id === mid), 20000); // entró, o espera en Solicitudes
  // P1: por el camino de verdad (C lo manda cifrado por internet)
  const p1 = [nid('p1c'), nid('p1l')], np1 = logs.length;
  C.win.bleInterface.sendChatMessage(idA, JSON.stringify({ type: 'nexo_grp', g: gid }), p1[0]).catch(() => {});
  C.win.bleInterface.sendChatMessage(idA, JSON.stringify({ type: 'nexo_grp', g: gid, z: 'z'.repeat(6000) }), p1[1]).catch(() => {});
  // A eliminó a C (F-90): los dos llegan y se descartan, sin solicitud
  r.P1_llegan = await waitFor(() => logs.slice(np1).filter((l) => l.indexOf('[A]') >= 0 && l.indexOf('Llega algo de ' + idC + ', eliminado') >= 0).length >= 2, 40000); await sleep(4000);
  r.P1_ok = r.P1_llegan !== null && !(A.win.bleInterface.pendingRequests() || []).some((x) => x.id === idC) && await fuera();
  // P2
  llega(idC, nid('p2'), sobre('con adjunto', 'gm' + Date.now() + 'p2'), pkC, { attachment: { type: 'attachment', attachmentType: 'image', payload: 'data:image/png;base64,iVBORw0KGgo=', meta: {} } });
  await sleep(2500); r.P2_ok = await fuera();
  if (libreta(A).includes(idC)) { A.win.bleInterface.removeContact(idC); await sleep(1500); }
  // P3
  const v3 = nid('p3'), deB = { msgId: v3, id: v3, senderNexoId: idB, _own: false, timestamp: Date.now(), status: 'delivered', attachmentType: 'video', attachmentPayload: 'data:video/webm;base64,AAAA', attachmentMeta: { mime: 'video/webm', preview: true }, content: '' };
  await A.win.vaultSaveMessages(gid, (await A.win.vaultLoadMessages(gid)).concat([deB]));
  const hd = (de) => A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:fileComplete', { detail: { fileId: v3 + '_hd', data: 'QkJCQg==', meta: { senderNexoId: de, fr: de, hdFor: v3, type: 'video', mime: 'video/webm' } } }));
  const esHd = async () => ((await A.win.vaultLoadMessages(gid)).find((m) => m.msgId === v3) || { attachmentMeta: {} }).attachmentMeta.hd === true;
  hd(idC); await sleep(2000); r.P3_de_otro = await esHd();
  hd(idB); r.P3_del_autor_s = await waitFor(esHd, 5000);
  r.P3_ok = !r.P3_de_otro && r.P3_del_autor_s !== null;

  // P10
  const v10 = nid('p10'), vid10 = (de, id) => Object.assign({}, deB, { msgId: id, id, senderNexoId: de }), hd10 = async (id) => (((await A.win.vaultLoadMessages(gid)).find((m) => m.msgId === id) || {}).attachmentMeta || {}).hd === true;
  await A.win.vaultSaveMessages(gid, (await A.win.vaultLoadMessages(gid)).concat([vid10(idC, v10), vid10(idB, v10 + '.' + idB)]));
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:fileComplete', { detail: { fileId: v10 + '_hd', data: 'QkJCQg==', meta: { senderNexoId: idB, fr: idB, hdFor: v10, type: 'video', mime: 'video/webm' } } }));
  r.P10_s = await waitFor(() => hd10(v10 + '.' + idB), 5000); r.P10_otro = await hd10(v10); r.P10_ok = r.P10_s !== null && !r.P10_otro;

  // P11 (F-84d): el id del vídeo que B mandó en un grupo lo puso otro miembro en OTRO grupo nuestro: el HD va al vídeo de B, no se tira
  const v11 = nid('p11'), g11 = A.win.bleInterface.groups.create('Otro', [idB]).id, en11 = async (g) => (((await A.win.vaultLoadMessages(g)).find((m) => m.msgId === v11) || {}).attachmentMeta || {}).hd === true;
  await A.win.vaultSaveMessages(gid, (await A.win.vaultLoadMessages(gid)).concat([vid10(idC, v11)]));
  await A.win.vaultSaveMessages(g11, [vid10(idB, v11)]);
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:fileComplete', { detail: { fileId: v11 + '_hd', data: 'QkJCQg==', meta: { senderNexoId: idB, fr: idB, hdFor: v11, type: 'video', mime: 'video/webm' } } }));
  r.P11_s = await waitFor(() => en11(g11), 5000); r.P11_otro = await en11(gid); r.P11_ok = r.P11_s !== null && !r.P11_otro;

  // P4 a P6: A arranca sin poder leer la lista; solo Bluetooth
  await abre(C, gid); await abre(B, gid); corta(B); corta(C);
  A.native.failLoads = /^nexo_groups/; corta(A); await otroArranque();
  const x4 = nid('p4'), i4 = x4.slice(0, -suf.length);
  llega(idC, x4, sobre('ocupado falso', i4), falsa); await sleep(1200);
  llega(idC, x4, sobre('ocupado bueno', i4), pkC); await sleep(1200);
  r.P4_en_disco = espera9();
  const ack = A.win.bleInterface.ackSystem, visto = [], o5 = ack._dispatchChunkedMessageComplete;
  ack._dispatchChunkedMessageComplete = function (s, c, m, d, i) { if (/^E2:/.test(String(c))) visto.push(Array.from(arguments)); return o5.apply(this, arguments); };
  cerca(true);
  await waitFor(() => A.win.bleInterface.linkOf(idB) === 'bluetooth' && C.win.bleInterface.linkOf(idB) === 'bluetooth' && String(C.win.bleInterface.relay.describe()).toLowerCase().includes(idA), 40000);
  const pal = 'palabra '.repeat(700), largoB = ('cinco largo ' + pal).trim(), largoC = ('seis largo ' + pal).trim(), deQ = (x) => String((x[2] && x[2].fr) || x[0]).toLowerCase();
  sendText(C, largoC); r.P6_llega_s = await waitFor(() => visto.some((x) => deQ(x) === idC), 40000); await sleep(1500);
  // P5: para A, la clave de B es otra
  const cs = A.win.vaultLoadContacts(); cs.find((c) => String(c.nexoId || '').toLowerCase() === idB).publicKey = pkC; A.win.vaultSaveContacts(cs);
  sendText(B, largoB); r.P5_llega_s = await waitFor(() => visto.some((x) => deQ(x) === idB), 40000);
  await sleep(1500);
  // P6: el mismo paquete otra vez
  const v6 = visto.find((x) => deQ(x) === idC); let dado = null;
  if (v6) { const a = v6.slice(); a[5] = (ok) => { dado = ok; }; o5.apply(ack, a); await sleep(2500); }
  r.P6_repetido = dado; r.P6_sin_lista = A.win.bleInterface.groups.loaded !== true;
  cerca(false); A.native.failLoads = null; await otroArranque();
  await waitFor(() => A.win.bleInterface.groups.loaded === true, 30000);
  r.P4_bueno_s = await waitFor(() => enG('ocupado bueno'), 15000); r.P6_entra_s = await waitFor(() => enG(largoC), 15000);
  r.P4_ok = r.P4_bueno_s !== null && !(await enG('ocupado falso'));
  r.P5_ok = r.P5_llega_s !== null && !(await enG(largoB));
  r.P6_ok = r.P6_llega_s !== null && r.P6_sin_lista && r.P6_repetido !== true && r.P6_entra_s !== null;

  // P7
  A.native.failLoads = /^nexo_groups/; await otroArranque();
  const x7 = nid('p7'), a7 = 'msg' + Date.now() + 'p7act', id1 = 'msg' + Date.now() + 'p7uno';
  llega(idC, x7, sobre('siete falso', x7.slice(0, -suf.length)), falsa);
  llega(idC, a7, JSON.stringify({ type: 'nexo_act', act: 'edit', id: id1, t: 'cambiado', ts: Date.now() }), falsa); await sleep(1500);
  const t7 = B.win.NEXO_groupCards(B.win.bleInterface.groups.get(gid)).find((c) => c.nexoId.toLowerCase() === idC);
  A.win.bleInterface.addSharedContacts([Object.assign({}, t7, { name: 'C' })], null); await sleep(500);
  r.P7_agregado = libreta(A).includes(idC); r.P7_sin_lista = A.win.bleInterface.groups.loaded !== true;
  const entra7 = []; A.win.addEventListener('nexo:ble:messageReceived', (e) => entra7.push(String(e.detail.messageId || e.detail.msgId)));
  A.native.failLoads = null; r.P7_lee_s = await waitFor(() => A.win.bleInterface.groups.loaded === true, 40000); await sleep(3000);
  r.P7_retenidos = (A.win.bleInterface._held || []).filter((h) => h.id === x7 || h.id === a7).length; r.P7_entran = entra7.filter((x) => x === x7 || x === a7).length;
  r.P7_ok = r.P7_agregado && r.P7_sin_lista && r.P7_lee_s !== null && r.P7_retenidos === 2 && !r.P7_entran && !(await enG('siete falso'));

  // P8
  const late = (de, id) => { try { return JSON.parse(A.win.localStorage.getItem('nexo_groups_late') || '[]').some((k) => k.indexOf(de) >= 0 && k.indexOf(id) >= 0); } catch (e) { return false; } };
  const leida = () => waitFor(() => A.win.bleInterface.groups.loaded === true, 30000);
  r.P8_esperaba = late(idC, x7); await otroArranque(); await leida();
  r.P8_deja_s = await waitFor(() => !late(idC, x7), 8000); await otroArranque(); await leida();
  r.P8_sigue_retenido_s = await waitFor(() => (A.win.bleInterface._held || []).some((h) => h.id === x7), 15000);
  r.P8_ok = r.P8_esperaba && r.P8_deja_s !== null && r.P8_sigue_retenido_s !== null && !(await enG('siete falso'));

  // P9
  // B cambió de clave y A ya la aceptó (como en P5): la tarjeta que A tiene de él en el grupo es la de antes, así que solo la libreta dice que es él
  A.native.failLoads = /^nexo_groups/; await otroArranque();
  const x9 = nid('p9'); llega(idB, x9, sobre('nueve', x9.slice(0, -suf.length)), pkC);
  r.P9_espera_s = await waitFor(() => late(idB, x9), 5000);
  const FC = 'nexo_vault_contacts.json'; A.native.failLoads = null; let bien9 = null;
  const roto = A.native.load.bind(A.native); A.native.load = () => { bien9 = A.native.files.get(FC); A.native.files.set(FC, '{"contacts":['); return roto(); }; // el archivo sale dañado: la app abre sin contactos (con un error de lectura espera, F-156)
  await otroArranque(); A.native.load = roto; await leida(); await sleep(5000);
  r.P9_sin_contactos = !A.win.vaultLoadContacts().length; r.P9_no_se_borra = late(idB, x9) || await enG('nueve');
  A.native.load = () => { A.native.files.set(FC, bien9); return roto(); };
  await otroArranque(); A.native.load = roto; r.P9_entra_s = await waitFor(() => enG('nueve'), 20000);
  r.P9_ok = r.P9_espera_s !== null && r.P9_sin_contactos && r.P9_no_se_borra && r.P9_entra_s !== null;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|initVault: SyntaxError/.test(l)).slice(0, 5); // (el de P9 es a propósito)
  const ok = r.grupo && r.tarjetas && r.borrados && r.P1_ok && r.P2_ok && r.P3_ok && r.P4_ok && r.P5_ok && r.P6_ok && r.P7_ok && r.P8_ok && r.P9_ok && r.P10_ok && r.P11_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('MIEMBROPUERTA ' + JSON.stringify(r));
  logs.push('RESULTADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_miembropuerta.txt'), logs.join('\n'));
  all.forEach((p) => { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} });
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('MIEMBROPUERTA ' + JSON.stringify({ prueba: 'miembropuerta', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_miembropuerta.txt'), logs.join('\n')); process.exit(1); });
