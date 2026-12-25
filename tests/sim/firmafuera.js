// «Medir la firma» ya no está (dueño 25-12). Dos teléfonos con la app entera por Bluetooth:
//  Q1 en Ajustes → Diagnóstico y ayuda no sale la tarjeta ni nada que hable de firmar; Q2 lo demás de esa pantalla sigue ahí;
//  Q3 en lo construido no quedan sus textos en ningún idioma; Q4 si el otro tiene una versión vieja y pide pasar la muestra, el aviso oculto llega, se confirma,
//  no sale en el chat ni en la bandeja de diagnósticos y nadie le contesta; Q5 después de eso los mensajes siguen pasando.
// Uso: node firmafuera.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native, knobs) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; Object.assign(win, knobs || {}); },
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }

(async () => {
  const ok = {}, info = {}, radio = new Radio();
  const fin = (error) => { const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error'); console.log('FIRMAFUERA ' + JSON.stringify({ prueba: 'firmafuera', mal, info, ok, error, resultado: mal.length ? 'FALLO' : 'OK' })); try { fs.writeFileSync(path.join(__dirname, 'last_logs_firmafuera.txt'), logs.join('\n')); } catch (e) {} process.exit(mal.length ? 1 : 0); };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts); [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA, { NEXO_AUTODIAG_SCAN_MS: 3600000 }), boot('B', nB, { NEXO_AUTODIAG_SCAN_MS: 3600000 })]);
  const biA = A.win.bleInterface, idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(); A.win.NEXO_DIAG_DEV = idA; B.win.NEXO_DIAG_DEV = idB; // cada uno guarda lo suyo en su bandeja: se lee entero
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) return fin('no empareja'); click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); if (await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000) === null) return fin('no llega el primer texto');
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);

  A.win.__nexoOpenSettings(); await sleep(300); const fila = A.win.document.querySelector('.nx-set-row[data-sec="diag"]'); click(A.win, fila); await sleep(100);
  const hoja = A.win.document.getElementById('nexo-settings-sheet'), texto = hoja ? hoja.textContent : '';
  ok.Q1_sin_tarjeta = !!hoja && !!fila && !hoja.querySelector('#nexo-firma-medir') && !/tu firma|la firma/i.test(texto);
  ok.Q2_lo_demas_sigue = !!hoja && !!hoja.querySelector('#nexo-diag-copy') && /Ayudar a mejorar Nexbeat/.test(texto);
  const js = []; (function anda(d) { fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) anda(f); else if (/\.js$/.test(e.name)) js.push(f); }); })(path.join(buildDir, 'dist'));
  info.archivos = js.length; info.conTextos = js.filter((f) => /\bfmd_[a-z]/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.basename(f)); ok.Q3_sin_textos = js.length > 0 && !info.conTextos.length;

  // lo que manda la versión de antes al tocar «Pasar la muestra»
  let evs = 0; B.win.addEventListener('nexo:firma:muestra', () => evs++);
  const mid = 'fmvieja0001', oculto = (m) => m.id === mid || /nexo_diag|"fm"/.test(String(m.content || '')), antes = JSON.stringify(Object.values(B.win.localStorage)).split('"fm').length;
  const salida = Promise.resolve(biA.sendChatMessage(idB, JSON.stringify({ type: 'nexo_diag', v: 1, fm: 'pide', id: 'x1', p: 'AAAA', tel: 'viejo' }), mid)).then(() => 'llego', (e) => 'no: ' + (e && e.message));
  info.oculto = await Promise.race([salida, sleep(30000).then(() => 'sin confirmar')]);
  await openChatWith(A, 'B'); sendText(A, 'después'); info.despues = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'después'), 30000);
  ok.Q5_sigue = info.despues !== null;
  const enB = (await B.win.vaultLoadMessages(idA)).filter(oculto).length, enA = (await A.win.vaultLoadMessages(idB)).filter((m) => m.id !== mid && oculto(m)).length;
  info.q4 = { evs, enB, enA }; ok.Q4_callado = info.oculto === 'llego' && !evs && !enB && !enA && JSON.stringify(Object.values(B.win.localStorage)).split('"fm').length === antes;
  fin();
})().catch((e) => { console.log('FIRMAFUERA ' + JSON.stringify({ prueba: 'firmafuera', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
