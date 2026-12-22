// S-15 (diagnóstico del dueño 3588 y 3592, 21-12): los segmentos Fénix (fxs_…) a un guardián que se rinde («Respaldo Fénix cede» →
// «Contacto no disponible») salían en el diagnóstico como archivos del usuario «sin chat conocido (1 %)» y sumaban MB al día.
// Causa: varios avisos de progreso de salida (ble_ack_files.js al arrancar por L2/caminos nuevos/buzón y ble_ack.js al rendirse)
// no llevan kind:'fenix', y el cuadre (diag_cuadre.js) solo aparta los que lo llevan. «resume=cero causa=sin_registro» es por diseño
// (3026, fenixdup.js: Fénix no se guarda para reanudar y reintenta con otro id).
// Prueba: A y B por Bluetooth (con canal rápido L2, como los teléfonos reales); B congelado; A manda un segmento Fénix por la entrada de Fénix (sendFile con type fenix); el enlace
// muere y el respaldo se rinde → NINGÚN aviso de progreso de salida de ese segmento va sin kind:'fenix', y el cuadre no lo cuenta.
// Uso: node fenixcuadre.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: false, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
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

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const biA = A.win.bleInterface, AS = biA.ackSystem;
  const idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'fenixcuadre', build: path.basename(buildDir) };
  const ev = [];
  A.win.addEventListener('nexo:ble:fileProgress', (e) => { const d = e && e.detail; if (d && d.direction === 'out' && /^fxs_/.test(String(d.fileId))) ev.push({ st: d.status, pct: d.percent, kind: d.kind || '' }); });

  biA.togglePanel(); const paired = await addFound(A, 'B'); biA.togglePanel();
  if (!paired) { console.log('FENIXCUADRE ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(1200);
  r.emparejados_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000);
  const macB = biA._bleReadyFor(idB) || biA._resolveDeviceIdForNexoId(idB);
  r.por_bluetooth = !!macB && !/^(lan|net)/i.test(String(macB));

  const plugB = B.win.Capacitor.Plugins.NexoBLE;
  const swallow = function () { return Promise.resolve({ sent: true }); };
  plugB.sendMessage = swallow; if (plugB.sendBinary) plugB.sendBinary = swallow;
  nB.setFrozen(true);
  const pFx = AS.sendFile(macB, 'fxs_cuadre_62b1', 'A'.repeat(60000), { type: 'fenix', fx: 'put' }).then(() => 'ok', (e) => (e && e.code) || String(e && e.message));
  r.en_vuelo_s = await waitFor(() => AS.outgoingStreams.has('fxs_cuadre_62b1'), 15000);
  await sleep(500);
  await waitFor(() => { let t = 0; (biA._bleReadyAt || new Map()).forEach((v) => { if (v > t) t = v; }); return Date.now() - t > 5200; }, 10000);
  biA._markBleDead(macB);
  r.se_rinde_s = await waitFor(() => !AS.outgoingStreams.has('fxs_cuadre_62b1'), 15000);
  r.resultado_envio = await Promise.race([pFx, sleep(500).then(() => 'en_vuelo')]);
  await sleep(3000);
  r.avisos = ev.length;
  r.avisos_sin_fenix = ev.filter((e) => e.kind !== 'fenix').map((e) => e.st + ' ' + e.pct + '%');
  r.avisos_todos = ev.map((e) => e.st + ' ' + e.pct + '% ' + e.kind);
  // el cuadre del diagnóstico (diag_cuadre.js) no debe tener fila del segmento
  let dump = '';
  try { dump = A.win.localStorage.getItem('nexo_cuadre') || ''; } catch (e) {}
  r.cuadre_lo_cuenta = /fxs_cuadre_62b1/.test(dump);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.emparejados_s !== null && r.por_bluetooth && r.en_vuelo_s !== null && r.se_rinde_s !== null && r.resultado_envio === 'PEER_ABSENT' &&
    r.avisos > 0 && !r.avisos_sin_fenix.length && !r.cuadre_lo_cuenta && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FENIXCUADRE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fenixcuadre.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FENIXCUADRE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).substring(0, 400) })); process.exit(1); });
