// S-29 (diag. del dueño, 3652: «PÉRDIDA comprobada» de un archivo de 528 KB con ✓✓ en 4 s): el ✓✓ dice «lo tengo guardado». Con el disco lento,
// rechazando, o la app muerta entre recibir y guardar, el ✓✓ no puede salir antes de que el mensaje Y su adjunto estén en el disco, y lo que
// no se guardó tiene que volver a llegar.
//  largo     texto largo por trozos (Bluetooth), disco lento          archivo   foto por trozos (Bluetooth), disco lento
//  muere     la app muere tras recibirlo y antes de guardarlo: al volver, le llega otra vez y solo entonces hay ✓✓
//  ilegible  el Keystore no deja leer ni escribir el chat (teléfono bloqueado): sin ✓✓ hasta que vuelve
//  adjunto   el mensaje se guarda y el archivo del adjunto no: sin ✓✓ hasta que se guarda
//  puntero   por internet, el mismo puntero del buzón llega otra vez mientras se guarda: no da ✓✓ antes
//  otro      el adjunto de un archivo no se puede escribir nunca: los textos que llegan después sí tienen su ✓✓
//  sinadjunto  el mensaje se guardó, su archivo no, y la app muere: al volver no hay ✓✓ hasta que el archivo está
//  sinadjuntored  lo mismo, pero llegó por internet (aquí ya con ✓) y luego se encuentran por Bluetooth: comparar el chat no da el ✓✓ sin el archivo
//              F-183: se reencuentran a los pocos segundos de haberse comparado, y aun así vuelve a llegar
//  borrado   guardado, el ✓✓ se pierde, lo borro «para mí» y la app se reinicia: al volver a llegar se confirma y NO reaparece
// Uso: node acusedisco.js <dir_build> <caso>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { if (RELAYS) win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { const t0 = Date.now(); for (let i = 0; i < s * 5; i++) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };


