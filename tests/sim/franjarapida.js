// F-3 (22-12): franja de conectados y pantalla de inicio. La app real (dist).
//  F1  un contacto que conecta sale en la franja en cuanto la app lo da por en línea (antes esperaba 60 s en línea).
//  F2  un corte breve no lo quita (no parpadea: pedido del dueño, ronda 2784); F3 un corte que dura más que el margen, sí.
//  S1  al arrancar, los contactos se empiezan a leer sin esperar la respuesta de los permisos (antes, uno detrás de otro).
//  S2  la pantalla de inicio desaparece antes de 400 ms desde que empieza a quitarse (reloj de referencia en la misma página, así que da
//      igual lo lenta que sea la máquina; antes, siempre 500 ms).
//  S3  los contactos se leen una sola vez aunque se pidan mientras se están leyendo.
// Uso: node franjarapida.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native, antes) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; if (antes) antes(win); } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const found = (p) => Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).map((d) => d.textContent.replace('+', '').trim());
const contacts = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).map((e) => e.textContent);
async function scanFor(p, s) { for (let i = 0; i < s * 10; i++) { await sleep(100); if (found(p).length) return true; if (!p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); } return false; }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
(async () => {
  const r = { prueba: 'franjarapida' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + (info || '')); };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const de = (p, nx) => p.win.bleInterface.getContacts().find((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
  const enFranja = () => { const s = A.win.document.getElementById('main-contacts-online-strip'); return !!s && s.style.display !== 'none' && !!s.querySelector('.ble-online-item'); };
  const close = (p) => { if (p.win.document.getElementById('ble-panel').classList.contains('active')) p.win.bleInterface.togglePanel(); };
  A.win.bleInterface.togglePanel(); await scanFor(A, 40); click(A.win, A.win.document.querySelector('#ble-new-device > div button')); await sleep(1000); close(A);
  B.win.bleInterface.togglePanel(); await scanFor(B, 40); click(B.win, B.win.document.querySelector('#ble-new-device > div button')); await sleep(1000); close(B);
  ok('F0_en_linea', (await wait(() => de(B, idA), 30)) && (await wait(() => (de(A, idB) || {}).online === true, 30)));
  ok('F1_sale_sin_esperar', await wait(enFranja, 5), JSON.stringify(de(A, idB) || null).slice(0, 200));
  A.win.NEXO_STRIP_MS = 6000;
  const pinta = () => A.win.bleInterface.renderOnlineStrip();
  radio.block(nA, nB); const seCorto = await wait(() => (de(A, idB) || {}).online === false, 40); pinta();
  ok('F2_corte_breve_no_la_quita', seCorto && enFranja(), 'corte=' + seCorto);
  await sleep(6500); pinta();
  ok('F3_corte_largo_la_quita', !enFranja());
  A.win.close(); B.win.close();

  // S: arranque de quien ya usa la app, con 2 contactos guardados
  const nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', opts); radio.add(nC); nC.load();
  const orden = []; let lecturas = 0, ref = 0, fuera = 0;
  await boot('C', nC, (win) => {
    win.localStorage.setItem('nexo_welcome_done', '1');
    const p = win.Capacitor.Plugins.NexoBLE, lee = p.loadFromFile.bind(p), est = p.checkBLEStatus.bind(p);
    const wrap = Object.create(p);
    wrap.loadFromFile = async (a) => { if (a && a.filename === 'nexo_vault_contacts.json') { lecturas++; orden.push('lee'); } return lee(a); };
    wrap.checkBLEStatus = async (a) => { const v = await est(a); await sleep(400); orden.push('permisos'); return v; };
    win.Capacitor.Plugins.NexoBLE = wrap;
    let visto = false;
    new win.MutationObserver(() => {
      const s = win.document.getElementById('splash-native');
      if (s && !visto && s.style.opacity === '0') { visto = true; win.setTimeout(() => { ref = Date.now(); if (!win.document.getElementById('splash-native')) fuera = 1; }, 400); }
    }).observe(win.document, { subtree: true, childList: true, attributes: true });
  });
  await wait(() => ref > 0, 10);
  ok('S1_contactos_sin_esperar_permisos', orden.indexOf('lee') >= 0 && orden.indexOf('lee') < orden.indexOf('permisos'), orden.join(','));
  ok('S2_inicio_se_quita_antes', ref > 0 && fuera === 1);
  ok('S3_una_sola_lectura', lecturas === 1, 'lecturas=' + lecturas);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FRANJARAPIDA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_franjarapida.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FRANJARAPIDA ' + JSON.stringify({ prueba: 'franjarapida', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
