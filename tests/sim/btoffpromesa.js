// btoffpromesa (diagnóstico nx1a93dbfe, 3358: «[PROMESA] Bluetooth desactivado» al arrancar con el Bluetooth apagado). startScan y
// startAdvertising rechazan «Bluetooth desactivado» (PluginScan.kt); el escaneo del usuario (_userScanRequest, al abrir «Agregar» y en
// «Reintentar») y «Visible» (toggleVisibility) dejaban la promesa sin atrapar y no salía el aviso «Activar Bluetooth».
//  P1  abrir «Agregar» con el Bluetooth apagado: 0 promesas sin atrapar, sale el aviso (#nx-btaviso) y no busca
//  P2  «Reintentar» de la lista vacía (add_empty.js): igual
//  P3  «Visible» sin pedir permisos (toggleVisibility): 0 promesas sin atrapar
//  P3  …y sale el mismo aviso «Activar Bluetooth», con el texto «me hago visible» (dueño 13-12 21:14) y no «empiezo a buscar»
//  P1  …el de «Buscar» sigue diciendo «empiezo a buscar»
//  P4  abrir «Agregar» dos veces seguidas: un solo aviso en pantalla
//  P6  «Visible» con el Bluetooth apagado → «Ahora no» → encender: no anuncia
//  P5  tras P3, al encender el Bluetooth: anuncia (lo que pidió «Visible»), el aviso se va y no busca sola
// Uso: node btoffpromesa.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, alerts: { battery: false }, vendor: 'google' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
function boot(name, native, seed) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      if (seed) { try { Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k])); } catch (e) {} }
    },
  });
  return { name, native, win: dom.window, get bi() { return dom.window.bleInterface; } };
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(100); } return false; }
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
const $ = (p, id) => p.win.document.getElementById(id);
const txt = (p, id) => (($(p, id) || {}).textContent || '');
const ready = (p) => waitFor(() => p.win.NEXO && p.win.NEXO.initialized && p.bi, 20000);
const toastViejo = (p) => /actívalo para buscar/.test(p.win.document.body.textContent || '');
async function pararBusqueda(p) { if (p.bi.isScanning) { try { await p.bi.toggleScan(); } catch (e) {} } await waitFor(() => !p.bi.isScanning, 3000); }

