// F (dueño 21-12, aceptación): «un mensaje de grupo se reintenta hasta que llega a todos (llegó a N de N)». Solo Bluetooth, sin internet.
// A, B y C en un grupo creado por la hoja «Nuevo grupo» real. C se aleja (fuera de alcance de A y de B); A escribe en el grupo:
//  G1  a B le llega y a C no; A ve «llegó a 1 de 2».
//  (≥ 60 s con C lejos: al menos una vuelta de reenvío falla o espera)
//  G2  C vuelve (sin tocar nada): le llega SOLO en ≤ 150 s, UNA vez, en el chat del grupo (no en el 1-a-1 con A).
//  G3  A termina en «llegó a 2 de 2» y la burbuja en ✓✓ (entregado o leído).
// Uso: node gruporeintento.js <dir_build> [--lejos=65]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const LEJOS = Number((process.argv.find((a) => a.startsWith('--lejos=')) || '--lejos=65').split('=')[1]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const LOG = path.join(__dirname, 'last_logs_gruporeintento.txt');
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  // dueño 24-11: entrar a un grupo es una invitación; en esta prueba el usuario la acepta al momento
  win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const rows = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).map((r) => (r.querySelector('.ble-contact-name') || {}).textContent);
async function openChatWith(p, name) {
  let row = null; for (let i = 0; i < 50 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(200); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
}
const bubbleSt = (p, txt) => { const m = Array.from(p.win.document.querySelectorAll('#messages-container .message.own')).find((x) => ((x.querySelector('.msg-content') || {}).textContent || '') === txt); return m ? ((m.querySelector('.msg-status') || {}).className || '').replace('msg-status status-', '') : null; };
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return !!(await c()); };
const copias = async (p, cid, re) => (await p.win.vaultLoadMessages(cid)).filter((m) => re.test(m.content || '') && !m._own);

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', opts);
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const [A, B, C] = await Promise.all([boot('A', nA), boot('B', nB), boot('C', nC)]);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'gruporeintento', build: path.basename(buildDir), lejos_s: LEJOS };
  A.win.bleInterface.togglePanel(); await addFound(A); await addFound(A); A.win.bleInterface.togglePanel();
  await sleep(1500);
  for (const n of ['B', 'C']) { await openChatWith(A, n); await sendText(A, 'hola ' + n); await sleep(2500); await closeChat(A); }
  // El grupo, por la hoja «Nuevo grupo» real
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  r.hoja_grupo = !!sheet;
  if (!sheet) { console.log('GRUPOREINTENTO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO' }))); fs.writeFileSync(LOG, logs.join('\n')); process.exit(1); }
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Amigos'; nm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(500);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_en_B = await wait(() => rows(B).includes('👥 Amigos'), 60);
  r.grupo_en_C = await wait(() => rows(C).includes('👥 Amigos'), 60);
  r.miembros_A = ((A.win.bleInterface.groups.get(gid) || {}).members || []).length;
  await sleep(3000); // que se asienten «Creó el grupo» y los acuses
  // C se aleja (fuera de alcance de A y de B: cae el enlace, no se ven ni conectan)
  radio.block(nA, nC); radio.block(nB, nC);
  await sleep(2000);
  // A escribe en el grupo desde el chat del grupo (UI real)
  await closeChat(A); r.chat_grupo_A = await openChatWith(A, '👥 Amigos');
  const TXT = 'mensaje para todos ' + Date.now().toString(36);
  const RE = new RegExp(TXT);
  const t0 = Date.now();
  await sendText(A, TXT);
  const midOf = async () => { const m = (await A.win.vaultLoadMessages(gid)).find((x) => x.content === TXT); return m && (m.msgId || m.messageId || m.id); };
  let mid = null; await wait(async () => !!(mid = await midOf()), 10);
  const est = () => A.win.bleInterface.groups.memberStatus(mid) || {};
  // G1
  r.G1_llega_a_B = await wait(async () => (await copias(B, gid, RE)).length === 1, 60);
  r.G1_t_B_s = Math.round((Date.now() - t0) / 1000);
  r.G1_1_de_2 = await wait(() => est().total === 2 && est().entregado === 1, 30);
  r.G1_no_llega_a_C = (await copias(C, gid, RE)).length === 0;
  r.G1_estado = { ...est(), lista: undefined, burbuja: bubbleSt(A, TXT) };
  // ≥ 60 s con C lejos
  while (Date.now() - t0 < LEJOS * 1000) await sleep(1000);
  r.lejos_sigue_sin_C = (await copias(C, gid, RE)).length === 0 && est().entregado === 1;
  // intentos de A hacia C mientras C estaba lejos (la copia oculta gm…_<C> sale por el reenvío normal del 1-a-1)
  const widC = mid + '_' + id(C).substring(2);
  r.intentos_a_C_lejos = logs.filter((l) => / \[A\] /.test(l) && l.indexOf('START msgId=' + widC) >= 0).length;
  // C vuelve, sin tocar nada
  radio.unblock(nA, nC); radio.unblock(nB, nC);
  const t1 = Date.now();
  r.G2_llega_a_C = await wait(async () => (await copias(C, gid, RE)).length >= 1, 150);
  r.G2_t_C_s = Math.round((Date.now() - t1) / 1000);
  r.G3_2_de_2 = await wait(() => est().total === 2 && est().entregado === 2, 60);
  r.G3_burbuja = await wait(() => /delivered|read/.test(bubbleSt(A, TXT) || ''), 20) ? bubbleSt(A, TXT) : bubbleSt(A, TXT);
  await sleep(8000); // por si llegara una copia repetida tarde
  r.G2_una_vez = (await copias(C, gid, RE)).length === 1;
  r.G2_no_en_1a1 = (await copias(C, id(A), RE)).length === 0;
  // y en la pantalla del chat del grupo de C, una sola burbuja
  await openChatWith(C, '👥 Amigos'); await sleep(600);
  r.G2_burbujas_C = Array.from(C.win.document.querySelectorAll('#messages-container .message:not(.own) .msg-content')).filter((e) => RE.test(e.textContent)).length;
  r.G3_estado = { ...est(), lista: undefined };
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.grupo_en_B && r.grupo_en_C && r.G1_llega_a_B && r.G1_1_de_2 && r.G1_no_llega_a_C && r.lejos_sigue_sin_C &&
    r.G2_llega_a_C && r.G2_una_vez && r.G2_no_en_1a1 && r.G2_burbujas_C === 1 && r.G3_2_de_2 && /delivered|read/.test(r.G3_burbuja || '') && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GRUPOREINTENTO ' + JSON.stringify(r));
  fs.writeFileSync(LOG, logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(LOG, logs.join('\n')); process.exit(1); });
