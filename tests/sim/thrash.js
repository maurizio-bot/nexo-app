// Ronda 2814 (#87, diagnóstico del dueño): con un enlace Bluetooth FLOJO (MTU bajo / Vivo), el vigilante cortaba el
// enlace al fallar SOLO 2 pings aunque el otro seguía ahí («sin respuesta a 2 pings: desconectado para reconectar»),
// y cada corte, con varios contactos y teléfonos sueltos alrededor, disparaba escaneos que saturaban la radio = «scan
// lento». Esta prueba comprueba los DOS arreglos de forma determinista (sin azar):
//   1) Tormenta de escaneos (M1c paso B: el único escáner): una ráfaga de pedidos automáticos = un solo arranque; acabado, otro sí; el
//      del usuario entra al momento.
//   2) Vigilante tolerante: hacen falta 4 pings fallidos seguidos (no 2) para cortar un enlace que sigue «arriba».
// (La tormenta de escaneos real necesita varios teléfonos y una radio de verdad; aquí se validan los mecanismos.)
// Uso: node thrash.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const scans = (n) => n.calls.filter((c) => c.name === 'startScan').length;
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); if (!i) return; i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const biA = A.win.bleInterface, idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };

  // A agrega a B y se conectan
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(1500);
  r.conecta = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30);

  // Parar el vigilante de fondo (temporizador cada 6 s) para que las dos pruebas sean deterministas: solo cuentan
  // las llamadas que hace la prueba, no pings/escaneos del temporizador en paralelo.
  if (typeof biA._stopConnectionSupervisor === 'function') biA._stopConnectionSupervisor();
  await sleep(300);

  // ---- 1) Throttle del auto-escaneo (determinista) ----
  if (biA.isScanning && typeof biA.toggleScan === 'function') { await biA.toggleScan(); await sleep(300); }
  // M1c paso B (06-12): ya no hay freno de 8 s en la app; la tormenta la para el único escáner del proceso (ScanHub/ScanPlan, gemelo en el
  // mock): un escaneo en marcha sirve a todos (no se rearranca) y nunca más de 4 automáticos en 30 s.
  // (a) ráfaga de 10 pedidos automáticos en 1 s (un enlace flojo que se corta y reconecta en bucle) → UN solo arranque de Android
  const and0 = nA.stats.scans || 0;
  for (let i = 0; i < 10; i++) { biA._autoScanForKnownContacts(); await sleep(100); }
  await sleep(150);
  r.rafaga_arranques = (nA.stats.scans || 0) - and0;
  r.throttle_bloquea = r.rafaga_arranques === 1;
  // (b) acabado ese escaneo, otro pedido → sí escanea
  await wait(() => !(nA.scanningUntil > Date.now()), 15);
  const sAllow0 = scans(nA);
  biA._autoScanForKnownContacts();
  await sleep(150);
  r.throttle_permite = scans(nA) === sAllow0 + 1; // un escaneo
  // (c) el escaneo del USUARIO entra al momento (si hay uno en marcha, dentro de él; si no, el suyo)
  const sUser0 = scans(nA);
  biA.isScanning = false;
  if (typeof biA._executeToggleScan === 'function') await biA._executeToggleScan();
  await sleep(300);
  r.usuario_no_throttle = scans(nA) === sUser0 + 1;
  if (biA.isScanning && typeof biA.toggleScan === 'function') { await biA.toggleScan(); await sleep(300); }

  // ---- 2) Vigilante tolerante (fase 2 de Bluetooth, paso 2: ahora es la máquina del nativo; aquí su gemelo) ----
  // Antes: 4 pings de la app sin respuesta. Ahora: 2 preguntas seguidas SIN OÍR NADA entre medias (una sola no corta; cualquier cosa
  // que se oiga pone la cuenta a cero), con el enlace callado 15 s antes de la primera. Un enlace flojo pero vivo no se corta.
  let dev = null; biA.connectedDevices.forEach((d, k) => { if (!dev && !/^(lan|net)/.test(k)) dev = k; });
  r.hay_enlace = !!dev;
  {
    const { LinkFsm } = require('./link_fsm.js');
    const mac = 'CC:CC:CC:CC:CC:03', cuts = (a) => a.filter((x) => x.t === 'cut').length;
    // en cuántos pasos de 6 s corta un enlace callado. CI 3261: con MTU 23 cada pregunta espera 18 s (T_VERIFY_SLOW_MS, 8b0820f:
    // un enlace lento no es un enlace muerto), así que se mide aparte: MTU normal → 2 pasos; MTU 23 → 6 (2 preguntas de 18 s)
    const cortaEn = (mtu) => {
      const f = new LinkFsm('nxaaaaaaaa', 0);
      f.sync([{ mac, connected: true, subscribed: true, mtu, coded: false, nx: 'nxbbbbbbbb' }], [], 1000); f.lpAck(mac, '00000001', 'ok', true, 1100);
      let cutAt = 0, t = 1100 + 15000;
      f.tick(t);                                 // callado 15 s: primera pregunta
      for (let k = 1; k <= 8 && !cutAt; k++) { t += 6000; if (cuts(f.tick(t))) cutAt = k; }
      return cutAt;
    };
    r.corta_en_fallo = cortaEn(247);             // 2 (antes, con los pings de la app: 4; y antes de la 2814: 2 SIN mirar si se oía algo)
    r.corta_en_fallo_mtu23 = cortaEn(23);        // 6
    // el mismo enlace, pero entre pregunta y pregunta se le oye algo (lento, no muerto): nunca se corta
    const g = new LinkFsm('nxaaaaaaaa', 0);
    g.sync([{ mac, connected: true, subscribed: true, mtu: 23, coded: false, nx: 'nxbbbbbbbb' }], [], 1000); g.lpAck(mac, '00000001', 'ok', true, 1100);
    let corta = 0, tt = 1100;
    for (let k = 0; k < 20; k++) { tt += 15000; corta += cuts(g.tick(tt)); tt += 6000; corta += cuts(g.tick(tt)); g.heard('c', mac, tt + 2000); tt += 6000; corta += cuts(g.tick(tt)); }
    r.vivo_pero_lento_no_se_corta = corta === 0 && g.snap('nxbbbbbbbb', tt).state === 'LISTO';
  }

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.conecta && r.throttle_bloquea && r.throttle_permite && r.usuario_no_throttle && r.hay_enlace && r.corta_en_fallo === 2 && r.corta_en_fallo_mtu23 === 6 && r.vivo_pero_lento_no_se_corta && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('THRASH ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_thrash.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_thrash.txt'), logs.join('\n')); process.exit(1); });