(async () => {
  const r = { prueba: 'btoffpromesa', build: path.basename(buildDir) };
  const sinAtrapar = [];
  process.on('unhandledRejection', (e) => { sinAtrapar.push(String((e && e.message) || e).slice(0, 120)); });
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  radio.add(nA); nA.load();
  const A = boot('A', nA, { nexo_display_name: 'Ana', nexo_welcome_done: '1' });
  await ready(A);
  await sleep(1500);
  await pararBusqueda(A);
  nA.setBt(false);
  await sleep(1200);
  const avisos = () => logs.filter((l) => /\[BT_AVISO\]/.test(l)).length;
  const cerrarPanel = async () => { if ($(A, 'ble-panel').classList.contains('active')) A.bi.togglePanel(); await sleep(300); };
  const quitarAviso = () => { const o = $(A, 'nx-btaviso'); if (o) o.remove(); };
  const promesas = () => sinAtrapar.length + logs.filter((l) => /\[PROMESA\]/.test(l)).length;

  // P1: abrir «Agregar» con el Bluetooth apagado
  let p0 = promesas(), a0 = avisos();
  A.bi.togglePanel();
  await sleep(1500);
  r.P1_sin_atrapar = promesas() - p0;
  r.P1_aviso = !!$(A, 'nx-btaviso') && avisos() > a0;
  r.P1_no_busca = !A.bi.isScanning;
  r.P1_texto_buscar = /empiezo a buscar/.test(($(A, 'nx-btaviso') || {}).textContent || '');
  r.P1 = r.P1_sin_atrapar === 0 && r.P1_aviso && r.P1_no_busca && r.P1_texto_buscar;

  // P2: «Reintentar» de la lista vacía (add_empty.js) con el Bluetooth apagado
  quitarAviso(); p0 = promesas(); a0 = avisos();
  A.bi._userScanEmptyAt = Date.now(); try { A.bi.renderNewDeviceBar(); } catch (e) {}
  const re = A.win.document.querySelector('.nx-add-empty-retry');
  r.P2_boton = !!re;
  if (re) click(A, re); else { try { A.bi._startUserScan(); } catch (e) {} }
  await sleep(1500);
  r.P2_sin_atrapar = promesas() - p0;
  r.P2_aviso = !!$(A, 'nx-btaviso') && avisos() > a0;
  r.P2 = r.P2_sin_atrapar === 0 && r.P2_aviso;
  await cerrarPanel();

  // P3: «Visible» (toggleVisibility) sin pedir permisos, con el Bluetooth apagado
  quitarAviso(); A.bi._btScanWanted = 0; p0 = promesas(); // como «Ahora no» del aviso de P1/P2: P5 mide solo lo de «Visible»
  const permOrig = A.win.ensureBLEPermissions; A.win.ensureBLEPermissions = undefined;
  A.bi.isAdvertising = false;
  try { A.bi.toggleVisibility(); } catch (e) {}
  await sleep(1000);
  A.win.ensureBLEPermissions = permOrig;
  r.P3_sin_atrapar = promesas() - p0;
  r.P3_aviso = !!$(A, 'nx-btaviso');
  { const tx = ($(A, 'nx-btaviso') || {}).textContent || ''; r.P3_texto_visible = /me hago visible/.test(tx) && !/empiezo a buscar/.test(tx); }
  r.P3 = r.P3_sin_atrapar === 0 && r.P3_aviso && r.P3_texto_visible;
  // P5: al encender el Bluetooth queda visible lo que pidió (anuncia), el aviso se va y no busca sola
  nA.setBt(true); await sleep(2500);
  r.P5_anuncia = A.bi.isAdvertising === true;
  r.P5_aviso_se_va = !$(A, 'nx-btaviso');
  r.P5_no_busca = !A.bi.isScanning;
  r.P5 = r.P5_anuncia && r.P5_aviso_se_va && r.P5_no_busca;
  nA.setBt(false); await sleep(1200); quitarAviso();
  // P6: «Visible» con el Bluetooth apagado → «Ahora no» → encender: no anuncia
  A.bi._btScanWanted = 0; A.win.ensureBLEPermissions = undefined; A.bi.isAdvertising = false;
  try { A.bi.toggleVisibility(); } catch (e) {}
  await sleep(1000); A.win.ensureBLEPermissions = permOrig;
  click(A, $(A, 'nx-btaviso-no')); await sleep(200);
  nA.setBt(true); await sleep(2500);
  r.P6_no_anuncia = A.bi.isAdvertising !== true;
  r.P6 = r.P6_no_anuncia;
  nA.setBt(false); await sleep(1200); quitarAviso();

  // P4: abrir «Agregar» dos veces seguidas: un solo aviso
  quitarAviso(); p0 = promesas(); a0 = avisos();
  A.bi.togglePanel(); await sleep(1200); await cerrarPanel(); A.bi.togglePanel(); await sleep(1500);
  r.P4_avisos_en_pantalla = A.win.document.querySelectorAll('#nx-btaviso').length;
  r.P4_sin_atrapar = promesas() - p0;
  r.P4 = r.P4_avisos_en_pantalla === 1 && r.P4_sin_atrapar === 0;

  r.sin_atrapar = sinAtrapar.slice(0, 4);
  r.resultado = r.P1 && r.P2 && r.P3 && r.P4 && r.P5 && r.P6 ? 'OK' : 'FALLO';
  console.log('BTOFFPROMESA ' + JSON.stringify(r));
  if (r.resultado !== 'OK') { try { fs.writeFileSync(path.join(__dirname, 'last_logs_btoffpromesa.txt'), logs.join('\n')); } catch (e) {} }
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
