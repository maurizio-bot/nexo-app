// «Agregar» ya no se queda callado (04-12; revisión externa de la 3213, aprobado por el dueño). Un teléfono solo (nadie cerca):
//  V1  abre «Agregar» y busca: al acabar la búsqueda sin nadie sale «No se ve a nadie con Nexbeat cerca…» con Reintentar e Invitar;
//  V2  «Reintentar» vuelve a buscar y el aviso se va mientras busca;
//  V3  quien entró con «Seguir sin Bluetooth» (marca nexo_bt_skipped) ve «Sin Bluetooth… por ID o enlace» con «Activar Bluetooth».
// Uso: node agregarvacio.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const wait = async (c, s) => { const t0 = Date.now(); while (Date.now() - t0 < s * 1000) { if (await c()) return true; await sleep(100); } return false; };
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

(async () => {
  const r = { prueba: 'agregarvacio', build: path.basename(buildDir) };
  const radio = new Radio();
  const nat = new NativePhone('A', 'AA:AA:AA:AA:AA:01', {});
  radio.add(nat); nat.load();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push('[A] ' + l + ': ' + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nat.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const bi = win.bleInterface, doc = win.document;
  if (!doc.getElementById('ble-panel').classList.contains('active')) bi.togglePanel();
  await sleep(300);
  // la búsqueda del usuario (la de abrir «Agregar» o el botón)
  if (!bi.isScanning) click(win, doc.getElementById('ble-scan-btn'));
  await wait(() => bi.isScanning, 5);
  // V1: al acabar la búsqueda (≤ 16 s en el nativo), el aviso
  r.v1_aviso = await wait(() => !bi.isScanning && !!doc.querySelector('#ble-new-device .nx-add-empty'), 25);
  if (!r.v1_aviso) r.dbg = [bi.isScanning, bi._autoScanActive, bi._userScanWanted - Date.now(), bi._userScanEmptyAt, doc.getElementById('ble-new-device').innerHTML.slice(0, 120)];
  r.v1_botones = !!doc.querySelector('#ble-new-device .nx-add-empty-retry') && !!doc.querySelector('#ble-new-device .nx-add-empty-invite');
  // F-269: un solo mensaje (antes, a la vez, «Toca «Buscar» para encontrar…»)
  r.v1_uno_solo = !Array.from(doc.querySelectorAll('#ble-panel .ble-empty')).some((e) => e.style.display !== 'none' && /Toca «Buscar»/.test(e.textContent));
  // V2: Reintentar → busca otra vez y el aviso se va
  click(win, doc.querySelector('#ble-new-device .nx-add-empty-retry'));
  r.v2_busca = await wait(() => bi.isScanning, 5);
  r.v2_sin_aviso = await wait(() => !doc.querySelector('#ble-new-device .nx-add-empty'), 3);
  // V3: entró con «Seguir sin Bluetooth»
  win.localStorage.setItem('nexo_bt_skipped', '1');
  bi.renderNewDeviceBar();
  r.v3_aviso = !!doc.querySelector('#ble-new-device .nx-add-nobt') && !!doc.querySelector('#ble-new-device .nx-add-nobt-btn');
  r.resultado = (r.v1_aviso && r.v1_botones && r.v1_uno_solo && r.v2_busca && r.v2_sin_aviso && r.v3_aviso) ? 'OK' : 'FALLO';
  fs.writeFileSync(path.join(__dirname, 'last_logs_agregarvacio.txt'), logs.join('\n'));
  console.log('AGREGARVACIO ' + JSON.stringify(r));
  process.exit(0);
})().catch((e) => { console.log('AGREGARVACIO ' + JSON.stringify({ prueba: 'agregarvacio', resultado: 'ERROR', error: String(e && e.stack || e).slice(0, 300) })); process.exit(0); });
