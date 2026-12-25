// F-150, QUIEN PRESTA: lleva SU cuenta de cada persona, porque la de quien pide se puede cambiar (el código es público). Por el camino real:
//   1. A pregunta a B1 (sin internet, con señal) sin tener nada que mandar: a B1 no se le cuenta falla.
//   2. A tiene un texto para C (lejos): a B1 sí se le cuenta.
//   3. B1 recupera internet y presta: al aceptar el relé lo de A, se le anota el préstamo, con quién fue.
//   4. A manda textos con una app que no se frena sola: al pasar de 50 KB en el día, B1 no sube más; el texto espera sin perderse.
//   4b. a mitad del tope B1 le pide a A el comprobante de app oficial, una vez, y A lo manda; si no vale, el tope sigue; si vale, sin tope.
//   5. A le prestó a B1 (le ayudó): sin ese tope, lo que esperaba llega solo.
// Contraprueba: la build anterior no cuenta nada y sube todo. Uso: node gwpresta.js <dir_build>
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
async function boot(name, native, red) {
  native.listeners = new Map();
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      if (red) { const Real = win.WebSocket; win.WebSocket = function(u, p) { return red.hay ? new Real(u, p) : new NoNetWS(u); }; }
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

(async () => {
  const r = { prueba: 'gwpresta', build: path.basename(buildDir) };
  const { GwRecip, GW_RECIP } = await importSrc('net/gw_recip.js');
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB1 = new NativePhone('B1', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:04', base);
  nB1.recip = { regla: GwRecip, texto: '', dia: 20003, ops: [], gente: {}, reto: 'reto-sellado' };
  nA.recip = { regla: GwRecip, texto: '', dia: 20003, dice: 'sellado', cp: 'cadena-sellada' };
  const ops = (op) => nB1.recip.ops.filter((x) => x === op).length;
  [nA, nB1, nC].forEach((n) => { radio.add(n); n.load(); });
  radio.block(nB1, nC);
  const redA = { hay: false }, redB = { hay: false };
  const [A, B1, C] = await Promise.all([boot('A', nA, redA), boot('B1', nB1, redB), boot('C', nC)]);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const idA = id(A), idB1 = id(B1), idC = id(C);
  A.win.bleInterface.togglePanel();
  const paired = (await addFound(A, 'B1')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  if (!paired) { console.log('GWPRESTA ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  for (const n of ['B1', 'C']) { await openChatWith(A, n); sendText(A, 'hola ' + n); await sleep(1500); }
  const llega = (P, other, t) => async () => (await P.win.vaultLoadMessages(other)).some((m) => !m._own && String(m.content).trim() === t);
  await waitFor(llega(C, idA, 'hola C'), 30000);
  radio.block(nA, nC);
  const gA = A.win.bleInterface.net.gw, gB = B1.win.bleInterface.net.gw;
  // la espera entre preguntas crece (hasta minutos): se quita para que A pregunte en cada latido; se cuentan las que B1 contesta
  let preguntas = 0; const ask0 = gB._srvAsk; gB._srvAsk = function() { preguntas++; return ask0.apply(this, arguments); };
  const otra = (n, ms) => waitFor(() => { gA.asked.clear(); return preguntas >= n; }, ms);
  // 1. sin nada que mandar: preguntas repartidas en más de los 15 s de margen de un corte
  const t0 = Date.now(); await otra(1, 60000);
  await waitFor(() => Date.now() - t0 > 17000, 20000);
  r.pregunto = (await otra(preguntas + 1, 60000)) !== null;
  await sleep(300);
  r.sin_nada_no_cuenta = ops('falla') === 0;
  // al preguntarse se dicen, sellado por el nativo, cómo va su compañía
  const red = (x) => (nB1.recip.red || []).some(x);
  r.vecino_oye = red((x) => x.op === 'oye' && x.id === idA && x.red === 'sellado' && x.enlace);
  r.vecino_dice = red((x) => x.op === 'red' && x.id === idA && x.abre === false);
  // 2. con algo mío esperando
  await openChatWith(A, 'C'); sendText(A, 'ayuda, estoy bien');
  r.falla_s = await waitFor(() => { gA.asked.clear(); return ops('falla') > 0; }, 90000);
  // 3. B1 recupera internet y presta
  r.sin_prestar_no_anota = ops('presto') === 0;
  redB.hay = true; B1.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); B1.win.bleInterface.net.tick();
  r.texto_llega_s = await waitFor(llega(C, idA, 'ayuda, estoy bien'), 90000);
  r.presto_s = await waitFor(() => ops('presto') > 0, 5000);
  r.presto_a_quien = nB1.recip.prestoA === idA;
  // al ofrecerlo dice su hora: la fecha de A no se puede creer y sin internet no tiene otra
  r.dice_la_hora = (nA.recip.red || []).some((x) => x.op === 'hora' && Math.abs(x.ms - Date.now()) < 600000);
  // 4. textos hasta el tope de B1 (la app de A no se frena: no tiene la cuenta)
  nA.recip.texto = ''; // ni como cuenta nueva: es la app de alguien que quitó su recorte
  let n = 0;
  for (; n < 12; n++) { const t = 'n' + n + ' ' + 'abcdefgh '.repeat(330).trim(); sendText(A, t); if ((await waitFor(llega(C, idA, t), 15000)) === null) break; }
  r.textos_largos = n; r.cuenta = nB1.recip.gente[idA] || 0;
  r.pasa_del_tope = r.cuenta >= GW_RECIP.BYTES_DIA && r.cuenta < GW_RECIP.BYTES_DIA + 16384;
  const ult = 'n' + n + ' ' + 'abcdefgh '.repeat(330).trim();
  const m = (await A.win.vaultLoadMessages(idC)).find((x) => x._own && String(x.content).trim() === ult);
  r.espera_estado = m ? m.status : null;
  r.espera_no_llega = n < 12 && !(await llega(C, idA, ult)());
  // lo que le contestan a A sigue llegando
  await openChatWith(C, 'A'); sendText(C, 'te contesto');
  r.vuelta_s = await waitFor(llega(A, idC, 'te contesto'), 60000);
  // 4b. el comprobante: no valió y el tope siguió. Ahora vale
  const cps = (R, op, id, d) => (R.red || []).filter((x) => x.op === op && x.id === id && x.d === d).length;
  r.pide_comprobante = cps(nA.recip, 'comprobante', idB1, 'reto-sellado'); r.manda_comprobante = cps(nB1.recip, 'comprueba', idA, 'cadena-sellada');
  nB1.recip.vale = true; gA._tx(gA.offers && gA.offers.get(idB1) ? gA.offers.get(idB1).dev : Array.from(gA.socks.values())[0].br.dev, { op: 'cp', d: 'cadena-sellada' });
  r.comprobado_llega_s = await waitFor(llega(C, idA, ult), 150000);
  // decir por mi enlace el nombre de otro contacto que sí se comprobó no quita el tope
  { const dA = (Array.from(gB.sess.values()).find((s) => s.from === idA) || {}).dev, lk = gB._linkKey(dA), P = gB.pre; P._de('l|' + lk).n = 60000; P._de(idC).ok = true;
    r.otro_nombre = dA && P.sube(idC, lk, 100, gB, dA) === false && P.sube(idA, lk, 100, gB, dA) === true; }
  nB1.recip.vale = false; nB1.recip.probados.clear(); gB.pre._m.clear(); gB.pre._de(idA).n = 60000;
  await openChatWith(A, 'C'); sendText(A, 'otra vez sin comprobante'); await sleep(12000); r.sin_el_espera = !(await llega(C, idA, 'otra vez sin comprobante')());
  // 5. A le prestó a B1
  B1.win.__nexoGwHelp.noteHelp(idA, 'prueba');
  r.luego_llega_s = await waitFor(llega(C, idA, 'otra vez sin comprobante'), 150000);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.pide_comprobante === 1 && r.manda_comprobante >= 1 && r.comprobado_llega_s !== null && r.otro_nombre && r.sin_el_espera && r.pregunto && r.vecino_oye && r.vecino_dice && r.sin_nada_no_cuenta && r.falla_s !== null && r.sin_prestar_no_anota && r.texto_llega_s !== null && r.presto_s !== null && r.presto_a_quien && r.dice_la_hora && r.textos_largos >= 3 && r.pasa_del_tope &&
    r.espera_no_llega && r.espera_estado && r.espera_estado !== 'failed' && r.vuelta_s !== null && r.luego_llega_s !== null && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GWPRESTA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_gwpresta.txt'), logs.join('\n'));
  [A, B1, C].forEach(shutdown);
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GWPRESTA ' + JSON.stringify({ prueba: 'gwpresta', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_gwpresta.txt'), logs.join('\n')); process.exit(1); });
