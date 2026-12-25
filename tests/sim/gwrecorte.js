// F-150 paso 4 — QUIEN PIDE prestado y está recortado (le pidieron tres días y nunca prestó): 50 KB al día de textos SUYOS. Sus archivos, no se tocan (F-178).
// A sin internet, B1 le presta, C lejos (solo internet). Por el camino real (escribir y tocar enviar):
//   1. Recortado y con sitio: un texto llega y gasta.
//   2. Al pasar de 50 KB, el siguiente texto NO sale por el puente: queda esperando, sin perderse.
//   3. Lo que contesta C sigue llegando y su ✓✓ sigue saliendo.
//   4. Una foto sí sale por el puente, aunque esté recortado y con los textos de hoy gastados: gasta de sus megas (F-178).
//   5. Si B1 llega a C por Bluetooth, el texto que esperaba sale por ese otro camino (Jump) aunque siga recortado.
//   6. Al levantarse el recorte (prestó), lo que esperaba llega solo.
// Contraprueba: la build anterior manda el texto y la foto igual (2 y 4).
// Uso: node gwrecorte.js <dir_build>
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
  const r = { prueba: 'gwrecorte', build: path.basename(buildDir) };
  const { GwRecip, GW_RECIP } = await importSrc('net/gw_recip.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB1 = new NativePhone('B1', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', base);
  const g0 = new GwRecip(''); [20001, 20002, 20003].forEach((d) => g0.falla(d, d));
  nA.recip = { regla: GwRecip, texto: g0.texto(), dia: 20003, ops: [] };
  const queda = () => new GwRecip(nA.recip.texto).queda(20003);
  r.empieza_recortado = queda() === GW_RECIP.BYTES_DIA;
  [nA, nB1, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA, true), B1 = await boot('B1', nB1), C = await boot('C', nC);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const idA = id(A), idB1 = id(B1), idC = id(C);
  B1.win.__nexoGwHelp.noteHelp(idA, 'prueba'); // el puente sí le pasa archivos: lo que los frena es el recorte
  A.win.bleInterface.togglePanel();
  const paired = (await addFound(A, 'B1')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  B1.win.bleInterface.togglePanel(); r.b1_con_c = await addFound(B1, 'C'); B1.win.bleInterface.togglePanel(); // para el salto del paso 5
  if (!paired) { console.log('GWRECORTE ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  for (const n of ['B1', 'C']) { await openChatWith(A, n); sendText(A, 'hola ' + n); await sleep(1500); }
  await sleep(2000);
  r.por_bluetooth_no_gasta = queda() === GW_RECIP.BYTES_DIA;
  radio.block(nA, nC); radio.block(nB1, nC);
  [B1, C].forEach((p) => p.win.bleInterface.net.tick());
  const netA = A.win.bleInterface.net;
  r.puente_s = await waitFor(() => netA.gw && netA.gwOnly() && netA.gw.bridges.has(idB1), 90000);
  r.c_en_linea_para_A_s = await waitFor(() => netA.canReach(idC), 60000);
  const llega = (P, other, t) => async () => (await P.win.vaultLoadMessages(other)).some((m) => !m._own && String(m.content).trim() === t);
  const estado = async (P, other, t) => { const m = (await P.win.vaultLoadMessages(other)).find((x) => x._own && String(x.content).trim() === t); return m ? m.status : null; };
  // C se fue también del alcance de B1: hasta que la ruta caiga, un texto o la foto podrían salir (bien) por salto y no se vería el recorte
  const ruta = () => A.win.bleInterface.relay && A.win.bleInterface.relay.relayHop(idC);
  // (o hasta que B1 diga que a C ya solo llega por internet: eso también es prestado y no sirve de salto)
  r.sin_ruta_s = await waitFor(() => { const rt = A.win.bleInterface.relay.routes.get(idC); return !rt || rt.net; }, 90000);
  // 1. con sitio: llega y gasta
  await openChatWith(A, 'C');
  sendText(A, 'ayuda, estoy bien');
  r.texto_llega_s = await waitFor(llega(C, idA, 'ayuda, estoy bien'), 90000);
  r.pesa_un_texto = GW_RECIP.BYTES_DIA - queda();
  // (se adelanta el gasto de otros textos del día, para no escribir 50 KB en la prueba)
  const gp = new GwRecip(nA.recip.texto); gp.gasta(20003, 'antes', 42 * 1024); nA.recip.texto = gp.texto();
  // 2. textos hasta pasar de 50 KB (cada uno se espera: el que cruza el tope también sale)
  let n = 0;
  while (queda() > 0 && n < 6) { const t = 'n' + n + ' ' + 'abcdefgh '.repeat(330).trim(); sendText(A, t); if ((await waitFor(llega(C, idA, t), 60000)) === null) break; n++; await waitFor(() => false, 300); }
  r.textos_largos = n; r.queda = queda();
  sendText(A, 'este espera');
  r.quedo_escrito_s = await waitFor(async () => !!(await estado(A, idC, 'este espera')), 10000);
  // 4 (se manda a la vez que se espera el texto). una foto pequeña sale
  const foto = (await sendFile(A, 'foto.jpg', 60000)).toString('base64');
  r.foto_escrita_s = await waitFor(async () => !!(await findMsg(A, idC, foto, true)), 15000);
  // 3. la respuesta de C llega, y su ✓✓ vuelve
  await openChatWith(C, 'A');
  sendText(C, 'te contesto');
  r.vuelta_s = await waitFor(llega(A, idC, 'te contesto'), 60000);
  r.vuelta_doble_check_s = await waitFor(async () => /^(delivered|read)$/.test(await estado(C, idA, 'te contesto')), 60000);
  // ida y vuelta completas después de escribirlos (y 12 s más: por el puente un texto tarda ~1 s y esta foto ~5): si iban a salir, ya habrían llegado
  await sleep(12000);
  r.espera_no_llega = !(await llega(C, idA, 'este espera')());
  r.espera_estado = await estado(A, idC, 'este espera');
  r.foto_llega = !!(await findMsg(C, idA, foto, false)); r.foto_no_gasta_textos = queda() === 0;
  // 5. B1 ve a C por Bluetooth: el texto sale por ahí, sin gastar ni esperar al día siguiente
  radio.unblock(nB1, nC);
  // (con internet los dos, B1 no busca a C por Bluetooth por su cuenta: la persona abre el panel y busca)
  B1.win.bleInterface.togglePanel();
  r.ruta_vuelve_s = await waitFor(() => { if (!B1.win.bleInterface.isScanning) click(B1.win, B1.win.document.getElementById('ble-scan-btn')); return !!ruta(); }, 60000);
  B1.win.bleInterface.togglePanel();
  r.por_salto_s = await waitFor(llega(C, idA, 'este espera'), 90000);
  r.sigue_recortado = queda() === 0;
  if (r.por_salto_s === null) { const R = A.win.bleInterface.relay, g = A.win.bleInterface.net.gw.rec, RB = B1.win.bleInterface; r.dbg = { ruta: R.routes.get(idC), hop: R.relayHop(idC), hopSin: R.nextHop(idC, { sinGw: true }), agot: g.agotado(), rec: g.recortado, q: g.queda, b1: [RB.relay.neighbors.get(idC), RB._bleReadyFor(idC), RB.relay._porNet({ [idC]: 1 })] }; }
  radio.block(nB1, nC);
  // 6. prestó: se levanta y lo que esperaba sale solo
  const g1 = new GwRecip(nA.recip.texto); g1.presto(20003); nA.recip.texto = g1.texto();
  sendText(A, 'ya sin tope'); r.luego_texto_s = await waitFor(llega(C, idA, 'ya sin tope'), 150000);
  r.pidio = nA.recip.ops.indexOf('pidio') >= 0;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.sin_ruta_s !== null && r.ruta_vuelve_s !== null && r.empieza_recortado && r.por_bluetooth_no_gasta && r.puente_s !== null && r.texto_llega_s !== null && r.pesa_un_texto > 0 && r.queda === 0 && r.espera_no_llega && r.espera_estado && r.espera_estado !== 'failed' &&
    r.vuelta_s !== null && r.vuelta_doble_check_s !== null && r.foto_escrita_s !== null && r.foto_llega && r.foto_no_gasta_textos && r.por_salto_s !== null && r.sigue_recortado && r.luego_texto_s !== null && r.pidio && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GWRECORTE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_gwrecorte.txt'), logs.join('\n'));
  [A, B1, C].forEach(shutdown);
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GWRECORTE ' + JSON.stringify({ prueba: 'gwrecorte', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_gwrecorte.txt'), logs.join('\n')); process.exit(1); });
