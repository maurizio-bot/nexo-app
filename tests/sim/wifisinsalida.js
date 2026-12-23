// F-BTSINRED-b (dueño 21-12, vía coordinación): Wi-Fi conectado pero SIN SALIDA a internet = sin red: la app busca por Bluetooth a sus
// contactos aunque no haya nada pendiente, igual que en btsinred.js. El teléfono NO avisa de «sin red» (sigue en Wi-Fi): lo único que
// pasa es que ningún relé abre. A y B con un relé real del simulador; C en Wi-Fi sin relés configurados. Calendario a escala 0,02.
// W1: Wi-Fi con salida, sin pendientes y B fuera de alcance: A no escanea de más (≤ 1).
// W2: el Wi-Fi se queda sin salida: A empieza a buscar (≤ 45 s) y escanea seguido (≥ 5 vueltas en «2,5 min»).
// W3: pasados los «30 min» sigue (≥ 2 vueltas en «12 min»).
// W4: B vuelve a estar cerca: quedan conectados solos.
// W5: B se aleja y el Wi-Fi vuelve a tener salida: A deja de escanear (≤ 1).
// W6: C (sin relés configurados, en Wi-Fi) nunca pasa a «sin red».
// Uso: node wifisinsalida.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const K = 0.02;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('404 ' + u)); } }
const logs = [];
async function boot(name, address, radio, reles) {
  const native = new NativePhone(name, address, { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], noTor: true, wifi: 'wifi-' + name });
  radio.add(native); native.load();
  const vc = new VirtualConsole();
  ['log', 'info', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = reles; native.salidaDe(win); win.NEXO_SCAN_CAL_SCALE = K; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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
// Enlace Bluetooth (con internet, el contacto se resuelve a «net:nx…», que no lo es)
const enlace = (p, nx) => { const dev = p.bi._resolveDeviceIdForNexoId(nx); const st = dev && !/^net:/.test(dev) ? p.bi._getDeviceState(dev).state : null; return st === 'ready_to_chat' || st === 'notifications_ready'; };

(async () => {
  const radio = new Radio();
  const rele = new NostrRelay(); await rele.start();
  const [A, B, C] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio, [rele.url]), boot('B', 'BB:BB:BB:BB:BB:02', radio, [rele.url]), boot('C', 'CC:CC:CC:CC:CC:03', new Radio(), [])]);
  const abierto = (p) => p.bi.net && p.bi.net._realOpenCount() > 0;
  const arranques = (p) => logs.filter((l) => l.indexOf('[' + p.name + '] log: [BLEInterface] Sin internet') >= 0).length;
  const nxA = A.bi.localNexoId.toLowerCase(), nxB = B.bi.localNexoId.toLowerCase();
  const r = { prueba: 'wifisinsalida', build: path.basename(buildDir) };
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

  r.W0_rele_abierto = await hasta(() => abierto(A) && abierto(B), 45000);

  // W1: Wi-Fi con salida, B lejos, nada pendiente
  radio.block(A.native, B.native);
  r.W1_enlace_perdido = await hasta(() => !enlace(A, nxB) && !enlace(B, nxA), 60000);
  await sleep(3000);
  let s = scans(A); await sleep(17000); // más de un latido (15 s)
  r.W1_escaneos_con_salida = scans(A) - s;
  r.W1_sigue_abierto = abierto(A);

  // W2: el Wi-Fi se queda sin salida (sin aviso del teléfono)
  const n2 = nativos(A), a2 = arranques(A), t0 = Date.now();
  A.native.sinSalida(true);
  r.W2_empieza = await hasta(() => arranques(A) > a2, 45000);
  s = scans(A); // desde que empieza la búsqueda
  r.W2_empieza_a_los_s = Math.round((Date.now() - t0) / 1000);
  const t2 = Date.now();
  await sleep(5 * 30000 * K + 600);
  r.W2_vueltas_primeros_2min30 = scans(A) - s;
  r.W2_escaneos_nativos = nativos(A) - n2;
  // W3: pasados los 30 min
  await sleep(Math.max(0, t2 + 1900000 * K - Date.now()));
  s = scans(A); await sleep(720000 * K);
  r.W3_vueltas_en_12min_tras_30min = scans(A) - s;
  r.W3_nada_pendiente = (await A.bi._pendingAgeOf(nxB)) < 0;

  // W4: B vuelve a estar cerca
  radio.unblock(A.native, B.native);
  r.W4_conectan_solos = await hasta(() => enlace(A, nxB) && enlace(B, nxA), 30000);
  // W5: B lejos y el Wi-Fi vuelve a tener salida
  radio.block(A.native, B.native);
  r.W5_enlace_perdido = await hasta(() => !enlace(A, nxB), 60000);
  A.native.sinSalida(false);
  r.W5_rele_abierto = await hasta(() => abierto(A), 45000);
  await sleep(7000); s = scans(A); await sleep(14000);
  r.W5_escaneos_al_volver_la_salida = scans(A) - s;
  // W6
  r.W6_C_sin_reles_no_pasa_a_sin_red = arranques(C) === 0 && !C.bi._sinInternet();

  const ok = r.S0_contactos && r.S0_nada_pendiente && r.W0_rele_abierto && r.W1_enlace_perdido && r.W1_sigue_abierto && r.W1_escaneos_con_salida <= 1 && r.W2_empieza && r.W2_vueltas_primeros_2min30 >= 5 && r.W2_vueltas_primeros_2min30 <= 7 && r.W2_escaneos_nativos >= 1 &&
    r.W3_vueltas_en_12min_tras_30min >= 2 && r.W3_vueltas_en_12min_tras_30min <= 3 && r.W3_nada_pendiente && r.W4_conectan_solos && r.W5_enlace_perdido && r.W5_rele_abierto && r.W5_escaneos_al_volver_la_salida <= 1 && r.W6_C_sin_reles_no_pasa_a_sin_red;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('WIFISINSALIDA ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_wifisinsalida.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_wifisinsalida.txt'), logs.join('\n')); process.exit(1); });
