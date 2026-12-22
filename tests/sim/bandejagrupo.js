// F-66 (22-12, matriz «tres estados»): lo pendiente de un GRUPO no salía con la app de quien lo manda dormida o cerrada: la copia de cada
// miembro va oculta (hidden) en su chat y la bandeja de salida nativa dejaba fuera todo lo oculto. A y B en un grupo, solo internet.
//  1) Qué entra (pura): la copia de un mensaje de grupo sí; lo interno del grupo (gs), las acciones (nexo_act) y lo oculto 1 a 1, no.
//  2) A sin internet escribe en el grupo y CIERRA la app: el nativo lo sube → B lo tiene en el grupo SIN que A abra; al abrir A, una copia.
//  3) Lo del grupo que ya salió con la app abierta no se entrega a la bandeja al ocultarse (no se manda dos veces).
//  4) Lo borrado antes de salir no sale: fuera de la bandeja y del chat del miembro.
//  5) Con la bandeja llena de copias de grupo (tope 100) los textos 1 a 1 entran igual.
// Uso: node bandejagrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { pumpOutbox } = require('./netbg_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bandejagrupo.txt'), logs.join('\n'));

(async () => {
  const r = { prueba: 'bandejagrupo', build: path.basename(buildDir) };
  const { outboxFits } = await importSrc('ui/ble_outbox.js');
  const id0 = 'gm1766400000000abcdef_aaaaaaaa';
  const G = (wire, o, x) => Object.assign({ _own: true, hidden: true, status: 'sending', msgId: id0, content: JSON.stringify(Object.assign({ type: 'nexo_grp', g: 'grabcdefgh', n: 'Fam', m: [], i: 'gm1', c: JSON.stringify(wire) }, x)) }, o);
  const txt = { type: 'nexo_txt', t: 'hola' };
  r.entra_copia_de_grupo = outboxFits(G(txt)) === true && outboxFits(G({ type: 'nexo_sticker', s: 1 })) === true && outboxFits(G(txt, {}, { c: 'texto a secas' })) === true && outboxFits(G(txt, { status: 'pending' })) === true;
  r.no_entra_lo_demas = [G(txt, { status: 'sent' }), G({ type: 'nexo_txt', t: '', gs: 1 }), G({ type: 'nexo_txt', t: '', gs: 1 }, {}, { q: 1 }), G({ type: 'nexo_act', act: 'del' }), G(txt, { _own: false }), G(txt, { msgId: 'm1' }),
    G({ type: 'nexo_gcall', op: 'invite' }), { _own: true, hidden: true, status: 'pending', content: 'hola' }, { _own: true, hidden: true, status: 'pending', msgId: id0, content: '{mal' }].every((m) => outboxFits(m) === false);

  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; r.resultado = 'FALLO'; console.log('BANDEJAGRUPO ' + JSON.stringify(r)); save(); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 20000);
  await openChatWith(B, 'A'); sendText(B, 'hola A');
  await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A' && !m._own), 20000);
  radio.block(nA, nB);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000) !== null;
  const gid = A.win.bleInterface.groups.create('Familia', [idB]).id;
  const manda = (t) => A.win.bleInterface.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t }));
  const enB = async (t) => (await B.win.vaultLoadMessages(gid)).filter((m) => !m._own && String(m.content || m.text).indexOf(t) >= 0).length;
  const cola = () => ((nA.outbox && nA.outbox.items) || []);

  // 3) con la app abierta e internet: sale solo; al ocultarse no queda nada en la bandeja
  manda('GRUPO-abierta');
  r.abierta_llega_s = await waitFor(async () => (await enB('GRUPO-abierta')) === 1, 30000);
  await sleep(2000);
  A.setActive(false); await sleep(3000);
  r.abierta_no_va_a_la_bandeja = cola().length === 0;
  A.setActive(true); await sleep(500);

  // 2) sin internet para la página → escribe → cierra
  const net = A.win.bleInterface.net, corta = () => net.relays.forEach((rl) => { try { if (rl.ws) rl.ws.close(); } catch (e) {} rl.open = false; rl.ws = null; rl.retryAt = Date.now() + 9e6; });
  corta(); await sleep(300); corta();
  r.sin_internet = await waitFor(() => !net.online(), 10000) !== null;
  const mid = manda('GRUPO-cerrada');
  await sleep(2000);
  A.setActive(false); corta();
  r.bandeja_s = await waitFor(() => cola().length === 1, 12000);
  const env = cola().length ? JSON.parse(cola()[0].p) : null;
  r.bandeja_bien = !!env && cola()[0].nx === idB && cola()[0].id === mid + '_' + idB.substring(2) && env.g === gid && !env.q && cola()[0].p.indexOf('GRUPO-') < 0;
  // 4) lo que se borra antes de salir no sale: ni la copia en la bandeja ni la del chat del miembro
  A.setActive(true); corta();
  A.win.NEXO_openGroupChat(gid); await sleep(800);
  const borrado = A.win.NEXO_sendGroupText(gid, JSON.stringify({ type: 'nexo_txt', t: 'GRUPO-borrado' }), 'x'), copia = borrado + '_' + idB.substring(2);
  await sleep(1500); A.setActive(false); corta();
  r.borrado_entra_s = await waitFor(() => cola().some((x) => x.id === copia), 12000);
  A.setActive(true); corta();
  const el = A.win.document.querySelector('.message[data-msg-id="' + borrado + '"]');
  r.abre_grupo = !!el;
  if (el) el.dispatchEvent(new A.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await waitFor(() => A.win.document.querySelector('.mm-del-me'), 5000); click(A.win, A.win.document.querySelector('.mm-del-me'));
  await sleep(1500); A.setActive(false); corta(); await sleep(2500);
  r.borrado_del_chat = !(await A.win.vaultLoadMessages(gid)).some((m) => m.msgId === borrado);
  r.borrado_no_sale = cola().every((x) => x.id !== copia) && !(await A.win.vaultLoadMessages(idB)).some((m) => m.msgId === copia);
  // 5) un grupo grande no deja fuera los textos 1 a 1: 100 copias de grupo pendientes y, después, un texto a un contacto
  const muchos = Array.from({ length: 100 }, (_, i) => 'gm' + (1766400000000 + i) + 'abcdef_' + idB.substring(2)), solo = 'solo' + Date.now();
  for (const id of muchos) await A.win.vaultAppendMessage(idB, { msgId: id, messageId: id, contactNexoId: idB, _own: true, hidden: true, status: 'pending', timestamp: Date.now(), seq: 1, content: JSON.stringify({ type: 'nexo_grp', g: gid, n: 'Familia', m: [], i: id.split('_')[0], c: JSON.stringify(txt) }) });
  await A.win.vaultAppendMessage(idB, { msgId: solo, messageId: solo, contactNexoId: idB, _own: true, status: 'pending', timestamp: Date.now(), seq: 1, content: 'uno a uno' });
  A.setActive(true); corta(); await sleep(300); A.setActive(false); corta();
  r.lleno_s = await waitFor(() => cola().length >= 100, 20000);
  r.uno_a_uno_dentro = cola().some((x) => x.id === solo);
  for (const id of muchos.concat(solo)) await A.win.vaultDeleteMessage(idB, id);
  A.setActive(true); corta(); await sleep(300); A.setActive(false); corta();
  r.vuelve_a_uno_s = await waitFor(() => cola().length === 1, 15000);
  await sleep(1500);
  A.win.close(); nA.destroyActivity(); await sleep(2000);
  r.contraprueba_B_no_lo_tiene = (await enB('GRUPO-cerrada')) === 0;
  const p = await pumpOutbox(nA);
  r.nativo_publica = p.publicados.length === 1;
  r.llega_con_A_cerrada_s = await waitFor(async () => (await enB('GRUPO-cerrada')) === 1, 15000);
  nA.load(); A = await boot('A', nA);
  r.confirmado_al_abrir_s = await waitFor(() => { const st = A.win.bleInterface.groups.st[mid]; return !!st && ['delivered', 'read'].includes(st.m[idB]); }, 60000);
  await sleep(4000);
  r.una_copia = (await enB('GRUPO-cerrada')) === 1;
  r.contenido_en_registros = logs.filter((l) => /GRUPO-/.test(l)).length;

  r.fallan = ['entra_copia_de_grupo', 'no_entra_lo_demas', 'en_linea_por_internet', 'abierta_no_va_a_la_bandeja', 'sin_internet', 'bandeja_bien', 'contraprueba_B_no_lo_tiene', 'nativo_publica', 'una_copia', 'abre_grupo', 'borrado_del_chat', 'borrado_no_sale', 'uno_a_uno_dentro'].filter((k) => r[k] !== true)
    .concat(['lleno_s', 'vuelve_a_uno_s', 'borrado_entra_s', 'abierta_llega_s', 'bandeja_s', 'llega_con_A_cerrada_s', 'confirmado_al_abrir_s'].filter((k) => r[k] === null || r[k] === undefined));
  if (r.contenido_en_registros) r.fallan.push('contenido_en_registros');
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('BANDEJAGRUPO ' + JSON.stringify(r)); save();
  await r1.stop(); await r2.stop();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); save(); console.log('BANDEJAGRUPO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
