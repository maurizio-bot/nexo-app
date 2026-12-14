// «Agregar» y las capas (14-12, rojo de estadostiktok en #3368 «#nexo-est-hint debajo de #ble-panel», ya inestable con carga en S4).
// Causa raíz medida en el registro: la pista de Estados salió (17:39.927) con «Agregar» CERRADO (corrido afuera, translateX(-100%)) y
// 19 ms después la prueba abrió «Agregar» para el segundo contacto. El vigilante de capas tomaba como «ya a la vista» todo lo que no
// estuviera oculto, sin mirar si estaba corrido afuera: el panel cerrado contaba como si tapara, y a los 60 ms (ya abriéndose) lo daba
// por fallo. Lo que se abre DESPUÉS encima tapa a propósito (regla del propio vigilante).
// Caso hermano en la app: `_addNewDevice` cerraba «Agregar» con togglePanel() (ALTERNA). Lo llaman también la tarjeta de primeros
// pasos y el permiso de Bluetooth (ble_privacy, 50 ms después) con el panel CERRADO: entonces lo ABRÍA sin que nadie lo pidiera.
//  K1  pista con «Agregar» cerrado y «Agregar» abierto 20 ms después: sin aviso de capa tapada.
//  K2  contraprueba: con «Agregar» abierto de verdad, una capa que sale debajo SÍ se avisa.
//  K3  agregar con «Agregar» CERRADO lo deja cerrado; K4 con «Agregar» abierto, lo cierra.
// Uso: node panelcapas.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { GUARD_SRC } = require('./capas_guard');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];

async function guardia(abiertoAntes) {
  const avisos = [];
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window, d = w.document;
  w.__nxCapasReport = (m) => avisos.push(m);
  w.eval(GUARD_SRC);
  const p = d.createElement('div'); p.id = 'ble-panel';
  p.setAttribute('style', 'position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:2147483645;transform:translateX(' + (abiertoAntes ? '0' : '-100%') + ')');
  d.body.appendChild(p);
  await sleep(100);
  const h = d.createElement('div'); h.id = abiertoAntes ? 'una-capa' : 'nexo-est-hint';
  h.setAttribute('style', 'position:fixed;left:50%;bottom:156px;z-index:2400');
  d.body.appendChild(h);
  await sleep(20);
  p.style.transform = 'translateX(0)'; // «Agregar» se abre DESPUÉS
  await sleep(150);
  w.close();
  return avisos;
}

(async () => {
  const r = { prueba: 'panelcapas', build: path.basename(buildDir) };
  const k1 = await guardia(false);
  r.K1_abierto_despues_no_avisa = k1.length === 0; if (k1.length) r.k1 = k1;
  const k2 = await guardia(true);
  r.K2_tapada_de_verdad_avisa = k2.length > 0;

  const radio = new Radio();
  const nat = new NativePhone('A', 'AA:AA:AA:AA:AA:01', {});
  radio.add(nat); nat.load();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push('[A] ' + l + ': ' + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nat.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const bi = win.bleInterface, panel = win.document.getElementById('ble-panel');
  const agrega = (mac, nx) => { bi.foundDevices.set(mac, { id: mac, name: 'B' + mac.slice(-1), deviceUUID: nx, rssi: -50 }); bi._addNewDevice(mac); };
  if (panel.classList.contains('active')) bi.togglePanel();
  agrega('BB:BB:BB:BB:BB:02', 'NXBBBBBBB2');
  await sleep(200);
  r.K3_cerrado_sigue_cerrado = !panel.classList.contains('active');
  if (!panel.classList.contains('active')) bi.togglePanel();
  agrega('CC:CC:CC:CC:CC:03', 'NXCCCCCCC3');
  await sleep(200);
  r.K4_abierto_se_cierra = !panel.classList.contains('active');
  r.resultado = (r.K1_abierto_despues_no_avisa && r.K2_tapada_de_verdad_avisa && r.K3_cerrado_sigue_cerrado && r.K4_abierto_se_cierra) ? 'OK' : 'FALLO';
  fs.writeFileSync(path.join(__dirname, 'last_logs_panelcapas.txt'), logs.join('\n'));
  console.log('PANELCAPAS ' + JSON.stringify(r));
  process.exit(0);
})().catch((e) => { console.log('PANELCAPAS ' + JSON.stringify({ prueba: 'panelcapas', resultado: 'ERROR', error: String(e && e.stack || e).slice(0, 300) })); process.exit(0); });
