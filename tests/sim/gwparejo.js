// F-178: internet prestado parejo en archivos. A sin internet, B1 le presta (A NUNCA le ayudó), C lejos (solo internet). Por el camino real (elegir
// un archivo y tocar enviar):
//   1. A quien nunca ha ayudado también le pasan sus archivos: el de 60 KB llega a C.
//   2. A paga lo que pesó al pasar, una vez; lo de B1 «prestado» es lo mismo. Cada trozo salió por UN puente.
//   3. Sin saldo, el archivo se queda esperando, sin ✗, y los textos siguen saliendo.
//   4. En cuanto A presta algo, el archivo que esperaba sale solo.
//   6. A un grupo con C, un archivo pequeño también va al buzón y paga como archivo, no dentro del sobre como texto. Sin saldo espera, y sale solo.
//   5. Una cuenta nueva (F-150: 50 KB de textos al día) también manda archivos.
// Contraprueba: la build anterior no pasa el primer archivo (1).
// Uso: node gwparejo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
// Sin antena: ningún relé contesta (como un teléfono sin datos ni Wi-Fi con salida)
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({}); }, 30); } send() { throw new Error('sin red'); } close() {} }
async function boot(name, native, noNet) {
  native.listeners = new Map();
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      if (noNet) win.WebSocket = NoNetWS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2500);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }

