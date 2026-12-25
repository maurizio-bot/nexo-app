// F-90: al BLOQUEAR, lo que ya estaba saliendo se corta y lo del teléfono se retira. A bloquea a B; los dos comparten un grupo.
//  C1  un archivo 1 a 1 a medias por Bluetooth: se corta en el acto, no llega, queda pendiente en A y sale solo al desbloquear;
//  C2  el vídeo en alta calidad que sale detrás de su previa ya entregada: igual;
//  C3  un archivo A MEDIAS que A reenvía por el grupo no se corta;
//  C4  la bandeja del teléfono (app detrás, sin internet): sale lo 1 a 1 para B y se queda la copia del grupo; al volver la
//      red, B recibe solo lo del grupo.
//  C5  F-135: con la app de A CERRADA y B bloqueado, la copia del grupo que quedó en la bandeja le sale a B por internet.
// Imprime BLOQUEOCORTE {json} y escribe last_logs_bloqueocorte.txt. Uso: node bloqueocorte.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { pumpOutbox } = require('./netbg_mock');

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
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}${p.noNet ? '-bt' : ''}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  let vista = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + (p.noNet ? 'bt' : '') + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vista });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vista === 'hidden' });
      (ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); // la vista web conserva su localStorage al reiniciar
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.NEXO_REQ_FLOOD = { min: 500 }; /* aquí se agregan y eliminan varias veces en segundos */ if (p.old) win.NEXO_NO_GRPSOBRE = true; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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
  p.activa = (a) => { vista = a ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); p.native.setAppActive(a); };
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bloqueocorte.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const f = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(f, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  f.dispatchEvent(new p.win.Event('change'));
}
const archivo = async (p, chat, name, mio) => (await p.win.vaultLoadMessages(chat)).find((m) => !!m._own === mio && m.attachmentType && ((m.attachmentMeta || {}).name === name || String(m.content || '').includes(name)));
const llego = async (p, chat, name) => { const m = await archivo(p, chat, name, false); return !!(m && (m.attachmentPayload || m.attachmentRef)); };
const saliendo = (p, id) => p.win.bleInterface.ackSystem.outgoingStreams.has(id);
const trozos = (p, id) => { const b = p.win.bleInterface.ackSystem.incomingBuffers.get(id); return b ? b.received : 0; };
const bloquea = (p, on) => p.win.__nexoBlock.set(p.idOtro, on); // lo que llama el menú (bloqueo_ui.js)

