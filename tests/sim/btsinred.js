// F-BTSINRED-a (dueño 21-12, vía coordinación): SIN INTERNET la app (a la vista) busca por Bluetooth a sus contactos aunque no haya
// nada pendiente, y conecta al encontrarlos; no para a los 30 min (30 s × 10, luego cada 5 min); con internet, igual que antes.
// Dos teléfonos reales del simulador: A y B se agregan y se entregan un mensaje (nada pendiente). Calendario a escala 0,02
// (30 s = 0,6 s; 5 min = 6 s; 30 min = 36 s).
// S1: con internet, sin pendientes y B fuera de alcance: A no escanea de más (≤ 1).
// S2: A se queda sin red: escanea ya y seguido (≥ 5 vueltas en los primeros «2,5 min»).
// S3: pasados los «30 min» sigue escaneando (≥ 2 vueltas en «12 min»).
// S4: B vuelve a estar cerca: A y B quedan conectados solos, sin que nadie escriba.
// S5: todos conectados: no se escanea.
// S6: B se aleja otra vez y vuelve internet: A deja de escanear (≤ 1).
// Uso: node btsinred.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const K = 0.02;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('404 ' + u)); } }
const logs = [];
async function boot(name, address, radio) {
  const native = new NativePhone(name, address, { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], noTor: true });
  radio.add(native); native.load();
  const vc = new VirtualConsole();
  ['log', 'info', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.NEXO_SCAN_CAL_SCALE = K; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  await hasta(() => win.NEXO && win.NEXO.initialized && win.bleInterface && win.bleInterface.localNexoId, 30000);
  return { name, native, win, bi: win.bleInterface };
}
// Espera al HECHO; true si ocurrió antes de `max` ms
async function hasta(cond, max) { const t = Date.now(); for (;;) { let v = false; try { v = await cond(); } catch (e) {} if (v) return true; if (Date.now() - t > max) return false; await sleep(50); } }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
// Vueltas de búsqueda que pide la app (una línea por vuelta). A escala 0,02 varias vueltas caen dentro de un mismo escaneo nativo
// (~6 s reales), así que los arranques del nativo (startScan) no sirven para contarlas; a escala real van a ≥ 30 s y cada una es un escaneo.
const scans = (p) => logs.filter((l) => l.indexOf('[' + p.name + '] log: [BLEInterface] Auto-scan pedido (') >= 0).length;
const nativos = (p) => p.native.calls.filter((c) => c.name === 'startScan').length;
const enlace = (p, nx) => { const dev = p.bi._resolveDeviceIdForNexoId(nx); const st = dev ? p.bi._getDeviceState(dev).state : null; return st === 'ready_to_chat' || st === 'notifications_ready'; };

(async () => {
  const radio = new Radio();
  const [A, B] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio), boot('B', 'BB:BB:BB:BB:BB:02', radio)]);
  const nxA = A.bi.localNexoId.toLowerCase(), nxB = B.bi.localNexoId.toLowerCase();
  const r = { prueba: 'btsinred', build: path.basename(buildDir) };
  // A agrega a B por la pantalla de agregar y le escribe (camino real); se espera a que no quede nada pendiente
  A.bi.togglePanel();
  await hasta(() => { if (!A.bi.foundDevices.has(nxB) && !A.bi.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); return A.bi.foundDevices.has(nxB); }, 40000);
  A.bi._addNewDevice(nxB);
  await hasta(() => A.win.document.querySelector('#main-contacts-list .ble-contact-row'), 30000);
  if (A.win.document.getElementById('ble-panel') && A.win.document.getElementById('ble-panel').classList.contains('active')) A.bi.togglePanel();
  click(A.win, A.win.document.querySelector('#main-contacts-list .ble-contact-row'));
  await hasta(() => A.win.document.getElementById('message-input'), 10000);
  const inp = A.win.document.getElementById('message-input'); inp.value = 'hola B'; inp.dispatchEvent(new A.win.Event('input', { bubbles: true })); click(A.win, A.win.document.getElementById('send-btn'));
  r.S0_contactos = await hasta(() => B.bi.getBLEContacts().length === 1 && A.bi.getBLEContacts().length === 1, 30000);
  r.S0_nada_pendiente = await hasta(async () => (await A.bi._pendingAgeOf(nxB)) < 0 && (await B.bi._pendingAgeOf(nxA)) < 0, 30000);

  // S1: con internet, B lejos, nada pendiente
  radio.block(A.native, B.native);
  r.S1_enlace_perdido = await hasta(() => !enlace(A, nxB) && !enlace(B, nxA), 60000);
  await sleep(3000); // lo que la pérdida del enlace dispare por su cuenta
  let s = scans(A); await sleep(8000);
  r.S1_escaneos_con_internet = scans(A) - s;

  // S2: sin red
  s = scans(A); const n2 = nativos(A); A.native.setNetwork('none');
  const t2 = Date.now();
  await sleep(5 * 30000 * K + 600);
  r.S2_vueltas_primeros_2min30 = scans(A) - s;
  r.S2_escaneos_nativos = nativos(A) - n2;
  // S3: pasados los 30 min
  await sleep(Math.max(0, t2 + 1900000 * K - Date.now()));
  s = scans(A); await sleep(720000 * K);
  r.S3_vueltas_en_12min_tras_30min = scans(A) - s;
  r.S3_nada_pendiente = (await A.bi._pendingAgeOf(nxB)) < 0;

  // S4: B vuelve a estar cerca: se conectan solos
  radio.unblock(A.native, B.native);
  r.S4_conectan_solos = await hasta(() => enlace(A, nxB) && enlace(B, nxA), 30000);
  // S5: todos conectados → sin escaneos
  await sleep(7000); s = scans(A); await sleep(14000);
  r.S5_escaneos_con_todos_conectados = scans(A) - s;
  // S6: B lejos y vuelve internet
  radio.block(A.native, B.native);
  r.S6_enlace_perdido = await hasta(() => !enlace(A, nxB), 60000);
  A.native.setNetwork('cell');
  await sleep(7000); s = scans(A); await sleep(14000);
  r.S6_escaneos_al_volver_internet = scans(A) - s;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const ok = r.S0_contactos && r.S0_nada_pendiente && r.S1_enlace_perdido && r.S1_escaneos_con_internet <= 1 && r.S2_vueltas_primeros_2min30 >= 5 && r.S2_vueltas_primeros_2min30 <= 7 && r.S2_escaneos_nativos >= 1 &&
    r.S3_vueltas_en_12min_tras_30min >= 2 && r.S3_vueltas_en_12min_tras_30min <= 3 && r.S3_nada_pendiente && r.S4_conectan_solos && r.S5_escaneos_con_todos_conectados === 0 && r.S6_enlace_perdido && r.S6_escaneos_al_volver_internet <= 1;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BTSINRED ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_btsinred.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_btsinred.txt'), logs.join('\n')); process.exit(1); });
