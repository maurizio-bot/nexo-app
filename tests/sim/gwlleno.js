// F-182: un archivo que el puente ya dijo que no le cabe no se reintenta cada pocos segundos: espera (⏳) a que cambie algo. A sin internet, B1 y B2
// prestan (B2, en roaming al empezar: no presta), C lejos (solo internet). Por el camino real (elegir un archivo y tocar enviar):
//   1. B1 tiene gastado el tope de esta hora: lo avisa, o dice que no a los trozos una vez, y A no insiste, aunque la bandeja vuelva a pasar. Sin ✗; los textos salen.
//   2. Aparece otro puente (B2 sale del roaming): el archivo sale solo por él.
//   3. Sin B2 y con B1 lleno, espera; en cuanto a B1 le vuelve a caber, sale solo.
//   5. (lectura en frío) Un «no» que llega tarde, tras avisar B1, no tapa su aviso de que ya caben; B1 lleno con Wi-Fi Direct no tapa a B2; que pregunten
//      con nombres inventados no hace crecer las cuentas de quien presta; un puente que cambia de idea sin parar no hace repasar la bandeja cada vez.
//   6. Si se pierde por el camino el aviso de que ya caben (se manda una vez), A vuelve a preguntar y el archivo sale solo.
//  10. (F-186) Si lo que se pierde es el aviso de que ya NO caben y solo llega el «no» a un trozo, A le pregunta, y al volver a caber el archivo sale solo.
//   7. La bolsa del día llena: al cambiar el día, quien presta lo mira solo y lo dice, aunque A no le pida nada.
//   8. Si se lo dice con otra oferta (dio el comprobante) y se llena justo después, también le dice que ya no.
//   9. Un puente que una y otra vez dice que caben y no pasa nada no me hace repasar la bandeja cada 15 s para siempre.
//   4. Con un puente de antes, que sigue diciendo que pasa archivos estando lleno, tampoco se insiste, y pasada la hora se vuelve a probar.
// Contraprueba: la build anterior repite los trozos (1).
// Uso: node gwlleno.js <dir_build>           1 a 3
//      node gwlleno.js <dir_build> --aviso   4 a 9 (aparte para que cada mitad quepa en el tiempo de la revisión)
'use strict';
// La hora local, a mediodía: los topes son por día y a medianoche cambiarían a mitad de la prueba
{ const n = new Date().getUTCHours() - 12; process.env.TZ = 'Etc/GMT' + (n >= 0 ? '+' : '') + n; }
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const AVISO = process.argv.includes('--aviso'), TAG = AVISO ? 'GWLLENO_AVISO' : 'GWLLENO';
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
  const r = { prueba: 'gwlleno', build: path.basename(buildDir) }, fallos = [];
  const { GwRecip } = await importSrc('net/gw_recip.js'), { GwCuenta } = await importSrc('net/gw_cuenta.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const fono = (n, mac) => { const x = new NativePhone(n, mac, base); x.recip = { regla: GwRecip, texto: new GwRecip('').texto(), dia: 20003, ops: [], cuenta: { regla: GwCuenta, texto: '', mes: 24000 } }; radio.add(x); x.load(); return x; };
  const nA = fono('A', 'AA:AA:AA:AA:AA:01'), nB1 = fono('B1', 'BB:BB:BB:BB:BB:02'), nB2 = fono('B2', 'BB:BB:BB:BB:BB:03'), nC = fono('C', 'CC:CC:CC:CC:CC:04');
  const A = await boot('A', nA, true);
  // 7: A ya ayudó a B1: sus textos no hacen que B1 vuelva a leer la cuenta
  if (AVISO) nB1.files.set('nexo_gw_help.json', JSON.stringify({ v: 1, h: { [A.win.bleInterface.localNexoId.toLowerCase()]: Date.now() } }));
  const B1 = await boot('B1', nB1), B2 = await boot('B2', nB2), C = await boot('C', nC);
  const gwDe = (p) => p.win.bleInterface.net.gw;
  const pon2 = (presta) => { nB2.roaming = !presta; gwDe(B2).ponRoaming(!presta); };
  pon2(false);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idB1 = id(B1), idB2 = id(B2), idC = id(C);
  A.win.bleInterface.togglePanel();
  const paired = (await addFound(A, 'B1')) && (await addFound(A, 'B2')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  const sal = (x) => { r.fallos = fallos.concat(x || []); r.resultado = r.fallos.length ? 'FALLO' : 'OK'; console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gwlleno' + (AVISO ? '_aviso' : '') + '.txt'), logs.join('\n')); [A, B1, B2, C].forEach(shutdown); process.exit(r.fallos.length ? 1 : 0); };
  if (!paired) return sal(['no empareja']);
  for (const n of ['B1', 'B2', 'C']) { await openChatWith(A, n); sendText(A, 'hola ' + n); await sleep(1500); }
  radio.block(nA, nC); radio.block(nB1, nC); radio.block(nB2, nC);
  [B1, B2, C].forEach((p) => p.win.bleInterface.net.tick());
  const netA = A.win.bleInterface.net;
  r.puente_s = await waitFor(() => netA.gw && netA.gwOnly() && netA.gw.bridges.has(idB1), 90000);
  r.en_linea_s = await waitFor(() => netA.canReach(idC), 60000);
  r.sin_ruta_s = await waitFor(() => { const rt = A.win.bleInterface.relay.routes.get(idC); return !rt || rt.net; }, 90000);
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info === undefined ? '' : ' ' + JSON.stringify(info))); };
  const manda = async (nombre, bytes) => { await openChatWith(A, 'C'); return (await sendFile(A, nombre, bytes)).toString('base64'); };
  const llego = (b64) => async () => !!(await findMsg(C, idA, b64, false));
  // Lo que B1 contesta a A
  let noes = 0, deAntes = false, pierde = false, perdidas = 0, alCaber = null, pierdeNo = false, perdidosNo = 0; const g1 = gwDe(B1), tx = g1._tx.bind(g1);
  g1._tx = (dev, p) => { if (p && typeof p.d === 'string' && p.d.indexOf('tope de archivos del puente') > 0) noes++; if (pierdeNo && p && p.f === 0) { perdidosNo++; return; } if (deAntes && p && p.f === 0) p.f = 1; if (alCaber && p && p.op === 'a' && p.f === 1) { const f = alCaber; alCaber = null; f(); } if (pierde && p && p.op === 'a' && p.f === 1) { perdidas++; pierde = false; return; } return tx(dev, p); };
  const ask = g1._srvAsk.bind(g1); g1._srvAsk = (from, ...x) => { if (from === idA) pierdeNo = false; return ask(from, ...x); }; // lo que contesta a una pregunta de A sí llega
  const llena = () => { while (g1._blobSpend(idA, 50000, null)); }, vacia = () => { g1.blobBytes.forEach((b) => { b.h0 -= 3600001; }); Object.values((nB1.recip.topes || {}).q || {}).forEach((x) => { x[0] -= 3600001; }); }; // en la app y en la cuenta guardada (F-184)
  // La bandeja vuelve a pasar varias veces, y además el reintento de cada pocos segundos tiene tiempo de sobra
  const insiste = async () => { for (let i = 0; i < 5; i++) { A.win.bleInterface._netOnline(); await sleep(2500); } };
  let pasadas = 0; const bi = A.win.bleInterface, nol = bi._netOnline.bind(bi); bi._netOnline = (...a) => { pasadas++; return nol(...a); };
  if (!AVISO) {
  // 1: cada archivo son 2 trozos: como mucho dos «no», los que ya iban de camino
  llena();
  const uno = await manda('uno.bin', 60000);
  r.lo_sabe_s = await waitFor(() => noes > 0 || netA.gw.fileMaxB64() === 0, 60000); ok('P1_el_puente_lo_dice', r.lo_sabe_s !== null);
  sendText(A, 'este sí sale'); await insiste();
  r.noes1 = noes; ok('P1_no_insiste', noes <= 2, noes);
  ok('P1_los_textos_siguen', (await waitFor(async () => (await C.win.vaultLoadMessages(idA)).some((m) => !m._own && String(m.content).trim() === 'este sí sale'), 60000)) !== null);
  const mio = await findMsg(A, idC, uno, true);
  ok('P1_espera_sin_x', !!mio && ['pending', 'queued', 'sending'].includes(mio.status) && !(await llego(uno)()), mio && mio.status);
  // 2 (B1, además, con Wi-Fi Direct)
  pasadas = 0;
  const wdc = netA.gw._wdCan; netA.gw._wdCan = () => true; netA.gw.bridges.get(idB1).wd = true;
  pon2(true);
  await waitFor(() => { const b = netA.gw.bridges.get(idB2); return b && b.sock && b.sock._opened; }, 60000);
  r.despierta_s = await waitFor(() => pasadas > 0, 6000); ok('P5_otro_puente_despierta_lo_que_espera', r.despierta_s !== null);
  r.uno_s = await waitFor(llego(uno), 120000); ok('P2_sale_por_otro_puente', r.uno_s !== null);
  netA.gw._wdCan = wdc; netA.gw.bridges.get(idB1).wd = false;
  // 3
  pon2(false); await waitFor(() => !netA.gw.bridges.has(idB2), 60000); llena(); noes = 0;
  const dos = await manda('dos.bin', 61000); await insiste();
  r.noes3 = noes; ok('P3_espera', noes <= 2 && !(await llego(dos)()), noes);
  ok('P3_lo_dice', (await waitFor(() => netA.gw.bridges.get(idB1).files === false, 30000)) !== null);
  g1.sess.forEach((s) => g1._tx(s.dev, { op: 'e', s: s.sid, d: JSON.stringify(['OK', 'a'.repeat(64), false, 'rate-limited: tope de archivos del puente']) })); await sleep(1000);
  vacia(); r.dos_s = await waitFor(llego(dos), 90000); ok('P3_sale_en_cuanto_cabe', r.dos_s !== null);
  return sal(); }
  // 4
  deAntes = true; llena(); noes = 0;
  const tres = await manda('tres.bin', 62000);
  await waitFor(() => noes > 0, 60000); await insiste();
  r.noes4 = noes; ok('P4_uno_de_antes_tampoco', noes > 0 && noes <= 2, noes);
  vacia(); const ll = netA.gw.mb._llenos; if (ll) ll.forEach((x) => { x.at -= 3600001; });
  r.tres_s = await waitFor(llego(tres), 90000); ok('P4_se_prueba_pasada_la_hora', r.tres_s !== null);
  // 6
  // (B1 creía haberle dicho que no —deAntes se lo cambiaba por el camino—: antes de llenarlo otra vez tiene que haberle dicho que ya caben)
  ok('P6_ya_caben', (await waitFor(() => Array.from(g1.sess.values()).some((s) => s.from === idA && s.cabe), 60000)) !== null);
  deAntes = false; llena(); const cuatro = await manda('cuatro.bin', 63000), bA = () => netA.gw.bridges.get(idB1);
  ok('P6_lo_dice', (await waitFor(() => bA() && bA().files === false, 60000)) !== null);
  pierde = true; vacia(); ok('P6_se_pierde', (await waitFor(() => perdidas === 1, 60000)) !== null);
  await insiste(); ok('P6_sigue_esperando', bA().files === false && !(await llego(cuatro)()));
  bA().dijoAt -= 600001; r.cuatro_s = await waitFor(llego(cuatro), 60000); ok('P6_vuelve_a_preguntar', r.cuatro_s !== null);
  // 10
  ok('P10_ya_caben', (await waitFor(() => bA().files === true && Array.from(g1.sess.values()).some((s) => s.from === idA && s.cabe), 60000)) !== null);
  noes = 0; pierdeNo = true; llena(); const seis = await manda('seis.bin', 63500);
  ok('P10_solo_llega_el_no', (await waitFor(() => noes > 0 && perdidosNo > 0, 60000)) !== null, [noes, perdidosNo]);
  r.pregunta_s = await waitFor(() => bA().files === false, 20000); ok('P10_le_pregunta', r.pregunta_s !== null);
  vacia(); r.seis_s = await waitFor(llego(seis), 60000); ok('P10_sale_en_cuanto_cabe', r.seis_s !== null);
  // 7
  const K = nB1.recip.cuenta, q = new K.regla(K.texto); for (const n of [50000, 1000, 1]) while (q.bolsa(nB1.recip.dia, n)); K.texto = q.texto();
  await g1.pre._anota(idA, 0); ok('P7_bolsa_llena', (await waitFor(() => bA().files === false, 60000)) !== null);
  const cinco = await manda('cinco.bin', 64000); await sleep(3000); ok('P7_espera', !(await llego(cinco)()));
  nB1.recip.dia++; g1.sess.forEach((s) => { s.miraAt = 0; }); r.cinco_s = await waitFor(llego(cinco), 60000); ok('P7_otro_dia', r.cinco_s !== null);
  // 8
  const q8 = new K.regla(K.texto); for (const n of [50000, 1000, 1]) while (q8.bolsa(nB1.recip.dia, n)); K.texto = q8.texto();
  await g1.pre._anota(idA, 0); ok('P8_bolsa_llena', (await waitFor(() => bA().files === false, 60000)) !== null);
  let dicho = false; nB1.recip.vale = true; alCaber = () => { dicho = true; llena(); }; netA.gw._tx(bA().dev, { op: 'cp', d: 'x' });
  ok('P8_dio_el_comprobante', (await waitFor(() => dicho && bA().files === true, 30000)) !== null);
  ok('P8_dice_que_ya_no', (await waitFor(() => bA().files === false, 45000)) !== null);
  // 5
  const cuentas = g1.blobBytes.size, s1 = Array.from(g1.sess.values())[0];
  for (let i = 0; i < 30; i++) g1._srvAsk('nxfalso' + i, s1.dev);
  ok('P5_preguntar_no_crea_cuentas', g1.blobBytes.size === cuentas, [cuentas, g1.blobBytes.size]);
  const mb = netA.gw.mb, b1 = netA.gw.bridges.get(idB1), limpia = () => { A.win.clearTimeout(mb._rT); mb._rT = null; };
  limpia(); mb._rN = 0; mb._rAt = 0; pasadas = 0;
  for (let i = 0; i < 40; i++) { netA.gw._cliOffer(idB1, b1.dev, { u: [b1.url], f: i % 2 }); await sleep(50); }
  await sleep(1500); r.pasadas = pasadas; ok('P5_cambiar_de_idea_no_da_rafagas', pasadas >= 1 && pasadas <= 4, pasadas);
  // 9: como si pasaran 16 s entre una vez y otra
  limpia(); pasadas = 0;
  for (let i = 0; i < 6; i++) { mb._rAt -= 16000; for (const f of [0, 1]) netA.gw._cliOffer(idB1, b1.dev, { u: [b1.url], f }); await sleep(1100); }
  r.pasadas9 = pasadas; ok('P9_cada_vez_espera_mas', pasadas <= 3, pasadas);
  sal();
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ prueba: 'gwlleno', resultado: 'FALLO', fallos: [String(e && e.stack).slice(0, 400)] })); process.exit(1); });
