// F-34 (diagnóstico real de un S24): abrir «Agregar» con el Bluetooth APAGADO dejaba sin atender el rechazo de startScan («Bluetooth
// desactivado») → diagnóstico automático «promesa»; y el calendario de búsqueda gastaba vueltas («vuelta 4/16») con el Bluetooth apagado.
//  G1  Bluetooth apagado y «+» (Agregar): sale el aviso de siempre (#nx-btaviso), no «busca» y no queda ninguna promesa sin atender
//      ni diagnóstico «promesa».
//  G2  un contacto en el calendario (llamada sin enlace) no gasta vueltas con el Bluetooth apagado.
//  G3  el diagnóstico dice «Bluetooth APAGADO»; encendido, deja de decirlo.
//  G4  se enciende con el panel abierto (y el aviso ya cerrado con «Ahora no»): la búsqueda del usuario empieza sola y el calendario
//      sigue por donde iba (no se saltó vueltas por el tiempo apagado).
//  G5  un fallo DISTINTO de «apagado» al abrir «Agregar» sigue dejando su diagnóstico.
// Uso: node agregarbtoff.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const DIST = path.join(buildDir, 'dist');
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(50); } return false; }
class DL extends ResourceLoader { fetch(u) { const f = path.join(DIST, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('404 ' + u)); } }
const logs = [], sueltas = [];
let win = null;
// jsdom no emite «unhandledrejection»: se le pasa a la ventana lo que Node da por promesa sin atender, como hace el WebView
process.on('unhandledRejection', (e) => {
  sueltas.push(String((e && e.message) || e));
  if (win) { const ev = new win.Event('unhandledrejection'); ev.reason = e; win.dispatchEvent(ev); }
});
const NX = 'nx0llamad1';

(async () => {
  const r = { prueba: 'agregarbtoff', build: path.basename(buildDir) }, fallos = [];
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  radio.add(nA); nA.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  let otroFallo = '';
  win = new JSDOM(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.NEXO_NET_RELAYS = []; w.NEXO_SCAN_CAL_SCALE = 0.05; w.NEXO_AUTODIAG_GAP_MS = 1; w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w);
      w.localStorage.setItem('nexo_display_name', 'Ana'); w.localStorage.setItem('nexo_welcome_done', '1');
      const pl = nA.plugin(), orig = pl.startScan;
      pl.startScan = function (a) { return otroFallo ? Promise.reject(new Error(otroFallo)) : orig.call(pl, a); };
      w.Capacitor = { Plugins: { NexoBLE: pl } }; w.HTMLElement.prototype.scrollTo = function () {};
    },
  }).window;
  const $ = (id) => win.document.getElementById(id), click = (el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  const panel = () => win.bleInterface.elements.panel.classList.contains('active');
  const pedidos = () => nA.calls.filter((c) => c.name === 'scanRequest' && c.args.who === 'usuario').length;
  const diagPromesa = () => logs.filter((l) => /\[AUTODIAG\] síntoma «promesa»/.test(l));
  const vueltas = () => { const e = win.bleInterface._scanCal && win.bleInterface._scanCal.c.get(NX); return e ? e.n : -1; };
  ok('G0_arranca', await hasta(() => win.NEXO && win.NEXO.initialized && $('ble-fab-btn') && win.__nexoAutoDiag, 20000));
  const bi = win.bleInterface;
  nA.setBt(false);
  ok('G0_sabe_apagado', await hasta(() => bi._btIsOff(), 5000));

  // G1: abrir «Agregar» como el usuario
  sueltas.length = 0;
  const p0 = pedidos();
  click($('ble-fab-btn'));
  ok('G1_panel_abierto', await hasta(panel, 3000));
  ok('G1_aviso', await hasta(() => $('nx-btaviso') && /Bluetooth está apagado/.test($('nx-btaviso').textContent), 5000), { pedidos: pedidos() - p0 });
  await hasta(() => diagPromesa().length, 2500); // el diagnóstico de una promesa sale 1,5 s después de quedarse sin atender
  ok('G1_sin_promesa_suelta', sueltas.length === 0, sueltas);
  ok('G1_sin_diagnostico', diagPromesa().length === 0, diagPromesa());
  ok('G1_no_busca', !bi.isScanning);

  // G2: llamada sin enlace → su calendario (a escala 0,05 una vuelta cada 1,5 s: muy por encima de los 200 ms mínimos de su temporizador)
  bi._markPeerLost(NX, { force: true, why: 'llamada' });
  await hasta(() => vueltas() > 0, 4000);
  ok('G2_en_calendario', vueltas() >= 0);
  ok('G2_no_gasta_vueltas', vueltas() === 0, { vueltas: vueltas() });

  // G3
  ok('G3_diag_apagado', /Bluetooth APAGADO/.test(win.NEXO_diagText().split('===== SESIÓN')[0]));

  // G4: «Ahora no» y se enciende desde los ajustes rápidos con el panel abierto
  click($('nx-btaviso-no'));
  const p1 = pedidos(), n1 = logs.length;
  nA.setBt(true);
  ok('G4_busca_sola', await hasta(() => bi.isScanning && pedidos() > p1, 5000), { panel: panel(), pedidos: pedidos() - p1 });
  const vueltasLog = () => logs.slice(n1).filter((l) => /Búsqueda por calendario de/.test(l));
  await hasta(() => vueltasLog().length, 5000);
  ok('G4_calendario_sigue', /vuelta 1\/16/.test(vueltasLog()[0] || ''), vueltasLog()[0] || null);
  ok('G4_aviso_cerrado', !$('nx-btaviso'));
  ok('G3_diag_encendido', !/Bluetooth APAGADO/.test(win.NEXO_diagText().split('===== SESIÓN')[0]));

  // G5: otro fallo (sin permiso de escaneo) no se calla
  click($('ble-fab-btn'));
  ok('G5_panel_cerrado', await hasta(() => !panel(), 3000));
  otroFallo = 'BLUETOOTH_SCAN/LOCATION no concedido';
  click($('ble-fab-btn'));
  ok('G5_otro_fallo_diagnosticado', await hasta(() => diagPromesa().length > 0, 6000), sueltas);
  ok('G5_sin_aviso_de_apagado', !$('nx-btaviso'));

  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('AGREGARBTOFF ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_agregarbtoff.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('AGREGARBTOFF ' + JSON.stringify({ prueba: 'agregarbtoff', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