// Dos parejas a la vez, cada una en su radio: una por Bluetooth (C1 a C3) y otra con internet (C4)
async function pareja(red) {
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b');
  for (const p of [A, B]) { radio.add(p.native); p.native.load(); p.noNet = !red; }
  await Promise.all([boot(A), boot(B)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.idOtro = idB; B.idOtro = idA;
  B.win.bleInterface.togglePanel(); const ok0 = await addFound(B, 'A'); B.win.bleInterface.togglePanel();
  if (!ok0) throw new Error('no empareja');
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  const hablan = await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000);
  await closeChat(A); A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Los dos'; gnm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  const grupo = await waitFor(() => !!B.win.bleInterface.groups.get(gid), 60000);
  await closeChat(A);
  if (hablan === null || grupo === null) throw new Error('no hablan o sin grupo');
  return { radio, A, B, idA, idB, gid };
}
async function porBluetooth(r) {
  const { A, B, idA, idB, gid } = await pareja(false);
  // ---------- C1 ----------
  await abre(A, idB); await sendFile(A, 'a_medias.bin', 130000);
  let id1 = null;
  r.C1_empezo_s = await waitFor(async () => { const m = await archivo(A, idB, 'a_medias.bin', true); id1 = m && m.msgId; return id1 && saliendo(A, id1) && trozos(B, id1) > 0; }, 20000);
  r.C1_antes = !(await llego(B, idA, 'a_medias.bin'));
  await sendFile(A, 'en_cola.bin', 40000); // el enlace está ocupado: espera su turno, que se abre justo al cortar el primero
  const cola = A.win.bleInterface.ackSystem._fileStartQueue; r.C1_en_cola_s = await waitFor(() => cola.size > 0, 8000);
  bloquea(A, true);
  r.C1_corta_s = await waitFor(() => !saliendo(A, id1), 3000);
  await sleep(1000); const n1 = trozos(B, id1); await sleep(4000);
  r.C1_quieto = trozos(B, id1) === n1;
  r.C1_cola_no_sale = !cola.size && !(await llego(B, idA, 'en_cola.bin')) && !saliendo(A, ((await archivo(A, idB, 'en_cola.bin', true)) || {}).msgId);
  r.C1_no_llega = r.C1_quieto && !(await llego(B, idA, 'a_medias.bin')) && !saliendo(A, id1);
  r.C1_estado = ((await archivo(A, idB, 'a_medias.bin', true)) || {}).status;
  bloquea(A, false);
  r.C1_sale_s = await waitFor(async () => (await llego(B, idA, 'a_medias.bin')) && (await llego(B, idA, 'en_cola.bin')) && entregado(((await archivo(A, idB, 'a_medias.bin', true)) || {}).status), 45000);
  r.C1_ok = r.C1_en_cola_s !== null && r.C1_cola_no_sale && r.C1_empezo_s !== null && r.C1_antes && r.C1_corta_s !== null && r.C1_no_llega && r.C1_estado === 'pending' && r.C1_sale_s !== null;
  await closeChat(A);

  // ---------- C2 ----------
  // La previa ya se entregó (así queda en el teléfono) y el original espera: lo saca la app al volver el enlace o al rehacer la sesión
  const v = 'msg' + Date.now() + 'video', hd = Buffer.alloc(160000, 7).toString('base64');
  const ref = 'nexo_att_' + v + '_hd.b64'; await A.win.vaultSaveFile(ref, hd); // vaultHdFileName
  await A.win.vaultAppendMessage(idB, { msgId: v, messageId: v, contactNexoId: idB, content: 'vídeo', _own: true, status: 'delivered', timestamp: Date.now(), attachmentType: 'video', attachmentMeta: { mime: 'video/webm', preview: true } });
  await A.win.vaultSaveMessages(idB, (await A.win.vaultLoadMessages(idB)).map((m) => (m.msgId === v ? Object.assign({}, m, { hdRef: ref, hdStatus: 'pending', hdMime: 'video/webm' }) : m)));
  const hdSt = async () => ((await A.win.vaultLoadMessages(idB)).find((m) => m.msgId === v) || {}).hdStatus;
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:hd:reanuda', { detail: { nexoId: idB } }));
  r.C2_empezo_s = await waitFor(() => saliendo(A, v + '_hd') && trozos(B, v + '_hd') > 0, 15000);
  bloquea(A, true);
  r.C2_corta_s = await waitFor(() => !saliendo(A, v + '_hd'), 3000);
  await sleep(1000); r.C2_estado = await hdSt();
  bloquea(A, false);
  r.C2_sale_s = await waitFor(async () => (await hdSt()) === 'sent', 45000);
  r.C2_ok = r.C2_empezo_s !== null && r.C2_corta_s !== null && r.C2_estado === 'pending' && r.C2_sale_s !== null;

  // ---------- C3 ----------
  A.win.NEXO_openGroupChat(gid); await sleep(600); await sendFile(A, 'del_grupo.bin', 130000);
  const enG = () => Array.from(A.win.bleInterface.ackSystem.outgoingStreams.keys()).find((k) => /^gm/.test(k) && trozos(B, k) > 0);
  r.C3_empezo_s = await waitFor(() => !!enG(), 20000);
  const g3 = enG(); bloquea(A, true); await sleep(2000);
  r.C3_sigue = saliendo(A, g3) || (await llego(B, gid, 'del_grupo.bin'));
  r.C3_llega_s = await waitFor(() => llego(B, gid, 'del_grupo.bin'), 30000);
  bloquea(A, false); await closeChat(A);
  r.C3_ok = r.C3_empezo_s !== null && r.C3_sigue && r.C3_llega_s !== null;

}
async function porBandeja(r) {
  const { radio, A, B, idA, idB, gid } = await pareja(true);
  // ---------- C4 ----------
  r.C4_red_s = await waitFor(() => online(A) && online(B) && !!(B.win.bleInterface.net.state.peerPres || {})[idA] && !!(A.win.bleInterface.net.state.peerPres || {})[idB], 60000);
  radio.block(A.native, B.native); [A, B].forEach((p) => p.win.bleInterface.net.tick());
  corta(A); await waitFor(() => !online(A), 10000); await sleep(1500);
  await abre(A, idB); sendText(A, 'privado en la bandeja'); await sleep(800); await closeChat(A);
  A.win.NEXO_openGroupChat(gid); await sleep(600); sendText(A, 'grupo en la bandeja'); await sleep(800); await closeChat(A);
  A.activa(false);
  const enBandeja = () => ((A.native.outbox && A.native.outbox.items) || []).filter((x) => x.nx === idB).map((x) => x.id);
  const priv = ((await own(A, idB, 'privado en la bandeja')) || {}).msgId;
  r.C4_dentro_s = await waitFor(() => enBandeja().includes(priv) && enBandeja().some((x) => /^gm/.test(x)), 20000);
  A.activa(true); r.C4_dentro_al_volver = enBandeja().includes(priv);
  bloquea(A, true);
  r.C4_fuera_s = await waitFor(() => !enBandeja().includes(priv), 3000);
  await sleep(1500); A.activa(false); await sleep(3000);
  r.C4_grupo_sigue = enBandeja().some((x) => /^gm/.test(x)); r.C4_no_vuelve = !enBandeja().includes(priv);
  A.activa(true); vuelve(A);
  r.C4_grupo_llega_s = await waitFor(() => has(B, gid, 'grupo en la bandeja'), 30000);
  await sleep(4000); r.C4_privado_no = !(await has(B, idA, 'privado en la bandeja'));
  r.C4_ok = r.C4_red_s !== null && r.C4_dentro_s !== null && r.C4_dentro_al_volver && r.C4_fuera_s !== null && r.C4_no_vuelve && r.C4_grupo_sigue && r.C4_grupo_llega_s !== null && r.C4_privado_no;
  // ---------- C5 ----------
  corta(A); await waitFor(() => !online(A), 10000); await sleep(1000);
  A.win.NEXO_openGroupChat(gid); await sleep(600); sendText(A, 'grupo con la app cerrada'); await sleep(800); await closeChat(A);
  const antes5 = enBandeja(); A.activa(false);
  r.C5_dentro_s = await waitFor(() => enBandeja().some((x) => /^gm/.test(x) && !antes5.includes(x)), 20000);
  await sleep(1500); try { A.win.bleInterface.net._closeAll(); } catch (e) {} A.win.close();
  const claveB = ((A.native.netBg || {}).contacts || []).find((c) => c.nx === idB);
  r.C5_clave_de_grupo = !!claveB && claveB.gm === 1; // con su clave marcada «gm»: de él, solo lo del grupo
  const pb = await pumpOutbox(A.native); r.C5_sale = pb.publicados.some((x) => /^gm/.test(x)) && !pb.publicados.includes(priv);
  r.C5_llega_s = await waitFor(() => has(B, gid, 'grupo con la app cerrada'), 20000);
  r.C5_ok = r.C5_dentro_s !== null && r.C5_clave_de_grupo && r.C5_sale && r.C5_llega_s !== null;
}

(async () => {
  const r = { prueba: 'bloqueocorte', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  await Promise.all([porBluetooth(r), porBandeja(r)]);
  const ok = ['C1', 'C2', 'C3', 'C4', 'C5'].every((k) => r[k + '_ok']);
  r.resultado = ok ? 'OK' : 'FALLO';
  save(); console.log('BLOQUEOCORTE ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); save(); console.log('BLOQUEOCORTE ' + JSON.stringify({ prueba: 'bloqueocorte', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); process.exit(1); });