(async () => {
  const caso = process.argv[3] || 'largo', r = { prueba: 'acusedisco', caso }, MSGF = /^nexo_vault_msgs_v2_/, ATTF = /^nexo_att_/;
  const porRed = caso === 'puntero' || caso === 'sinadjuntored';
  const rl = porRed ? [new NostrRelay(), new NostrRelay()] : [];
  if (rl.length) RELAYS = [await rl[0].start(), await rl[1].start()];
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola');
  r.contactos_s = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola') && (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola' && /delivered|read/.test(m.status)), 40);
  const reabrir = async (antes) => { nB.vida = (nB.vida || 0) + 1; B.win.close(); nB.destroyActivity(); await sleep(500); if (antes) antes(); nB.load(); B = await boot('B', nB); };
  if (porRed) { radio.block(nA, nB); r.en_linea_s = await wait(() => A.win.bleInterface.net.canReach(idB) && B.win.bleInterface.net.canReach(idA) && A.win.bleInterface.linkOf(idB) === 'internet', 60); }
  // el mensaje de A y su rastro: por su id
  const foto = (n) => { const b = Buffer.alloc(n); let x = 7; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x & 255; } b[0] = 0xff; b[1] = 0xd8; return b.toString('base64'); };
  const antes = new Set((await A.win.vaultLoadMessages(idB)).map((m) => m.msgId)), conFoto = ['archivo', 'adjunto', 'puntero', 'otro', 'sinadjunto', 'sinadjuntored'].includes(caso);
  const mio = async () => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && !m.hidden && !antes.has(m.msgId));
  const enDisco = (id) => {
    if (!Array.from(nB.files.entries()).some(([f, c]) => MSGF.test(f) && String(c).includes('"msgId":"' + id + '"'))) return false;
    return !conFoto || Array.from(nB.files.keys()).some((f) => ATTF.test(f) && f.includes(id.replace(/[^A-Za-z0-9_-]/g, '_')));
  };
  const lee = MSGF, vuelve = () => { nB.failLoads = nB.failSaves = nB.slowSaves = null; };
  if (caso === 'ilegible') await reabrir(() => { nB.failLoads = nB.failSaves = lee; });
  else if (caso === 'adjunto' || caso === 'otro' || caso === 'sinadjunto' || caso === 'sinadjuntored') nB.failSaves = ATTF;
  else nB.slowSaves = { re: conFoto ? /^nexo_(vault_msgs_v2|att)_/ : MSGF, ms: 5000 };
  if (caso === 'ilegible') await wait(() => A.win.bleInterface.linkOf(idB) !== 'none', 60);
  let repetido = 0;
  if (caso === 'puntero') { const bi = B.win.bleInterface, f0 = bi._blobPointerReceived; // el mismo puntero, otra vez, en cuanto el primero terminó de bajar
    bi._blobPointerReceived = function (...a) { const x = f0.apply(this, a), id = a[2]; if (!repetido) { repetido = 1; (async () => { await wait(() => [...bi._receivedMessageIds].some((k) => k.endsWith('|' + id)), 60); await sleep(300); repetido = 2; f0.apply(bi, a); })(); } return x; }; }
  if (conFoto) A.win.NEXO_sendAttachment('image', foto(caso === 'puntero' ? 200000 : 40000), { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idB });
  else sendText(A, ['largo', 'muere', 'borrado'].includes(caso) ? 'L' + 'argo '.repeat(400) : 'corto ' + caso);
  await wait(async () => !!(await mio()), 20);
  const id = (await mio()).msgId, t1 = Date.now(), seg = () => Math.round((Date.now() - t1) / 100) / 10;
  r.ack_s = r.disco_s = null;
  const mira = async () => {
    const m = (await A.win.vaultLoadMessages(idB)).find((x) => x.msgId === id), d = enDisco(id);
    if (r.disco_s === null && d) r.disco_s = seg();
    if (r.ack_s === null && m && /delivered|read/.test(m.status)) { r.ack_s = seg(); r.ack_con_disco = d; }
    return r.ack_s !== null && r.disco_s !== null;
  };
  if (caso === 'otro') { // el archivo sigue sin poder escribirse; el texto de después no lo espera
    await wait(() => (nB.stats.failedSaves || 0) > 0, 60);
    sendText(A, 'después');
    const t = async () => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === 'después');
    r.texto_s = await wait(async () => { await mira(); const m = await t(); return !!m && /delivered|read/.test(m.status); }, 40);
    r.ack_con_disco_roto = r.ack_s !== null; vuelve();
  }
  if (caso === 'sinadjunto') {
    r.mensaje_s = await wait(() => (nB.stats.failedSaves || 0) > 0 && Array.from(nB.files.entries()).some(([f, c]) => MSGF.test(f) && String(c).includes('"msgId":"' + id + '"')), 60);
    await mira(); await reabrir(vuelve); r.perdido_al_morir = !enDisco(id);
  }
  if (caso === 'sinadjuntored') {
    r.mensaje_s = await wait(() => (nB.stats.failedSaves || 0) > 0 && Array.from(nB.files.entries()).some(([f, c]) => MSGF.test(f) && String(c).includes('"msgId":"' + id + '"')), 60);
    r.con_un_check_s = await wait(async () => (await mio()).status === 'sent', 30); await mira();
    await Promise.all(rl.map((x) => x.stop())); // sin internet: solo queda el Bluetooth
    await reabrir(vuelve); r.perdido_al_morir = !enDisco(id); radio.unblock(nA, nB);
  }
  if (caso === 'borrado') {
    r.recibido_s = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.msgId === id), 60);
    radio.block(nA, nB); r.disco_s = await wait(() => enDisco(id), 30); r.ack_antes = (await mio()).status; // abierto y camino del disco: el ✓✓ ya no puede salir
    await B.win.vaultDeleteMessage(idA, id); r.borrado_s = await wait(() => !enDisco(id), 30); r.marca_s = await wait(() => Array.from(nB.files.entries()).some(([f, c]) => /sync_tombs/.test(f) && String(c).includes(id)), 20);
    await reabrir(vuelve); radio.unblock(nA, nB);
    r.fin_s = await wait(async () => /delivered|read/.test((await mio()).status), 150);
    r.reaparece = (await B.win.vaultLoadMessages(idA)).some((m) => m.msgId === id); r.ack_con_disco = !/delivered|read/.test(r.ack_antes);
  }
  if (caso === 'muere') {
    // ya lo juntó y lo abrió (va camino del disco) y Android mata la app
    r.recibido_s = await wait(async () => (await mira(), (await B.win.vaultLoadMessages(idA)).some((m) => m.msgId === id)), 60);
    await reabrir(vuelve); r.perdido_al_morir = !enDisco(id);
  }
  if (caso === 'ilegible' || caso === 'adjunto') { const f = Date.now() + 15000; while (Date.now() < f) { await mira(); await sleep(200); } r.ack_con_disco_roto = r.ack_s !== null; vuelve(); }
  if (caso !== 'borrado') r.fin_s = await wait(mira, 150);
  if (caso === 'puntero') r.repetido = repetido === 2;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|tras varios reintentos/.test(l)).slice(0, 5);
  const ok = r.contactos_s !== null && r.fin_s !== null && r.ack_con_disco === true && !r.ack_con_disco_roto && (!['muere', 'sinadjunto', 'sinadjuntored'].includes(caso) || r.perdido_al_morir) && (caso !== 'sinadjuntored' || r.con_un_check_s !== null) && (caso !== 'puntero' || r.repetido) && (caso !== 'otro' || r.texto_s !== null) && !r.reaparece && (caso !== 'borrado' || (r.borrado_s !== null && r.marca_s !== null)) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ACUSEDISCO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_acusedisco_' + caso + '.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ACUSEDISCO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) })); process.exit(1); });
