// AVISO DE BLUETOOTH APAGADO AL BUSCAR (dueño 05-12, «Sí»). Antes: con el Bluetooth apagado, «Buscar» solo sacaba un toast suelto
// («Bluetooth apagado: actívalo para buscar.», solo en español) y, al encenderlo, no buscaba hasta volver a tocar. Teléfonos: A (ya usa
// Nexbeat, Bluetooth APAGADO) y N (Nora, a su lado con el Bluetooth encendido).
//  A1  «Buscar» con el Bluetooth apagado: sale el aviso (#nx-btaviso) con «Activar Bluetooth» y «Ahora no»; sin el toast viejo; no busca.
//  A2  «Activar Bluetooth» abre el diálogo de Android (requestEnableBluetooth, una vez); al encenderse, el aviso se va y la búsqueda
//      arranca SOLA en ≤ 3 s y encuentra a Nora.
//  A3  «Ahora no»: el aviso se va; encenderlo después desde los ajustes rápidos NO lanza una búsqueda que nadie pidió.
//  A4  con el aviso abierto, encenderlo desde los ajustes rápidos (sin tocar el botón): el aviso se va y busca sola.
//  A5  el diálogo de Android con «No»: el aviso sigue y el botón vuelve a poder tocarse.
// Contraprueba: en la 3226 (antes) no hay #nx-btaviso (A1–A5 fallan).
// Uso: node btaviso.js <dir_build>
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
  const r = { prueba: 'btaviso', build: path.basename(buildDir) };
  const radio = new Radio();
  const nN = new NativePhone('N', 'DD:DD:DD:DD:DD:04', Object.assign({}, base));
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  [nN, nA].forEach((n) => { radio.add(n); n.load(); });
  const N = boot('N', nN, { nexo_display_name: 'Nora', nexo_welcome_done: '1' });
  await ready(N);
  const A = boot('A', nA, { nexo_display_name: 'Ana', nexo_welcome_done: '1' });
  await ready(A);
  await sleep(1500);
  await pararBusqueda(A);
  nA.setBt(false);
  await sleep(1200);

  // A1
  click(A, $(A, 'ble-scan-btn'));
  r.A1_aviso = await waitFor(() => !!$(A, 'nx-btaviso'), 3000);
  r.A1_textos = /Bluetooth está apagado/.test(txt(A, 'nx-btaviso')) && txt(A, 'nx-btaviso-on') === 'Activar Bluetooth' && txt(A, 'nx-btaviso-no') === 'Ahora no';
  r.A1_sin_toast = !toastViejo(A);
  r.A1_no_busca = !A.bi.isScanning;
  r.A1_ok = r.A1_aviso && r.A1_textos && r.A1_sin_toast && r.A1_no_busca;

  // A2
  const t0 = Date.now();
  click(A, $(A, 'nx-btaviso-on'));
  r.A2_dialogo = await waitFor(() => nA.btEnableAsked === 1, 2000);
  r.A2_busca = await waitFor(() => A.bi.isScanning, 4000);
  r.A2_ms = Date.now() - t0;
  r.A2_aviso_se_va = !$(A, 'nx-btaviso');
  r.A2_nora = await waitFor(() => Array.from(A.win.document.querySelectorAll('#ble-new-device > div span')).some((x) => /^(Nora|N)$/.test(x.textContent)), 15000);
  if (!r.A2_nora) r.A2_html = (($(A, 'ble-new-device') || {}).outerHTML || '').slice(0, 300);
  r.A2_ok = r.A2_dialogo && r.A2_busca && r.A2_ms <= 3000 + 300 && r.A2_aviso_se_va && r.A2_nora;

  // A3
  await pararBusqueda(A);
  nA.setBt(false); await sleep(800);
  click(A, $(A, 'ble-scan-btn'));
  await waitFor(() => !!$(A, 'nx-btaviso'), 3000);
  click(A, $(A, 'nx-btaviso-no'));
  r.A3_se_va = !$(A, 'nx-btaviso');
  nA.setBt(true); await sleep(3000);
  r.A3_no_busca = !A.bi.isScanning;
  r.A3_ok = r.A3_se_va && r.A3_no_busca;

  // A4
  nA.setBt(false); await sleep(800);
  click(A, $(A, 'ble-scan-btn'));
  r.A4_aviso = await waitFor(() => !!$(A, 'nx-btaviso'), 3000);
  nA.setBt(true);
  r.A4_busca = await waitFor(() => A.bi.isScanning, 3000);
  r.A4_aviso_se_va = !$(A, 'nx-btaviso');
  r.A4_ok = r.A4_aviso && r.A4_busca && r.A4_aviso_se_va;

  // A5
  await pararBusqueda(A);
  nA.setBt(false); await sleep(800);
  nA.opts.btEnableDeny = true;
  click(A, $(A, 'ble-scan-btn'));
  await waitFor(() => !!$(A, 'nx-btaviso'), 3000);
  click(A, $(A, 'nx-btaviso-on'));
  r.A5_boton_vuelve = await waitFor(() => $(A, 'nx-btaviso-on') && !$(A, 'nx-btaviso-on').disabled && nA.btEnableAsked === 2, 3000);
  r.A5_sigue = !!$(A, 'nx-btaviso') && !A.bi.isScanning;
  r.A5_ok = r.A5_boton_vuelve && r.A5_sigue;

  const ok = r.A1_ok && r.A2_ok && r.A3_ok && r.A4_ok && r.A5_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BTAVISO ' + JSON.stringify(r));
  if (!ok) logs.filter((l) => /BT_AVISO|Bluetooth|error/i.test(l)).slice(-30).forEach((l) => console.log(l));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BTAVISO ' + JSON.stringify({ prueba: 'btaviso', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
