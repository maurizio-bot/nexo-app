// F-252 (S24 y Vivo, 28-12 02:49-02:57): dos teléfonos en el mismo Wi-Fi, solo Wi-Fi local:
//  a  su app corre (su comprobación acaba de llegar) pero su contestación a la mía se pierde: vale la prueba de su teléfono, y NO se dice «su app no contesta»
//  b  dormido y callado, su conexión medio muerta sigue abierta: si vuelve a anunciarse en la red, se conecta otra vez (antes no se intentaba) …
//  d  (Vivo 02:50:25) un texto sin confirmar: solo se dice «su teléfono sí» si su teléfono contestó; si tampoco, se dice
//  c  … y al comprobarse la nueva, lo pendiente vuelve al Wi-Fi (la app avisa de que ese camino está otra vez)
// Uso: node lansuapp.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true, wifi: 'casa' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
let estado = null, conexiones = 0; // lo que el nativo de A dice del enlace, y cuántas veces A intenta conectar
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); const pl = native.plugin();
      if (name === 'A') { const s0 = pl.lanStatus, c0 = pl.lanConnect; pl.lanStatus = async (a) => { const r = await s0(a); if (estado) r.peers.forEach((p) => Object.assign(p, estado)); return r; }; pl.lanConnect = (a) => { conexiones++; return c0(a); }; }
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(50); } return false; }
(async () => {
  const mal = [], chk = (k, v) => { if (!v) mal.push(k); };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts));
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]), bA = A.win.bleInterface;
  bA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !bA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); const nxB = B.win.bleInterface.localNexoId.toLowerCase(), nxA = bA.localNexoId.toLowerCase(), L = () => bA.lan.links.get(nxB);
  chk('wifi', await waitFor(() => bA.lan.llego(nxB) && L().verified && B.win.bleInterface.lan.llego(nxA), 40000));
  // a: lo que su app contesta a mi comprobación ('lw') se pierde; ella corre, detrás
  const emit0 = nA.emit; nA.emit = function (ev, d) { if (ev === 'onLanMessage' && /"type":"lw"/.test(d.content)) return; return emit0.apply(this, arguments); };
  nB.appActive = false; nA._lanClose(nxB, false); await waitFor(() => !(L() && L().up), 3000); if (!(L() && L().up)) nA._lanAnnounce();
  chk('a_su_telefono_lo_prueba', await waitFor(() => L() && L().up && L().verified, 14000));
  chk('a_su_app_corre', !bA.lan.sinApp(nxB)); nA.emit = emit0;
  // d: con la conexión comprobada, un texto se queda sin confirmar
  const diag = async () => String(await A.win.NEXO_diagText()); let mudo = false; const llega0 = nB._lanLlega; nB._lanLlega = function (f, c) { if (/"type":"lv"/.test(c) || (mudo && /"type":"oc"/.test(c))) return; return llega0.apply(this, arguments); };
  bA.lan.appCalla(nxB); chk('d_telefono_si', await waitFor(async () => /su app no contesta por Wi-Fi, su teléfono sí/.test(await diag()), 3000));
  L().sinApp = false; mudo = true; bA.lan.appCalla(nxB); await sleep(500); const dm = await diag(); chk('d_tampoco', !/su teléfono sí/.test(dm) && /no contesta ni su app ni su teléfono/.test(dm));
  delete nB._lanLlega; bA.lan.confirma(); chk('d_vuelve', await waitFor(() => !bA.lan.sinApp(nxB), 6000)); nB.appActive = true;
  // b: avisó que se duerme y lleva 40 s callado
  estado = { doze: true, idle: 40000, rtt: 900 }; chk('b_callado', await waitFor(() => L() && L().callado, 15000)); chk('b_no_es_camino', !bA.lan.llego(nxB));
  let avisos = 0; const up0 = bA._lanUp; bA._lanUp = function (nx) { if (nx === nxB) avisos++; return up0.apply(this, arguments); };
  conexiones = 0; nA.emit('onLanPeer', { token: Array.from(bA.lan.tokens).find((x) => x[1] === nxB)[0], host: 'B', port: nB.lan.port, src: 'scan' });
  chk('b_conecta_otra_vez', await waitFor(() => conexiones > 0, 3000));
  // c: la nueva entra en lugar de la medio muerta (LanHub.adopt: sin aviso de caída)
  estado = null; nA.emit('onLanUp', { nx: nxB }); nB.emit('onLanUp', { nx: nxA });
  chk('c_camino', await waitFor(() => bA.lan.llego(nxB) && L().verified, 8000)); chk('c_avisa ' + avisos, avisos === 1);
  if (mal.length) console.log(logs.filter((l) => /WIFI/.test(l)).slice(-16).join('\n'));
  mal.forEach((m) => console.log('MAL ' + m)); console.log('LANSUAPP ' + JSON.stringify({ fallos: mal, resultado: mal.length ? 'FALLO' : 'OK' })); process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.log('MAL ' + (e && e.stack)); console.log('LANSUAPP ' + JSON.stringify({ resultado: 'FALLO' })); process.exit(1); });