async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b;
}
async function findMsg(p, from, b64, own) {
  const list = await p.win.vaultLoadMessages(from);
  return list.find((m) => !!m._own === !!own && m.attachmentType && !m.deleted && (m.attachmentPayload || p.native.files.get(m.attachmentRef)) === b64) || null;
}
(async () => {
  const r = { prueba: 'gwparejo', build: path.basename(buildDir) }, fallos = [];
  const { GwRecip } = await importSrc('net/gw_recip.js'), { GwCuenta, GW_CUENTA } = await importSrc('net/gw_cuenta.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB1 = new NativePhone('B1', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', base);
  const pon = (n, dia, texto) => { n.recip = { regla: GwRecip, texto: texto || new GwRecip('').texto(), dia, ops: [], cuenta: { regla: GwCuenta, texto: '', mes: 24000 } }; };
  const nueva = new GwRecip(''); nueva.nace(20003, 'x');
  pon(nA, 20003); pon(nB1, 20003); pon(nC, 20003);
  const cta = (n) => new GwCuenta(n.recip.cuenta.texto), cambia = (n, f) => { const c = cta(n); f(c); n.recip.cuenta.texto = c.texto(); };
  [nA, nB1, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA, true), B1 = await boot('B1', nB1), C = await boot('C', nC);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idB1 = id(B1), idC = id(C);
  A.win.bleInterface.togglePanel();
  const paired = (await addFound(A, 'B1')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  const sal = (x) => { r.fallos = fallos.concat(x || []); r.resultado = r.fallos.length ? 'FALLO' : 'OK'; console.log('GWPAREJO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gwparejo.txt'), logs.join('\n')); [A, B1, C].forEach(shutdown); process.exit(r.fallos.length ? 1 : 0); };
  if (!paired) return sal(['no empareja']);
  for (const n of ['B1', 'C']) { await openChatWith(A, n); sendText(A, 'hola ' + n); await sleep(1500); }
  radio.block(nA, nC); radio.block(nB1, nC);
  [B1, C].forEach((p) => p.win.bleInterface.net.tick());
  const netA = A.win.bleInterface.net;
  r.puente_s = await waitFor(() => netA.gw && netA.gwOnly() && netA.gw.bridges.has(idB1), 90000);
  r.en_linea_s = await waitFor(() => netA.canReach(idC), 60000);
  r.sin_ruta_s = await waitFor(() => { const rt = A.win.bleInterface.relay.routes.get(idC); return !rt || rt.net; }, 90000);
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info === undefined ? '' : ' ' + JSON.stringify(info))); };
  const manda = async (nombre, bytes) => { await openChatWith(A, 'C'); return (await sendFile(A, nombre, bytes)).toString('base64'); };
  const llegoArch = (b64) => async () => !!(await findMsg(C, idA, b64, false));
  // 1 y 2
  const uno = await manda('uno.bin', 60000);
  r.uno_s = await waitFor(llegoArch(uno), 60000); ok('P1_llega_sin_haber_ayudado', r.uno_s !== null);
  if (r.uno_s === null) return sal();
  await waitFor(() => cta(nB1).prestado() >= 80000 && cta(nA).usado() >= 80000, 5000);
  const u = cta(nA).usado(), p = cta(nB1).prestado(); r.pesa = u;
  ok('P2_paga_una_vez', u >= 80000 && u < 100000, { u }); ok('P2_lo_mismo_en_los_dos', u === p, { u, p });
  // 3: le quedan 10 KB
  cambia(nA, (c) => { c.abre('antes', c.tiene() - 10240); c.usa('antes', 1e9); c.cierra('antes'); });
  const dos = await manda('dos.bin', 50000); sendText(A, 'este sí sale');
  r.texto_s = await waitFor(async () => (await C.win.vaultLoadMessages(idA)).some((m) => !m._own && String(m.content).trim() === 'este sí sale'), 60000);
  ok('P3_los_textos_siguen', r.texto_s !== null);
  await sleep(8000);
  const mio = await findMsg(A, idC, dos, true);
  ok('P3_espera_sin_x', !!mio && ['pending', 'queued', 'sending'].includes(mio.status) && !(await llegoArch(dos)()), mio && mio.status);
  ok('P3_no_paga_lo_que_no_sale', cta(nA).tiene() === 10240, cta(nA).tiene());
  // 4: presta 1 MB
  cambia(nA, (c) => c.presta(1048576));
  r.dos_s = await waitFor(llegoArch(dos), 90000); ok('P4_sale_solo_al_prestar', r.dos_s !== null);
  // 5
  nA.recip.texto = nueva.texto(); netA.gw.rec._at = 0; await sleep(3000);
  const tres = await manda('tres.bin', 45000);
  r.tres_s = await waitFor(llegoArch(tres), 60000); ok('P5_cuenta_nueva_manda_archivos', r.tres_s !== null);
  // 6
  const gid = A.win.bleInterface.groups.create('Paseo', [idC]).id;
  const enGrupo = (b64) => async () => !!(await findMsg(C, gid, b64, false));
  A.win.NEXO_openGroupChat(gid); await sleep(800); sendText(A, 'hola grupo'); // el grupo le llega a C con el primer mensaje
  r.grupo_s = await waitFor(async () => (await C.win.vaultLoadMessages(gid)).some((m) => String(m.content).trim() === 'hola grupo'), 60000);
  const u6 = cta(nA).usado(), cuatro = (await sendFile(A, 'cuatro.bin', 20000)).toString('base64');
  r.cuatro_s = await waitFor(enGrupo(cuatro), 60000); const p6 = cta(nA).usado() - u6; r.grupo_pesa = p6;
  ok('P6_grupo_por_el_buzon', r.grupo_s !== null && r.cuatro_s !== null && p6 >= 26000 && p6 < 32000, { p6 });
  cambia(nA, (c) => { c.abre('antes', c.tiene() - 5000); c.usa('antes', 1e9); c.cierra('antes'); }); A.win.bleInterface.net.gw.mb.pide('cuenta'); await sleep(500);
  const cinco = (await sendFile(A, 'cinco.bin', 21000)).toString('base64'); await sleep(8000);
  const m5 = await findMsg(A, gid, cinco, true);
  ok('P6_grupo_sin_saldo_espera', !(await enGrupo(cinco)()) && !!m5 && m5.status !== 'failed', m5 && m5.status);
  cambia(nA, (c) => c.presta(1048576)); A.win.bleInterface.net.gw.mb.pide('cuenta');
  r.cinco_s = await waitFor(enGrupo(cinco), 60000); ok('P6_grupo_sale_al_prestar', r.cinco_s !== null);
  void GW_CUENTA; sal();
})().catch((e) => { console.log('GWPAREJO ' + JSON.stringify({ prueba: 'gwparejo', resultado: 'FALLO', fallos: [String(e && e.stack).slice(0, 400)] })); process.exit(1); });
